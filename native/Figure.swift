import SwiftUI

// OpenDive itself: a fluffy little diver. Its fur was painted hair by hair beforehand, see scripts/figure.swift. Here the painted parts get
// the colours you have chosen and are put together: where its arms, its mask and its eyes are at one moment. How it moves is in Logo.swift.
// This file needs nothing else from the app, because the icon in the Dock is drawn with it too.

enum Figure {
  // MARK: Its colours

  /// From dark to light: the fur, the frame of the mask, the glass, and the fur of its face. And the edge of the bubbles it breathes out.
  struct Wear { let fur: [UInt32], rim: [UInt32], glass: [UInt32]; var face = Figure.pale, air: UInt32 = 0x409EFF }
  static let cream = Wear(fur: [0x8A5638, 0xC08A63, 0xE2B48C, 0xF2CDA8, 0xFBE2C8, 0xFFF5E9], rim: [0x4A2A1C, 0x7E4B32, 0xA96B48, 0xD29A74, 0xF6E0CC], glass: [0x5A3524, 0xA8714F, 0xE8BE9A, 0xFFF6EC], face: [0xB58F78, 0xDCC3B2, 0xF3E7DC, 0xFCF7F2, 0xFFFFFE], air: 0xC98B62)
  static let snow = Wear(fur: [0x8E857F, 0xBDB4AD, 0xDED7D1, 0xF1EDE9, 0xFBF9F7, 0xFFFFFF], rim: [0x7A4228, 0xB86C47, 0xE0946C, 0xF3BE9F, 0xFFEBDD], glass: [0x4B4643, 0x857C76, 0xC9C0B9, 0xFBF8F5], face: [0xBE8A6C, 0xE2B596, 0xF6D5BD, 0xFFE8D8, 0xFFF6EE], air: 0xA79A90)
  static let lagoon = Wear(fur: [0x00424F, 0x006E7C, 0x0098A0, 0x18C0B8, 0x62E0CE, 0xC8FBEC], rim: [0xA83A12, 0xEE6A2C, 0xFF8F4D, 0xFFB684, 0xFFE6D2], glass: [0x0B4C78, 0x1D90CC, 0x77DCFF, 0xE8FBFF])
  static let violet = Wear(fur: [0x2A1080, 0x4B25C0, 0x6C40EE, 0x8F67FF, 0xB79AFF, 0xE6DBFF], rim: [0x0B7C74, 0x18B8A6, 0x3FDCC4, 0x8CF2DD, 0xE0FFF7], glass: [0x2C1C8C, 0x5C5CE6, 0x9FC2FF, 0xEFF6FF])
  static let rose = Wear(fur: [0x7E0B54, 0xB81C7E, 0xE63D9E, 0xFF6BB8, 0xFFA0D0, 0xFFDCEF], rim: [0x3A2AA8, 0x5D4BE0, 0x8272FF, 0xAEA2FF, 0xE8E4FF], glass: [0x40208C, 0x7E50E0, 0xC9A8FF, 0xF6EEFF])
  static let coral = Wear(fur: [0x8A1220, 0xC62A30, 0xF24B45, 0xFF7562, 0xFFA48C, 0xFFDCCB], rim: [0x07597E, 0x0E8FC0, 0x2FB9E6, 0x7FDDF8, 0xDDF8FF], glass: [0x0A3C80, 0x1C7FD0, 0x72D2FF, 0xE6FAFF])
  static let graphite = Wear(fur: [0x11151D, 0x272E3A, 0x434C5B, 0x667184, 0x97A2B3, 0xDCE3EC], rim: [0x8C6A00, 0xD8A800, 0xFFCF1F, 0xFFE169, 0xFFF6CC], glass: [0x10253F, 0x2C5A86, 0x7FB2DC, 0xE9F6FF])
  /// The fur of its face, and where that is rosy.
  fileprivate static let pale: [UInt32] = [0x7F92C9, 0xAEBDE4, 0xD9E1F5, 0xF6F4F3, 0xFFFEFC], blush: [UInt32] = [0xC25F86, 0xEE7F9C, 0xFF9BAA, 0xFFB4BB, 0xFFD6D6]
  /// 256 steps from the first colour to the last, three bytes each.
  private static func steps(_ all: [UInt32]) -> [Int] {
    (0..<256).flatMap { i -> [Int] in
      let x = Double(i) / 255 * Double(all.count - 1), k = min(all.count - 2, Int(x)), f = x - Double(k)
      return [16, 8, 0].map { s in Int((Double(all[k] >> s & 255) * (1 - f) + Double(all[k + 1] >> s & 255) * f).rounded()) }
    }
  }

