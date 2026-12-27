import SwiftUI

// The layer over the whole screen: what the agent draws for you, where it clicks, and the light while it uses the Mac.

/// Something the agent has drawn on top of the screen to show you where things are.
struct Shape: Identifiable { let id = UUID(); let kind: String, a: CGPoint, b: CGPoint, text: String, color: Color }
extension Color {
  static func named(_ n: String) -> Color { ["red": .red, "orange": .orange, "yellow": .yellow, "green": .green, "blue": .blue, "purple": .purple, "pink": .pink, "white": .white, "cyan": .cyan][n.lowercased()] ?? .red }
}

/// The agent's own cursor. You see where it moves, clicks and types, and never take it for yours.
@MainActor final class Hand: ObservableObject {
  /// Nil: it is not at work with the mouse or keyboard.
  @Published var at: CGPoint?
  /// It is writing.
  @Published var writes = false
}
private struct HandView: View {
  @ObservedObject var h: Hand
  let theme: Theme
  @Kept private var blink = false
  var body: some View {
    if let p = h.at {
      ZStack(alignment: .topLeading) {
        Pointer().fill(theme.accent).overlay { Pointer().stroke(.white, style: StrokeStyle(lineWidth: 2, lineJoin: .round)) }.frame(width: 20, height: 28).shadow(color: .black.opacity(0.35), radius: 3, y: 1.5)
        if h.writes {
          HStack(spacing: 4) { Text("Typing").font(.system(size: 12, weight: .semibold)); RoundedRectangle(cornerRadius: 1).frame(width: 2, height: 13).opacity(blink ? 0.15 : 1) }
            .foregroundStyle(.white).padding(.horizontal, 9).padding(.vertical, 5).background(Capsule().fill(theme.accent)).overlay(Capsule().strokeBorder(.white.opacity(0.9), lineWidth: 1.5)).fixedSize().offset(x: 18, y: 22)
            .onAppear { withAnimation(.easeInOut(duration: 0.45).repeatForever()) { blink = true } }.onDisappear { blink = false }
        }
      }
      // Its tip is exactly where the click goes.
      .offset(x: p.x, y: p.y).transition(.opacity)
      // The strong colour, also on a dark Mac: it lies on pages of every colour.
      .environment(\.colorScheme, .light)
    }
  }
}
private struct Pointer: SwiftUI.Shape {
  func path(in r: CGRect) -> Path { Path { p in p.move(to: .zero); for (x, y) in [(0.0, 22.0), (5.4, 17.2), (9.2, 25.6), (13.4, 23.8), (9.7, 15.6), (16.8, 15.6)] { p.addLine(to: CGPoint(x: x, y: y)) }; p.closeSubpath() } }
}

