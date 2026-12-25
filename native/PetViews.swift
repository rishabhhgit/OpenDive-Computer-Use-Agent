import Combine
import SwiftUI

// Where the pet lives: on the edge of the bar and of the text field, on the stage where you choose it, and on the open screen while the agent works.

/// Water with rising bubbles, as a function of time only.
private func water(_ c: GraphicsContext, _ r: CGRect, _ now: Double, _ count: Int, _ big: Double, free: ClosedRange<Double>? = nil) {
  for i in 0..<count {
    let n = Double(i), own = (n * 0.618).truncatingRemainder(dividingBy: 1), speed = 0.10 + 0.10 * own
    let u = (now * speed + n * 0.37).truncatingRemainder(dividingBy: 1), s = big * (0.35 + 0.65 * own)
    let x = r.minX + r.width * (0.05 + 0.9 * (n * 0.414 + 0.13).truncatingRemainder(dividingBy: 1)) + 3 * sin(now * 1.3 + n)
    if let free, free.contains(x) { continue }
    var g = c
    g.opacity = min(1, u * 6) * min(1, (1 - u) * 5) * 0.8
    bubble(g, x, r.maxY - (r.height + s) * u, s)
  }
}

extension Portrait {
  /// Its head and shoulders in a round window, 54 by 54. Above the middle its ears may stick out; below, the rim holds it.
  func window(_ c: GraphicsContext, _ p: Pose, rim: Color) {
    let r = CGRect(x: 5, y: 5, width: 44, height: 44), hole = Path(ellipseIn: r)
    c.fill(hole, with: .linearGradient(Gradient(colors: [theme.light[0].opacity(0.78), theme.light[1].opacity(0.62), theme.depth]), startPoint: CGPoint(x: 27, y: 3), endPoint: CGPoint(x: 27, y: 56)))
    var inside = c
    inside.clip(to: hole)
    // The rim throws its shadow into the window.
    inside.stroke(Path(ellipseIn: r.insetBy(dx: -1, dy: -1)), with: .color(.black.opacity(0.16)), lineWidth: 5)
    var g = c
    g.clip(to: Path { $0.addRect(CGRect(x: -20, y: -20, width: 94, height: 47)); $0.addPath(hole) })
    let k = 0.56 * (me.species?.id == "axolotl" ? 0.88 : 1)
    g.translateBy(x: 27 - 50 * k, y: 26.5 - 42 * k); g.scaleBy(x: k, y: k)
    draw(g, p)
    // The glass in front.
    inside.fill(Path(ellipseIn: CGRect(x: 7, y: 30, width: 40, height: 26)), with: .linearGradient(Gradient(colors: [.clear, theme.light[0].opacity(0.26)]), startPoint: CGPoint(x: 27, y: 34), endPoint: CGPoint(x: 27, y: 50)))
    inside.stroke(Path { $0.addArc(center: CGPoint(x: 27, y: 27), radius: 18.6, startAngle: .degrees(188), endAngle: .degrees(238), clockwise: false) }, with: .color(.white.opacity(0.62)), style: StrokeStyle(lineWidth: 2, lineCap: .round))
    inside.fill(Path(ellipseIn: CGRect(x: 19.6, y: 7.6, width: 3, height: 2.4)), with: .color(.white.opacity(0.62)))
    var edge = c
    edge.clip(to: Path(CGRect(x: 0, y: 27, width: 54, height: 27)))
    edge.stroke(hole, with: .linearGradient(Gradient(colors: [.on(white: theme.bold[0].opacity(0.40), dark: .white.opacity(0.85)), rim]), startPoint: CGPoint(x: 8, y: 6), endPoint: CGPoint(x: 44, y: 50)), lineWidth: 1.5)
    var back = c; back.opacity = 0.5; back.stroke(Path { $0.addArc(center: CGPoint(x: 27, y: 27), radius: 22, startAngle: .degrees(180), endAngle: .degrees(360), clockwise: false) }, with: .color(.on(white: theme.bold[0].opacity(0.70), dark: .white.opacity(0.35))), lineWidth: 1)
  }
}

