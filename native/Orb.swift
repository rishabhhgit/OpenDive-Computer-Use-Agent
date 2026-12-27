import SwiftUI

// The floating part: OpenDive itself, and under it a small bar of glass that says in one line what is going on. That is all there is until
// there is something to say. Then a card opens at the bar. It has no menus: everything to set up is in the window.

/// Where something is drawn. Only there clicks are taken. Everywhere else they go to the app behind.
@MainActor final class Solid {
  enum Part { case logo, pet, gear, bar, card }
  private(set) var parts: [Part: CGRect] = [:]
  var changed: () -> Void = {}
  func set(_ p: Part, _ r: CGRect?) { if parts[p] != r { parts[p] = r; changed() } }
  /// `all`: also what shows up only while the pointer is here.
  func holds(_ p: CGPoint, all: Bool) -> Bool { parts.contains { ($0.key != .gear || all) && $0.value.insetBy(dx: -3, dy: -3).contains(p) } }
  /// On the way to the button for the settings. Between it and the logo or the bar there is a gap.
  func near(_ p: CGPoint) -> Bool { parts[.gear]?.insetBy(dx: -14, dy: -14).contains(p) ?? false }
}
extension View {
  /// `less`: how much of it is only air.
  func solid(_ s: Solid, _ p: Solid.Part, less e: EdgeInsets = EdgeInsets()) -> some View {
    onGeometryChange(for: CGRect.self) { let r = $0.frame(in: .stage); return CGRect(x: r.minX + e.leading, y: r.minY + e.top, width: r.width - e.leading - e.trailing, height: r.height - e.top - e.bottom) } action: { s.set(p, $0) }.onDisappear { s.set(p, nil) }
  }
}
extension CoordinateSpaceProtocol where Self == NamedCoordinateSpace {
  /// The whole view that fills a window. Unlike the global one it does not change when the view is moved inside its window.
  static var stage: NamedCoordinateSpace { .named("stage") }
}

struct OrbView: View {
  @ObservedObject var b: Board
  let m: Meter, life: Life, spirit: Spirit, solid: Solid
  @FocusState private var typing: Bool
  @Environment(\.accessibilityReduceMotion) private var still

  /// The logo, how far it reaches over the bar, and how high both are together.
  static let logo: CGFloat = 64, lap: CGFloat = 3, high = logo + Size.bar - lap
  /// The view is larger than what is drawn: above it a text field can grow, and at its sides the bar can move away from the edge of the screen.
  static let top: CGFloat = 72, size = CGSize(width: 780, height: top + high + 78)

  var body: some View {
    VStack(spacing: -OrbView.lap) {
      head.zIndex(1)
      bar.offset(x: slide)
    }
    // Low on the screen a longer text makes it grow upwards.
    .offset(y: b.above ? -b.extra : 0)
    .padding(.top, OrbView.top)
    .frame(width: OrbView.size.width, height: OrbView.size.height, alignment: .top)
    .foregroundStyle(Tone.ink).font(.system(size: 14))
    .scaleEffect(b.up || still ? 1 : 0.86, anchor: UnitPoint(x: 0.5, y: 0.5)).opacity(b.up ? 1 : 0)
    .animation(still ? .easeOut(duration: 0.12) : b.up ? .spring(duration: 0.42, bounce: 0.3) : .easeIn(duration: 0.15), value: b.up)
    .animation(still ? .easeOut(duration: 0.15) : .spring(duration: 0.4, bounce: 0.18), value: state)
    .onReceive(NotificationCenter.default.publisher(for: Notification.Name("focus"))) { _ in
      typing = true
      // The field may only appear with this same change.
      Task { @MainActor in try? await Task.sleep(for: .milliseconds(60)); typing = true }
    }
    .coordinateSpace(.stage)
    .environment(\.theme, b.theme).environment(\.colorScheme, b.me.scheme)
  }
  /// Everything that changes the layout, so that one spring moves it.
  private var state: [AnyHashable] { [b.phase, b.headline, b.writing, b.draft.isEmpty, b.mic, b.me.pet, b.over, b.extra] }
  /// How far the bar has to move to the side so that it stays on the screen.
  private var slide: CGFloat { max(0, width / 2 + 8 - b.toLeft) - max(0, width / 2 + 8 - b.toRight) }

