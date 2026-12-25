// Paints OpenDive itself: a fluffy little diver. Every hair is painted by itself on a body with real depth, so it looks like a plush toy.
// This runs only when the figure changes: npm run figure. What it paints lies in the folder art, and the apps for the Mac and for Windows move those parts.
//
// A box of 100 by 100 holds all of it: x to the right, y down, z towards you. The parts are maps, not pictures: red says how light a place is,
// green which material it is (in the face the pale fur, on the mask the glass), blue how rosy it is. The app gives them the colours you have chosen.
import AppKit
import simd

typealias V = SIMD3<Double>
func mix(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }
func clamp(_ x: Double) -> Double { min(1, max(0, x)) }
func smooth(_ a: Double, _ b: Double, _ x: Double) -> Double { let t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

/// The same numbers every time, so that the figure never changes by itself.
struct Dice {
  var s: UInt64
  mutating func next() -> Double { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; z ^= z >> 31; return Double(z >> 11) / 9007199254740992 }
  mutating func bell() -> Double { next() + next() + next() + next() - 2 }
}
/// Soft noise, so that hairs next to each other look alike.
func grain(_ x: Double, _ y: Double, _ seed: Double) -> Double {
  func h(_ i: Double, _ j: Double) -> Double { let v = sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return v - v.rounded(.down) }
  let i = x.rounded(.down), j = y.rounded(.down), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j)
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v) * 2 - 1
}

// MARK: The body, as distances to its skin

func ball(_ p: V, _ c: V, _ r: V) -> Double { let a = simd_length((p - c) / r), b = simd_length((p - c) / (r * r)); return b < 1e-9 ? -r.min() : a * (a - 1) / b }
func pill(_ p: V, _ a: V, _ b: V, _ ra: Double, _ rb: Double) -> Double { let ab = b - a, t = clamp(simd_dot(p - a, ab) / simd_dot(ab, ab)); return simd_length(p - a - ab * t) - mix(ra, rb, t) }
func melt(_ a: Double, _ b: Double, _ k: Double) -> Double { let h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4 }

enum Form {
  static func body(_ p: V) -> Double {
    let q = V(50 + abs(p.x - 50), p.y, p.z), trunk = melt(ball(p, V(50, 40.5, 0), V(29, 25.8, 25.5)), ball(p, V(50, 67, 0), V(24.5, 19.5, 22)), 11)
    return melt(trunk, pill(q, V(60.6, 77, 2), V(61.8, 87.6, 5), 8.7, 7.6), 5)
  }
  /// The left arm. The right one is the same the other way round.
  static let shoulder = V(29.5, 61, 12), hand = V(18.6, 74.5, 16)
  static func arm(_ p: V) -> Double { pill(p, shoulder, hand, 4.7, 6.1) }
  static func other(_ p: V) -> V { V(100 - p.x, p.y, p.z) }
  /// Where the pale fur of the face is, from 1 inside to 0 outside, and where the cheeks are.
  static func face(_ p: V) -> Double {
    let dx = abs(p.x - 50) / 22.4, dy = (p.y - 44.4) / (p.y < 44.4 ? 16.5 : 15.8), n = 2.45
    return 1 - smooth(0.90, 1.08, pow(pow(dx, n) + pow(abs(dy), n), 1 / n) + grain(p.x * 0.35, p.y * 0.35, 5) * 0.05)
  }
  static func cheek(_ p: V) -> Double { let dx = abs(p.x - 50) - 16.6, dy = p.y - 51.6; return exp(-(dx * dx / 15 + dy * dy / 9.5)) }
  /// The light a place gets less of, because something is near it.
  static func shade(_ p: V) -> Double {
    let between = 1 - 0.5 * exp(-pow((p.x - 50) / 2.4, 2)) * smooth(77, 84, p.y), bottom = 1 - 0.24 * smooth(72, 93, p.y), chin = 1 - 0.16 * exp(-pow((p.y - 62.5) / 3.6, 2)) * exp(-pow((p.x - 50) / 16, 2))
    func below(_ p: V) -> Double { 1 - 0.36 * exp(-max(0, pill(V(p.x, p.y, 0), V(shoulder.x, shoulder.y, 0), V(hand.x, hand.y, 0), 4.7, 6.1)) / 2.4) * smooth(65, 72, p.y) }
    return between * bottom * chin * below(p) * below(other(p))
  }
}

