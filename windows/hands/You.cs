using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace OpenDive {
  /// Notices when you use the mouse or keyboard yourself, because you come first. Which keys you press is not looked at, except for Esc, which stops the agent.
  /// Windows only sends a copy here, so your mouse stays as quick as it is.
  sealed class You : NativeWindow {
    /// From how much movement on it counts: a nudge of the desk is not you taking over.
    const double Nudge = 12;
    static readonly AutoResetEvent news = new AutoResetEvent(false);
    static readonly object gate = new object();
    static double far; static bool touched, moving;
    /// Around the logo every movement is told, so that its eyes can follow. Elsewhere a few a second are enough.
    static Box near;
    public static void Around(Box b) { lock (gate) near = b; }

    public static void Watch() {
      var t = new Thread(() => { new You().Begin(); Application.Run(); }) { IsBackground = true, Name = "you" };
      t.SetApartmentState(ApartmentState.STA); t.Start();
      new Thread(Tell) { IsBackground = true, Name = "news" }.Start();
      new Thread(Look) { IsBackground = true, Name = "look" }.Start();
    }
    void Begin() {
      // A window that only gets messages and is never shown.
      CreateHandle(new CreateParams { Parent = (IntPtr)(-3) }); window = Handle;
      RawInput(1, 2); RawInput(1, 6);
      // A finger on a touch screen.
      RawInput(0x0D, 4);
    }
    void RawInput(ushort page, ushort usage) {
      if (!Win.RegisterRawInputDevices(new[] { new Win.RawDevice { Page = page, Usage = usage, Flags = 0x100, Window = Handle } }, 1, (uint)Marshal.SizeOf(typeof(Win.RawDevice)))) Program.Log($"Windows does not tell about your input: {page} {usage}, error {Marshal.GetLastWin32Error()}");
    }

    readonly byte[] data = new byte[4096];
    static readonly int head = 8 + 2 * IntPtr.Size;
    static double moved, movedAt; int lastX, lastY;
    /// When a copy came for the last time, on the clock of Environment.TickCount, and how many have come.
    static volatile int copied, copies; public static int Copies => copies;
    protected override void WndProc(ref Message m) {
      if (m.Msg == 0xFF) {
        var size = (uint)data.Length;
        var got = Win.GetRawInputData(m.LParam, 0x10000003, data, ref size, (uint)head);
        if (got != uint.MaxValue && got >= head) Read();
      }
      if (m.Msg == 0x8000) {
        if (m.WParam != IntPtr.Zero && hook == IntPtr.Zero) { hook = Win.SetWindowsHookEx(14, heard, Win.GetModuleHandle(null), 0); if (hook == IntPtr.Zero) Program.Log($"Windows does not tell who moves the mouse, error {Marshal.GetLastWin32Error()}"); }
        else if (m.WParam == IntPtr.Zero && hook != IntPtr.Zero) { Win.UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }
      }
      base.WndProc(ref m);
    }
    void Read() {
      copied = Environment.TickCount; copies++;
      var kind = BitConverter.ToInt32(data, 0);
      var mark = kind == 0 ? BitConverter.ToInt32(data, head + 20) : kind == 1 ? BitConverter.ToInt32(data, head + 12) : 0;
      // What OpenDive does itself is marked.
      if (mark == Hands.Ours) return;
      if (kind == 1) {
        int up = BitConverter.ToUInt16(data, head + 2) & 1, key = BitConverter.ToUInt16(data, head + 6);
        // Shift, Ctrl, Alt and the Windows key do nothing by themselves.
        if (up != 0 || key == 255 || key >= 0x10 && key <= 0x12 || key == 0x5B || key == 0x5C || key >= 0xA0 && key <= 0xA5) return;
        Used(100, true);
        if (key == 0x1B) Escape();
        return;
      }
      if (kind == 2) { Used(100, true); return; }
      int flags = BitConverter.ToUInt16(data, head), buttons = BitConverter.ToUInt16(data, head + 4), x = BitConverter.ToInt32(data, head + 12), y = BitConverter.ToInt32(data, head + 16);
      if (buttons != 0) {
        var down = (buttons & 0x155) != 0;
        Used(100, down && !Inside());
        return;
      }
      // Remote desktops and tablets tell where the pointer is, and not how far it went.
      if ((flags & 1) != 0) { int dx = (x - lastX) * Win.Screen.Width / 65536, dy = (y - lastY) * Win.Screen.Height / 65536; lastX = x; lastY = y; x = dx; y = dy; }
      if (x != 0 || y != 0) Used(Math.Abs(x) + Math.Abs(y), false);
    }
    /// A click on OpenDive itself changes nothing in the app in front.
    static bool Inside() => Win.GetCursorPos(out var p) && Where.Own(Win.GetAncestor(Win.WindowFromPoint(p), 2));
    static void Escape() => Program.Tell(new Dictionary<string, object> { ["event"] = "esc", ["inside"] = Where.Own(Win.GetForegroundWindow()) });
    static void Used(double n, bool touch) => Used(n, touch, ref moved, ref movedAt);
    /// Slow movement adds up, for each way of noticing it by itself.
    static void Used(double n, bool touch, ref double moved, ref double movedAt) {
      var now = Clock.Now; bool you;
      lock (gate) {
        moved = now - movedAt > 0.5 ? n : moved + n; movedAt = now; you = touch || moved > Nudge * Win.Scale;
        moving = true; if (you) far = 1; if (touch) touched = true;
      }
      if (you) Hands.You(touch);
      news.Set();
    }
    static IntPtr window, hook; static double jogged, joggedAt; static readonly Win.Hook heard = Heard;
    /// While the agent uses the mouse, every event of the mouse comes through here with its mark, so that yours are noticed in the middle of its movement too. At any other time this would only make your mouse slower.
    public static void Working(bool on) => Win.PostMessage(window, 0x8000, (IntPtr)(on ? 1 : 0), IntPtr.Zero);
    static IntPtr Heard(int code, IntPtr what, IntPtr about) {
      if (code >= 0) {
        var e = Marshal.PtrToStructure<Win.MouseEvent>(about); var kind = (int)what;
        if ((int)e.Extra.ToInt64() != Hands.Ours) {
          if (kind == 0x200) { if (Win.GetCursorPos(out var p)) Used(Math.Abs(e.At.X - p.X) + Math.Abs(e.At.Y - p.Y), false, ref jogged, ref joggedAt); }
          else Used(100, (kind == 0x201 || kind == 0x204 || kind == 0x207 || kind == 0x20B) && !Inside(), ref jogged, ref joggedAt);
        }
      }
      return Win.CallNextHookEx(hook, code, what, about);
    }
    /// Not every PC delivers those copies, and stopping when you take over must not depend on them. So this also looks when the last input of all came.
    /// If that was clearly after the last event from here, and no copy of it has come, it was you. While the agent itself is typing, only Esc is noticed this way.
    static void Look() {
      int last = Win.LastInput(), before = last, escaped = 0; Win.GetCursorPos(out var was); Win.GetAsyncKeyState(0x1B);
      while (true) {
        Thread.Sleep(40);
        int now = Environment.TickCount, at = Win.LastInput(), one = before; before = at;
        // Each of them gets 40 ms, in which its copy usually comes.
        if (escaped != 0) { if (copied - escaped < -60) { Used(100, true); Escape(); } escaped = 0; }
        if ((Win.GetAsyncKeyState(0x1B) & 1) != 0 && now - Hands.Escaped > 300) escaped = now;
        if (one == last) continue;
        last = one; Win.GetCursorPos(out var p); var way = Math.Abs(p.X - was.X) + Math.Abs(p.Y - was.Y); was = p;
        if (one - Hands.Sent < 60 || Math.Abs(one - copied) < 100) continue;
        if (way > 0) Used(way, false); else Used(100, !Inside());
      }
    }
    static void Tell() {
      while (true) {
        news.WaitOne();
        Win.GetCursorPos(out var p);
        bool you, touch, close;
        lock (gate) { you = far > 0; touch = touched; close = near.Has(p); if (moving) { far = 0; touched = false; moving = false; } }
        Program.Tell(new Dictionary<string, object> { ["event"] = "you", ["used"] = you, ["touched"] = touch, ["x"] = p.X, ["y"] = p.Y });
        Thread.Sleep(close ? 14 : 120);
      }
    }
  }
}