  // MARK: The logo, and who is beside it

  private var head: some View {
    // Near the right edge the pet has its place on the other side.
    let turned = b.toRight < 100, aside = 52 + (b.me.species?.wide ?? 0)
    return Button { spirit.hop(); press() } label: { Logo(spirit: spirit, theme: b.theme, mood: b.spirit, side: OrbView.logo, meter: b.mic ? m : nil, seen: b.up && b.seen) }
      .buttonStyle(Springy(spirit: spirit))
      .help(talk).accessibilityLabel(talk)
      .solid(solid, .logo)
      .overlay(alignment: turned ? .bottomTrailing : .bottomLeading) {
        // At the edge of the screen it moves in front of the logo, so that it can always be seen.
        gear.offset(x: turned ? min(32, b.toRight - 40) : max(-32, 40 - b.toLeft), y: -OrbView.lap - 7)
      }
      .overlay(alignment: turned ? .bottomLeading : .bottomTrailing) {
        if !b.me.pet.isEmpty { Perch(b: b, life: life, m: m).solid(solid, .pet, less: Perch.air(46)).offset(x: turned ? -aside : aside, y: -OrbView.lap).transition(.opacity) }
      }
      .contextMenu { menu }
  }
  private var talk: String { b.phase == .setup || b.phase == .stuck || b.phase == .starting ? "OpenDive" : b.mic ? "Mute the microphone" : "Unmute the microphone" }
  /// Only while the pointer is here, so that at rest nothing is in the way.
  private var gear: some View {
    Button { b.act("page", Board.Desk.settings.rawValue) } label: { Image(systemName: "gearshape.fill").font(.system(size: 12, weight: .medium)).frame(width: 26, height: 26) }
      .buttonStyle(Press(kind: .bare, radius: 13)).background { Glass(shape: Soft(radius: 13)) }
      .help("Settings").accessibilityLabel("Settings")
      .scaleEffect(b.over ? 1 : 0.6).opacity(b.over ? 1 : 0).allowsHitTesting(b.over)
      // Measured from outside, so that it is as large as it will be, also while it still grows.
      .solid(solid, .gear)
  }
  @ViewBuilder private var menu: some View {
    if ![.setup, .stuck, .starting].contains(b.phase) {
      Button(b.mic ? "Mute Microphone" : "Unmute Microphone") { b.act("mic", b.mic ? "off" : "on") }
      Button("Type") { b.act("typing", "") }
      if b.working { Button("Stop the Task") { b.act("stop", "") } }
      Divider()
    }
    Button("Open the Window") { b.act("page", "") }
    Button("Settings…") { b.act("page", Board.Desk.settings.rawValue) }
    Button("Pet and Look…") { b.act("page", Board.Desk.look.rawValue) }
    if b.moved { Button("Back to the Top") { b.act("home", "") } }
    if b.drawn { Button("Clear the Drawings") { b.act("clear", "") } }
    Divider()
    Button("Hide") { b.act("hide", "") }
    Button("Quit OpenDive") { b.act("quit", "") }
  }

  // MARK: The bar