/// The pet, standing on the edge of something. A press is a trick, stroking makes it happy, and the right button has more.
struct Perch: View {
  @ObservedObject var b: Board
  let life: Life, m: Meter
  var size: CGFloat = 46
  /// Somebody can see it. Left out, it is the one on the screen.
  var seen: Bool?
  /// Its view is that much higher than its size, so that it can jump.
  static let high: CGFloat = 1.6
  /// The part of its view where it is not: beside it, and above it, where it jumps. There it takes no clicks.
  static func air(_ size: CGFloat) -> EdgeInsets { EdgeInsets(top: size * 0.62, leading: size * 0.24, bottom: 0, trailing: size * 0.16) }
  @Kept private var hover = false
  @Kept private var last: CGPoint?
  @Kept private var pace = 1.0 / 30
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.flat) private var flat
  @Environment(\.theme) private var theme

  var body: some View {
    let art = Portrait(me: b.me, theme: theme), mood = b.mood, away = b.away, calm = still || flat, k = size / 100
    TimelineView(.animation(minimumInterval: hover ? 1 / 60 : pace, paused: calm || away || !(seen ?? (b.up && b.seen)))) { t in
      let now = t.date.timeIntervalSinceReferenceDate, pose = calm ? Pose.still(mood, life.job) : life.pose(now, mood, look: life.toPointer(), voice: m.level)
      Canvas { c, s in
        if away { return }
        var g = c
        g.translateBy(x: s.width / 2 - 50 * k, y: s.height - 97 * k); g.scaleBy(x: k, y: k)
        // A soft shadow and a white edge, so that it can be seen on any page. Every filter costs time with every picture, so there are only two.
        var e = g
        e.addFilter(.shadow(color: .black.opacity(0.34), radius: 3, y: 2)); e.addFilter(.shadow(color: .white, radius: 0.9))
        e.drawLayer { art.draw($0, pose) }
        if !calm { art.draw(g, life.bits, at: now) }
      }
    }
    .frame(width: size * 1.4, height: size * Perch.high)
    .onReceive(life.paces) { pace = $0 }.onAppear { pace = life.pace }
    .contentShape(Path(CGRect(x: Perch.air(size).leading, y: Perch.air(size).top, width: size, height: size * Perch.high - Perch.air(size).top)))
    .onGeometryChange(for: CGPoint.self) { let r = $0.frame(in: .stage); return CGPoint(x: r.midX, y: r.maxY - r.height * 0.36) } action: { life.home = $0 }
    .onContinuousHover { phase in
      switch phase {
      case .active(let p):
        hover = true; if let l = last { life.stroke(hypot(p.x - l.x, p.y - l.y)) }; last = p
        // Every change of the board draws everything again, so not with every move of the pointer.
        if b.asleep { b.asleep = false }
      case .ended: hover = false; last = nil
      }
    }
    .onTapGesture { life.trick() }
    .contextMenu {
      Button("Do a Trick") { life.trick() }
      Button("Give \(b.me.called) a Treat") { life.play(.eat) }
      Toggle("Swim Along while Working", isOn: Binding(get: { b.me.swims }, set: { b.me.swims = $0 }))
      Divider()
      Button("Change…") { b.act("page", Board.Desk.look.rawValue) }
      Button("Remove") { b.me.pet = "" }
    }
    .help(b.me.name.isEmpty ? "Click for a trick" : b.me.name).allowsHitTesting(!away)
    .accessibilityElement().accessibilityLabel("Your pet, \(b.me.name.isEmpty ? b.me.species?.title ?? "" : b.me.name)").accessibilityAddTraits(.isButton).accessibilityAction { life.trick() }
  }
}
extension Theme {
  /// The rim of the round window that a pet looks out of where you choose it.
  var ring: Color { .on(white: bold[0].opacity(0.60), dark: .white.opacity(0.35)) }
}
extension Pose {
  /// For people who want nothing to move.
  static func still(_ m: Life.Mood, _ job: Job = .look) -> Pose {
    var p = Pose.rest
    switch m {
    case .asleep: p.eye = 0; p.headY = 4; p.nod = 6
    case .listening, .hearing: p.ears = 1; p.nod = 5
    case .asking: p.right = 0.95; p.ears = 1
    case .sad: p.ears = -1; p.grin = -1; p.headY = 4
    case .busy:
      switch job {
      case .think: p.right = 0.62; p.nod = 7; p.gazeX = 0.5; p.gazeY = -0.8
      case .type, .key, .click: p.left = 0.36; p.right = 0.12; p.gazeY = 0.75; p.headY = 2
      case .open, .hover: p.right = 0.84; p.gazeX = -0.9; p.headX = -3; p.ears = 1
      case .scroll, .drag, .draw: p.right = 0.6; p.gazeX = 0.6; p.gazeY = 0.3
      case .wait: p.gazeX = -0.6; p.gazeY = 0.5; p.eye = 0.8
      case .oops: p.left = 0.6; p.right = 0.6; p.eye = 1.15; p.ears = 1; p.open = 0.3; p.grin = -0.3
      case .offline: p.ears = -0.8; p.gazeY = -0.8; p.grin = -0.7
      case .look: p.gazeX = 0.6; p.ears = 0.9
      }
    default: break
    }
    return p
  }
}

