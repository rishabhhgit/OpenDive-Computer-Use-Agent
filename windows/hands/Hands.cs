using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

namespace OpenDive {
  /// Uses the mouse and keyboard, in one app at a time. Everything is checked again right before it happens, because the screen can change meanwhile.
  /// You may go on using them as well. That never ends a step: a click says itself where it belongs, and if you went to another app, the right one comes back first.
  static class Hands {
    /// Marks what comes from here, to tell it from what you do.
    public const int Ours = 0x4F444956;

    // MARK: Whether it may go on
    static readonly object gate = new object();
    static bool stopped = true;
    /// Moments. `moved`, `touched`, `changed`: when you last used anything, clicked or pressed a key, or did something that changes the screen. `asked`: before the last step. `looked`: when the agent last saw the screen. `lost`: when that became another screen.
    static double halted, moved, touched, changed, asked, looked, lost;
    /// You are writing to OpenDive, so keys go there and not to the app in front.
    public static volatile bool Writing;
    public static bool Stopped { get { lock (gate) return stopped; } }
    public static void Halt() { lock (gate) { stopped = true; halted = Clock.Now; } }
    public static void Resume() { lock (gate) stopped = false; }
    public static void Looked() { lock (gate) looked = Clock.Now; }
    public static void Lost() { lock (gate) lost = Clock.Now; }
    /// You used the mouse. `touch`: you clicked or pressed a key, so another app can be in front now. `scroll`: you turned the wheel.
    public static void You(bool touch, bool scroll = false) { lock (gate) { moved = Clock.Now; if (touch) touched = moved; if (touch || scroll) changed = moved; } }
    /// How long you have not used anything, how long you have not clicked or pressed a key, and whether you changed something since the agent last looked or asked this.
    public static (double ago, double touched, bool used) Free() { lock (gate) { var now = Clock.Now; var used = looked > 0 && changed > Math.Max(looked, asked); asked = now; return (moved == 0 ? 1e6 : now - moved, touched == 0 ? 1e6 : now - touched, used); } }

    static void Going(double since) { lock (gate) { if (stopped || halted > since) throw new Failure("STOPPED"); if (lost > since) throw new Failure("The main screen is another one now, so this step was not finished. Look again."); } }
    static double Begin(bool mouse) {
      Eyes.Remembered();
      lock (gate) {
        if (stopped) throw new Failure("STOPPED");
        if (mouse && lost > looked) throw new Failure("The main screen is another one now, so nothing was done. Look again.");
        return Clock.Now;
      }
    }
    static void Check(string bundle, Spot? p, double since) {
      Going(since);
      // Keys would end up in what you are writing to the agent.
      for (var from = Clock.Now; p == null && Writing; Going(since)) { if (Clock.Now - from > 12) throw new Failure("The user is writing a message to you, so nothing was done yet. Do it again now."); Rest(0.05); }
      if (!Win.Reachable()) throw new Failure("NO_SCREEN");
      var now = Where.At(p);
      // You went to another app since the step was decided. It still happens where it belongs.
      for (var i = 0; i < 2 && now.Bundle != bundle && Went(); i++) { Apps.Bring(bundle); Going(since); now = Where.At(p); }
      if (now.Bundle != bundle) throw new Failure($"{now.App} is now in the way, so nothing was done. Look again.");
      if (Where.Above(now.Pid)) throw new Failure($"{now.App} runs as administrator, so Windows does not let OpenDive use it. The user has to do this step.");
      // OpenDive's own window was used last. The keys have to go to the app.
      if (p == null && Where.Own(Win.GetForegroundWindow()) && !Where.Raise(now.Window)) throw new Failure($"{now.App} did not come to the front, so nothing was typed. Click into it first.");
    }

    static bool Went() { lock (gate) return touched > asked; }

    // MARK: How fast
    public static string Speed = "balanced";
    static double Glide => Speed == "deliberate" ? 0.45 : Speed == "fast" ? 0.05 : 0.16;
    static int Chunk => Speed == "deliberate" ? 1 : Speed == "fast" ? 16 : 6;
    static double Gap => Speed == "deliberate" ? 0.03 : 0.012;
    static double Pen => (Speed == "deliberate" ? 700 : Speed == "fast" ? 2600 : 1600) * Win.Scale;
    static void Rest(double s) => Thread.Sleep(Math.Max(1, (int)Math.Round(s * 1000)));
    /// Windows usually sleeps in steps of 16 ms, which would make every movement stutter.
    static T Smoothly<T>(Func<T> f) { Win.timeBeginPeriod(1); try { return f(); } finally { Win.timeEndPeriod(1); } }

