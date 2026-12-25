using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace OpenDive {
  /// The app that a click or typing would reach.
  sealed class Target {
    public string App = "Unknown", Bundle = "", Title = ""; public int Pid; public IntPtr Window;
    public Dictionary<string, object> Json() => new Dictionary<string, object> { ["app"] = App, ["bundle"] = Bundle, ["title"] = Title };
  }
  /// One window on the screen.
  struct Pane { public IntPtr Window; public int Pid, Style; public Box Box; public string Class;
    public bool Layered => (Style & 0x80000) != 0;
    /// Clicks go through it.
    public bool Air => (Style & 0x80020) == 0x80020;
  }

  static class Where {
    /// OpenDive's own program. Its windows are looked through.
    static string owner = "";
    static readonly int mine = Process.GetCurrentProcess().Id;
    public static void Belongs(int pid) => owner = Path(pid);

    // MARK: Programs
    static T With<T>(int pid, T no, Func<IntPtr, T> f) {
      var h = Win.OpenProcess(0x1000, false, pid);
      if (h == IntPtr.Zero) return no;
      try { return f(h); } finally { Win.CloseHandle(h); }
    }
    public static string Path(int pid) => With(pid, "", h => { var s = new StringBuilder(1024); var n = s.Capacity; return Win.QueryFullProcessImageName(h, 0, s, ref n) ? s.ToString() : ""; });
    static bool packages = true;
    /// Apps from the Store belong to a package, and its name stays the same over all versions.
    static string Family(int pid) {
      if (!packages) return "";
      try { return With(pid, "", h => { var s = new StringBuilder(260); var n = s.Capacity; return Win.GetPackageFamilyName(h, ref n, s) == 0 ? s.ToString() : ""; }); } catch (EntryPointNotFoundException) { packages = false; return ""; }
    }
    public static string Short(string path) => System.IO.Path.GetFileNameWithoutExtension(path).ToLowerInvariant();
    public static string Bundle(int pid) { var f = Family(pid); return f.Length > 0 ? f.ToLowerInvariant() : Short(Path(pid)); }
    static readonly ConcurrentDictionary<string, string> names = new ConcurrentDictionary<string, string>();
    /// What people call it.
    static string Name(string path) => path.Length == 0 ? "Unknown" : names.GetOrAdd(path, p => {
      try { var t = FileVersionInfo.GetVersionInfo(p).FileDescription?.Trim(); if (!string.IsNullOrEmpty(t) && t.Length < 60) return t; } catch (IOException) { }
      return System.IO.Path.GetFileNameWithoutExtension(p);
    });
    /// How much Windows lets a program do. An app that runs as administrator takes no clicks and no keys from one that does not.
    static int Rank(IntPtr process) {
      if (!Win.OpenProcessToken(process, 8, out var token)) return int.MaxValue;
      var info = IntPtr.Zero;
      try {
        Win.GetTokenInformation(token, 25, IntPtr.Zero, 0, out var size);
        if (size <= 0) return 0;
        info = Marshal.AllocHGlobal(size);
        if (!Win.GetTokenInformation(token, 25, info, size, out _)) return 0;
        var sid = Marshal.ReadIntPtr(info);
        return Marshal.ReadInt32(Win.GetSidSubAuthority(sid, Marshal.ReadByte(Win.GetSidSubAuthorityCount(sid)) - 1));
      } finally { if (info != IntPtr.Zero) Marshal.FreeHGlobal(info); Win.CloseHandle(token); }
    }
    static readonly int rank = With(mine, 0, Rank);
    public static bool Above(int pid) => pid > 0 && With(pid, 0, Rank) > rank;

    // MARK: Windows
    public static bool Own(IntPtr w) { if (w == IntPtr.Zero) return false; var pid = Win.Pid(w); return pid == mine || owner.Length > 0 && Path(pid).Equals(owner, StringComparison.OrdinalIgnoreCase); }
    /// Everything that is on the screen, from front to back.
    public static List<Pane> All() {
      var list = new List<Pane>();
      Win.EnumWindows((w, _) => {
        if (!Win.IsWindowVisible(w) || Win.IsIconic(w)) return true;
        // Windows keeps some windows that nobody can see, such as those of apps from the Store that are asleep.
        try { if (Win.DwmGetWindowAttribute(w, 14, out int hidden, 4) == 0 && hidden != 0) return true; } catch (DllNotFoundException) { }
        if (Win.GetWindowRect(w, out var b) && b.Width > 0 && b.Height > 0) list.Add(new Pane { Window = w, Pid = Win.Pid(w), Style = Win.GetWindowLong(w, -20), Box = b, Class = Win.Class(w) });
        return true;
      }, IntPtr.Zero);
      return list;
    }
    /// Without the invisible border that Windows puts around it.
    public static Box Seen(Pane p) { try { if (Win.DwmGetWindowAttribute(p.Window, 9, out Box b, Marshal.SizeOf(typeof(Box))) == 0 && b.Width > 0) return b; } catch (DllNotFoundException) { } return p.Box; }
    const int Tool = 0x80, Passive = 0x8000000;
    static bool Shell(string c) => c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd";
    /// A window you would work in, not a tooltip, the desktop or the taskbar.
    public static bool Real(Pane p) => (p.Style & (Tool | Passive)) == 0 && !p.Air && !Shell(p.Class) && !Own(p.Window);

    /// What is at a point, or what gets the keys when there is no point.
    public static Target At(Spot? p) {
      if (p is Spot at) {
        var w = Win.GetAncestor(Win.WindowFromPoint(at), 2);
        if (w == IntPtr.Zero || Own(w)) { w = IntPtr.Zero; foreach (var x in All()) if (x.Box.Has(at) && !x.Air && !Own(x.Window)) { w = x.Window; break; } }
        return w == IntPtr.Zero ? new Target { App = "Desktop", Bundle = "explorer" } : Who(w);
      }
      var f = Win.GetForegroundWindow();
      if (f != IntPtr.Zero && !Own(f)) return Who(Win.GetAncestor(f, 2));
      foreach (var x in All()) if (Real(x)) return Who(x.Window);
      return new Target { App = "Desktop", Bundle = "explorer" };
    }
    /// Without signs that cannot be seen. Edge has one in its own name.
    static string Clean(string s) => Regex.Replace(Regex.Replace(s, @"[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]", ""), @"\s+", " ").Trim();
    public static Target Who(IntPtr w) {
      var pid = Win.Pid(w); var path = Path(pid);
      if (Short(path) == "applicationframehost") {
        // Apps from the Store live in a frame that belongs to Windows.
        var inner = 0;
        Win.EnumChildWindows(w, (c, _) => { var i = Win.Pid(c); if (i == pid || Win.Class(c) != "Windows.UI.Core.CoreWindow") return true; inner = i; return false; }, IntPtr.Zero);
        if (inner != 0) { pid = inner; path = Path(pid); }
      }
      var t = new Target { Pid = pid, Window = w, Bundle = Bundle(pid), Title = Clean(Win.Text(w)) };
      t.App = Apps.Called(t.Bundle) ?? Name(path);
      if (t.Bundle == "explorer") {
        var c = Win.Class(w);
        t.App = c == "Progman" || c == "WorkerW" ? "Desktop" : c.StartsWith("Shell_") || c.Contains("Overflow") ? "Taskbar" : "File Explorer";
        if (t.App != "File Explorer") t.Title = "";
      }
      if (t.Bundle.Contains("immersivecontrolpanel") || t.Bundle == "systemsettings") t.Title = Reader.Page(w, t.Title);
      return t;
    }

    // MARK: Bringing a window to the front
    /// Windows lets only that program choose the front window that had the last input, so it gets an empty one.
    public static void Entitle() { Hands.Send(new Win.Input { Type = 0, With = { Mouse = { Extra = (IntPtr)Hands.Ours } } }); try { Win.AllowSetForegroundWindow(-1); } catch (EntryPointNotFoundException) { } }
    public static bool Raise(IntPtr w) {
      if (!Win.IsWindow(w)) return false;
      if (Win.IsIconic(w)) Win.ShowWindow(w, 9);
      if (Win.GetForegroundWindow() == w) return true;
      Entitle();
      Win.SetForegroundWindow(w);
      for (var i = 0; i < 20; i++) { if (Win.GetAncestor(Win.GetForegroundWindow(), 2) == w) return true; System.Threading.Thread.Sleep(10); }
      return false;
    }
  }
}