// MARK: The stage in the settings

/// The whole pet under water, big enough to play with.
struct Stage: View {
  @ObservedObject var b: Board
  let life: Life
  @Kept private var last: CGPoint?
  @Kept private var wide: CGFloat = 0
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.flat) private var flat
  @Environment(\.theme) private var theme
  static let high: CGFloat = 164

  var body: some View {
    let me = b.me, art = Portrait(me: me, theme: theme), shape = Soft(radius: 19)
    TimelineView(.animation(minimumInterval: 1 / 60, paused: still || flat || !b.deskSeen)) { t in
      let now = t.date.timeIntervalSinceReferenceDate
      let pose = me.pet.isEmpty ? nil : still || flat ? Pose.rest : life.pose(now, .idle, look: life.toPointer())
      Canvas { c, s in
        sea(c, s, now)
        if let pose {
          var g = c
          let k = 1.2
          // A shadow on the sand that gets smaller when it jumps.
          let up = max(0, min(1, -pose.y / 30))
          g.fill(Path(ellipseIn: CGRect(x: s.width / 2 - 30 + 10 * up, y: s.height - 21, width: 60 - 20 * up, height: 10)), with: .color(.black.opacity(0.26 - 0.12 * up)))
          g.translateBy(x: s.width / 2 - 50 * k, y: s.height - 17 - 95 * k); g.scaleBy(x: k, y: k)
          art.draw(g, pose); art.draw(g, life.bits, at: now)
        }
      }
    }
    .frame(height: Stage.high)
    .clipShape(shape)
    .overlay { shape.strokeBorder(Tone.veil(0.12, 0.2), lineWidth: 1).allowsHitTesting(false) }
    .contentShape(shape)
    .onGeometryChange(for: CGPoint.self) { let r = $0.frame(in: .global); return CGPoint(x: r.midX, y: r.midY) } action: { life.home = $0 }
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { wide = $0 }
    .onContinuousHover { phase in
      guard case .active(let p) = phase else { last = nil; return }
      if let l = last, abs(p.x - wide / 2) < 60 { life.stroke(hypot(p.x - l.x, p.y - l.y)) }
      last = p
    }
    .onTapGesture { if !me.pet.isEmpty { life.trick() } }
    .overlay(alignment: .bottomTrailing) {
      if !me.pet.isEmpty { Pill("Treat", small: true) { life.play(.eat) }.help("Give it something to eat").padding(9) }
    }
    .overlay {
      if me.pet.isEmpty {
        VStack(spacing: 5) {
          Text("Some company?").font(.system(size: 17, weight: .semibold, design: .rounded))
          Text("Pick a pet. It sits on the bar and swims along while I work.").font(.system(size: 13)).foregroundStyle(Tone.body)
        }
        .padding(.bottom, 14).allowsHitTesting(false)
      }
    }
    .accessibilityElement(children: .contain).accessibilityLabel("Your pet")
  }

  private func sea(_ c: GraphicsContext, _ s: CGSize, _ now: Double) {
    let all = Path(CGRect(origin: .zero, size: s))
    c.fill(all, with: .linearGradient(Gradient(colors: [theme.light[0].opacity(0.78), theme.light[1].opacity(0.55), theme.depth]), startPoint: .zero, endPoint: CGPoint(x: 0, y: s.height * 1.35)))
    // Light from the surface.
    for i in 0..<5 {
      let n = Double(i), x = s.width * (0.08 + 0.21 * n) + 9 * sin(now * 0.35 + n * 1.7), w = 20 + 10 * sin(n * 2.3)
      c.fill(Path { $0.move(to: CGPoint(x: x, y: -4)); $0.addLine(to: CGPoint(x: x + w, y: -4)); $0.addLine(to: CGPoint(x: x + w * 2.4 - 58, y: s.height)); $0.addLine(to: CGPoint(x: x - 58, y: s.height)); $0.closeSubpath() }, with: .linearGradient(Gradient(colors: [.white.opacity(0.17 + 0.05 * sin(now * 0.6 + n)), .clear]), startPoint: .zero, endPoint: CGPoint(x: 0, y: s.height * 0.9)))
    }
    // Sand, and plants that sway.
    for (x, high, n) in [(34.0, 62.0, 0.0), (48, 40, 1.4), (s.width - 104, 40, 2.1), (s.width - 92, 27, 3.3)] {
      for side in [-1.0, 1.0] { c.stroke(Path { p in
        p.move(to: CGPoint(x: x + side * 2, y: s.height - 8))
        for step in 1...8 { let u = Double(step) / 8; p.addLine(to: CGPoint(x: x + side * (2 + 6 * sin(u * 3)) + 9 * u * sin(now * 0.9 + n + u * 2.4), y: s.height - 8 - high * u * (side < 0 ? 1 : 0.8))) }
      }, with: .linearGradient(Gradient(colors: [Color(0x9CF2C4).opacity(0.75), Color(0x1F7D6B).opacity(0.75)]), startPoint: CGPoint(x: 0, y: s.height - high), endPoint: CGPoint(x: 0, y: s.height)), style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round)) }
    }
    c.fill(Path(ellipseIn: CGRect(x: -60, y: s.height - 23, width: s.width + 120, height: 66)), with: .linearGradient(Gradient(colors: [Color(0xF6E3BC).opacity(0.92), Color(0xB99A6A)]), startPoint: CGPoint(x: 0, y: s.height - 24), endPoint: CGPoint(x: 0, y: s.height + 10)))
    // None behind the text that stands here as long as there is no pet.
    water(c, CGRect(origin: .zero, size: s), now, b.me.pet.isEmpty ? 40 : 18, 11, free: b.me.pet.isEmpty ? 38...(s.width - 38) : nil)
  }
}