  // MARK: Its parts

  /// Each with the box it was cut out of, in a space of 100 by 100, as in scripts/figure.swift.
  enum Part: String, CaseIterable {
    case body, left, right, curl, rim, pane, gleam, snorkel
    var box: CGRect {
      switch self {
      case .body: CGRect(x: 10, y: 5, width: 80, height: 95)
      case .left: CGRect(x: 5, y: 50, width: 35, height: 40)
      case .right: CGRect(x: 60, y: 50, width: 35, height: 40)
      case .curl: CGRect(x: 35, y: 0, width: 30, height: 25)
      case .rim: CGRect(x: 15, y: 35, width: 70, height: 30)
      case .pane, .gleam: CGRect(x: 25, y: 35, width: 50, height: 30)
      case .snorkel: CGRect(x: 75, y: 0, width: 15, height: 55)
      }
    }
  }
  /// The folder with what was painted: in the app, or where the tools that draw pictures say.
  static var folder = Bundle.main.resourceURL.map { $0.appendingPathComponent("art") }.flatMap { FileManager.default.fileExists(atPath: $0.path) ? $0 : nil } ?? URL(fileURLWithPath: ProcessInfo.processInfo.environment["OPENDIVE_ART"] ?? "art")

  /// All parts in one set of colours, exactly as large as they are shown.
  final class Parts {
    fileprivate var all: [Part: (image: Image, box: CGRect)] = [:]
    fileprivate let wear: Wear
    /// Nothing is missing.
    var whole: Bool { all.count == Part.allCases.count }
    fileprivate init(_ w: Wear, _ px: Int) {
      wear = w
      let unit = CGFloat(px) / 100, size = px > 240 ? "large" : "small", space = CGColorSpace(name: CGColorSpace.sRGB)!, how = CGImageAlphaInfo.premultipliedLast.rawValue
      for p in Part.allCases {
        guard let file = CGImageSourceCreateWithURL(Figure.folder.appendingPathComponent("\(p.rawValue)-\(size).png") as CFURL, nil), let map = CGImageSourceCreateImageAtIndex(file, 0, nil), let dyed = Figure.dye(map, p, w) else { continue }
        // Whole pixels, a little more than the box where that does not come out even.
        let wide = Int((p.box.width * unit).rounded(.up)), high = Int((p.box.height * unit).rounded(.up))
        guard let c = CGContext(data: nil, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: how) else { continue }
        c.interpolationQuality = .high
        c.draw(dyed, in: CGRect(x: 0, y: CGFloat(high) - p.box.height * unit, width: p.box.width * unit, height: p.box.height * unit))
        if let i = c.makeImage() { all[p] = (Image(decorative: i, scale: 1), CGRect(x: p.box.minX, y: p.box.minY, width: CGFloat(wide) / unit, height: CGFloat(high) / unit)) }
      }
    }
  }
  /// The painted parts are maps: red says how light a place is, green how much of the second material it has, and blue how rosy it is.
  private static func dye(_ map: CGImage, _ p: Part, _ w: Wear) -> CGImage? {
    let wide = map.width, high = map.height, first = steps(p == .rim || p == .snorkel ? w.rim : w.fur), second = steps(p == .body ? w.face : p == .gleam ? [0xFFFFFF, 0xFFFFFF] : w.glass), third = steps(blush)
    guard let c = CGContext(data: nil, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: wide * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let data = c.data else { return nil }
    c.draw(map, in: CGRect(x: 0, y: 0, width: wide, height: high))
    let v = data.assumingMemoryBound(to: UInt8.self)
    first.withUnsafeBufferPointer { a in second.withUnsafeBufferPointer { b in third.withUnsafeBufferPointer { r in
      for i in stride(from: 0, to: wide * high * 4, by: 4) {
        let alpha = Int(v[i + 3])
        if alpha == 0 { continue }
        let light = min(255, Int(v[i]) * 255 / alpha) * 3, other = min(255, Int(v[i + 1]) * 255 / alpha), rosy = min(255, Int(v[i + 2]) * 255 / alpha)
        for k in 0..<3 {
          let up = (b[light + k] * (255 - rosy) + r[light + k] * rosy) / 255
          v[i + k] = UInt8((a[light + k] * (255 - other) + up * other) / 255 * alpha / 255)
        }
      }
    } } }
    return c.makeImage()
  }
  private static var made: [(key: String, parts: Parts)] = []
  /// Made once for every size and colour that is on the screen.
  static func parts(_ w: Wear, side: CGFloat, scale: CGFloat = 2) -> Parts {
    let px = max(8, Int((side * scale).rounded())), key = "\(px) \(w.fur[2])"
    if let i = made.firstIndex(where: { $0.key == key }) { return made[i].parts }
    let p = Parts(w, px)
    made.append((key, p)); if made.count > 14 { made.removeFirst() }
    return p
  }

  // MARK: One moment

  struct Pose {
    /// Where it looks, from -1 to 1.
    var lookX = 0.0, lookY = 0.0
    /// How far it is from its place, up being less than 0, how far it leans in degrees, and how wide and high it is just now.
    var x = 0.0, y = 0.0, lean = 0.0, wide = 1.0, high = 1.0
    /// How far its arms are raised, and which way its curl swings, in degrees.
    var left = 0.0, right = 0.0, curl = 0.0
    /// The mask: 0 on its forehead, 1 over its eyes. The snorkel: 1 is there.
    var mask = 0.0, under = 0.0
    /// 0 is closed, 1 is open. From 0.5 on `joy` its eyes laugh. `awe` makes them larger.
    var eyes = 1.0, joy = 0.0, awe = 0.0
    /// -1 sad, 1 happy, and how far its mouth is open.
    var smile = 1.0, open = 0.0
    /// A light that runs over the glass, from 0 to 1, and seconds, for the bubbles.
    var light = -1.0, t = 0.0
    /// It comes up out of what it stands on, so what is below that is not drawn.
    var rising = false
  }
  /// Where it stands.
  static let floor = 98.0

  static func draw(_ base: GraphicsContext, side: CGFloat, _ p: Pose, _ parts: Parts, shadow: Double = 1) {
    var c = base
    c.scaleBy(x: side / 100, y: side / 100)
    // On the ground: smaller and paler the higher it jumps.
    let up = max(0, min(1, -p.y / 26))
    if shadow > 0 {
      var g = c
      g.translateBy(x: 50 + p.x * 0.7, y: floor - 0.4); g.scaleBy(x: 1, y: 0.16)
      let r = 29 - 9 * up
      g.fill(Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2)), with: .radialGradient(Gradient(colors: [.black.opacity(0.34), .black.opacity(0.18), .clear]), center: .zero, startRadius: 0, endRadius: r))
    }
    if p.rising { c.clip(to: Path(CGRect(x: -80, y: -120, width: 260, height: 120 + floor))) }
    c.translateBy(x: 50 + p.x, y: floor + p.y); c.rotate(by: .degrees(p.lean)); c.scaleBy(x: p.wide, y: p.high); c.translateBy(x: -50, y: -floor)
    func put(_ k: Part, _ g: GraphicsContext) { if let q = parts.all[k] { g.draw(q.image, in: q.box) } }
    func turned(_ at: CGPoint, _ by: Double) -> GraphicsContext { var g = c; g.translateBy(x: at.x, y: at.y); g.rotate(by: .degrees(by)); g.translateBy(x: -at.x, y: -at.y); return g }

