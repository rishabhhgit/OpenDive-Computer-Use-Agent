import SwiftUI

// What everything is made of: measures, colours, the glass and the buttons.
// The glass is white with dark text, or dark with white text. You choose which, so every colour here has a value for each.
// The look is quiet: clear glass, black text and one black button. Colour belongs to the logo and the pet. Anywhere else it means something.

enum Size {
  /// The bar under the logo, a card, and the space between them.
  static let bar: CGFloat = 38, card: CGFloat = 400, gap: CGFloat = 8
  /// The corner of a card, the space beside its text, and how high a button is.
  static let corner: CGFloat = 22, text: CGFloat = 18, control: CGFloat = 34
}

enum Tone {
  private static let night: UInt32 = 0x0D1626
  static let ink = Color.on(white: Color(night, 0.96), dark: .white.opacity(0.97))
  /// Long text, and text that only explains.
  static let body = Color.on(white: Color(night, 0.84), dark: .white.opacity(0.84))
  static let soft = Color.on(white: Color(night, 0.68), dark: .white.opacity(0.70))
  /// In a text field. Not see-through, because a field makes a see-through hint brighter.
  static let hint = Color.on(white: Color(0x566072), dark: Color(red: 0.74, green: 0.77, blue: 0.81))
  static let mint = Color.on(white: Color(0x067A57), dark: Color(red: 0.40, green: 0.95, blue: 0.74))
  static let amber = Color.on(white: Color(0xA84E00), dark: sun)
  /// Amber as a light or a thick line, and amber behind black text.
  static let flame = Color.on(white: Color(0xE57A00), dark: sun), sun = Color(red: 1.0, green: 0.76, blue: 0.33)
  /// The one strong button: black on white glass, white on dark glass. And what stands on it.
  static let full = Color.on(white: Color(0x0B0E14), dark: .white), onFull = Color.on(white: .white, dark: .black.opacity(0.92))

  /// Something that stands out from the glass.
  static func veil(_ white: Double, _ dark: Double) -> Color { .on(white: Color(night, white), dark: .white.opacity(dark)) }
  /// Where you write, and where something is set apart: lit on white glass, a little lighter or deeper on dark glass.
  static func field(_ white: Double, _ dark: Double) -> Color { .on(white: .white.opacity(white), dark: .black.opacity(dark)) }
  static func shine(_ white: Double, _ dark: Double) -> Color { .on(white: .white.opacity(white), dark: .white.opacity(dark)) }
}
extension Color {
  init(_ hex: UInt32, _ alpha: Double = 1) { self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255, opacity: alpha) }
  /// One colour for white glass, another for dark glass. Which one it is, is decided where it is drawn.
  static func on(white: Color, dark: Color) -> Color {
    let w = NSColor(white), d = NSColor(dark)
    return Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? d : w })
  }
}

