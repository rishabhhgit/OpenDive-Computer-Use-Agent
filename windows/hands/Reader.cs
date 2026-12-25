using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Interop.UIAutomationClient;

namespace OpenDive {
  /// Reads the names and places of buttons, fields and links, the way screen readers do, so the agent need not guess from the picture.
  static class Reader {
    static readonly Dictionary<int, string> kinds = new Dictionary<int, string> {
      [50000] = "button", [50004] = "text field", [50030] = "text area", [50002] = "checkbox", [50013] = "option", [50003] = "menu button", [50031] = "menu button", [50005] = "link",
      [50011] = "menu item", [50015] = "slider", [50016] = "stepper", [50019] = "tab", [50029] = "cell", [50007] = "row", [50024] = "row",
    };
    const int Box = 30001, Type = 30003, NameOf = 30005, Enabled = 30010, Help = 30013, Password = 30019, Off = 30022, HasValue = 30043, Value = 30045, Fixed = 30046, Chosen = 30079, Heading = 30173, Words = 50020, CanChoose = 30036, CanTick = 30041, Ticked = 30086;

    static readonly Lazy<IUIAutomation> maker = new Lazy<IUIAutomation>(() => {
      IUIAutomation a = new CUIAutomation8();
      // An app that hangs must not hold up the agent, and looking must not change what is selected.
      if (a is IUIAutomation2 b) { b.ConnectionTimeout = 500; b.TransactionTimeout = 500; b.AutoSetFocus = 0; }
      return a;
    });
    static IUIAutomationCacheRequest Wanted(IUIAutomation a) {
      var c = a.CreateCacheRequest();
      foreach (var p in new[] { Box, Type, NameOf, Enabled, Help, Password, Off, HasValue, Fixed, CanChoose, Chosen, CanTick, Ticked }) c.AddProperty(p);
      return c;
    }
    /// Asks in a thread of its own, because an answer from another app can take forever.
    static T Ask<T>(double seconds, T no, Func<T> f) {
      var t = Task.Run(() => { try { return f(); } catch (Exception e) when (e is COMException || e is InvalidOperationException || e is UnauthorizedAccessException || e is InvalidCastException || e is TimeoutException || e is NotImplementedException || e is EntryPointNotFoundException) { return no; } });
      return t.Wait(TimeSpan.FromSeconds(seconds)) ? t.Result : no;
    }
    static bool True(IUIAutomationElement e, int p) => e.GetCachedPropertyValue(p) is bool b && b;
    static string Clean(string s) => Regex.Replace(s ?? "", @"\s+", " ").Trim();
    static string Cut(string s, int n) => s.Length > n ? s.Substring(0, n) : s;
    static string Name(IUIAutomationElement e, string kind) {
      var n = Clean(e.CachedName);
      if (n.Length == 0) n = Clean(e.GetCachedPropertyValue(Help) as string);
      if (n.Length > 0 || !kind.StartsWith("text")) return n;
      // What is in a password field is never read.
      return True(e, Password) ? "password" : Clean(e.GetCurrentPropertyValue(Value) as string);
    }
    static string Kind(IUIAutomationElement e) {
      if (!kinds.TryGetValue(e.CachedControlType, out var kind)) return null;
      // A whole web page is a document as well, but nobody types into it.
      return kind == "text area" && True(e, HasValue) && True(e, Fixed) ? null : kind;
    }

    /// Whether a box is ticked, or an option is chosen.
    static string State(IUIAutomationElement e, string kind) {
      if (kind == "checkbox" && True(e, CanTick)) { var s = Convert.ToInt32(e.GetCachedPropertyValue(Ticked)); return s == 1 ? ", on" : s == 0 ? ", off" : ""; }
      return kind == "option" && True(e, CanChoose) ? True(e, Chosen) ? ", on" : ", off" : "";
    }