    if p.under > 0.01 { var g = c; g.opacity = min(1, p.under * 1.6); g.translateBy(x: 2.6 * p.lookX, y: 26 * (1 - p.under)); put(.snorkel, g) }
    put(.curl, turned(CGPoint(x: 49.8, y: 19), p.curl))
    put(.body, c)
    face(c, p, hue(parts.wear.face[0]))

    // The mask. It is on its head, so it turns with it.
    let m = max(0, min(1.1, p.mask))
    var g = c
    g.translateBy(x: 50 + 3.6 * p.lookX, y: 25 + 19.6 * m + 2.2 * p.lookY); g.rotate(by: .degrees(-2.6 * (1 - m))); g.scaleBy(x: 0.88 + 0.06 * m, y: 0.84 + 0.34 * m); g.translateBy(x: -50, y: -50)
    var d = g; d.opacity = 0.24; d.fill(Path(ellipseIn: CGRect(x: 30, y: 45, width: 40, height: 17)), with: .radialGradient(Gradient(colors: [hue(parts.wear.fur[0]).opacity(0.9), hue(parts.wear.fur[0]).opacity(0)]), center: CGPoint(x: 50, y: 53), startRadius: 6, endRadius: 20))
    // Over its eyes the glass is clear.
    var pane = g; pane.opacity = 1 - 0.74 * min(1, m); put(.pane, pane)
    if p.light > 0, p.light < 1 {
      // Only where there is glass.
      var l = g; l.clipToLayer { put(.pane, $0) }
      let x = 26 + 50 * p.light
      l.fill(Path { $0.addLines([CGPoint(x: x + 5, y: 38), CGPoint(x: x + 12, y: 38), CGPoint(x: x + 3, y: 62), CGPoint(x: x - 4, y: 62)]); $0.closeSubpath() }, with: .color(.white.opacity(0.62)))
    }
    var gleam = g; gleam.opacity = 1 - 0.55 * min(1, m); put(.gleam, gleam); put(.rim, g)

