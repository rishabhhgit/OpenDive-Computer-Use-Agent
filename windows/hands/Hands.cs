using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

namespace OpenDive {
  /// Uses the mouse and keyboard, in one app at a time. Everything is checked again right before it happens, because the screen can change meanwhile.
  static class Hands {
    /// Marks what comes from here, to tell it from what you do.
    public const int Ours = 0x4F444956;
    const string Busy = "The user is using the mouse or keyboard, so this step was not finished.";

    // MARK: Whether it may go on
    static readonly object gate = new object();
    static bool stopped = true;
    /// Moments. `free`: when you had last let go of everything, and `looked`: when the agent last saw the screen.
    static double halted, moved, touched, free, looked;
    /// You are writing to OpenDive, so keys go there and not to the app in front.
    public static volatile bool Writing;
    public static void Halt() { lock (gate) { stopped = true; halted = Clock.Now; } }
    public static void Resume() { lock (gate) stopped = false; }
    public static void Looked() { lock (gate) looked = Clock.Now; }
    /// You used the mouse, or clicked or pressed a key, which can send the rest of a text somewhere else.
    public static void You(bool touch) { lock (gate) { moved = Clock.Now; if (touch) touched = moved; } }
    /// How long you have not used anything, and whether you did since the agent last looked.
    public static (double ago, bool used) Free() { lock (gate) { free = Clock.Now; return (moved == 0 ? 1e6 : free - moved, looked > 0 && moved > looked); } }

    /// What has happened since a step began. `at`: a step of the mouse, which you also interrupt by moving it.
    static void Going(double since) { lock (gate) { if (stopped || halted > since) throw new Failure("STOPPED"); if (touched > since || moved > since) throw new Failure(Busy); } }
    static double Begin(bool mouse) {
      lock (gate) {
        if (stopped) throw new Failure("STOPPED");
        // Since the engine asked, the screen had to settle, and you may have gone somewhere else. Merely moving the mouse does not matter for typing.
        if ((mouse ? moved : touched) > free) throw new Failure("The user is using the mouse or keyboard, so nothing was done. Look again.");
        return Clock.Now;
      }
    }
    static void Check(string bundle, Spot? p, double since) {
      lock (gate) { if (stopped || halted > since) throw new Failure("STOPPED"); if (touched > since || (p != null ? moved > since : Writing)) throw new Failure(Busy); }
      if (!Win.Reachable()) throw new Failure("NO_SCREEN");
      var now = Where.At(p);
      if (now.Bundle != bundle) throw new Failure($"{now.App} is now in the way, so nothing was done. Look again.");
      if (Where.Above(now.Pid)) throw new Failure($"{now.App} runs as administrator, so Windows does not let OpenDive use it. The user has to do this step.");
      // OpenDive's own window was used last. The keys have to go to the app.
      if (p == null && Where.Own(Win.GetForegroundWindow()) && !Where.Raise(now.Window)) throw new Failure($"{now.App} did not come to the front, so nothing was typed. Click into it first.");
    }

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
    /// From when until when events of ours have been coming without a real pause, on the clock of Environment.TickCount.
    public static volatile int Began, Sent;
    /// When the agent has pressed Esc itself.
    public static volatile int Escaped = Environment.TickCount - 10000;
    public static void Send(params Win.Input[] list) { var now = Environment.TickCount; if (now - Sent > 60) Began = now; Sent = now; Deliver(list); Sent = Environment.TickCount; }
    static Win.Input Mouse(uint flags, int data = 0, Spot? to = null) {
      var i = new Win.Input { Type = 0 };
      i.With.Mouse = new Win.Mouse { Flags = flags, Data = data, Extra = (IntPtr)Ours };
      if (to is Spot p) { var s = Win.Screen; i.With.Mouse.X = (int)((p.X + 0.5) * 65536 / s.Width); i.With.Mouse.Y = (int)((p.Y + 0.5) * 65536 / s.Height); i.With.Mouse.Flags |= 0x8001; }
      return i;
    }
    static Spot put; static int putAt = Environment.TickCount - 10000;
    static void Move(Spot p) {
      // It is not where it was put a moment ago, so somebody else is moving it. Usually a copy of that has come already.
      if (Environment.TickCount - putAt < 60 && !OpenDive.You.Copying && Win.GetCursorPos(out var q)) { var way = Math.Abs(q.X - put.X) + Math.Abs(q.Y - put.Y); if (way > 12 * Win.Scale) OpenDive.You.Used(way, false); }
      Send(Mouse(0, 0, p)); put = p; putAt = Environment.TickCount;
    }
    /// Somebody who has swapped the buttons means the button that clicks, not the one on the left.
    static void Button(bool right, bool down) { var swap = Win.GetSystemMetrics(23) != 0; Send(Mouse(right != swap ? (down ? 8u : 16u) : (down ? 2u : 4u))); }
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
    static void Press(ushort key, List<ushort> hold = null) { if (key == 0x1B) Escaped = Environment.TickCount; Push(key, hold); }
    static void Push(ushort key, List<ushort> hold) => Holding(hold ?? new List<ushort>(), () => { Send(Key(key, true)); Rest(0.012); Send(Key(key, false)); Rest(0.012); });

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
        for (var i = 0; i < Math.Max(1, Math.Min(3, count)); i++) { if (i > 0) Going(from); Button(right, true); Rest(0.012); Button(right, false); Rest(0.02); }
      });
      return 0;
    });
    public static void Drag(Spot a, Spot b, string bundle) => Smoothly(() => {
      var from = Reach(a, bundle);
      Button(false, true); Rest(0.06);
      // Letting go at the destination would finish what you just stopped, so it goes back to where it was.
      try { GlideTo(b, from, Math.Max(0.25, Glide), a); Rest(0.05); Going(from); } catch { Move(a); Rest(0.03); Button(false, false); throw; }
      Button(false, false);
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
      Button(false, true); Rest(0.02);
      // The pen is lifted wherever it is when you stop it. Going back would only draw another line.
      try {
        double done = 0, next = 1;
        for (var i = 1; i < curve.Count; i++) {
          done += Far(curve[i - 1], curve[i]);
          while (next <= steps && done >= length * next / steps) { Going(from); Move(new Spot(curve[i].x, curve[i].y)); Rest(Beat); next++; }
        }
        Move(path[path.Count - 1]); Rest(0.02);
      } finally { Button(false, false); }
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
        if (y != 0) { Send(Mouse(0x800, Math.Sign(y) * 120)); y -= Math.Sign(y); }
        if (x != 0) { Send(Mouse(0x1000, -Math.Sign(x) * 120)); x -= Math.Sign(x); }
        Rest(0.018);
      }
      return 0;
    });
    /// Moving the mouse does not change where text goes, so typing only waits for it.
    static void LetMove(double since) {
      for (var from = Clock.Now; ;) {
        lock (gate) if (stopped || touched > since || moved <= since || Clock.Now - moved > 0.9) return;
        if (Clock.Now - from > 10) throw new Failure(Busy);
        Rest(0.05);
      }
    }
    public static void Type(string text, string bundle) => Smoothly(() => {
      // Long texts go in bigger pieces, so nobody waits minutes for them.
      var from = Begin(false); int at = 0, chunk = Math.Max(Chunk, (int)Math.Ceiling(text.Length * (Gap + 0.003) / 12));
      while (at < text.Length) {
        try {
          LetMove(from); Check(bundle, null, from);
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
