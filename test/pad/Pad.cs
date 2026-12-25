using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

/// A window that writes down what happens to it. With "you" it does not show anything, and moves the mouse or presses a key like somebody else would.
static class Pad {
  [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public int X, Y, Data; public uint Flags, Time; public IntPtr Extra; }
  [DllImport("user32", SetLastError = true)] static extern uint SendInput(uint n, [In] byte[] list, int size);
  [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr w);

  static readonly Stream output = Console.OpenStandardOutput();
  static void Tell(string line) { var b = Encoding.UTF8.GetBytes(line + "\n"); lock (output) { output.Write(b, 0, b.Length); output.Flush(); } }
  static string Quoted(string s) { var o = new StringBuilder("\""); foreach (var c in s) if (c < 32 || c == '"' || c == '\\' || c > 126) o.Append("\\u" + ((int)c).ToString("x4")); else o.Append(c); return o.Append('"').ToString(); }

  /// One event of the mouse (type 0) or keyboard (type 1), with nothing that says where it comes from.
  static void Send(int type, int a, int b, int flags) {
    var wide = IntPtr.Size == 8; var d = new byte[wide ? 40 : 28]; var at = wide ? 8 : 4;
    BitConverter.GetBytes(type).CopyTo(d, 0);
    if (type == 0) { BitConverter.GetBytes(a).CopyTo(d, at); BitConverter.GetBytes(b).CopyTo(d, at + 4); BitConverter.GetBytes(flags).CopyTo(d, at + 12); }
    else { BitConverter.GetBytes((ushort)a).CopyTo(d, at); BitConverter.GetBytes(flags).CopyTo(d, at + 4); }
    tried++; if (SendInput(1, d, d.Length) == 1) sent++; else error = Marshal.GetLastWin32Error();
  }
  static int tried, sent, error;

