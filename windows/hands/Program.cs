using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace OpenDive {
  /// The hands and eyes of OpenDive on Windows. The app starts this program and talks to it over stdin and stdout, one JSON object per line.
  /// It decides nothing: what may be done, and in which app, has been decided before it gets here.
  static class Program {
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 20 };
    static readonly Stream output = Console.OpenStandardOutput();
    public static void Tell(Dictionary<string, object> o) {
      byte[] line;
      lock (json) line = Encoding.UTF8.GetBytes(json.Serialize(o) + "\n");
      try { lock (output) { output.Write(line, 0, line.Length); output.Flush(); } } catch (IOException) { Environment.Exit(0); }
    }
    public static void Log(object e) { try { Console.Error.WriteLine(e); } catch (IOException) { } }

    static void Main(string[] args) {
      var i = Array.IndexOf(args, "--owner");
      if (i >= 0 && int.TryParse(args.ElementAtOrDefault(i + 1), out var pid)) Where.Belongs(pid);
      You.Watch();
      Task.Run(Apps.Prepare);
      var s = Win.Screen;
      Tell(new Dictionary<string, object> { ["event"] = "ready", ["width"] = s.Width, ["height"] = s.Height, ["scale"] = Win.Scale });
      using (var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)))
        for (string line; (line = input.ReadLine()) != null;) {
          if (line.Trim().Length == 0) continue;
          Dictionary<string, object> o;
          try { lock (json) o = json.Deserialize<Dictionary<string, object>>(line); } catch (Exception e) when (e is ArgumentException || e is InvalidOperationException) { continue; }
          // These must never wait for a step that is going on.
          if (!At_once(o)) Task.Run(() => Answer(o));
        }
    }
    static string Str(Dictionary<string, object> o, string k) => o.TryGetValue(k, out var v) ? v as string ?? "" : "";
    static bool Yes(Dictionary<string, object> o, string k) => o.TryGetValue(k, out var v) && v is bool b && b;
    static bool Has(Dictionary<string, object> o, string k) => o.TryGetValue(k, out var v) && v != null;
    static double Num(object v) => v is string || v is bool || v == null ? 0 : Convert.ToDouble(v);
    static double Num(Dictionary<string, object> o, string k) => o.TryGetValue(k, out var v) ? Num(v) : 0;
    static Spot At(Dictionary<string, object> o, string x = "x", string y = "y") { if (!Has(o, x) || !Has(o, y)) throw new Failure("A position is missing."); return new Spot(Num(o, x), Num(o, y)); }
    static double[] List(object v) => (v as IEnumerable)?.Cast<object>().Select(Num).ToArray() ?? new double[0];

    static bool At_once(Dictionary<string, object> o) {
      switch (Str(o, "op")) {
        // A task leaves pictures of the screen behind, which would take memory until the next one.
        case "halt": Hands.Halt(); Eyes.Forget(); Task.Run(() => GC.Collect()); break;
        case "resume": Hands.Resume(); break;
        // Another screen, or another size of it: the agent has to look again.
        case "changed": Hands.Lost(); break;
        case "writing": Hands.Writing = o.TryGetValue("on", out var on) && on is true; break;
        case "speed": Hands.Speed = Str(o, "speed"); break;
        case "around": var b = List(o.TryGetValue("box", out var v) ? v : null); if (b.Length == 4) You.Around(new Box((int)b[0], (int)b[1], (int)b[2], (int)b[3])); break;
        case "secrets": try { Eyes.Private = new Regex(Str(o, "secrets"), RegexOptions.IgnoreCase | RegexOptions.CultureInvariant); } catch (ArgumentException e) { Log(e); } break;
        default: return false;
      }
      if (Has(o, "id")) Tell(new Dictionary<string, object> { ["id"] = o["id"] });
      return true;
    }
    static void Answer(Dictionary<string, object> o) {
      Dictionary<string, object> r;
      try { r = Do(o) ?? new Dictionary<string, object>(); }
      catch (Failure e) { r = new Dictionary<string, object> { ["error"] = e.Message }; }
      catch (Exception e) { Log(e); r = new Dictionary<string, object> { ["error"] = e.Message }; }
      if (Has(o, "id")) { r["id"] = o["id"]; Tell(r); }
    }
    static Dictionary<string, object> Picture((string image, int w, int h) p) => new Dictionary<string, object> { ["image"] = p.image, ["width"] = p.w, ["height"] = p.h };
    static Dictionary<string, object> Do(Dictionary<string, object> o) {
      var bundle = Str(o, "bundle");
      switch (Str(o, "op")) {
        case "limited": return new Dictionary<string, object> { ["limited"] = Net.Limited() };
        case "look": {
          var a = List(o.TryGetValue("area", out var v) ? v : null);
          if (a.Length == 4) return Picture(Eyes.CloseUp(a[0], a[1], a[2], a[3]));
          Eyes.Settle(Num(o, "least"), Math.Max(0.05, Num(o, "most")), Num(o, "change"));
          // The picture and the controls take about as long, so they are made at the same time.
          var picture = Task.Run(Eyes.Look);
          var t = Where.At(null); var hide = Eyes.IsPrivate(t.Bundle);
          // The contents of password managers must not come along as text either.
          if (hide) t.Title = "";
          var (list, texts) = hide ? (new List<Dictionary<string, object>>(), new List<Dictionary<string, object>>()) : Reader.Controls(t);
          Dictionary<string, object> r;
          try { r = Picture(picture.Result); } catch (AggregateException e) when (e.InnerException is Failure f) { throw new Failure(f.Message); }
          // Looking on the way, for a name, is not what the agent has seen.
          if (!Yes(o, "inside")) Hands.Looked();
          var s = Win.Screen;
          r["screenWidth"] = s.Width; r["screenHeight"] = s.Height; r["scale"] = Win.Scale; r["front"] = t.Json(); r["controls"] = list; r["texts"] = texts;
          return r;
        }
        case "settle": Eyes.Settle(Num(o, "least"), Num(o, "most"), Num(o, "change")); return null;
        case "target": {
          if (!Has(o, "x")) return Where.At(null).Json();
          var p = At(o); var j = Where.At(p).Json(); var l = Reader.Label(p);
          j["label"] = l.name; j["kind"] = l.kind; j["text"] = l.text;
          return j;
        }
        // Before a step. `down`: you are holding a button of the mouse.
        case "free": { var f = Hands.Free(); return new Dictionary<string, object> { ["ago"] = f.ago, ["touched"] = f.touched, ["used"] = f.used, ["down"] = Win.GetAsyncKeyState(1) < 0 || Win.GetAsyncKeyState(2) < 0 }; }
        // The last thing that is asked before a step.
        case "ready": Eyes.Remember(); return Where.At(null).Json();
        case "bring": return new Dictionary<string, object> { ["ok"] = Apps.Bring(bundle) };
        case "click": Hands.Click(At(o), bundle, Str(o, "button") == "right", (int)Num(o, "count"), Str(o, "hold")); return null;
        case "hover": Hands.Hover(At(o), bundle); return null;
        case "drag":
          if (o.TryGetValue("path", out var path) && path is IEnumerable all) Hands.Stroke(all.Cast<object>().Select(List).Where(q => q.Length == 2).Select(q => new Spot(q[0], q[1])).ToList(), bundle);
          else Hands.Drag(At(o), At(o, "x2", "y2"), bundle);
          return null;
        case "scroll": Hands.Scroll(At(o), bundle, (int)Num(o, "dx"), (int)Num(o, "dy")); return null;
        case "type": Hands.Type(Str(o, "text"), bundle); return null;
        case "key": Hands.Key(Str(o, "key"), bundle, Num(o, "seconds")); return null;
        case "find": return Apps.Find(Str(o, "app"));
        case "opener": return Apps.Opener(Str(o, "file"));
        case "launch": Eyes.Remember(); Eyes.Remembered(); if (Has(o, "file")) Apps.OpenFile(Str(o, "file"), bundle, Yes(o, "show"), Yes(o, "usual")); else Apps.Launch(bundle, Has(o, "url") ? Str(o, "url") : null); return null;
        case "quit": return new Dictionary<string, object> { ["done"] = Apps.Quit(bundle) };
        case "browser": return Apps.Browser();
        case "names": return new Dictionary<string, object> { ["names"] = Apps.Names() };
        // The window you are working in, so that it can have the keyboard back after you wrote to OpenDive.
        case "front": { var w = Win.GetForegroundWindow(); return new Dictionary<string, object> { ["window"] = Where.Own(w) ? 0 : w.ToInt64() }; }
        case "raise": return new Dictionary<string, object> { ["ok"] = Where.Raise((IntPtr)(long)Num(o, "window")) };
        default: throw new Failure($"Unknown command {Str(o, "op")}");
      }
    }
  }
}