/// The colour of the logo, the glass and the water. You choose it.
struct Theme: Identifiable, Equatable {
  let id: String, title: String
  /// The light, from its head to its tail. Also the water the pet lives in.
  let light: [Color]
  /// What dark glass is tinted with, so that white text can be read on it whatever is behind it.
  let deep: Color
  /// The same on real glass. What is behind it takes away some of the colour, so there is more in it.
  let glass: Color
  /// The light on white glass, where pale colours could not be seen, and what white glass is tinted with.
  let bold: [Color], pale: Color
  /// What OpenDive itself wears.
  let wear: Figure.Wear
  /// The colour itself, for what is chosen. The glass where it cannot be see-through. The deepest water.
  let accent: Color, base: Color, depth: Color
  init(_ title: String, light: [UInt32], deep: UInt32, glass: UInt32, bold: [UInt32], pale: UInt32, wear: Figure.Wear) {
    id = title.lowercased(); self.title = title
    self.light = light.map { Color($0) }; self.deep = Color(deep); self.glass = Color(glass); self.bold = bold.map { Color($0) }; self.pale = Color(pale); self.wear = wear
    accent = .on(white: Color(bold[0]), dark: Color(light[0]))
    base = .on(white: Color(pale), dark: Color(deep)); depth = .on(white: Color(light[1]), dark: Color(deep))
  }
  static let all = [
    Theme("Cream", light: [0xFFD9B8, 0xE3A678, 0xFFF1DF], deep: 0x23150D, glass: 0x3A2214, bold: [0x98502C, 0xCF8656, 0xE9B58C], pale: 0xFFFAF4, wear: Figure.cream),
    Theme("Snow", light: [0xF6F1EC, 0xCFC3B9, 0xFFFFFF], deep: 0x151210, glass: 0x1E1916, bold: [0x75604F, 0xA69183, 0xCDBDB1], pale: 0xFCFBFA, wear: Figure.snow),
    Theme("Lagoon", light: [0x6FF2D0, 0x2FC4D6, 0xD2FFE9], deep: 0x03201F, glass: 0x003836, bold: [0x0A7B82, 0x12A5C4, 0x22C293], pale: 0xF1FBFA, wear: Figure.lagoon),
    Theme("Violet", light: [0xBEA6FF, 0x7F78FF, 0xFFA9F1], deep: 0x140B2E, glass: 0x230C58, bold: [0x6A45E4, 0x4F6BF2, 0xD84FCB], pale: 0xF8F6FF, wear: Figure.violet),
    Theme("Rose", light: [0xFFA3C7, 0xE873E8, 0xFFD9E6], deep: 0x280A1E, glass: 0x470933, bold: [0xC3277E, 0xB24BE0, 0xFF7DAE], pale: 0xFFF5FA, wear: Figure.rose),
    Theme("Coral", light: [0xFFA585, 0xFF6B8B, 0xFFE0A8], deep: 0x290D10, glass: 0x4C0D15, bold: [0xCB3A2C, 0xF0486F, 0xF7A23B], pale: 0xFFF6F3, wear: Figure.coral),
    Theme("Graphite", light: [0xDCE3EC, 0x9BA8B8, 0xFFFFFF], deep: 0x0B0C10, glass: 0x0B0C10, bold: [0x3C4759, 0x66758B, 0xA3B0C2], pale: 0xF6F7F9, wear: Figure.graphite),
  ]
  static func named(_ id: String) -> Theme { all.first { $0.id == id } ?? all[0] }
  static func == (a: Theme, b: Theme) -> Bool { a.id == b.id }
}
private struct ThemeKey: EnvironmentKey { static let defaultValue = Theme.all[0] }
private struct FlatKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
  var theme: Theme { get { self[ThemeKey.self] } set { self[ThemeKey.self] = newValue } }
  /// It is drawn into a picture, where macOS cannot draw real glass and nothing moves.
  var flat: Bool { get { self[FlatKey.self] } set { self[FlatKey.self] = newValue } }
}

// MARK: The shape

/// A rounded rectangle whose corners flow into the sides, as far as there is room for it. When it is only as high as two corners
/// it is a true capsule. The outline starts at the top centre and runs clockwise, so the countdown can open it there.
struct Soft: InsettableShape {
  var radius: CGFloat
  var inset: CGFloat = 0
  func inset(by amount: CGFloat) -> Soft { Soft(radius: radius, inset: inset + amount) }

  func path(in rect: CGRect) -> Path {
    let box = rect.insetBy(dx: inset, dy: inset), half = min(box.width, box.height) / 2
    guard half > 0 else { return Path() }
    let r = min(max(0.01, radius - inset), half), flow = min(0.6, half / r - 1)
    let p = (1 + flow) * r, turn = CGFloat.pi / 2 * (1 - flow), lean = CGFloat.pi / 4 * flow
    let chord = sin(turn / 2) * r * 2.0.squareRoot()
    let c = r * tan((CGFloat.pi / 2 - turn) / 4) * cos(lean), d = c * tan(lean)
    let b = (p - chord - c - d) / 3, a = 2 * b, q = p - a - b - c, k = 4 / 3 * tan(turn / 4) * r
    var path = Path()
    path.move(to: CGPoint(x: box.midX, y: box.minY))
    // Each corner with the direction you come from and the direction you leave in.
    let corners: [(CGPoint, CGVector, CGVector)] = [
      (CGPoint(x: box.maxX, y: box.minY), CGVector(dx: 1, dy: 0), CGVector(dx: 0, dy: 1)),
      (CGPoint(x: box.maxX, y: box.maxY), CGVector(dx: 0, dy: 1), CGVector(dx: -1, dy: 0)),
      (CGPoint(x: box.minX, y: box.maxY), CGVector(dx: -1, dy: 0), CGVector(dx: 0, dy: -1)),
      (CGPoint(x: box.minX, y: box.minY), CGVector(dx: 0, dy: -1), CGVector(dx: 1, dy: 0)),
    ]
    for (o, e, f) in corners {
      func at(_ back: CGFloat, _ on: CGFloat) -> CGPoint { CGPoint(x: o.x - e.dx * back + f.dx * on, y: o.y - e.dy * back + f.dy * on) }
      path.addLine(to: at(p, 0))
      path.addCurve(to: at(q, d), control1: at(p - a, 0), control2: at(p - a - b, 0))
      path.addCurve(to: at(d, q), control1: at(q - k * cos(lean), d + k * sin(lean)), control2: at(d + k * sin(lean), q - k * cos(lean)))
      path.addCurve(to: at(0, p), control1: at(0, p - a - b), control2: at(0, p - a))
    }
    path.closeSubpath()
    return path
  }
}
/// Gives its content one width. Unlike a frame it does not glide from one width to the next: text is laid out once, at its final
/// width, and only the glass around it moves. So the size that is reported is always the final one, and text never outgrows the box.
struct Wide: Layout {
  let width: CGFloat
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    CGSize(width: width, height: subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)).height }.max() ?? 0)
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for v in subviews { v.place(at: bounds.origin, proposal: ProposedViewSize(width: width, height: nil)) }
  }
}

