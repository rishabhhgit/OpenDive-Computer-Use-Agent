using System;
using System.Runtime.InteropServices;
using System.Text;

namespace OpenDive {
  /// What goes wrong in a way the user or the agent can understand.
  sealed class Failure : Exception { public Failure(string text) : base(text) { } }

  [StructLayout(LayoutKind.Sequential)] struct Spot { public int X, Y; public Spot(double x, double y) { X = (int)Math.Round(x); Y = (int)Math.Round(y); } }
  [StructLayout(LayoutKind.Sequential)] struct Box {
    public int Left, Top, Right, Bottom;
    public Box(int l, int t, int r, int b) { Left = l; Top = t; Right = r; Bottom = b; }
    public int Width => Right - Left;
    public int Height => Bottom - Top;
    public bool Has(Spot p) => p.X >= Left && p.X < Right && p.Y >= Top && p.Y < Bottom;
  }

  /// The parts of Windows that .NET does not offer itself.
  static class Win {
    // MARK: Mouse and keyboard
    [StructLayout(LayoutKind.Sequential)] public struct Mouse { public int X, Y; public int Data; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] public struct Key { public ushort Code, Scan; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] public struct Either { [FieldOffset(0)] public Mouse Mouse; [FieldOffset(0)] public Key Key; }
    [StructLayout(LayoutKind.Sequential)] public struct Input { public uint Type; public Either With; }
    [DllImport("user32", SetLastError = true)] public static extern uint SendInput(uint count, Input[] what, int size);
    [DllImport("user32")] public static extern bool GetCursorPos(out Spot p);
    [DllImport("user32")] public static extern short GetAsyncKeyState(int key);
    public delegate IntPtr Hook(int code, IntPtr what, IntPtr about);
    [StructLayout(LayoutKind.Sequential)] public struct MouseEvent { public Spot At; public uint Data, Flags, Time; public IntPtr Extra; }
    [DllImport("user32", SetLastError = true)] public static extern IntPtr SetWindowsHookEx(int which, Hook f, IntPtr module, uint thread);
    [DllImport("user32")] public static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32")] public static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr what, IntPtr about);
    [DllImport("user32")] public static extern bool PostMessage(IntPtr w, uint what, IntPtr a, IntPtr b);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string name);
    [StructLayout(LayoutKind.Sequential)] struct Latest { public int Size, Time; }
    [DllImport("user32")] static extern bool GetLastInputInfo(ref Latest l);
    /// When the last input of all came, on the clock of Environment.TickCount.
    public static int LastInput() { var l = new Latest { Size = 8 }; GetLastInputInfo(ref l); return l.Time; }
    [DllImport("user32")] public static extern int GetSystemMetrics(int which);
    [DllImport("user32")] public static extern uint MapVirtualKey(uint code, uint how);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern short VkKeyScanEx(char c, IntPtr layout);
    [DllImport("user32")] public static extern IntPtr GetKeyboardLayout(uint thread);
    [DllImport("user32")] public static extern bool SystemParametersInfo(uint what, uint a, out uint value, uint change);
    [DllImport("winmm")] public static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm")] public static extern uint timeEndPeriod(uint ms);

    // MARK: What you do yourself
    [StructLayout(LayoutKind.Sequential)] public struct RawDevice { public ushort Page, Usage; public uint Flags; public IntPtr Window; }
    [DllImport("user32", SetLastError = true)] public static extern bool RegisterRawInputDevices(RawDevice[] list, uint count, uint size);
    [DllImport("user32")] public static extern uint GetRawInputData(IntPtr input, uint what, byte[] data, ref uint size, uint header);