    // MARK: Events
    static readonly int size = Marshal.SizeOf(typeof(Win.Input));
    /// Replaced in tests, so that nothing real is clicked or typed.
    public static Action<Win.Input[]> Deliver = l => { if (Win.SendInput((uint)l.Length, l, size) != l.Length) throw new Failure("Windows did not accept the mouse or keyboard. It may be locked, or asking something itself."); };
    public static void Send(params Win.Input[] list) => Deliver(list);
    static Win.Input Mouse(uint flags, int data = 0, Spot? to = null) {
      var i = new Win.Input { Type = 0 };
      i.With.Mouse = new Win.Mouse { Flags = flags, Data = data, Extra = (IntPtr)Ours };
      if (to is Spot p) { var s = Win.Screen; i.With.Mouse.X = (int)((p.X + 0.5) * 65536 / s.Width); i.With.Mouse.Y = (int)((p.Y + 0.5) * 65536 / s.Height); i.With.Mouse.Flags |= 0x8001; }
      return i;
    }
    static void Move(Spot p) => Send(Mouse(0, 0, p));
    /// Somebody who has swapped the buttons means the button that clicks, not the one on the left.
    /// In one go with the way there: Windows puts nothing of yours between the two, so it lands there also while you move the mouse.
    static void Button(Spot p, bool right, bool down) { var swap = Win.GetSystemMetrics(23) != 0; Send(Mouse(0, 0, p), Mouse(right != swap ? (down ? 8u : 16u) : (down ? 2u : 4u))); }
    static readonly HashSet<ushort> far = new HashSet<ushort> { 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B, 0x5D };
    static Win.Input Key(ushort code, bool down) {
      var i = new Win.Input { Type = 1 };
      i.With.Key = new Win.Key { Code = code, Scan = (ushort)Win.MapVirtualKey(code, 0), Flags = (far.Contains(code) ? 1u : 0) | (down ? 0u : 2), Extra = (IntPtr)Ours };
      return i;
    }
    static Win.Input Letter(char c, bool down) { var i = new Win.Input { Type = 1 }; i.With.Key = new Win.Key { Scan = c, Flags = 4u | (down ? 0u : 2), Extra = (IntPtr)Ours }; return i; }

    static readonly Dictionary<string, ushort> held = new Dictionary<string, ushort> { ["ctrl"] = 0x11, ["cmd"] = 0x11, ["alt"] = 0x12, ["option"] = 0x12, ["shift"] = 0x10, ["win"] = 0x5B };
    static readonly Dictionary<string, ushort> named = new Dictionary<string, ushort> { ["return"] = 0x0D, ["enter"] = 0x0D, ["tab"] = 9, ["space"] = 0x20, ["backspace"] = 8, ["delete"] = 0x2E, ["insert"] = 0x2D, ["escape"] = 0x1B, ["left"] = 0x25, ["up"] = 0x26, ["right"] = 0x27, ["down"] = 0x28, ["home"] = 0x24, ["end"] = 0x23, ["pageup"] = 0x21, ["pagedown"] = 0x22, ["menu"] = 0x5D };
    /// The keys of a shortcut, the ones to hold first.
    static (List<ushort> hold, ushort key) Keys(string name) {
      var hold = new List<ushort>(); ushort key = 0;
      foreach (var part in name.ToLowerInvariant().Split(new[] { '+' }, StringSplitOptions.RemoveEmptyEntries)) {
        if (held.TryGetValue(part, out var h)) { if (!hold.Contains(h)) hold.Add(h); continue; }
        if (key != 0) throw new Failure($"Unknown key: {part}");
        if (named.TryGetValue(part, out key)) continue;
        if (part[0] == 'f' && int.TryParse(part.Substring(1), out var n) && n >= 1 && n <= 24) { key = (ushort)(0x6F + n); continue; }
        if (part.Length != 1) throw new Failure($"Unknown key: {part}");
        if (part[0] >= 'a' && part[0] <= 'z' || part[0] >= '0' && part[0] <= '9') { key = char.ToUpperInvariant(part[0]); continue; }
        // Where the other characters are depends on the keyboard.
        var scan = Win.VkKeyScanEx(part[0], Win.GetKeyboardLayout(Win.GetWindowThreadProcessId(Win.GetForegroundWindow(), out _)));
        if (scan == -1) throw new Failure($"Unknown key: {part}");
        key = (ushort)(scan & 0xFF);
        if ((scan & 0x100) != 0 && !hold.Contains(0x10)) hold.Add(0x10);
      }
      return (hold, key);
    }
    /// Holds keys down while something happens, and lets go of them whatever happens.
    static void Holding(List<ushort> keys, Action f) {
      var down = new Stack<ushort>();
      try { foreach (var k in keys) { Send(Key(k, true)); down.Push(k); Rest(0.006); } f(); } finally { while (down.Count > 0) { Rest(0.004); Send(Key(down.Pop(), false)); } }
    }
    static void Press(ushort key, List<ushort> hold = null) => Holding(hold ?? new List<ushort>(), () => { Send(Key(key, true)); Rest(0.012); Send(Key(key, false)); Rest(0.012); });