    /// What can be used in the front window, with the positions. And the words between them, because of several buttons with the same name only the words next to them tell which is which.
    public static (List<Dictionary<string, object>> list, List<Dictionary<string, object>> texts) Controls(Target t, double seconds = 0.35, int most = 110) {
      var list = new List<Dictionary<string, object>>(); var texts = new List<Dictionary<string, object>>();
      if (t.Window == IntPtr.Zero) return (list, texts);
      var screen = Win.Screen;
      // Open menus are windows of their own, in front of the one they belong to.
      var roots = Where.All().TakeWhile(p => p.Window != t.Window).Where(p => p.Pid == t.Pid && !p.Air && p.Box.Width > 20 && p.Box.Height > 20).Select(p => p.Window).Take(4).Concat(new[] { t.Window }).ToList();
      Ask(seconds + 0.3, 0, () => {
        var until = Clock.Now + seconds; var a = maker.Value; var cache = Wanted(a); var every = a.ControlViewCondition;
        var next = new Queue<IUIAutomationElement>();
        foreach (var w in roots) try { next.Enqueue(a.ElementFromHandleBuildCache(w, cache)); } catch (COMException) { }
        while (next.Count > 0 && list.Count < most && Clock.Now < until) {
          IUIAutomationElementArray inside;
          try { inside = next.Dequeue().FindAllBuildCache(TreeScope.TreeScope_Children, every, cache); } catch (COMException) { continue; }
          if (inside == null) continue;
          for (int i = 0, n = Math.Min(200, inside.Length); i < n && list.Count < most; i++) {
            try {
              var e = inside.GetElement(i); var b = e.CachedBoundingRectangle;
              bool seen = b.right - b.left > 4 && b.bottom - b.top > 4, off = True(e, Off);
              // A closed menu or a page in the background has hundreds of things that are not on the screen.
              if (off && !seen) continue;
              next.Enqueue(e);
              var kind = Kind(e);
              var at = new Spot((b.left + b.right) / 2.0, (b.top + b.bottom) / 2.0);
              if (off || !seen || !True(e, Enabled) || !screen.Has(at)) continue;
              if (e.CachedControlType == Words) { var words = Clean(e.CachedName); if (words.Length > 0) lock (list) if (texts.Count < 220) texts.Add(new Dictionary<string, object> { ["text"] = Cut(words, 40), ["x"] = at.X, ["y"] = at.Y }); }
              if (kind == null) continue;
              var name = Name(e, kind);
              // A button without a name still counts if there is something next to it. The engine decides that.
              if (name.Length == 0 && kind == "link") continue;
              lock (list) list.Add(new Dictionary<string, object> { ["kind"] = kind + State(e, kind), ["name"] = Cut(name, 60), ["x"] = at.X, ["y"] = at.Y });
            } catch (COMException) { }
          }
        }
        return 0;
      });
      lock (list) return (list.ToList(), texts.ToList());
    }

    /// What the thing under a point is called, to notice buttons such as Send or Delete. `text`: the words that are really there, not hidden below something else.
    public static (string name, string kind, string text) Label(Spot p) => Ask(0.7, ("", "", ""), () => {
      var a = maker.Value; var cache = Wanted(a); var up = a.ControlViewWalker;
      var e = a.ElementFromPointBuildCache(new tagPOINT { x = p.X, y = p.Y }, cache);
      var text = e != null && e.CachedControlType == Words ? Cut(Clean(e.CachedName), 80) : "";
      for (var i = 0; i < 4 && e != null; i++) {
        var kind = Kind(e);
        if (kind != null) return (kind.StartsWith("text") ? "" : Cut(Name(e, kind), 80), kind, text);
        e = up.GetParentElementBuildCache(e, cache);
      }
      return ("", "", text);
    });

    static readonly Dictionary<IntPtr, (double at, string page)> pages = new Dictionary<IntPtr, (double, string)>();
    /// The settings of Windows call every page just "Settings", so this reads which one is open: what is chosen on the left, and the headings.
    public static string Page(IntPtr w, string title) {
      lock (pages) if (pages.TryGetValue(w, out var known) && Clock.Now - known.at < 0.4) return known.page;
      var found = Ask(0.8, "", () => {
        var a = maker.Value; var cache = a.CreateCacheRequest(); cache.AddProperty(NameOf);
        var what = a.CreateOrCondition(a.CreatePropertyCondition(Chosen, true), a.CreateOrCondition(a.CreatePropertyCondition(Heading, 80051), a.CreatePropertyCondition(Heading, 80052)));
        var all = a.ElementFromHandle(w).FindAllBuildCache(TreeScope.TreeScope_Descendants, what, cache);
        return string.Join(" > ", Enumerable.Range(0, Math.Min(6, all.Length)).Select(i => Clean(all.GetElement(i).CachedName)).Where(n => n.Length > 0 && n.Length < 60).Distinct());
      });
      var page = found.Length > 0 ? $"{title}: {found}" : title;
      lock (pages) pages[w] = (Clock.Now, page);
      return page;
    }
  }
}