// MARK: The sheet

final class Sheet {
  let c: CGContext, px: Int
  init(_ px: Int) {
    self.px = px
    c = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.translateBy(x: 0, y: CGFloat(px)); c.scaleBy(x: CGFloat(px) / 100, y: -CGFloat(px) / 100); c.setLineCap(.round); c.setLineJoin(.round)
  }
  /// Saves the part of it that is given in the measures of the figure.
  func save(_ box: CGRect, _ to: String) {
    let k = CGFloat(px) / 100, cut = c.makeImage()!.cropping(to: CGRect(x: box.minX * k, y: box.minY * k, width: box.width * k, height: box.height * k))!
    try! NSBitmapImageRep(cgImage: cut).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: to))
  }
}
/// How light a place is, how much of the second material it has, and how rosy it is.
func ink(_ light: Double, _ other: Double = 0, _ rosy: Double = 0, _ alpha: Double = 1) -> CGColor { CGColor(srgbRed: clamp(light), green: clamp(other), blue: clamp(rosy), alpha: alpha) }

// MARK: Fur

struct Coat {
  var body: (V) -> Double, box: CGRect, seed: UInt64
  /// How far the hairs stand apart, how thick and how long they are, how much they stand up, and how light the skin below is.
  var gap: Double, thick: Double, long: Double, stand = 0.62, skin = 0.62
  /// Where they are combed to, and how much shorter they are at a place.
  var comb: (V) -> V = { _ in V(0, 1, 0) }, length: (V) -> Double = { _ in 1 }
  var shade: (V) -> Double = { _ in 1 }
  /// How many of them are there. Where the coat grows thin, what is below shows through.
  var keep: (V) -> Double = { _ in 1 }
  /// Only the body has a face.
  var face = false
}
private let sun = simd_normalize(V(-0.42, -0.78, 0.62))