  [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32")] static extern bool GetCursorPos(out Point p);
  /// Moves the pointer the way a hand does, not in one jump.
  static void Go(int x, int y, int steps = 24) { GetCursorPos(out var from); for (var i = 1; i <= steps; i++) { Send(0, i % 2 * 2 - 1, 0, 1); SetCursorPos(from.X + (x - from.X) * i / steps, from.Y + (y - from.Y) * i / steps); Thread.Sleep(8); } }
  static void Letter(char c) { if (c == '\n') { Send(1, 0x0D, 0, 0); Send(1, 0x0D, 0, 2); return; } foreach (var up in new[] { 0, 2 }) { var wide = IntPtr.Size == 8; var d = new byte[wide ? 40 : 28]; var at = wide ? 8 : 4; BitConverter.GetBytes(1).CopyTo(d, 0); BitConverter.GetBytes((ushort)c).CopyTo(d, at + 2); BitConverter.GetBytes(4 | up).CopyTo(d, at + 4); SendInput(1, d, d.Length); } }

  [STAThread] static void Main(string[] args) {
    // A person at the mouse and keyboard: to x y (go there), at x y (go there and click), drag x y x y, write text, shortcut.
    int N(int i) => int.Parse(args[i]);
    switch (args.Length > 0 ? args[0] : "") {
      case "to": Go(N(1), N(2)); return;
      case "at": Go(N(1), N(2)); Thread.Sleep(80); Send(0, 0, 0, 2); Thread.Sleep(30); Send(0, 0, 0, 4); return;
      case "drag": Go(N(1), N(2)); Thread.Sleep(80); Send(0, 0, 0, 2); Thread.Sleep(40); Go(N(3), N(4), 60); Thread.Sleep(40); Send(0, 0, 0, 4); return;
      case "write": foreach (var c in args[1]) { Letter(c); Thread.Sleep(12); } return;
      case "shortcut": Send(1, 0x11, 0, 0); Send(1, 0x20, 0, 0); Send(1, 0x20, 0, 2); Send(1, 0x11, 0, 2); return;
      case "probe": Probe.Run(); return;
    }
    if (args.Length > 0 && args[0] == "you") {
      foreach (var a in args) {
        if (a == "move") for (var i = 0; i < 10; i++) { Send(0, 5, 3, 1); Thread.Sleep(8); }
        if (a == "nudge") Send(0, 2, 1, 1);
        if (a == "click") { Send(0, 0, 0, 2); Send(0, 0, 0, 4); }
        if (a == "key") { Send(1, 0x41, 0, 0); Send(1, 0x41, 0, 2); }
        if (a == "esc") { Send(1, 0x1B, 0, 0); Send(1, 0x1B, 0, 2); }
        if (a == "wait") Thread.Sleep(300);
      }
      GetCursorPos(out var now); Console.WriteLine($"sent {sent} of {tried}, last error {error}, pointer {now.X},{now.Y}");
      return;
    }
    var f = new Form { Text = "Pad", StartPosition = FormStartPosition.Manual, Location = new Point(100, 60), ClientSize = new Size(700, 520), KeyPreview = true };
    var text = new TextBox { Multiline = true, AcceptsReturn = true, AcceptsTab = true, Location = new Point(10, 10), Size = new Size(400, 120), Name = "Letter", AccessibleName = "Letter" };
    var secret = new TextBox { UseSystemPasswordChar = true, Location = new Point(420, 10), Size = new Size(200, 24), Text = "hunter2", AccessibleName = "" };
    var send = new Button { Text = "Send", Location = new Point(420, 50), Size = new Size(120, 40) };
    var round = new CheckBox { Text = "Round", Location = new Point(420, 100), Size = new Size(120, 24) };
    // Two buttons with the same name. Only the word next to each tells whose it is.
    foreach (var (who, top) in new[] { ("Asha", 52), ("Rahul", 86) }) f.Controls.AddRange(new Control[] { new Label { Text = who, Location = new Point(552, top + 4), Size = new Size(50, 20) }, new Button { Text = "Call", Location = new Point(606, top), Size = new Size(84, 26) } });
    var sheet = new Panel { Location = new Point(10, 150), Size = new Size(680, 360), BackColor = Color.White };
    f.Controls.AddRange(new Control[] { text, secret, send, round, sheet });
    text.TextChanged += (s, e) => Tell($"{{\"event\":\"text\",\"text\":{Quoted(text.Text)}}}");
    send.Click += (s, e) => Tell("{\"event\":\"send\"}");
    round.CheckedChanged += (s, e) => Tell($"{{\"event\":\"round\",\"on\":{(round.Checked ? "true" : "false")}}}");
    void Mouse(string what, MouseEventArgs e) { var p = sheet.PointToScreen(e.Location); Tell($"{{\"event\":\"{what}\",\"x\":{p.X},\"y\":{p.Y},\"button\":\"{e.Button}\",\"clicks\":{e.Clicks},\"delta\":{e.Delta},\"held\":\"{Control.ModifierKeys}\"}}"); }
    sheet.MouseDown += (s, e) => { sheet.Focus(); Mouse("down", e); }; sheet.MouseUp += (s, e) => Mouse("up", e); sheet.MouseMove += (s, e) => Mouse("move", e); sheet.MouseWheel += (s, e) => Mouse("wheel", e);
    f.KeyDown += (s, e) => Tell($"{{\"event\":\"key\",\"key\":\"{e.KeyData}\"}}");
    f.Shown += (s, e) => {
      SetForegroundWindow(f.Handle); text.Focus();
      string At(Control c) { var r = c.RectangleToScreen(c.ClientRectangle); return $"[{r.X + r.Width / 2},{r.Y + r.Height / 2}]"; }
      var a = sheet.RectangleToScreen(sheet.ClientRectangle);
      Tell($"{{\"event\":\"ready\",\"text\":{At(text)},\"secret\":{At(secret)},\"send\":{At(send)},\"round\":{At(round)},\"sheet\":[{a.Left},{a.Top},{a.Right},{a.Bottom}]}}");
    };
    // It ends together with the test.
    new Thread(() => { Console.In.ReadToEnd(); Environment.Exit(0); }) { IsBackground = true }.Start();
    Application.Run(f);
  }
}

/// What this Windows tells a program about the mouse: copies of the input ("raw") and a hook, each alone and both together, while the program itself moves the mouse or not. "you" is another program that moves it ten times.
static class Probe {
  const int Mark = 0x4F444956;
  [StructLayout(LayoutKind.Sequential)] struct RawDevice { public ushort Page, Usage; public uint Flags; public IntPtr Window; }
  [StructLayout(LayoutKind.Sequential)] struct MouseEvent { public Point At; public uint Data, Flags, Time; public IntPtr Extra; }
  delegate IntPtr Hook(int code, IntPtr what, IntPtr about);
  [DllImport("user32", SetLastError = true)] static extern bool RegisterRawInputDevices([In] RawDevice[] list, uint count, uint size);
  [DllImport("user32")] static extern uint GetRawInputData(IntPtr input, uint what, byte[] data, ref uint size, uint header);
  [DllImport("user32", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int which, Hook f, IntPtr module, uint thread);
  [DllImport("user32")] static extern bool UnhookWindowsHookEx(IntPtr hook);
  [DllImport("user32")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr what, IntPtr about);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
  [DllImport("user32", SetLastError = true)] static extern uint SendInput(uint n, [In] byte[] list, int size);
  [DllImport("user32")] static extern bool GetCursorPos(out Point p);
  [DllImport("user32")] static extern int GetSystemMetrics(int which);
  [DllImport("winmm")] static extern uint timeBeginPeriod(uint ms);

  sealed class Ear : NativeWindow {
    public int RawOwn, RawYou, HookOwn, HookYou; public string Error = "";
    readonly byte[] data = new byte[4096]; readonly int head = 8 + 2 * IntPtr.Size; readonly Hook heard; IntPtr hook; ApplicationContext here; Thread thread;
    public Ear() { heard = Heard; }
    public void Start(bool raw, bool hooked) {
      var ready = new ManualResetEvent(false);
      thread = new Thread(() => {
        CreateHandle(new CreateParams { Parent = (IntPtr)(-3) }); here = new ApplicationContext();
        if (raw && !RegisterRawInputDevices(new[] { new RawDevice { Page = 1, Usage = 2, Flags = 0x100, Window = Handle } }, 1, (uint)Marshal.SizeOf(typeof(RawDevice)))) Error += " raw " + Marshal.GetLastWin32Error();
        if (hooked) { hook = SetWindowsHookEx(14, heard, GetModuleHandle(null), 0); if (hook == IntPtr.Zero) Error += " hook " + Marshal.GetLastWin32Error(); }
        ready.Set(); Application.Run(here);
        if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook);
        if (raw) RegisterRawInputDevices(new[] { new RawDevice { Page = 1, Usage = 2, Flags = 1 } }, 1, (uint)Marshal.SizeOf(typeof(RawDevice)));
        DestroyHandle();
      }) { IsBackground = true };
      thread.SetApartmentState(ApartmentState.STA); thread.Start(); ready.WaitOne();
    }
    public void Stop() { here.ExitThread(); thread.Join(2000); }
    protected override void WndProc(ref Message m) {
      if (m.Msg == 0xFF) {
        var size = (uint)data.Length; var got = GetRawInputData(m.LParam, 0x10000003, data, ref size, (uint)head);
        if (got != uint.MaxValue && got >= head && BitConverter.ToInt32(data, 0) == 0) { if (BitConverter.ToInt32(data, head + 20) == Mark) RawOwn++; else RawYou++; }
      }
      base.WndProc(ref m);
    }
    IntPtr Heard(int code, IntPtr what, IntPtr about) {
      if (code >= 0) { if ((int)Marshal.PtrToStructure<MouseEvent>(about).Extra.ToInt64() == Mark) HookOwn++; else HookYou++; }
      return CallNextHookEx(hook, code, what, about);
    }
  }
  static void Put(int x, int y, int w, int h) {
    var wide = IntPtr.Size == 8; var d = new byte[wide ? 40 : 28]; var at = wide ? 8 : 4;
    BitConverter.GetBytes((int)((x + 0.5) * 65536 / w)).CopyTo(d, at); BitConverter.GetBytes((int)((y + 0.5) * 65536 / h)).CopyTo(d, at + 4); BitConverter.GetBytes(0x8001).CopyTo(d, at + 12); BitConverter.GetBytes((long)Mark).CopyTo(d, wide ? at + 24 : at + 20);
    SendInput(1, d, d.Length);
  }
  static int Off(Point a, Point b) => Math.Abs(a.X - b.X) + Math.Abs(a.Y - b.Y);
  public static void Run() {
    timeBeginPeriod(1); int w = GetSystemMetrics(0), h = GetSystemMetrics(1); var self = System.Reflection.Assembly.GetExecutingAssembly().Location;
    Console.WriteLine($"{Environment.OSVersion.VersionString}, {w} by {h}, {Environment.ProcessorCount} processors");
    foreach (var (raw, hooked) in new[] { (true, false), (false, true), (true, true) }) foreach (var busy in new[] { false, true }) foreach (var you in new[] { true, false }) {
      if (!busy && !you) continue;
      var ear = new Ear(); ear.Start(raw, hooked); Thread.Sleep(60);
      var other = you ? System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(self, "you move") { UseShellExecute = false }) : null;
      // Where the pointer is right after each own movement, and right before the next one.
      var put = new System.Collections.Generic.List<Point>(); int late = 0, latest = 0, away = 0, sum = 0, most = 0; var clock = System.Diagnostics.Stopwatch.StartNew();
      for (var i = 0; clock.ElapsedMilliseconds < 1500; i++) {
        if (busy) {
          GetCursorPos(out var p); if (put.Count > 0 && Off(p, put[put.Count - 1]) > 2) { away++; var n = Off(p, put[put.Count - 1]); sum += n; most = Math.Max(most, n); }
          var a = i * 0.05; put.Add(new Point((int)(w / 2 + Math.Cos(a) * w / 4), (int)(h / 2 + Math.Sin(a) * h / 4))); Put(put[put.Count - 1].X, put[put.Count - 1].Y, w, h);
          GetCursorPos(out p); if (Off(p, put[put.Count - 1]) > 2) { late++; for (var k = 1; k < put.Count && k < 20; k++) if (Off(p, put[put.Count - 1 - k]) <= 2) { latest = Math.Max(latest, k); break; } }
        }
        Thread.Sleep(11);
      }
      other?.WaitForExit(2000); Thread.Sleep(100); ear.Stop();
      Console.WriteLine($"{(raw ? "raw " : "")}{(hooked ? "hook " : "")}{(busy ? "while it moves the mouse itself" : "while it does nothing")}{(you ? ", you move 10 times" : ", you do nothing")}: raw own {ear.RawOwn} you {ear.RawYou}, hook own {ear.HookOwn} you {ear.HookYou}{ear.Error}{(busy ? $" | {put.Count} steps, right after {late} not there yet (up to {latest} steps late), before the next {away} away, together {sum}, most {most}" : "")}");
    }
  }
}