extension AnyTransition {
  /// The old goes quickly, the new comes a moment later, so the two are hardly ever seen on top of each other.
  static var melt: AnyTransition { .asymmetric(insertion: .opacity.animation(.easeOut(duration: 0.24).delay(0.07)), removal: .opacity.animation(.easeOut(duration: 0.12))) }
}

// MARK: The glass

/// What is behind it shines through, bent at the edge, and only as white or as dark as the text on it needs.
struct Glass<S: InsettableShape>: View {
  let shape: S
  /// How much of its own colour it has. A line of black text needs little of it, a page of small text more.
  var veil = 0.5
  @Environment(\.theme) private var theme
  @Environment(\.flat) private var flat
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceTransparency) private var solid
  var body: some View {
    let white = scheme == .light
    ZStack {
      if solid || flat {
        shape.fill(theme.base).shadow(color: .black.opacity(white ? 0.16 : 0.34), radius: 9, y: 3)
      } else {
        Shade(shape: shape, dark: white ? 0.20 : 0.38)
        shape.fill(white ? theme.pale.opacity(veil) : theme.glass.opacity(veil * 0.95)).glassEffect(.regular, in: shape)
      }
      // The cut edge: bright all around, brightest where the light falls in.
      shape.strokeBorder(LinearGradient(stops: [.init(color: Tone.shine(0.95, 0.46), location: 0), .init(color: Tone.shine(0.55, 0.14), location: 0.4), .init(color: Tone.shine(0.85, 0.28), location: 1)], startPoint: .top, endPoint: .bottom), lineWidth: 1)
      // On a white page only this line tells where the glass ends.
      shape.strokeBorder(Tone.veil(0.13, 0), lineWidth: 0.5)
    }
  }
}

/// The soft shadow around glass, but not below it, where it would shine through and make it grey.
private struct Shade<S: InsettableShape>: View {
  let shape: S, dark: Double
  var body: some View {
    ZStack { shape.fill(.black).shadow(color: .black.opacity(dark), radius: 9, y: 4); shape.fill(.black).blendMode(.destinationOut) }.compositingGroup().allowsHitTesting(false)
  }
}

/// A part of a page that belongs together: a little lighter than the glass around it.
struct Box: View {
  var radius: CGFloat = 16
  var body: some View {
    ZStack {
      Soft(radius: radius).fill(Tone.shine(0.62, 0.07))
      Soft(radius: radius).strokeBorder(Tone.veil(0.07, 0.08), lineWidth: 0.75)
    }
  }
}