func grow(_ s: Sheet, _ k: Coat) {
  struct Hair { let root: V, n: V, order: Double }
  func find(_ x: Double, _ y: Double) -> V? { var p = V(x, y, 70); for _ in 0..<90 { let d = k.body(p); if d < 0.02 { return p }; p.z -= max(0.02, d * 0.9); if p.z < -60 { return nil } }; return nil }
  func normal(_ p: V) -> V { let e = 0.05; func d(_ v: V) -> Double { k.body(p + v) - k.body(p - v) }; return simd_normalize(V(d(V(e, 0, 0)), d(V(0, e, 0)), d(V(0, 0, e)))) }
  var dice = Dice(s: k.seed), hairs: [Hair] = []
  for y in stride(from: k.box.minY, to: k.box.maxY, by: k.gap) {
    for x in stride(from: k.box.minX, to: k.box.maxX, by: k.gap) {
      guard let p = find(x + dice.next() * k.gap, y + dice.next() * k.gap), dice.next() < k.keep(p) else { continue }
      // On the sides, where the body turns away, more hairs lie behind each other.
      let n = normal(p), many = min(4, 1 / max(0.12, n.z)), count = Int(many) + (dice.next() < many - many.rounded(.down) ? 1 : 0)
      for i in 0..<count { let q = i == 0 ? p : p + V(dice.bell() * 0.3, dice.bell() * 0.3, -Double(i) * 0.6); hairs.append(Hair(root: q, n: n, order: q.y + dice.bell() * 0.9 + (n.z < 0.25 ? 3 : 0))) }
    }
  }
  // From the lowest to the highest, like tiles on a roof.
  hairs.sort { $0.order > $1.order }
  /// The colour of a hair whose root gets that much light, from there to its tip.
  func paint(_ p: V, _ lit: Double, _ pale: Bool) -> (Double) -> CGColor {
    if pale { let rosy = clamp(Form.cheek(p) * 1.05), t = pow(lit, 1.2) * 0.98 + 0.17; return { ink(t - 0.08 + 0.13 * $0, 1, rosy) } }
    let t = pow(lit, 1.25) * 0.92 + 0.02 - (p.y - 50) * 0.0010; return { ink(t - 0.13 + 0.23 * $0) }
  }
  // The skin first, so that nothing shines through.
  for h in hairs where k.keep(h.root) > 0.92 { s.c.setFillColor(paint(h.root, k.skin * k.shade(h.root), k.face && Form.face(h.root) > 0.5)(0.2)); s.c.fillEllipse(in: CGRect(x: h.root.x - k.gap * 1.1, y: h.root.y - k.gap * 1.1, width: k.gap * 2.2, height: k.gap * 2.2)) }
  for h in hairs {
    let g = k.comb(h.root), along = simd_normalize(g - h.n * simd_dot(g, h.n)), side = simd_cross(h.n, along), lean = grain(h.root.x * 0.22, h.root.y * 0.22, 3) * 0.75 + dice.bell() * 0.42
    let d = simd_normalize(h.n * k.stand + along * 0.62 + side * lean), long = k.long * k.length(h.root) * (0.72 + 0.5 * dice.next())
    func at(_ u: Double) -> CGPoint { let p = h.root + (d * u + along * 0.34 * u * u) * long; return CGPoint(x: p.x, y: p.y) }
    // Soft light from the upper left, and hair lets a little of it through from behind.
    let soft = pow(clamp(simd_dot(simd_normalize(h.n + d * 0.35), sun) * 0.5 + 0.5), 1.35), rim = pow(1 - clamp(h.n.z), 2.4)
    let lit = clamp((0.10 + 0.86 * soft + 0.16 * rim * (h.n.y < 0.2 ? 1 : 0.35)) * k.shade(h.root) + grain(h.root.x * 0.5, h.root.y * 0.5, 11) * 0.045 + dice.bell() * 0.055)
    let color = paint(h.root, lit, k.face && Form.face(h.root) > dice.next())
    for (a, b, w) in [(0, 0.34, 1), (0.34, 0.68, 0.78), (0.68, 1, 0.46)] {
      let p = at(a), m = at((a + b) / 2), q = at(b)
      s.c.setStrokeColor(color((a + b) / 2)); s.c.setLineWidth(k.thick * w)
      s.c.move(to: p); s.c.addQuadCurve(to: q, control: CGPoint(x: 2 * m.x - (p.x + q.x) / 2, y: 2 * m.y - (p.y + q.y) / 2)); s.c.strokePath()
    }
  }
}
/// `fine`: hairs that are so many times thicker, and fewer, for the size of the logo.
func body(_ s: Sheet, _ fine: Double) {
  var k = Coat(body: Form.body, box: CGRect(x: 15, y: 10, width: 70, height: 88), seed: 7, gap: 0.36 * fine, thick: 0.27 * fine, long: 4)
  k.face = true; k.shade = Form.shade
  // In the face it is short like velvet. Everywhere it is combed down and a little to the sides.
  k.length = { mix(1, 0.42, Form.face($0)) }
  k.comb = { V(($0.x - 50) * mix(0.012, 0.045, Form.face($0)), 1, 0) }
  grow(s, k)
}
func arm(_ s: Sheet, _ fine: Double, right: Bool) {
  func own(_ p: V) -> V { right ? Form.other(p) : p }
  var k = Coat(body: { Form.arm(own($0)) }, box: CGRect(x: right ? 62 : 8, y: 52, width: 30, height: 34), seed: right ? 21 : 20, gap: 0.34 * fine, thick: 0.26 * fine, long: 3.6, stand: 0.5, skin: 0.5)
  // It grows out of the body: towards the shoulder there are fewer and fewer hairs of its own.
  k.keep = { let p = own($0), x = Form.shoulder.x - p.x; return smooth(58.5, 66.5, p.y + x * (x < 0 ? 1.05 : 0.5)) }
  k.comb = { _ in V(right ? 0.5 : -0.5, 1, 0) }
  k.shade = { 1 - 0.20 * smooth(74, 82, $0.y) }
  grow(s, k)
}
/// Three locks on top that fall to one side like a small wave. The hairs of each stand apart at its root and meet at its tip.
func curl(_ s: Sheet, _ fine: Double) {
  func lock(_ root: CGPoint, _ half: Double, _ by: CGPoint, _ tip: CGPoint, _ many: Double, _ seed: UInt64, _ tone: Double) {
    var d = Dice(s: seed), hairs: [(order: Double, line: [CGPoint], tone: Double)] = []
    let far = hypot(tip.x - root.x, tip.y - root.y), side = CGVector(dx: -(tip.y - root.y) / far, dy: (tip.x - root.x) / far)
    for _ in 0..<Int(many / (fine * fine)) {
      let u = max(-1, min(1, d.bell() * 0.75)), end = 0.70 + 0.34 * d.next()
      let line = (0...8).map { i -> CGPoint in
        // It is widest a little above its root and then grows thin, like a drop.
        let v = Double(i) / 8 * end, o = 1 - v, wide = half * u * (1 - pow(v, 2.2)) * (1 + 0.35 * sin(v * .pi)) + d.bell() * 0.05
        return CGPoint(x: o * o * root.x + 2 * v * o * by.x + v * v * tip.x + side.dx * wide, y: o * o * root.y + 2 * v * o * by.y + v * v * tip.y + side.dy * wide)
      }
      hairs.append((abs(u) + d.next() * 0.5, line, tone + 0.17 * u + d.bell() * 0.08))
    }
    for h in hairs.sorted(by: { $0.order > $1.order }) {
      for i in 0..<8 { let v = Double(i) / 8; s.c.setStrokeColor(ink(h.tone - 0.20 + 0.38 * v)); s.c.setLineWidth(mix(0.58, 0.20, v) * fine); s.c.move(to: h.line[i]); s.c.addLine(to: h.line[i + 1]); s.c.strokePath() }
    }
  }
  lock(CGPoint(x: 54, y: 18), 2.3, CGPoint(x: 55.6, y: 11.6), CGPoint(x: 62, y: 10.4), 200, 81, 0.48)
  lock(CGPoint(x: 46, y: 18), 2.2, CGPoint(x: 44.4, y: 12.4), CGPoint(x: 39.8, y: 10.2), 200, 82, 0.62)
  lock(CGPoint(x: 49.8, y: 18.5), 3.7, CGPoint(x: 46.4, y: 5.8), CGPoint(x: 57.2, y: 2.8), 420, 83, 0.60)
}