  /// You can write in it now.
  private var field: Bool { b.writing && !b.mic && [.idle, .working].contains(b.phase) }
  private var composing: Bool { field && !b.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  private var ears: Bool { b.phase == .working && !composing }
  private var width: CGFloat {
    if field { return 384 }
    let words = (b.headline as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: 14, weight: .medium)]).width.rounded(.up)
    return min(384, max(168, words + (ears ? 114 : 84)))
  }

  private var bar: some View {
    let shape = Soft(radius: Size.bar / 2)
    return Wide(width: width) {
      HStack(alignment: .bottom, spacing: 0) {
        Close("Hide", side: 22) { b.act("hide", "") }.padding(.bottom, 8)
        ZStack(alignment: .leading) {
          if field {
            TextField("", text: $b.draft, prompt: Text(b.hint).foregroundStyle(Tone.hint), axis: .vertical)
              .textFieldStyle(.plain).lineLimit(1...4).tint(b.theme.accent)
              .focused($typing).onSubmit(send).accessibilityLabel(b.hint)
              .padding(.vertical, 10).transition(.melt)
          } else { Ticker(text: b.headline, quiet: b.phase == .idle).frame(height: Size.bar).transition(.melt) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 10).padding(.trailing, 10)
        .contentShape(Rectangle()).gesture(TapGesture().onEnded(open), including: field ? .subviews : .all)
        .help(field ? "" : b.phase == .idle || b.phase == .working ? "Click to type" : b.headline)
        if ears { IconButton(b.mic ? "mic.fill" : "mic.slash.fill", b.mic ? "Mute the microphone" : "Unmute the microphone", side: 26) { b.act("mic", b.mic ? "off" : "on") }.foregroundStyle(b.mic ? Tone.mint : Tone.soft).padding(.trailing, 4).padding(.bottom, 6).transition(.opacity) }
        action.frame(width: 26, height: 26).padding(.bottom, 6)
      }
      .padding(.leading, 8).padding(.trailing, 6)
    }
    .clipShape(shape)
    .background { Glass(shape: shape, veil: field ? 0.68 : 0.5) }
    .contentShape(shape)
    .solid(solid, .bar)
    .onGeometryChange(for: CGFloat.self) { max(0, ($0.size.height - Size.bar).rounded()) } action: { if b.extra != $0 { b.extra = $0 } }
    .contextMenu { menu }
  }

  /// One black button. What it does follows from what is going on.
  @ViewBuilder private var action: some View {
    switch b.phase {
    case .starting: Ring(tint: Tone.soft, turning: true).frame(width: 16, height: 16)
    case .stuck: Round("arrow.clockwise", "Try again") { b.act("again", "") }
    case .setup: Round("arrow.right", "Finish the setup") { b.act("page", Board.Desk.setup.rawValue) }
    case .idle where !composing: Round("mic.slash.fill", "Unmute the microphone") { b.act("mic", "on") }
    case .listening: Round("mic.fill", "Mute the microphone") { b.act("mic", "off") }
    default: if composing { Round("arrow.up", "Send", action: send) } else { Round("stop.fill", "Stop") { b.act("stop", "") } }
    }
  }
  /// The logo was clicked.
  private func press() {
    switch b.phase {
    case .starting: break
    case .stuck: b.act("again", "")
    case .setup: b.act("page", Board.Desk.setup.rawValue)
    default: b.act("mic", b.mic ? "off" : "on")
    }
  }
  /// The words in the bar were clicked.
  private func open() {
    switch b.phase {
    case .idle, .working, .listening: b.act("typing", "")
    case .setup: b.act("page", Board.Desk.setup.rawValue)
    case .stuck: b.act("again", "")
    default: break
    }
  }
  private func send() {
    let text = b.draft.trimmingCharacters(in: .whitespacesAndNewlines)
    b.draft = ""
    if !text.isEmpty { b.act("typed", text) }
  }
}

/// One line that says what is going on. The next one pushes it up and away.
private struct Ticker: View {
  let text: String, quiet: Bool
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    ZStack(alignment: .leading) {
      Text(text).fontWeight(.medium).lineLimit(1).foregroundStyle(quiet ? Tone.veil(0.80, 0.84) : Tone.ink).id(text)
        .transition(still ? .melt : .asymmetric(insertion: .offset(y: 12).combined(with: .opacity), removal: .offset(y: -12).combined(with: .opacity).animation(.easeIn(duration: 0.13))))
    }
  }
}