/// A sign on a small tile, in the colour you chose.
struct Emblem: View {
  let symbol: String
  var side: CGFloat = 32
  @Environment(\.theme) private var theme
  var body: some View {
    Image(systemName: symbol).font(.system(size: side * 0.44, weight: .semibold)).foregroundStyle(theme.accent)
      .frame(width: side, height: side).background { Soft(radius: side * 0.31).fill(theme.accent.opacity(0.13)) }.accessibilityHidden(true)
  }
}
/// The logo of a company whose AI you can use, in its own colours. The tile is white on dark glass too, because the logo of ChatGPT is black.
struct Brand: View {
  let id: String
  var side: CGFloat = 42
  private static let logos: [String: NSImage] = ["claude": "claude", "codex": "chatgpt", "gemini": "gemini"].compactMapValues { NSImage(contentsOf: Figure.folder.appendingPathComponent("\($0).svg")) }
  var body: some View {
    if let logo = Brand.logos[id] {
      Image(nsImage: logo).resizable().interpolation(.high).scaledToFit().frame(width: side * 0.6, height: side * 0.6)
        .frame(width: side, height: side).background { Soft(radius: side * 0.31).fill(.white).overlay { Soft(radius: side * 0.31).strokeBorder(.black.opacity(0.09), lineWidth: 0.75) } }.accessibilityHidden(true)
    } else { Emblem(symbol: "sparkles", side: side) }
  }
}
/// A word that tells how something is.
struct Badge: View {
  let title: String, color: Color
  init(_ title: String, _ color: Color) { self.title = title; self.color = color }
  var body: some View { Text(title).font(.system(size: 11.5, weight: .semibold)).lineLimit(1).fixedSize().foregroundStyle(color).padding(.horizontal, 8).frame(height: 20).background { Capsule(style: .circular).fill(color.opacity(0.08)) } }
}

// MARK: Buttons

struct Press: ButtonStyle {
  enum Kind { case bare, soft, strong }
  var kind = Kind.soft
  var radius: CGFloat = 17
  func makeBody(configuration: Configuration) -> some View { Face(press: configuration, kind: kind, radius: radius) }

  private struct Face: View {
    let press: ButtonStyleConfiguration
    let kind: Kind
    let radius: CGFloat
    @Kept private var hover = false
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.isEnabled) private var on
    var body: some View {
      let shape = Soft(radius: radius), down = press.isPressed
      press.label
        .foregroundStyle(kind == .strong ? Tone.onFull : kind == .bare && !hover ? Tone.soft : Tone.ink)
        .background { shape.fill(fill(down)) }
        .contentShape(shape)
        .scaleEffect(still ? 1 : down ? 0.94 : 1)
        .opacity(on ? 1 : 0.35)
        .onHover { hover = $0 }
        .animation(.easeOut(duration: 0.12), value: hover)
        .animation(down ? .easeOut(duration: 0.08) : .spring(duration: 0.3, bounce: 0.4), value: down)
    }
    private func fill(_ down: Bool) -> Color {
      switch kind {
      case .strong: return Tone.full.opacity(down ? 0.7 : hover ? 0.82 : 1)
      case .soft: return down ? Tone.veil(0.17, 0.30) : hover ? Tone.veil(0.12, 0.23) : Tone.veil(0.07, 0.15)
      case .bare: return down ? Tone.veil(0.14, 0.24) : hover ? Tone.veil(0.08, 0.15) : Tone.veil(0, 0)
      }
    }
  }
}

struct IconButton: View {
  let symbol: String, name: String, side: CGFloat
  let action: () -> Void
  init(_ symbol: String, _ name: String, side: CGFloat = 28, action: @escaping () -> Void) { self.symbol = symbol; self.name = name; self.side = side; self.action = action }
  var body: some View {
    Button(action: action) { Image(systemName: symbol).font(.system(size: side * 0.44, weight: .medium)).frame(width: side, height: side) }
      .buttonStyle(Press(kind: .bare, radius: side / 2)).help(name).accessibilityLabel(name)
  }
}

/// The same cross everywhere. Whatever is open can be closed with it, and it is always there to see.
struct Close: View {
  let name: String, side: CGFloat
  let action: () -> Void
  init(_ name: String = "Close", side: CGFloat = 24, action: @escaping () -> Void) { self.name = name; self.side = side; self.action = action }
  var body: some View {
    Button(action: action) { Image(systemName: "xmark").font(.system(size: side * 0.40, weight: .bold)).frame(width: side, height: side) }
      .buttonStyle(Press(kind: .soft, radius: side / 2)).help(name).accessibilityLabel(name)
  }
}