/// A small, still picture of a pet, to choose from.
struct PetFace: View {
  let me: Personal
  @Environment(\.theme) private var theme
  var body: some View {
    Canvas { c, s in
      var g = c
      let k = s.width / 54
      g.scaleBy(x: k, y: k)
      Portrait(me: me, theme: theme).window(g, .rest, rim: theme.ring)
    }
    .accessibilityHidden(true)
  }
}

// MARK: Out on the screen

/// Swims to where the agent works, as if on a soft spring.
@MainActor final class Swimmer {
  private(set) var at = CGPoint.zero, speed = CGVector.zero, trail: [(x: Double, y: Double, size: Double, born: Double)] = []
  var goal = CGPoint.zero
  private var last = 0.0, puff = 0.0
  func start(_ p: CGPoint) { at = p; goal = p; speed = .zero; trail = []; last = 0 }
  var there: Bool { hypot(goal.x - at.x, goal.y - at.y) < 26 }
  /// It has arrived and only floats there.
  let floats = PassthroughSubject<Bool, Never>()
  private var floating = false
  func step(_ now: Double) {
    var left = last == 0 ? 0 : min(0.1, max(0, now - last))
    last = now
    // Small steps, so it moves the same however often the screen is drawn.
    while left > 0 {
      let dt = min(1 / 120, left); left -= dt
      speed.dx += ((goal.x - at.x) * 17 - speed.dx * 7.2) * dt; speed.dy += ((goal.y - at.y) * 17 - speed.dy * 7.2) * dt
      at.x += speed.dx * dt; at.y += speed.dy * dt
    }
    let v = hypot(speed.dx, speed.dy)
    if now - puff > (v > 110 ? 0.045 : 0.6) { puff = now; trail.append((at.x + .random(in: -13...13), at.y + .random(in: -10...12), .random(in: 3...9), now)) }
    trail.removeAll { now - $0.born > 1.2 }
    if (v < 9 && there) != floating { floating.toggle(); let f = floating; DispatchQueue.main.async { self.floats.send(f) } }
  }
}