    put(.left, turned(CGPoint(x: 29.5, y: 61), p.left)); put(.right, turned(CGPoint(x: 70.5, y: 61), -p.right))
    // Out of the snorkel.
    if p.under > 0.6 {
      for i in 0..<3 {
        let n = Double(i), u = (p.t * 0.62 + n / 3).truncatingRemainder(dividingBy: 1)
        var b = c; b.opacity = min(1, u * 7) * min(1, (1 - u) * 3) * (p.under - 0.6) / 0.4
        bubble(b, 83.4 + 2.6 * p.lookX + 2.4 * sin(p.t * 2.1 + n * 2), 1 - 24 * u, 3.6 + 2.6 * (n * 0.618).truncatingRemainder(dividingBy: 1) + 1.6 * u, edge: hue(parts.wear.air))
      }
    }
  }

  private static func hue(_ x: UInt32) -> Color { Color(.sRGB, red: Double(x >> 16 & 255) / 255, green: Double(x >> 8 & 255) / 255, blue: Double(x & 255) / 255) }
  private static let dark = Color(.sRGB, red: 0.102, green: 0.129, blue: 0.251)
  /// Its eyes, its mouth and its cheeks lie on a round head: they turn with it.
  private static func face(_ c: GraphicsContext, _ p: Pose, _ shade: Color) {
    let turn = p.lookX * 0.20, nod = p.lookY * 0.15, round = 25.0
    func at(_ side: Double, _ y: Double) -> (x: Double, y: Double, wide: Double) { (50 + round * sin(side + turn), y + round * sin(nod), cos(side + turn) / cos(side)) }
    if p.joy > 0 {
      for s in [-1.0, 1.0] { let q = at(s * 0.72, 51.4); var g = c; g.opacity = 0.5 * min(1, p.joy); g.fill(Path(ellipseIn: CGRect(x: q.x - 5.4, y: q.y - 3.8, width: 10.8, height: 7.6)), with: .radialGradient(Gradient(colors: [Color(.sRGB, red: 1, green: 0.45, blue: 0.55), Color(.sRGB, red: 1, green: 0.45, blue: 0.55, opacity: 0)]), center: CGPoint(x: q.x, y: q.y), startRadius: 0, endRadius: 5.4)) }
    }
    for s in [-1.0, 1.0] {
      // Under the mask they are a little closer together.
      let q = at(s * (0.511 - 0.05 * p.mask), 44.4), r = 3.7 * (1 + 0.14 * p.awe), w = r * q.wide, line = StrokeStyle(lineWidth: 1.75, lineCap: .round, lineJoin: .round)
      if p.joy > 0.5 { c.stroke(Path { $0.move(to: CGPoint(x: q.x - w * 0.95, y: q.y + 1.3)); $0.addQuadCurve(to: CGPoint(x: q.x + w * 0.95, y: q.y + 1.3), control: CGPoint(x: q.x, y: q.y - 6.4)) }, with: .color(dark), style: line); continue }
      let open = p.eyes * (1 - p.joy)
      if open < 0.16 { c.stroke(Path { $0.move(to: CGPoint(x: q.x - w * 0.9, y: q.y + 0.2)); $0.addQuadCurve(to: CGPoint(x: q.x + w * 0.9, y: q.y + 0.2), control: CGPoint(x: q.x, y: q.y + 4.4)) }, with: .color(dark), style: line); continue }
      var g = c
      g.translateBy(x: q.x, y: q.y + 1.2 * (1 - open)); g.scaleBy(x: w / 3.7, y: r / 3.7 * open)
      // The fur around it is a little darker.
      g.fill(Path(ellipseIn: CGRect(x: -6.3, y: -6, width: 12.6, height: 14)), with: .radialGradient(Gradient(colors: [shade.opacity(0.34), shade.opacity(0)]), center: CGPoint(x: 0, y: 0.9), startRadius: 2, endRadius: 6.3))
      g.fill(Path(ellipseIn: CGRect(x: -3.7, y: -4.22, width: 7.4, height: 8.44)), with: .radialGradient(Gradient(stops: [.init(color: Color(.sRGB, red: 0.228, green: 0.275, blue: 0.4), location: 0), .init(color: Color(.sRGB, red: 0.063, green: 0.075, blue: 0.122), location: 0.55), .init(color: Color(.sRGB, red: 0.02, green: 0.024, blue: 0.043), location: 1)]), center: CGPoint(x: 0, y: 2.8), startRadius: 0, endRadius: 5.4))
      // The light in it stays where the lamp is, so it moves a little against the eye.
      g.fill(Path(ellipseIn: CGRect(x: -2.07 - 0.5 * p.lookX, y: -2.96 - 0.4 * p.lookY, width: 2.66, height: 2.66)), with: .color(.white.opacity(0.97)))
      g.fill(Path(ellipseIn: CGRect(x: 0.81 - 0.3 * p.lookX, y: 1.26, width: 1.26, height: 1.26)), with: .color(.white.opacity(0.55)))
    }
    // Below the mask there is still a smile.
    let q = at(0, 49.4 + 4.6 * p.mask), w = (3.5 + 0.5 * p.open) * q.wide, s = p.smile
    if p.open < 0.06 {
      c.stroke(Path { $0.move(to: CGPoint(x: q.x - w, y: q.y + 1.2 - 1.2 * s)); $0.addCurve(to: CGPoint(x: q.x + w, y: q.y + 1.2 - 1.2 * s), control1: CGPoint(x: q.x - w * 0.55, y: q.y + 1.2 + 1.7 * s), control2: CGPoint(x: q.x + w * 0.55, y: q.y + 1.2 + 1.7 * s)) }, with: .color(dark), style: StrokeStyle(lineWidth: 1.15, lineCap: .round))
      return
    }
    let deep = 1.6 + 6.4 * min(1, p.open), mouth = Path { $0.move(to: CGPoint(x: q.x - w, y: q.y - 0.2)); $0.addQuadCurve(to: CGPoint(x: q.x + w, y: q.y - 0.2), control: CGPoint(x: q.x, y: q.y + 0.9)); $0.addCurve(to: CGPoint(x: q.x - w, y: q.y - 0.2), control1: CGPoint(x: q.x + w * 0.95, y: q.y + deep), control2: CGPoint(x: q.x - w * 0.95, y: q.y + deep)) }
    c.fill(mouth, with: .color(Color(.sRGB, red: 0.33, green: 0.06, blue: 0.17)))
    var g = c; g.clip(to: mouth); g.fill(Path(ellipseIn: CGRect(x: q.x - w * 0.72, y: q.y + deep * 0.42, width: w * 1.44, height: deep * 0.8)), with: .color(Color(.sRGB, red: 1, green: 0.48, blue: 0.56)))
    c.stroke(mouth, with: .color(dark), style: StrokeStyle(lineWidth: 0.9, lineJoin: .round))
  }

  /// Its head in one colour, for the menu bar, in a box of 100 by 100: a curl, a fluffy head, and in the face two eyes.
  static func plain(_ c: GraphicsContext, side: CGFloat, _ color: Color, works: Bool = false) {
    var g = c
    g.scaleBy(x: side / 100, y: side / 100)
    var head = Path { p in
      p.move(to: CGPoint(x: 44, y: 20)); p.addCurve(to: CGPoint(x: 66, y: 2), control1: CGPoint(x: 42, y: 8), control2: CGPoint(x: 52, y: 1)); p.addCurve(to: CGPoint(x: 60, y: 20), control1: CGPoint(x: 58, y: 7), control2: CGPoint(x: 57, y: 14))
      p.addCurve(to: CGPoint(x: 95, y: 58), control1: CGPoint(x: 82, y: 22), control2: CGPoint(x: 95, y: 38)); p.addCurve(to: CGPoint(x: 50, y: 97), control1: CGPoint(x: 95, y: 84), control2: CGPoint(x: 76, y: 97))
      p.addCurve(to: CGPoint(x: 5, y: 58), control1: CGPoint(x: 24, y: 97), control2: CGPoint(x: 5, y: 84)); p.addCurve(to: CGPoint(x: 44, y: 20), control1: CGPoint(x: 5, y: 38), control2: CGPoint(x: 20, y: 22)); p.closeSubpath()
    }
    // At work it wears its mask: the same head with a window across it.
    if works { head.addRoundedRect(in: CGRect(x: 15, y: 44, width: 70, height: 30), cornerSize: CGSize(width: 14, height: 14)) } else { head.addEllipse(in: CGRect(x: 19, y: 40, width: 62, height: 45)) }
    g.fill(head, with: .color(color), style: FillStyle(eoFill: true))
    for x in [36.0, 64] { g.fill(Path(ellipseIn: CGRect(x: x - 6, y: (works ? 59 : 60) - 7.5, width: 12, height: 15)), with: .color(color)) }
  }
}