    // MARK: Steps
    const double Beat = 1.0 / 90;
    static void GlideTo(Spot to, double since, double? over = null, Spot? start = null) {
      Spot from; if (start is Spot s) from = s; else Win.GetCursorPos(out from);
      var n = Math.Max(2, (int)((over ?? Glide) * 90));
      for (var i = 1; i <= n; i++) {
        Going(since);
        double k = (double)i / n, e = k * k * (3 - 2 * k);
        Move(new Spot(from.X + (to.X - from.X) * e, from.Y + (to.Y - from.Y) * e)); Rest(Beat);
      }
    }
    static double Reach(Spot p, string bundle, double? over = null) { var from = Begin(true); Check(bundle, p, from); GlideTo(p, from, over); Check(bundle, p, from); return from; }

    public static void Hover(Spot p, string bundle) => Smoothly(() => { var from = Begin(true); Check(bundle, p, from); GlideTo(p, from); Move(p); return 0; });
    /// `hold`: keys such as "ctrl" or "ctrl+shift" that are down meanwhile.
    public static void Click(Spot p, string bundle, bool right, int count, string hold) => Smoothly(() => {
      var from = Reach(p, bundle);
      Holding(hold.Split('+').Where(held.ContainsKey).Select(k => held[k]).Distinct().ToList(), () => {
        for (var i = 0; i < Math.Max(1, Math.Min(3, count)); i++) { if (i > 0) Going(from); Button(p, right, true); Rest(0.012); Button(p, right, false); Rest(0.02); }
      });
      return 0;
    });
    public static void Drag(Spot a, Spot b, string bundle) => Smoothly(() => {
      var from = Reach(a, bundle);
      Button(a, false, true); Rest(0.06);
      // Letting go at the destination would finish what you just stopped, so it goes back to where it was.
      try { GlideTo(b, from, Math.Max(0.25, Glide), a); Rest(0.05); Going(from); } catch { Move(a); Rest(0.03); Button(a, false, false); throw; }
      Button(b, false, false);
      return 0;
    });
    /// One stroke by hand: a smooth curve through all points, without lifting the pen.
    public static void Stroke(List<Spot> path, string bundle) => Smoothly(() => {
      if (path.Count < 2) throw new Failure("A stroke needs at least two points.");
      var curve = Smooth(path); var length = 0.0;
      for (var i = 1; i < curve.Count; i++) length += Far(curve[i - 1], curve[i]);
      // Apps take about one point per frame, so a stroke that is too quick would get corners.
      var steps = Math.Max(8, (int)(Math.Min(4, Math.Max(0.12, length / Pen)) * 90));
      var from = Reach(path[0], bundle, 0.05);
      Button(path[0], false, true); Rest(0.02);
      var at = path[0];
      // The pen is lifted wherever it is when you stop it. Going back would only draw another line.
      try {
        double done = 0, next = 1;
        for (var i = 1; i < curve.Count; i++) {
          done += Far(curve[i - 1], curve[i]);
          while (next <= steps && done >= length * next / steps) { Going(from); at = new Spot(curve[i].x, curve[i].y); Move(at); Rest(Beat); next++; }
        }
        at = path[path.Count - 1]; Move(at); Rest(0.02);
      } finally { Button(at, false, false); }
      return 0;
    });
    static double Far((double x, double y) a, (double x, double y) b) => Math.Sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
    /// A curve through all points (Catmull-Rom), as many short lines. Corners given by two equal points in a row stay corners.
    public static List<(double x, double y)> Smooth(List<Spot> p) {
      var all = p.Select(s => ((double)s.X, (double)s.Y)).ToList();
      if (all.Count < 3) return all;
      var list = new List<(double x, double y)> { all[0] };
      for (var i = 0; i < all.Count - 1; i++) {
        (double x, double y) a = all[Math.Max(0, i - 1)], b = all[i], c = all[i + 1], d = all[Math.Min(all.Count - 1, i + 2)];
        var n = Math.Max(1, (int)(Far(b, c) / 4));
        for (var k = 1; k <= n; k++) {
          double t = (double)k / n, t2 = t * t, t3 = t2 * t;
          double At(double q, double r, double s, double u) => 0.5 * (2 * r + (s - q) * t + (2 * q - 5 * r + 4 * s - u) * t2 + (3 * r - q - 3 * s + u) * t3);
          list.Add((At(a.x, b.x, c.x, d.x), At(a.y, b.y, c.y, d.y)));
        }
      }
      return list;
    }
    /// In lines, like on a Mac: up and left are positive. Windows counts notches of the wheel, usually three lines each.
    public static void Scroll(Spot p, string bundle, int dx, int dy) => Smoothly(() => {
      var from = Reach(p, bundle);
      var lines = Win.SystemParametersInfo(0x68, 0, out var l, 0) && l > 0 && l < 30 ? l : 3;
      int Notches(int n) => n == 0 ? 0 : Math.Sign(n) * Math.Max(1, (int)Math.Round((double)Math.Abs(n) / lines));
      int x = Notches(dx), y = Notches(dy);
      while (x != 0 || y != 0) {
        Going(from);
        if (y != 0) { Send(Mouse(0, 0, p), Mouse(0x800, Math.Sign(y) * 120)); y -= Math.Sign(y); }
        if (x != 0) { Send(Mouse(0, 0, p), Mouse(0x1000, -Math.Sign(x) * 120)); x -= Math.Sign(x); }
        Rest(0.018);
      }
      return 0;
    });
    /// Your keys and this text would get mixed up, so it lets you finish a word. `left`: so long it waits for you in one text altogether, or it would never end.
    static void LetFinish(double since, ref double left) {
      var from = Clock.Now;
      while (true) {
        lock (gate) if (stopped || touched <= since || Clock.Now - touched > 0.4 || Clock.Now - from > left) break;
        Rest(0.04);
      }
      left -= Clock.Now - from;
    }
    public static void Type(string text, string bundle) => Smoothly(() => {
      // Long texts go in bigger pieces, so nobody waits minutes for them.
      var from = Begin(false); var wait = 3.0; int at = 0, chunk = Math.Max(Chunk, (int)Math.Ceiling(text.Length * (Gap + 0.003) / 12));
      while (at < text.Length) {
        try {
          LetFinish(from, ref wait); Check(bundle, null, from);
          if (Clock.Now - from > 30) throw new Failure("Typing took too long.");
        } catch (Failure e) when (e.Message != "STOPPED" && at > 0) { throw new Failure($"{e.Message} The first {at} of {text.Length} characters are already typed."); }
        var c = text[at];
        if (c == '\r') { at++; if (at < text.Length && text[at] == '\n') continue; Press(0x0D); continue; }
        if (c == '\n' || c == '\t') { at++; Press(c == '\t' ? (ushort)9 : (ushort)0x0D); continue; }
        var n = 0;
        while (n < chunk && at + n < text.Length && "\r\n\t".IndexOf(text[at + n]) < 0) n++;
        // Both halves of an emoji belong together.
        if (char.IsHighSurrogate(text[at + n - 1]) && at + n < text.Length) n++;
        Send(text.Substring(at, n).SelectMany(x => new[] { Letter(x, true), Letter(x, false) }).ToArray());
        at += n;
        Rest(Gap);
      }
      return 0;
    });
    /// `seconds`: how long to keep it down, for games.
    public static void Key(string name, string bundle, double seconds) => Smoothly(() => {
      var from = Begin(false);
      Check(bundle, null, from);
      var (hold, key) = Keys(name);
      if (key == 0) throw new Failure("No key was given.");
      if (seconds <= 0) { Press(key, hold); return 0; }
      Holding(hold, () => {
        Send(Key(key, true));
        try { while (Clock.Now - from < Math.Min(5, seconds)) { Rest(0.05); Check(bundle, null, from); Send(Key(key, true)); } } finally { Send(Key(key, false)); }
      });
      return 0;
    });
  }
}