    // MARK: Windows
    public delegate bool Each(IntPtr window, IntPtr _);
    [DllImport("user32")] public static extern bool EnumWindows(Each f, IntPtr _);
    [DllImport("user32")] public static extern bool EnumChildWindows(IntPtr parent, Each f, IntPtr _);
    [DllImport("user32")] public static extern IntPtr WindowFromPoint(Spot p);
    [DllImport("user32")] public static extern IntPtr GetAncestor(IntPtr window, uint which);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32")] public static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32")] public static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr window);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr window, out Box box);
    [DllImport("user32")] public static extern uint GetWindowThreadProcessId(IntPtr window, out int pid);
    [DllImport("user32")] public static extern int GetWindowLong(IntPtr window, int which);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32")] public static extern bool GetWindowDisplayAffinity(IntPtr window, out uint how);
    [DllImport("dwmapi")] public static extern int DwmGetWindowAttribute(IntPtr window, int which, out int value, int size);
    [DllImport("dwmapi")] public static extern int DwmGetWindowAttribute(IntPtr window, int which, out Box value, int size);
    [DllImport("user32", SetLastError = true)] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32")] public static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern bool GetUserObjectInformation(IntPtr o, int which, StringBuilder value, int size, out int needed);

    // MARK: Pictures
    [StructLayout(LayoutKind.Sequential)] public struct Cursor { public int Size, Flags; public IntPtr Handle; public Spot At; }
    [StructLayout(LayoutKind.Sequential)] public struct Icon { public bool IsIcon; public int X, Y; public IntPtr Mask, Color; }
    [StructLayout(LayoutKind.Sequential)] public struct BitmapInfo { public int Size, Width, Height; public short Planes, Bits; public int Compression, ImageSize, PerX, PerY, Used, Important; public int Colors; }
    [DllImport("user32")] public static extern bool GetCursorInfo(ref Cursor c);
    [DllImport("user32")] public static extern bool GetIconInfo(IntPtr icon, out Icon info);
    [DllImport("user32")] public static extern bool DrawIconEx(IntPtr dc, int x, int y, IntPtr icon, int w, int h, uint step, IntPtr brush, uint how);
    [DllImport("user32")] public static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32")] public static extern int ReleaseDC(IntPtr window, IntPtr dc);
    [DllImport("gdi32", SetLastError = true)] public static extern bool BitBlt(IntPtr to, int x, int y, int w, int h, IntPtr from, int fx, int fy, uint how);
    [DllImport("gdi32", SetLastError = true)] public static extern bool StretchBlt(IntPtr to, int x, int y, int w, int h, IntPtr from, int fx, int fy, int fw, int fh, uint how);
    [DllImport("gdi32")] public static extern int SetStretchBltMode(IntPtr dc, int mode);
    [DllImport("gdi32")] public static extern bool SetBrushOrgEx(IntPtr dc, int x, int y, IntPtr old);
    [DllImport("gdi32")] public static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32")] public static extern IntPtr CreateDIBSection(IntPtr dc, ref BitmapInfo info, uint how, out IntPtr bits, IntPtr section, uint offset);
    [DllImport("gdi32")] public static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32")] public static extern bool DeleteObject(IntPtr o);
    [DllImport("gdi32")] public static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32")] public static extern bool GdiFlush();
    [DllImport("gdi32")] public static extern int GetDeviceCaps(IntPtr dc, int which);

    // MARK: Programs
    [DllImport("kernel32", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref int size);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern int GetPackageFamilyName(IntPtr process, ref int size, StringBuilder name);
    [DllImport("advapi32", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr token, int what, IntPtr info, int size, out int needed);
    [DllImport("advapi32")] public static extern IntPtr GetSidSubAuthority(IntPtr sid, int n);
    [DllImport("advapi32")] public static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
    [DllImport("shlwapi", CharSet = CharSet.Unicode)] public static extern int AssocQueryString(uint flags, int what, string about, string extra, StringBuilder value, ref int size);

    public static string Text(IntPtr w) { var s = new StringBuilder(400); GetWindowText(w, s, s.Capacity); return s.ToString(); }
    public static string Class(IntPtr w) { var s = new StringBuilder(200); GetClassName(w, s, s.Capacity); return s.ToString(); }
    public static int Pid(IntPtr w) { GetWindowThreadProcessId(w, out var pid); return pid; }
    public static Box Screen => new Box(0, 0, GetSystemMetrics(0), GetSystemMetrics(1));
    /// How many real pixels one point has on the main screen.
    public static readonly double Scale = Measure();
    static double Measure() { var dc = GetDC(IntPtr.Zero); try { var dpi = GetDeviceCaps(dc, 88); return dpi > 0 ? dpi / 96.0 : 1; } finally { ReleaseDC(IntPtr.Zero, dc); } }
    /// While Windows asks for a password or the screen is locked, there is another desktop that belongs to nobody but Windows.
    public static bool Reachable() {
      var d = OpenInputDesktop(0, false, 1);
      if (d == IntPtr.Zero) return false;
      try { var s = new StringBuilder(100); return !GetUserObjectInformation(d, 2, s, 200, out _) || s.ToString().Equals("Default", StringComparison.OrdinalIgnoreCase); } finally { CloseDesktop(d); }
    }
  }

  /// Seconds since the program was started.
  static class Clock { static readonly System.Diagnostics.Stopwatch s = System.Diagnostics.Stopwatch.StartNew(); public static double Now => s.Elapsed.TotalSeconds; }
}
