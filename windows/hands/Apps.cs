using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace OpenDive {
  /// The apps of this PC, as the Start menu knows them.
  static class Apps {
    sealed class App { public string Name, Id, Path, Bundle; }
    static readonly object gate = new object();
    static List<App> list = new List<App>(); static double read = -1000;

    /// The Start menu can only be asked from a thread of a certain kind.
    static T Shell<T>(T no, Func<dynamic, T> f) {
      var r = no;
      var t = new Thread(() => { try { var kind = Type.GetTypeFromProgID("Shell.Application"); if (kind != null) r = f(Activator.CreateInstance(kind)); } catch (Exception e) when (!(e is OutOfMemoryException)) { Program.Log(e); } }) { IsBackground = true };
      t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join(TimeSpan.FromSeconds(8));
      return r;
    }
    static List<App> All(bool fresh = false) {
      lock (gate) {
        if (list.Count > 0 && Clock.Now - read < (fresh ? 5 : 600)) return list;
        var found = Shell(new List<App>(), s => {
          var l = new List<App>();
          foreach (var i in s.NameSpace("shell:AppsFolder").Items()) {
            string name = i.Name, id = i.Path, path = "", args = "";
            try { path = i.ExtendedProperty("System.Link.TargetParsingPath") as string ?? ""; args = i.ExtendedProperty("System.Link.Arguments") as string ?? ""; } catch (Exception e) when (e is COMException || e is Microsoft.CSharp.RuntimeBinder.RuntimeBinderException) { }
            var b = Bundle(id, path, args);
            if (b.Length > 0 && !Regex.IsMatch(name, "uninstall|deinstall", RegexOptions.IgnoreCase)) l.Add(new App { Name = name, Id = id, Path = path, Bundle = b });
          }
          return l;
        });
        if (found.Count == 0) found = Shortcuts();
        if (found.Count > 0) list = found;
        read = Clock.Now;
        return list;
      }
    }
    /// How the windows of an app will be known once it runs.
    static string Bundle(string id, string path, string args) {
      var pack = Regex.Match(id, "^([^!\\\\]+_[a-z0-9]{13})!", RegexOptions.IgnoreCase);
      if (pack.Success) return pack.Groups[1].Value.ToLowerInvariant();
      if (id.Equals("Microsoft.Windows.Explorer", StringComparison.OrdinalIgnoreCase)) return "explorer";
      // Some apps are started by their updater.
      var real = Regex.Match(args, "--process-?start(?:-args)?[ =]\"?([^\" ]+\\.exe)", RegexOptions.IgnoreCase);
      if (real.Success) return Where.Short(real.Groups[1].Value);
      if (path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) return Where.Short(path);
      if (path.EndsWith(".msc", StringComparison.OrdinalIgnoreCase)) return "mmc";
      // Web pages and manuals are in the Start menu as well.
      return path.Length == 0 && !id.Contains("://") ? id.ToLowerInvariant() : "";
    }
    /// The files of the Start menu, for the case that Windows does not give its list.
    static List<App> Shortcuts() => Shell(new List<App>(), s => {
      var l = new List<App>();
      foreach (var f in new[] { Environment.SpecialFolder.CommonPrograms, Environment.SpecialFolder.Programs }.Select(Environment.GetFolderPath).Where(d => d.Length > 0 && Directory.Exists(d)).SelectMany(d => Directory.GetFiles(d, "*.lnk", SearchOption.AllDirectories))) {
        try {
          var link = s.NameSpace(Path.GetDirectoryName(f)).ParseName(Path.GetFileName(f)).GetLink; string path = link.Path ?? "", args = link.Arguments ?? "", b = Bundle(f, path, args), name = Path.GetFileNameWithoutExtension(f);
          if (path.Length > 0 && b.Length > 0 && name.IndexOf("uninstall", StringComparison.OrdinalIgnoreCase) < 0) l.Add(new App { Name = name, Id = f, Path = path, Bundle = b });
        } catch (Exception e) when (e is COMException || e is Microsoft.CSharp.RuntimeBinder.RuntimeBinderException || e is UnauthorizedAccessException) { }
      }
      return l;
    });

    static Dictionary<string, string> called = new Dictionary<string, string>();
    /// Reads the list at the start, so that nobody has to wait for it later.
    public static void Prepare() {
      var all = All();
      var d = new Dictionary<string, string>();
      // One program can stand behind several names, such as all the pages of a browser. Then its own name is better.
      foreach (var g in all.GroupBy(a => a.Bundle)) if (g.Key.Contains("_") || g.Count() == 1) d[g.Key] = g.OrderBy(a => a.Name.Length).First().Name;
      called = d;
    }
    /// The name in the Start menu.
    public static string Called(string bundle) => called.TryGetValue(bundle, out var n) ? n : null;
    public static List<string> Names() => All().Select(a => a.Name).Where(n => n.Length > 2 && n.Length < 32).Distinct().OrderBy(n => n).Take(150).ToList();

    static readonly Dictionary<string, string> meant = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
      ["vs code"] = "Visual Studio Code", ["vscode"] = "Visual Studio Code", ["explorer"] = "File Explorer", ["files"] = "File Explorer", ["finder"] = "File Explorer", ["this pc"] = "File Explorer", ["my computer"] = "File Explorer",
      ["cmd"] = "Command Prompt", ["windows settings"] = "Settings", ["system settings"] = "Settings", ["calc"] = "Calculator",
    };
    public static Dictionary<string, object> Find(string name) {
      name = name.Trim();
      if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name.Substring(0, name.Length - 4);
      if (meant.TryGetValue(name, out var m)) name = m;
      if (name.Equals("browser", StringComparison.OrdinalIgnoreCase)) return Browser();
      bool Same(string a) => a.Equals(name, StringComparison.OrdinalIgnoreCase);
      // One that is open already is meant first.
      foreach (var p in Where.All().Where(Where.Real)) { var t = Where.Who(p.Window); if (Same(t.App)) return Found(t.App, t.Bundle); }
      // "Chrome" for "Google Chrome", "Edge" for "Microsoft Edge".
      App Near(List<App> l) => l.FirstOrDefault(a => Same(a.Name)) ?? l.Where(a => $" {a.Name} ".IndexOf($" {name} ", StringComparison.OrdinalIgnoreCase) >= 0).OrderBy(a => a.Name.Length).FirstOrDefault();
      var app = name.Length == 0 ? null : Near(All()) ?? Near(All(true)) ?? All().FirstOrDefault(a => a.Bundle == name.ToLowerInvariant());
      if (app != null) return Found(app.Name, app.Bundle, app);
      var path = name.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 ? Registered(name) : null;
      if (path != null) return Found(name, Where.Short(path), new App { Name = name, Path = path, Bundle = Where.Short(path) });
      throw new Failure($"There is no app called \"{name}\".");
    }
    static string Registered(string name) {
      foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine })
        using (var k = root.OpenSubKey($@"Software\Microsoft\Windows\CurrentVersion\App Paths\{name}.exe")) if (k?.GetValue(null) is string p && File.Exists(p = p.Trim('"'))) return p;
      var own = Path.Combine(Environment.SystemDirectory, name + ".exe");
      return File.Exists(own) ? own : null;
    }
    /// What was found last for each app, to open exactly that.
    static readonly Dictionary<string, App> last = new Dictionary<string, App>();
    static Dictionary<string, object> Found(string name, string bundle, App app = null) {
      lock (last) if (app != null) last[bundle] = app;
      return new Dictionary<string, object> { ["app"] = name, ["bundle"] = bundle };
    }
    /// The program that opens web pages.
    static string BrowserPath() {
      var s = new StringBuilder(1024); var n = s.Capacity;
      return Win.AssocQueryString(0x1000, 2, "https", "open", s, ref n) == 0 ? s.ToString() : "";
    }
    public static Dictionary<string, object> Browser() {
      var p = BrowserPath();
      if (p.Length == 0) throw new Failure("No web browser was found.");
      // A browser from the Store runs inside its package.
      var pack = Regex.Match(p, @"\\WindowsApps\\([^\\_]+)_[^\\]*__([a-z0-9]{13})\\", RegexOptions.IgnoreCase);
      var b = pack.Success ? $"{pack.Groups[1].Value}_{pack.Groups[2].Value}".ToLowerInvariant() : Where.Short(p);
      return Found(Called(b) ?? FileVersionInfo.GetVersionInfo(p).FileDescription ?? b, b);
    }

    static Pane? Open(string bundle) {
      foreach (var p in Where.All()) if (Where.Real(p) && Where.Who(p.Window).Bundle == bundle) return p;
      // One that was put away in the taskbar.
      var small = IntPtr.Zero;
      Win.EnumWindows((w, _) => { if (!Win.IsWindowVisible(w) || !Win.IsIconic(w) || Where.Own(w) || Win.Text(w).Length == 0 || Where.Who(w).Bundle != bundle) return true; small = w; return false; }, IntPtr.Zero);
      return small == IntPtr.Zero ? (Pane?)null : new Pane { Window = small };
    }
    /// The app the agent works in comes back to the front, after you went to another one.
    public static bool Bring(string bundle) => bundle.Length > 0 && !Hands.Stopped && (Where.At(null).Bundle == bundle || Open(bundle) is Pane p && Where.Raise(p.Window));
    /// Every window of an app, also those in the taskbar. The desktop and the taskbar themselves are not among them.
    static List<IntPtr> Windows(string bundle) {
      var list = Where.All().Where(p => Where.Real(p) && Where.Who(p.Window).Bundle == bundle).Select(p => p.Window).ToList();
      Win.EnumWindows((w, _) => { if (Win.IsWindowVisible(w) && Win.IsIconic(w) && !Where.Own(w) && Win.Text(w).Length > 0 && Where.Who(w).Bundle == bundle) list.Add(w); return true; }, IntPtr.Zero);
      return list;
    }
    /// Closes them the way their own cross does, so the app can still ask whether to save. True if none of them is left.
    public static bool Quit(string bundle) {
      if (bundle.Length == 0) throw new Failure("That app could not be closed.");
      var all = Windows(bundle);
      foreach (var w in all) {
        if (Where.Above(Win.Pid(w))) throw new Failure($"{Where.Who(w).App} runs as administrator, so Windows does not let OpenDive close it. The user has to do this.");
        Win.PostMessage(w, 0x112, (IntPtr)0xF060, IntPtr.Zero);
      }
      for (var from = Clock.Now; Clock.Now - from < 4; System.Threading.Thread.Sleep(50)) {
        if (Windows(bundle).Count == 0) return true;
        if (Hands.Stopped) throw new Failure("STOPPED");
      }
      return false;
    }
    public static void Launch(string bundle, string url) {
      if (bundle.Length == 0) throw new Failure("That app could not be opened.");
      App app; lock (last) last.TryGetValue(bundle, out app);
      app = app ?? All().FirstOrDefault(a => a.Bundle == bundle);
      if (url != null) {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != "http" && u.Scheme != "https") throw new Failure("Only web addresses can be opened.");
        var usual = BrowserPath(); var path = Where.Short(usual) == bundle ? usual : Running(bundle) ?? app?.Path;
        Where.Entitle();
        // In quotes and without any of its own, an address cannot turn into something else. The browser is started like from the desktop: otherwise it would hold on to the pipes of this program for as long as it runs.
        if (path != null && path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && !path.Contains(@"\WindowsApps\")) Start(new ProcessStartInfo(path, $"\"{u.AbsoluteUri.Replace("\"", "%22")}\"") { UseShellExecute = true });
        else if ((string)Browser()["bundle"] == bundle) Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
        else throw new Failure("That app cannot be opened with an address. Open the app first, then type the address.");
      } else if (Open(bundle) is Pane p) Where.Raise(p.Window);
      else {
        Where.Entitle();
        if (app?.Id != null && !app.Id.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase)) Start(new ProcessStartInfo("shell:AppsFolder\\" + app.Id) { UseShellExecute = true });
        else if ((app?.Id ?? app?.Path ?? Running(bundle)) is string file) Start(new ProcessStartInfo(file) { UseShellExecute = true });
        else throw new Failure("That app could not be opened.");
      }
      var from = Clock.Now; var pushed = false;
      while (Clock.Now - from < 6) {
        if (Where.At(null).Bundle == bundle) return;
        // Sometimes Windows only lets it blink in the taskbar.
        if (!pushed && Clock.Now - from > 1.2 && Open(bundle) is Pane o) { pushed = true; Where.Raise(o.Window); }
        Thread.Sleep(40);
      }
    }
    static string Association(string end, int what) { var s = new StringBuilder(1024); var n = s.Capacity; return Win.AssocQueryString(0, what, end, "open", s, ref n) == 0 ? s.ToString() : ""; }
    /// Which app a file opens in, so that it is known before it happens.
    public static Dictionary<string, object> Opener(string file) {
      Dictionary<string, object> Is(string app, string bundle) => new Dictionary<string, object> { ["app"] = app, ["bundle"] = bundle };
      if (Directory.Exists(file)) return Is("File Explorer", "explorer");
      if (!File.Exists(file)) throw new Failure("This file is not there any more.");
      var end = Path.GetExtension(file);
      if (end.Equals(".exe", StringComparison.OrdinalIgnoreCase)) return Is(Path.GetFileNameWithoutExtension(file), Where.Short(file));
      // 2 is the program, 21 the name of an app from the Store.
      var path = end.Length > 0 ? Association(end, 2) : ""; var id = end.Length > 0 ? Association(end, 21) : "";
      var pack = Regex.Match(id, "^([^!\\\\]+_[a-z0-9]{13})!", RegexOptions.IgnoreCase);
      if (pack.Success) { var b = pack.Groups[1].Value.ToLowerInvariant(); return Is(Called(b) ?? "its usual app", b); }
      if (path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) { var b = Where.Short(path); return Is(Called(b) ?? (File.Exists(path) ? FileVersionInfo.GetVersionInfo(path).FileDescription : null) ?? b, b); }
      // Windows asks the user which app to take.
      return Is("the app that Windows offers", "openwith");
    }
    /// `usual`: in the app that Windows takes for such files. Otherwise in the one that was asked for.
    public static void OpenFile(string file, string bundle, bool show, bool usual) {
      if (!Path.IsPathRooted(file) || file.Contains("\"") || !File.Exists(file) && !Directory.Exists(file)) throw new Failure("This file is not there any more.");
      var was = Win.GetForegroundWindow();
      Where.Entitle();
      if (show) Start(new ProcessStartInfo("explorer.exe", $"/select,\"{file}\"") { UseShellExecute = true });
      else if (usual) Start(new ProcessStartInfo(file) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(file) ?? "" });
      else {
        App app; lock (last) last.TryGetValue(bundle, out app);
        var path = Running(bundle) ?? app?.Path ?? All().FirstOrDefault(a => a.Bundle == bundle)?.Path;
        if (path == null || !path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || path.Contains(@"\WindowsApps\")) throw new Failure("That app cannot be opened with a file from here. Open the file without naming an app.");
        Start(new ProcessStartInfo(path, $"\"{file}\"") { UseShellExecute = true });
      }
      var from = Clock.Now; var pushed = false; var goal = show ? "explorer" : bundle;
      while (Clock.Now - from < 6) {
        var now = Win.GetForegroundWindow();
        if (now != was && now != IntPtr.Zero && !Where.Own(now) || Clock.Now - from > 0.6 && Where.At(null).Bundle == goal) return;
        if (!pushed && Clock.Now - from > 1.5 && goal.Length > 0 && Open(goal) is Pane o) { pushed = true; Where.Raise(o.Window); }
        Thread.Sleep(40);
      }
    }
    static string Running(string bundle) { foreach (var p in Where.All()) if (Where.Bundle(p.Pid) == bundle) return Where.Path(p.Pid); return null; }
    static void Start(ProcessStartInfo i) { try { using (Process.Start(i)) { } } catch (Exception e) when (e is System.ComponentModel.Win32Exception || e is FileNotFoundException) { throw new Failure($"That app could not be opened: {e.Message}"); } }
  }
}
