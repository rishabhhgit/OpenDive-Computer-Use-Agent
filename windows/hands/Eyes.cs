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
    [DllImport("msvcrt", CallingConvention = CallingConvention.Cdecl)] static extern int memcmp(byte[] a, byte[] b, UIntPtr n);
    static bool Same(byte[] a, byte[] b) => a.Length == b.Length && memcmp(a, b, (UIntPtr)(uint)a.Length) == 0;
    static Canvas Rough() { var s = Win.Screen; return new Canvas(Math.Max(1, s.Width / Coarse), Math.Max(1, s.Height / Coarse)); }
    static Task<byte[]> before;
    /// How the screen looks right before a step, to tell afterwards whether anything has happened yet. It is taken while the step is still being prepared, so nothing waits for it.
    public static void Remember() => before = Task.Run(() => { try { using (var c = Rough()) return Glance(c, new byte[c.W * c.H * 4]); } catch (Exception) { return null; } });
    /// The step begins, so from now on the picture would already show what it does.
    public static void Remembered() => before?.Wait(200);
    public static void Forget() => before = null;
    /// Waits until nothing has moved for a moment, but not longer than `most`. `change`: so long it waits for the first change since the last step began, because an app that is busy reacts late.
    public static void Settle(double least, double most, double change) {
      double from = Clock.Now, changed = from;
      if (most < 0.06) { Thread.Sleep((int)(Math.Max(least, most) * 1000)); return; }
      using (var c = Rough()) {
        byte[] was = Glance(c, new byte[c.W * c.H * 4]), now = new byte[was.Length];
        var first = change > 0 && before is Task<byte[]> b && b.IsCompleted ? b.Result : null; var some = first == null || !Same(first, was);
        while (true) {
          var t = Clock.Now;
          if (t - from > most || t - from > least && (some || t - from > change) && t - changed > 0.16) return;
          Thread.Sleep(20);
          Glance(c, now);
          if (!Same(was, now)) { changed = Clock.Now; some = true; (was, now) = (now, was); }
        }
      }
    }
  }
}
