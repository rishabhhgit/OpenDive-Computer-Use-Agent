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

    /// Held here for as long as the program runs. .NET closes a window that nothing holds as soon as it tidies up, and then nothing you do is noticed any more.
    static You self;

    public static void Watch() {
      var t = new Thread(() => { self = new You(); self.Begin(); Application.Run(); }) { IsBackground = true, Name = "you" };
      t.SetApartmentState(ApartmentState.STA); t.Start();
      new Thread(Tell) { IsBackground = true, Name = "news" }.Start();
    }
    void Begin() {
      // A window that only gets messages and is never shown.
      CreateHandle(new CreateParams { Parent = (IntPtr)(-3) });
      RawInput(1, 2); RawInput(1, 6);
      // A finger on a touch screen.
      RawInput(0x0D, 4);
    }
    void RawInput(ushort page, ushort usage) {
      if (!Win.RegisterRawInputDevices(new[] { new Win.RawDevice { Page = page, Usage = usage, Flags = 0x100, Window = Handle } }, 1, (uint)Marshal.SizeOf(typeof(Win.RawDevice)))) Program.Log($"Windows does not tell about your input: {page} {usage}, error {Marshal.GetLastWin32Error()}");
    }

    readonly byte[] data = new byte[4096];
    static readonly int head = 8 + 2 * IntPtr.Size;
    double moved, movedAt; int lastX, lastY;
    protected override void WndProc(ref Message m) {
      if (m.Msg == 0xFF) {
        var size = (uint)data.Length;
        var got = Win.GetRawInputData(m.LParam, 0x10000003, data, ref size, (uint)head);
        if (got != uint.MaxValue && got >= head) Read();
      }
      base.WndProc(ref m);
    }
    void Read() {
      var kind = BitConverter.ToInt32(data, 0);
      var mark = kind == 0 ? BitConverter.ToInt32(data, head + 20) : kind == 1 ? BitConverter.ToInt32(data, head + 12) : 0;
      // What OpenDive does itself is marked.
      if (mark == Hands.Ours) return;
      if (kind == 1) {
        int up = BitConverter.ToUInt16(data, head + 2) & 1, key = BitConverter.ToUInt16(data, head + 6);
        // Shift, Ctrl, Alt and the Windows key do nothing by themselves.
        if (up != 0 || key == 255 || key >= 0x10 && key <= 0x12 || key == 0x5B || key == 0x5C || key >= 0xA0 && key <= 0xA5) return;
        Used(100, true);
        if (key == 0x1B) Program.Tell(new Dictionary<string, object> { ["event"] = "esc", ["inside"] = Where.Own(Win.GetForegroundWindow()) });
        return;
      }
      if (kind == 2) { Used(100, true); return; }
      int flags = BitConverter.ToUInt16(data, head), buttons = BitConverter.ToUInt16(data, head + 4), x = BitConverter.ToInt32(data, head + 12), y = BitConverter.ToInt32(data, head + 16);
      if (buttons != 0) {
        var down = (buttons & 0x155) != 0;
        // A click on OpenDive itself changes nothing in the app in front.
        if (down && Win.GetCursorPos(out var p) && Where.Own(Win.GetAncestor(Win.WindowFromPoint(p), 2))) down = false;
        Used(100, down);
        return;
      }
      // Remote desktops and tablets tell where the pointer is, and not how far it went.
      if ((flags & 1) != 0) { int dx = (x - lastX) * Win.Screen.Width / 65536, dy = (y - lastY) * Win.Screen.Height / 65536; lastX = x; lastY = y; x = dx; y = dy; }
      if (x != 0 || y != 0) Used(Math.Abs(x) + Math.Abs(y), false);
    }
    void Used(double n, bool touch) {
      var now = Clock.Now;
      // Slow movement adds up.
      moved = now - movedAt > 0.5 ? n : moved + n; movedAt = now;
      var you = touch || moved > Nudge * Win.Scale;
      if (you) Hands.You(touch);
      lock (gate) { moving = true; if (you) far = 1; if (touch) touched = true; }
      news.Set();
    }
    static void Tell() {
      while (true) {
        news.WaitOne();
        Win.GetCursorPos(out var p);
        bool you, touch, close;
        lock (gate) { you = far > 0; touch = touched; close = near.Has(p); if (moving) { far = 0; touched = false; moving = false; } }
        Program.Tell(new Dictionary<string, object> { ["event"] = "you", ["used"] = you, ["touched"] = touch, ["x"] = p.X, ["y"] = p.Y });
        // Far away nobody needs to know at once where it is. But as soon as it comes near, the next click may be for OpenDive.
        for (var i = 0; i < (close ? 1 : 8); i++) { Thread.Sleep(14); if (!close && Win.GetCursorPos(out var q) && near.Has(q)) break; }
      }
    }
  }
}