// MARK: The diving mask and the snorkel

private func shine(_ c: CGContext, _ p: CGPath, _ colors: [CGColor], _ stops: [CGFloat], from: CGPoint, to: CGPoint) {
  c.saveGState(); c.addPath(p); c.clip()
  c.drawLinearGradient(CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: colors as CFArray, locations: stops)!, start: from, end: to, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
  c.restoreGState()
}
/// Its middle is at 50, 50 here. The app puts it on the forehead or over the eyes.
enum Goggles {
  private static func shape(_ less: CGFloat) -> CGPath {
    let p = CGMutablePath(), w = 20.5 - less, h = 9.6 - less
    func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: 50 + w * x, y: 50 + h * y) }
    p.move(to: at(0, -0.94))
    for m in [CGFloat(1), -1] {
      let way: [(CGPoint, CGPoint, CGPoint)] = [(at(0.62 * m, -1.06), at(m, -0.86), at(m, -0.05)), (at(m, 0.72), at(0.80 * m, 1), at(0.46 * m, 0.96)), (at(0.22 * m, 0.93), at(0.16 * m, 0.50), at(0, 0.50))]
      if m > 0 { for (a, b, to) in way { p.addCurve(to: to, control1: a, control2: b) } } else { for (i, to) in [(2, way[1].2), (1, way[0].2), (0, at(0, -0.94))] { p.addCurve(to: to, control1: way[i].1, control2: way[i].0) } }
    }
    p.closeSubpath(); return p
  }
  /// The frame and the strap.
  static func rim(_ s: Sheet) {
    let c = s.c
    for m in [false, true] {
      c.saveGState(); if m { c.translateBy(x: 100, y: 0); c.scaleBy(x: -1, y: 1) }
      let end: CGFloat = 20, p = CGMutablePath()
      p.move(to: CGPoint(x: 33, y: 46.4)); p.addQuadCurve(to: CGPoint(x: end, y: 51.4), control: CGPoint(x: end + 5, y: 46.4))
      p.addLine(to: CGPoint(x: end - 0.4, y: 56)); p.addQuadCurve(to: CGPoint(x: 33, y: 52.8), control: CGPoint(x: end + 6, y: 51.6)); p.closeSubpath()
      c.beginTransparencyLayer(auxiliaryInfo: nil)
      shine(c, p, [ink(0.10), ink(0.40), ink(0.14)], [0, 0.35, 1], from: CGPoint(x: 30, y: 46), to: CGPoint(x: 29, y: 54))
      // Where it goes around the head, the fur covers it.
      c.setBlendMode(.destinationOut); c.setLineWidth(0.42)
      var d = Dice(s: 5)
      for _ in 0..<150 { let x = end - 1 + pow(d.next(), 2.2) * 4, y = 49 + d.next() * 9; c.setStrokeColor(ink(0, 0, 0, 0.9)); c.move(to: CGPoint(x: x, y: y)); c.addLine(to: CGPoint(x: x - 1.6 - d.next(), y: y + 2.2)); c.strokePath() }
      c.endTransparencyLayer(); c.restoreGState()
    }
    let out = shape(0), inn = shape(3.1)
    c.saveGState(); c.addPath(out); c.addPath(inn); c.clip(using: .evenOdd)
    shine(c, out, [ink(0.86), ink(0.56), ink(0.22)], [0, 0.42, 1], from: CGPoint(x: 44, y: 40), to: CGPoint(x: 54, y: 60))
    c.saveGState(); c.setStrokeColor(ink(1, 0, 0, 0.85)); c.setLineWidth(1); c.translateBy(x: 0.25, y: 0.55); c.addPath(out); c.strokePath(); c.restoreGState()
    c.setStrokeColor(ink(0.05, 0, 0, 0.75)); c.setLineWidth(1.5); c.addPath(inn); c.strokePath()
    c.restoreGState()
  }
  /// The glass. Over the eyes the app draws it see-through.
  static func pane(_ s: Sheet) {
    let inn = shape(2.9), c = s.c
    shine(c, inn, [ink(0, 1), ink(0.33, 1), ink(0.66, 1)], [0, 0.45, 1], from: CGPoint(x: 46, y: 41), to: CGPoint(x: 54, y: 59))
    c.saveGState(); c.addPath(inn); c.clip(); c.setStrokeColor(ink(0, 1, 0, 0.45)); c.setLineWidth(2.2); c.translateBy(x: 0, y: 0.9); c.addPath(inn); c.strokePath(); c.restoreGState()
  }
  /// What shines on the glass: two streaks, as on every window, and a little light from below.
  static func gleam(_ s: Sheet) {
    let c = s.c
    c.saveGState(); c.addPath(shape(3.3)); c.clip()
    for (x, w, a) in [(CGFloat(35.5), CGFloat(5.2), 0.62), (43, 1.9, 0.42)] {
      let p = CGMutablePath(); p.addLines(between: [CGPoint(x: x + 5.4, y: 38), CGPoint(x: x + 5.4 + w, y: 38), CGPoint(x: x - 3 + w, y: 62), CGPoint(x: x - 3, y: 62)]); p.closeSubpath()
      shine(c, p, [ink(1, 1, 0, a), ink(1, 1, 0, a * 0.12)], [0, 1], from: CGPoint(x: x, y: 41), to: CGPoint(x: x, y: 58))
    }
    c.translateBy(x: 63, y: 57.4); c.scaleBy(x: 1, y: 0.45)
    c.drawRadialGradient(CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: [ink(1, 1, 0, 0.34), ink(1, 1, 0, 0)] as CFArray, locations: [0, 1])!, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 7, options: [])
    c.restoreGState()
  }
}
/// It stands behind the head on the right while the agent is under water.
func snorkel(_ s: Sheet) {
  let c = s.c, p = CGMutablePath()
  p.move(to: CGPoint(x: 78, y: 52)); p.addCurve(to: CGPoint(x: 84.4, y: 30), control1: CGPoint(x: 85, y: 48), control2: CGPoint(x: 85, y: 40)); p.addLine(to: CGPoint(x: 83.2, y: 9))
  c.setLineCap(.butt)
  for (w, l, x) in [(CGFloat(5.6), 0.12, CGFloat(0)), (4.8, 0.42, 0), (2.4, 0.66, -0.9), (0.9, 1, -1.3)] { c.saveGState(); c.translateBy(x: x, y: 0); c.setLineWidth(w); c.setStrokeColor(ink(l)); c.addPath(p); c.strokePath(); c.restoreGState() }
  // Its coloured end, in the colour of the glass.
  let top = CGPath(roundedRect: CGRect(x: 79.4, y: 2.6, width: 7.4, height: 8.8), cornerWidth: 2.6, cornerHeight: 2.6, transform: nil)
  shine(c, top, [ink(0.95, 1), ink(0.50, 1), ink(0.10, 1)], [0, 0.4, 1], from: CGPoint(x: 79.4, y: 5), to: CGPoint(x: 86.8, y: 7))
  c.setLineCap(.round)
}