struct Diver: View {
  let me: Personal, life: Life, swimmer: Swimmer
  private let side: CGFloat = 260, k = 0.62
  @Kept private var floating = false
  var body: some View {
    let art = Portrait(me: me, theme: .named(me.theme))
    TimelineView(.animation(minimumInterval: floating ? 1 / 30 : 1 / 60)) { t in
      let now = t.date.timeIntervalSinceReferenceDate, _ = swimmer.step(now), at = swimmer.at, look = CGEvent(source: nil)?.location ?? at
      let pose = life.pose(now, .swimming, look: CGVector(dx: look.x - at.x, dy: look.y - at.y), speed: swimmer.speed), drops = swimmer.trail
      Canvas { c, s in
        for d in drops {
          let u = (now - d.born) / 1.2, x = d.x - at.x + side / 2 + 3 * sin(u * 7 + d.size), y = d.y - at.y + side / 2 - 40 * u, far = hypot(x - side / 2, y - side / 2) / (side / 2)
          var g = c
          g.opacity = max(0, 1 - far * far) * (1 - u)
          bubble(g, x, y, d.size * (0.7 + 0.5 * u), edge: art.theme.light[1])
        }
        var g = c
        g.translateBy(x: s.width / 2, y: s.height / 2); g.scaleBy(x: k, y: k); g.translateBy(x: -50, y: -58)
        // A soft glow, so it can be seen on any page.
        g.fill(Path(ellipseIn: CGRect(x: -8, y: 0, width: 116, height: 112)), with: .radialGradient(Gradient(colors: [.black.opacity(0.26), .clear]), center: CGPoint(x: 50, y: 58), startRadius: 16, endRadius: 56))
        art.draw(g, pose, diving: true); art.draw(g, life.bits, at: now)
      }
      .frame(width: side, height: side).position(at)
    }
    .onReceive(swimmer.floats) { floating = $0 }
    .accessibilityHidden(true)
  }
}

/// Bubbles and sparks burst out from under the bar when a task is done.
struct Party: View {
  struct Place: Equatable { let id = UUID(), began = Date(); let x: CGFloat, y: CGFloat, wide: CGFloat }
  let theme: Theme, place: Place
  private let high: CGFloat = 300
  private var wide: CGFloat { place.wide }
  private var began: Date { place.began }
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 60)) { t in
      let now = t.date.timeIntervalSince(began)
      Canvas { c, s in
        for i in 0..<34 {
          let n = Double(i), r = (n * 0.618).truncatingRemainder(dividingBy: 1), q = (n * 0.414 + 0.2).truncatingRemainder(dividingBy: 1), u = (now - 0.12 * q) / (1.3 + 0.6 * r)
          if u <= 0 || u >= 1 { continue }
          let from = (r - 0.5) * Double(wide) * 0.86, out = (r - 0.5) * 150, reach = 60 + 130 * q, ease = 1 - pow(1 - u, 2.6)
          var g = c
          g.opacity = min(1, u * 9) * (u > 0.7 ? (1 - u) / 0.3 : 1)
          let x = s.width / 2 + from + out * ease
          if i % 3 == 0 {
            let y = reach * ease + 26 * u * u, a = u * 5 + n
            g.translateBy(x: x, y: y); g.rotate(by: .radians(a))
            g.fill(Path(roundedRect: CGRect(x: -3.6, y: -1.7 * abs(cos(a * 1.7)) - 0.4, width: 7.2, height: 3.4 * abs(cos(a * 1.7)) + 0.8), cornerRadius: 1.2), with: .color([theme.light[0], theme.light[2], Color(0xFFE08A), Color(0xFF9DB8)][i % 4]))
          } else { bubble(g, x + 5 * sin(now * 3 + n), reach * ease - 34 * u * u, 6 + 12 * q, edge: theme.light[1]) }
        }
      }
    }
    // They come out from under the bar, which lies above this layer.
    .frame(width: wide + 180, height: high).position(x: place.x, y: place.y - 16 + high / 2).allowsHitTesting(false).accessibilityHidden(true)
  }
}
