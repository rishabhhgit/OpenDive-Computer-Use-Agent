using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace OpenDive {
  /// A picture in memory that Windows can draw into.
  sealed class Canvas : IDisposable {
    public readonly int W, H; public readonly IntPtr Dc, Bits; readonly IntPtr map, old;
    public Canvas(int w, int h) {
      W = w; H = h; Dc = Win.CreateCompatibleDC(IntPtr.Zero);
      var info = new Win.BitmapInfo { Size = 40, Width = w, Height = -h, Planes = 1, Bits = 32 };
      map = Win.CreateDIBSection(Dc, ref info, 0, out Bits, IntPtr.Zero, 0);
      if (map == IntPtr.Zero) { Win.DeleteDC(Dc); throw new Failure("The screenshot could not be made."); }
      old = Win.SelectObject(Dc, map);
    }
    /// The same memory, for drawing and saving.
    public Bitmap Picture() { Win.GdiFlush(); return new Bitmap(W, H, W * 4, PixelFormat.Format32bppRgb, Bits); }
    public void Dispose() { Win.SelectObject(Dc, old); Win.DeleteObject(map); Win.DeleteDC(Dc); }
  }

  /// Sees the main screen. OpenDive's own windows are not in it, and password managers are painted over.
  static class Eyes {
    const uint Copy = 0xCC0020, WithLayers = 0x40000000;
    const int Longest = 1280;
    public static Regex Private;
    public static bool IsPrivate(string bundle) => Private != null && Private.IsMatch(bundle);

    /// Taken for the screen in tests.
    public static IntPtr Stand;
    static T Screen<T>(Func<IntPtr, T> f) {
      if (Stand != IntPtr.Zero) return f(Stand);
      var dc = Win.GetDC(IntPtr.Zero);
      if (dc == IntPtr.Zero) throw new Failure("NO_SCREEN");
      try { return f(dc); } finally { Win.ReleaseDC(IntPtr.Zero, dc); }
    }
    /// Where a password manager can be seen, without what other windows cover.
    static List<(Box box, List<Box> above)> Secrets() {
      var list = new List<(Box, List<Box>)>(); var above = new List<Box>();
      foreach (var p in Where.All()) {
        if (Where.Own(p.Window)) continue;
        if (IsPrivate(Where.Bundle(p.Pid)) || IsPrivate(Where.Short(Where.Path(p.Pid)))) list.Add((p.Box, above.ToList()));
        else if (!p.Layered) above.Add(Where.Seen(p));
      }
      return list;
    }
    static string Written(List<(Box box, List<Box> above)> l) => string.Join(";", l.Select(x => $"{x.box.Left},{x.box.Top},{x.box.Right},{x.box.Bottom}"));
    /// A part of the screen in its real size.
    static Canvas Take(Box a, bool cursor) {
      if (!Win.Reachable()) throw new Failure("NO_SCREEN");
      var c = new Canvas(a.Width, a.Height);
      try {
        List<(Box box, List<Box> above)> secret;
        for (var tries = 0; ; tries++) {
          secret = Secrets();
          if (!Screen(dc => Win.BitBlt(c.Dc, 0, 0, a.Width, a.Height, dc, a.Left, a.Top, Copy | WithLayers))) throw new Failure("NO_SCREEN");
          // One that has just opened or moved must not slip through.
          if (Written(Secrets()) == Written(secret)) break;
          if (tries == 3) throw new Failure("A password manager has just opened. Look again.");
        }
        if (cursor) Pointer(c.Dc, a);
        if (secret.Count > 0) using (var p = c.Picture()) using (var g = Graphics.FromImage(p)) foreach (var s in secret) using (var r = new Region(Of(s.box, a))) { foreach (var o in s.above) r.Exclude(Of(o, a)); g.FillRegion(Brushes.Gray, r); }
        return c;
      } catch { c.Dispose(); throw; }
    }
    static Rectangle Of(Box b, Box a) => new Rectangle(b.Left - a.Left, b.Top - a.Top, b.Width, b.Height);
    static void Pointer(IntPtr dc, Box a) {
      var c = new Win.Cursor { Size = Marshal.SizeOf(typeof(Win.Cursor)) };
      if (!Win.GetCursorInfo(ref c) || (c.Flags & 1) == 0 || c.Handle == IntPtr.Zero || !Win.GetIconInfo(c.Handle, out var i)) return;
      Win.DrawIconEx(dc, c.At.X - i.X - a.Left, c.At.Y - i.Y - a.Top, c.Handle, 0, 0, 0, IntPtr.Zero, 3);
      if (i.Mask != IntPtr.Zero) Win.DeleteObject(i.Mask);
      if (i.Color != IntPtr.Zero) Win.DeleteObject(i.Color);
    }
    static readonly ImageCodecInfo jpeg = ImageCodecInfo.GetImageEncoders().First(e => e.FormatID == ImageFormat.Jpeg.Guid);
    static string Saved(Image p, long quality) {
      using (var how = new EncoderParameters(1)) using (var m = new MemoryStream()) {
        how.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
        p.Save(m, jpeg, how);
        return Convert.ToBase64String(m.GetBuffer(), 0, (int)m.Length);
      }
    }
    /// The whole screen, small enough for a quick look.
    public static (string image, int w, int h) Look() {
      var s = Win.Screen;
      using (var all = Take(s, true)) {
        var k = Math.Min(1, (double)Longest / Math.Max(s.Width, s.Height));
        if (k == 1) using (var p = all.Picture()) return (Saved(p, 62), s.Width, s.Height);
        int w = (int)Math.Round(s.Width * k), h = (int)Math.Round(s.Height * k);
        using (var small = new Canvas(w, h)) {
          Win.SetStretchBltMode(small.Dc, 4); Win.SetBrushOrgEx(small.Dc, 0, 0, IntPtr.Zero);
          Win.StretchBlt(small.Dc, 0, 0, w, h, all.Dc, 0, 0, s.Width, s.Height, Copy);
          using (var p = small.Picture()) return (Saved(p, 62), w, h);
        }
      }
    }
    /// One part of the screen, enlarged, for text that is too small in the usual picture.
    public static (string image, int w, int h) CloseUp(double l, double t, double r, double b) {
      var s = Win.Screen;
      var a = new Box((int)Math.Max(0, l), (int)Math.Max(0, t), (int)Math.Min(s.Right, r), (int)Math.Min(s.Bottom, b));
      if (a.Width <= 4 || a.Height <= 4) throw new Failure("That area is not on the screen.");
      using (var part = Take(a, false)) using (var p = part.Picture()) {
        var k = Math.Min(2, (double)Longest / Math.Max(a.Width, a.Height));
        if (k == 1) return (Saved(p, 75), a.Width, a.Height);
        int w = Math.Max(1, (int)(a.Width * k)), h = Math.Max(1, (int)(a.Height * k));
        using (var big = new Bitmap(w, h, PixelFormat.Format24bppRgb)) using (var g = Graphics.FromImage(big)) {
          g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
          g.DrawImage(p, new Rectangle(0, 0, w, h));
          return (Saved(big, 75), w, h);
        }
      }
    }

    // MARK: Waiting until the screen is still
    const int Coarse = 4;
    /// Every fourth pixel of every fourth line is enough to notice that something moves.
    static byte[] Glance(Canvas c, byte[] into) {
      Screen(dc => { Win.SetStretchBltMode(c.Dc, 3); return Win.StretchBlt(c.Dc, 0, 0, c.W, c.H, dc, 0, 0, c.W * Coarse, c.H * Coarse, Copy); });
      Win.GdiFlush();
      Marshal.Copy(c.Bits, into, 0, into.Length);
      // Where Windows cannot leave out OpenDive's own windows, they must not count as movement.
      foreach (var p in Where.All()) if (Where.Own(p.Window) && !(Win.GetWindowDisplayAffinity(p.Window, out var how) && how != 0))
        for (var y = Math.Max(0, p.Box.Top / Coarse); y < Math.Min(c.H, p.Box.Bottom / Coarse + 1); y++) {
          int x = Math.Max(0, Math.Min(c.W, p.Box.Left / Coarse)), to = Math.Max(x, Math.Min(c.W, p.Box.Right / Coarse + 1));
          Array.Clear(into, (y * c.W + x) * 4, (to - x) * 4);
        }
      return into;
    }
    static Canvas Rough() { var s = Win.Screen; return new Canvas(Math.Max(1, s.Width / Coarse), Math.Max(1, s.Height / Coarse)); }
    /// Something is being done, so from now on it watches the screen, and goes on for a few seconds after that.
    public static void Watch() {
      wanted = Clock.Now;
      if (Interlocked.Exchange(ref watching, 1) == 0) new Thread(Watching) { IsBackground = true, Name = "motion" }.Start();
    }
    static double wanted; static int watching, waiting;
    static void Watching() {
      try {
        var s = Win.Screen;
        using (var c = Rough()) {
          byte[] a = new byte[c.W * c.H * 4], b = new byte[a.Length];
          Motion.Begin();
          while (Clock.Now - wanted < 6) {
            var now = Win.Screen;
            if (now.Width != s.Width || now.Height != s.Height) break;
            Glance(c, a); Motion.See(a, c.W, c.H, Clock.Now); (a, b) = (b, a);
            Thread.Sleep(waiting > 0 ? 15 : 50);
          }
        }
      } catch (Exception e) { Program.Log(e); Thread.Sleep(300); }
      finally { Motion.Begin(); Interlocked.Exchange(ref watching, 0); }
    }
    /// Nobody needs it any more.
    public static void Forget() => wanted = 0;
    /// Waits until the screen has been still for a moment, apart from what never is, but not longer than `most`. `change`: so long it waits for the first change since the last step began, because an app that is busy reacts late.
    public static void Settle(double least, double most, double change) {
      var from = Clock.Now;
      Watch();
      if (most < 0.06) { Thread.Sleep((int)(Math.Max(least, most) * 1000)); return; }
      Interlocked.Increment(ref waiting);
      try {
        var (since, seen) = Motion.Since(from);
        while (true) {
          Thread.Sleep(10);
          var t = Clock.Now; var (changed, busy, pictures) = Motion.Changed(since, t);
          // With a film on the screen it cannot be seen for sure whether an app has already reacted, so it gets a moment more.
          if (pictures > seen + 1 && t - from > (busy ? Math.Max(least, Math.Min(0.35, most)) : least) && (changed > since || t - from > change) && t - Math.Max(changed, from) > 0.16) { Motion.Rest(); return; }
          if (t - from > most) return;
        }
      } finally { Interlocked.Decrement(ref waiting); }
    }
  }

  /// Knows when each part of the screen changed. A film, a moving advertisement or a running text never stands still, and waiting for it would cost up to two seconds at every step.
  /// So what was in motion before a step does not count after it, with everything around it that belongs to it. A whole new page always counts. The same as in native/Screen.swift.
  static class Motion {
    const int Cell = 20, Step = 2;
    static readonly object gate = new object();
    static byte[] was; static int wide, high, pictures;
    /// Of each part: when it changed last, and how often lately. An old change counts for less and less, half after 0.7 seconds. The last one stands for things too small to be found in a part.
    static double[] last = new double[0], heat = new double[0], oldLast, oldHeat; static bool[] asleep = new bool[0]; static double turned, begun;
    static double Warm(int c, double now) => heat[c] * Math.Exp(last[c] - now);
    [DllImport("msvcrt", CallingConvention = CallingConvention.Cdecl)] static extern int memcmp(byte[] a, byte[] b, UIntPtr n);

    /// It starts to watch, or has stopped. What it knew is too old.
    public static void Begin() { lock (gate) { was = null; last = new double[0]; heat = new double[0]; asleep = new bool[0]; oldHeat = null; } }
    /// Compares a picture with the one before. The one before must stay as it is until the next call.
    public static void See(byte[] now, int w, int h, double t) {
      lock (gate) {
        pictures++;
        if (was == null || was.Length != now.Length) { wide = w / Cell + 1; high = h / Cell + 1; last = new double[wide * high + 1]; heat = new double[last.Length]; asleep = new bool[last.Length]; oldHeat = null; was = now; return; }
        if (memcmp(was, now, (UIntPtr)(uint)now.Length) != 0) {
          var hit = new bool[last.Length]; int strong = 0, all = 0; var some = false;
          for (var y = 0; y < h; y += Step) for (var x = 0; x < w; x += Step) {
            var i = (y * w + x) * 4; all++;
            if (now[i] == was[i] && now[i + 1] == was[i + 1] && now[i + 2] == was[i + 2]) continue;
            some = hit[y / Cell * wide + x / Cell] = true;
            // The green of a pixel says most about how bright it is.
            if (Math.Abs(now[i + 1] - was[i + 1]) > 40) strong++;
          }
          if (!some) hit[hit.Length - 1] = true;
          for (var c = 0; c < hit.Length; c++) if (hit[c]) { heat[c] = Warm(c, t) + 1; last[c] = t; }
          // Another page or window, or a cut in a film.
          if (strong * 4 > all) turned = t;
        }
        was = now;
      }
    }
    /// Every part that is in motion now, each time with the whole box around those that touch, because a film is a box and some of it is always still for a while.
    static bool[] Restless(double now, double least) {
      var hot = new bool[last.Length]; for (var c = 0; c < hot.Length; c++) hot[c] = Warm(c, now) >= least;
      var o = (bool[])hot.Clone(); var seen = new bool[hot.Length]; var todo = new Stack<int>();
      for (var start = 0; start < wide * high; start++) {
        if (!hot[start] || seen[start]) continue;
        int l = wide, t = high, r = 0, b = 0;
        todo.Push(start); seen[start] = true;
        while (todo.Count > 0) {
          var i = todo.Pop(); int x = i % wide, y = i / wide;
          l = Math.Min(l, x); t = Math.Min(t, y); r = Math.Max(r, x); b = Math.Max(b, y);
          for (var ny = Math.Max(0, y - 2); ny <= Math.Min(high - 1, y + 2); ny++) for (var nx = Math.Max(0, x - 2); nx <= Math.Min(wide - 1, x + 2); nx++) { var n = ny * wide + nx; if (hot[n] && !seen[n]) { seen[n] = true; todo.Push(n); } }
        }
        for (var y = Math.Max(0, t - 1); y <= Math.Min(high - 1, b + 1); y++) for (var x = Math.Max(0, l - 1); x <= Math.Min(wide - 1, r + 1); x++) o[y * wide + x] = true;
      }
      return o;
    }
    /// A step begins. What is in motion now has nothing to do with it.
    public static void Mark() { lock (gate) { begun = Clock.Now; if (last.Length > 0) { asleep = Restless(begun, 3); oldLast = (double[])last.Clone(); oldHeat = (double[])heat.Clone(); } } }
    /// Everything that counts has come to rest. What moved until now was the last step, and it must not look like a film to the next one.
    public static void Rest() { lock (gate) for (var c = 0; c < heat.Length; c++) if (!asleep[c]) heat[c] = oldHeat != null ? oldHeat[c] * Math.Exp(oldLast[c] - last[c]) : 0; }
    /// When the last step began, and how many pictures there have been.
    public static (double since, int pictures) Since(double from) { lock (gate) return (begun > 0 ? Math.Min(begun, from) : from, pictures); }
    /// When something changed last that counts. What the step itself has set in motion gets a good second to come to rest.
    public static (double at, bool busy, int pictures) Changed(double since, double now) {
      lock (gate) {
        var more = now - since > 1.2 && last.Length > 0 ? Restless(now, 9) : null; var at = turned; var busy = false;
        for (var c = 0; c < last.Length; c++) { busy |= asleep[c]; if (last[c] > at && !asleep[c] && !(more != null && more[c])) at = last[c]; }
        return (at, busy, pictures);
      }
    }
  }
}