@MainActor final class Drawings: ObservableObject {
  @Published var shapes: [Shape] = []
  /// Where the agent is about to click, and a number that changes with every click.
  @Published var spot: CGPoint?
  @Published var press = 0
  /// The agent is using the Mac.
  @Published var glow = false
  /// The pet is out here.
  @Published var diving = false
  /// A task is done: bubbles from below the bar. The place is the middle of its lower edge.
  @Published var party: Party.Place?
  @Published var me = Personal()
}
struct DrawingsView: View {
  @ObservedObject var d: Drawings
  let life: Life, swimmer: Swimmer, hand: Hand
  var body: some View {
    let theme = Theme.named(d.me.theme)
    ZStack(alignment: .topLeading) {
      Glow(c: theme.light[0]).opacity(d.glow ? 1 : 0).animation(.easeInOut(duration: 0.45), value: d.glow)
      if let p = d.party { Party(theme: theme, place: p).id(p.id) }
      ForEach(d.shapes) { s in Drawn(s: s).transition(.opacity) }
      if let p = d.spot { Ripple().offset(x: p.x - 30, y: p.y - 30).id(d.press) }
      if d.diving { Diver(me: d.me, life: life, swimmer: swimmer).transition(.opacity) }
      HandView(h: hand, theme: theme)
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).allowsHitTesting(false)
  }
}
/// A thin light along the edge of the screen while the agent uses the Mac. It does not move, so it costs nothing.
private struct Glow: View {
  let c: Color
  var body: some View {
    GeometryReader { g in
      ZStack {
        ForEach(0..<4) { i in
          let side = i % 2 == 1
          LinearGradient(colors: [c.opacity(0.34), c.opacity(0.1), c.opacity(0)], startPoint: [.top, .leading, .bottom, .trailing][i], endPoint: [.bottom, .trailing, .top, .leading][i])
            .frame(width: side ? 16 : g.size.width, height: side ? g.size.height : 16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: [.top, .leading, .bottom, .trailing][i])
        }
        Rectangle().strokeBorder(c.opacity(0.55), lineWidth: 1.5)
      }
    }
  }
}
/// Closes in on the place of a click just before it happens, then lets go.
private struct Ripple: View {
  @Kept private var there = false
  @Kept private var gone = false
  var body: some View {
    ZStack {
      Circle().fill(.white.opacity(0.14))
      Circle().strokeBorder(.black.opacity(0.35), lineWidth: 5)
      Circle().strokeBorder(.white, lineWidth: 2.5).padding(1.25)
    }
    .frame(width: 60, height: 60).scaleEffect(gone ? 0.95 : there ? 0.55 : 1.15).opacity(gone ? 0 : there ? 1 : 0.2)
    .onAppear { withAnimation(.easeOut(duration: 0.2)) { there = true }; withAnimation(.easeOut(duration: 0.45).delay(0.5)) { gone = true } }
  }
}
/// Puts a label at its place, but never beyond the edge of the screen. `above`: where its lower edge goes if there is no room below.
private struct Inside: Layout {
  let at: CGPoint, above: CGFloat
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { proposal.replacingUnspecifiedDimensions() }
  func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    guard let v = subviews.first else { return }
    let s = v.sizeThatFits(ProposedViewSize(width: min(320, b.width - 12), height: nil))
    let y = at.y + s.height > b.height - 6 ? above - s.height : at.y
    v.place(at: CGPoint(x: b.minX + max(6, min(at.x, b.width - s.width - 6)), y: b.minY + max(6, min(y, b.height - s.height - 6))), proposal: ProposedViewSize(s))
  }
}
private struct Drawn: View {
  let s: Shape
  @Kept private var shown = 0.0
  var body: some View {
    let r = CGRect(x: min(s.a.x, s.b.x), y: min(s.a.y, s.b.y), width: abs(s.a.x - s.b.x), height: abs(s.a.y - s.b.y))
    ZStack(alignment: .topLeading) {
      // A dark line below the coloured one, so it can be seen on any page.
      line(r).trim(from: 0, to: shown).stroke(.black.opacity(0.35), style: StrokeStyle(lineWidth: 7, lineCap: .round, lineJoin: .round))
      line(r).trim(from: 0, to: shown).stroke(s.color, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
      if !s.text.isEmpty {
        let note = s.kind == "note", arrow = s.kind == "arrow"
        Inside(at: CGPoint(x: note ? s.a.x : arrow ? s.a.x - 20 : r.minX, y: note ? s.a.y : arrow ? s.a.y + (s.b.y < s.a.y ? 8 : -42) : r.maxY + 10), above: note || arrow ? s.a.y : r.minY - 10) {
          Text(s.text).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white).padding(.horizontal, 11).padding(.vertical, 7)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color(white: 0.08).opacity(0.94))).fixedSize(horizontal: false, vertical: true)
        }
        .opacity(shown)
      }
    }.onAppear { withAnimation(.easeInOut(duration: 0.4)) { shown = 1 } }
  }
  private func line(_ r: CGRect) -> Path {
    Path { p in
      switch s.kind {
      case "circle": p.addEllipse(in: r)
      case "box": p.addRoundedRect(in: r, cornerSize: CGSize(width: 9, height: 9), style: .continuous)
      case "arrow", "line":
        p.move(to: s.a); p.addLine(to: s.b)
        if s.kind == "arrow" { let t = atan2(s.b.y - s.a.y, s.b.x - s.a.x); for k in [2.6, -2.6] { p.move(to: s.b); p.addLine(to: CGPoint(x: s.b.x + cos(t + k) * 18, y: s.b.y + sin(t + k) * 18)) } }
      default: break
      }
    }
  }
}
