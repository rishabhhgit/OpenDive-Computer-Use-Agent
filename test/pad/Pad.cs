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
    // F9: like an app that is busy and reacts late.
    var late = new System.Windows.Forms.Timer { Interval = 700 }; late.Tick += (s, e) => { late.Stop(); sheet.BackColor = sheet.BackColor == Color.White ? Color.Gold : Color.White; };
    f.KeyDown += (s, e) => { if (e.KeyCode == Keys.F9) late.Start(); };
    // F7: a film runs in a corner, or ends.
    var film = new Panel { Location = new Point(480, 200), Size = new Size(190, 120), Visible = false }; var dice = new Random(7); f.Controls.Add(film); film.BringToFront();
    var next = new System.Windows.Forms.Timer { Interval = 40 }; next.Tick += (s, e) => { using (var g = film.CreateGraphics()) for (var i = 0; i < 24; i++) using (var b = new SolidBrush(Color.FromArgb(dice.Next(256), dice.Next(256), dice.Next(256)))) g.FillRectangle(b, dice.Next(170), dice.Next(100), 50, 40); };
    f.KeyDown += (s, e) => { if (e.KeyCode == Keys.F7) { film.Visible = next.Enabled = !next.Enabled; } };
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