@main struct Figure {
  static func main() {
    let out = CommandLine.arguments[1]
    // Each part and the box it is cut out of. Multiples of 5 are whole pixels in both sizes. These boxes are also in native/Figure.swift and windows/ui/figure.ts.
    let parts: [(String, CGRect, (Sheet, Double) -> Void)] = [
      ("body", CGRect(x: 10, y: 5, width: 80, height: 95), body), ("left", CGRect(x: 5, y: 50, width: 35, height: 40), { arm($0, $1, right: false) }), ("right", CGRect(x: 60, y: 50, width: 35, height: 40), { arm($0, $1, right: true) }),
      ("curl", CGRect(x: 35, y: 0, width: 30, height: 25), curl), ("rim", CGRect(x: 15, y: 35, width: 70, height: 30), { s, _ in Goggles.rim(s) }), ("pane", CGRect(x: 25, y: 35, width: 50, height: 30), { s, _ in Goggles.pane(s) }),
      ("gleam", CGRect(x: 25, y: 35, width: 50, height: 30), { s, _ in Goggles.gleam(s) }), ("snorkel", CGRect(x: 75, y: 0, width: 15, height: 55), { s, _ in snorkel(s) }),
    ]
    // One size for the logo, one for the window and the icon.
    for (size, px, fine) in [("small", 240, 1.6), ("large", 1000, 1.0)] { for (name, box, paint) in parts { let s = Sheet(px); paint(s, fine); s.save(box, "\(out)/\(name)-\(size).png") } }
  }
}