/// A drop of air in water: a thin edge and two lights.
func bubble(_ c: GraphicsContext, _ x: Double, _ y: Double, _ s: Double, edge: Color? = nil) {
  let r = CGRect(x: x - s / 2, y: y - s / 2, width: s, height: s)
  c.fill(Path(ellipseIn: r), with: .radialGradient(Gradient(colors: [.white.opacity(0.06), .white.opacity(0.10), .white.opacity(0.42)]), center: CGPoint(x: x, y: y), startRadius: 0, endRadius: s / 2))
  // Over a page, which is often white, it needs a colour to be seen.
  if let edge { c.fill(Path(ellipseIn: r), with: .radialGradient(Gradient(colors: [edge.opacity(0.04), edge.opacity(0.38)]), center: CGPoint(x: x, y: y), startRadius: s * 0.2, endRadius: s * 0.5)); c.stroke(Path(ellipseIn: r), with: .color(edge.opacity(0.85)), lineWidth: max(0.7, s * 0.09)) }
  else { c.stroke(Path(ellipseIn: r), with: .color(.white.opacity(0.62)), lineWidth: max(0.4, s * 0.07)) }
  c.fill(Path(ellipseIn: CGRect(x: x - s * 0.28, y: y - s * 0.32, width: s * 0.24, height: s * 0.2)), with: .color(.white.opacity(0.9)))
}