/// The one black button.
struct Round: View {
  let symbol: String, name: String, side: CGFloat
  let action: () -> Void
  init(_ symbol: String, _ name: String, side: CGFloat = 26, action: @escaping () -> Void) { self.symbol = symbol; self.name = name; self.side = side; self.action = action }
  var body: some View {
    Button(action: action) { Image(systemName: symbol).font(.system(size: side * 0.44, weight: .bold)).contentTransition(.symbolEffect(.replace)).frame(width: side, height: side) }
      .buttonStyle(Press(kind: .strong, radius: side / 2)).help(name).accessibilityLabel(name)
  }
}

/// A short word on a button.
struct Pill: View {
  let title: String, kind: Press.Kind, small: Bool, action: () -> Void
  init(_ title: String, _ kind: Press.Kind = .soft, small: Bool = false, action: @escaping () -> Void) { self.title = title; self.kind = kind; self.small = small; self.action = action }
  var body: some View {
    Button(action: action) { Text(title).font(.system(size: small ? 13 : 14, weight: .semibold)).lineLimit(1).padding(.horizontal, small ? 13 : 18).frame(height: small ? 28 : Size.control) }
      .buttonStyle(Press(kind: kind, radius: small ? 14 : 17)).help(title).accessibilityLabel(title)
  }
}

struct WideLabel: View {
  let title: String
  init(_ title: String) { self.title = title }
  var body: some View { Text(title).font(.system(size: 14, weight: .semibold)).lineLimit(3).padding(.horizontal, 14).padding(.vertical, 6).frame(maxWidth: .infinity, minHeight: Size.control) }
}

/// Buttons side by side, all as wide as the widest needs.
struct Even: Layout {
  let gap: CGFloat
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let sizes = subviews.map { $0.sizeThatFits(.unspecified) }, count = CGFloat(sizes.count)
    return CGSize(width: proposal.width ?? (sizes.map(\.width).max() ?? 0) * count + gap * max(0, count - 1), height: sizes.map(\.height).max() ?? 0)
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let count = CGFloat(subviews.count), each = (bounds.width - gap * (count - 1)) / max(1, count)
    for (i, v) in subviews.enumerated() { v.place(at: CGPoint(x: bounds.minX + CGFloat(i) * (each + gap), y: bounds.minY), proposal: ProposedViewSize(width: each, height: bounds.height)) }
  }
}

// MARK: Moving parts

/// An open ring that turns while something is going on.
struct Ring: View {
  let tint: Color
  let turning: Bool
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    ZStack {
      Circle().strokeBorder(tint.opacity(0.28), lineWidth: 1.75)
      if turning && !still { Arc(tint: tint).transition(.opacity) }
      else { Circle().trim(from: 0, to: 0.3).stroke(tint, style: StrokeStyle(lineWidth: 1.75, lineCap: .round)).rotationEffect(.degrees(-90)).padding(0.875) }
    }
    .accessibilityHidden(true)
  }
}
/// The part of the ring that turns. macOS turns it by itself, so it stays even while the app is busy, and costs nothing.
private struct Arc: NSViewRepresentable {
  let tint: Color
  final class Turning: NSView {
    let arc = CAShapeLayer()
    override init(frame: NSRect) {
      super.init(frame: frame)
      wantsLayer = true; layer?.addSublayer(arc)
      arc.fillColor = nil; arc.lineWidth = 1.75; arc.lineCap = .round
    }
    required init?(coder: NSCoder) { nil }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func layout() {
      super.layout()
      CATransaction.begin(); CATransaction.setDisableActions(true)
      arc.frame = bounds
      arc.path = CGPath(ellipseIn: bounds.insetBy(dx: 0.875, dy: 0.875), transform: nil); arc.strokeEnd = 0.3
      CATransaction.commit()
    }
    override func viewDidChangeBackingProperties() { arc.contentsScale = window?.backingScaleFactor ?? 2 }
    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      viewDidChangeBackingProperties()
      if window == nil { return arc.removeAllAnimations() }
      let turn = CABasicAnimation(keyPath: "transform.rotation.z")
      turn.fromValue = 0; turn.toValue = -2 * Double.pi; turn.duration = 1.2; turn.repeatCount = .infinity; turn.isRemovedOnCompletion = false
      arc.add(turn, forKey: "turn")
    }
  }
  func makeNSView(context: Context) -> Turning { Turning() }
  func updateNSView(_ v: Turning, context: Context) { v.arc.strokeColor = tint.resolve(in: context.environment).cgColor }
}
