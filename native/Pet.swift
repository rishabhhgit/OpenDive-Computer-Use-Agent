import AppKit
import Combine
import SwiftUI

// The pet: what it can look like, how it moves, and how it is drawn. All of it is drawn with code, so there are no picture files.
// It is drawn in a square of 100 by 100, standing on the lower edge.

// MARK: What is yours

/// What you have made your own: the colour of the glass, what the app calls you, and the pet. It stays on this Mac.
struct Personal: Equatable {
  var who = "", theme = "cream"
  /// white, with dark text, or dark, with white text
  var glass = "white"
  /// The kind of pet. Empty: none. Until you choose, it is the otter.
  var pet = "otter", coat = 0, extra = "none", name = ""
  /// It comes out and swims next to the agent's pointer. Otherwise it stays next to the logo.
  var swims = true
  init() {}
  /// Anything missing or unknown is replaced, so an old or damaged setting never does harm.
  init(_ d: [String: Any]) {
    func text(_ k: String) -> String { String((d[k] as? String ?? "").prefix(24)) }
    who = text("who"); name = text("name"); theme = Theme.named(text("theme")).id; glass = text("glass") == "dark" ? "dark" : "white"
    if d["pet"] != nil { pet = Species.all.contains { $0.id == text("pet") } ? text("pet") : "" }
    coat = max(0, min(3, d["coat"] as? Int ?? 0))
    extra = Personal.extras.contains { $0.id == text("extra") } ? text("extra") : "none"
    swims = d["swims"] as? Bool ?? true
  }
  var scheme: ColorScheme { glass == "dark" ? .dark : .light }
  var saved: [String: Any] { ["who": who, "theme": theme, "glass": glass, "pet": pet, "coat": coat, "extra": extra, "name": name, "swims": swims] }
  static let extras: [(id: String, title: String)] = [("none", "Nothing"), ("mask", "Diving mask"), ("scarf", "Scarf"), ("bow", "Bow tie"), ("glasses", "Glasses"), ("phones", "Headphones"), ("flower", "Flower"), ("party", "Party hat"), ("crown", "Crown")]
  var species: Species? { Species.all.first { $0.id == pet } }
  /// What it is called, or what it is.
  var called: String { name.isEmpty ? "your \(species?.title.lowercased() ?? "pet")" : name }
}

/// The colours of a pet: most of it, its face or belly, its marks, and the inside of its ears. `iris` is for eyes on dark fur.
struct Coat { let main: UInt32, light: UInt32, dark: UInt32, inner: UInt32; var iris: UInt32? }
struct Species: Identifiable {
  let id: String, title: String, food: String
  let head: CGSize, eyes: Double, coats: [Coat]
  /// Its ears or gills reach out so far to the sides that it needs that much more room.
  var wide: CGFloat = 0
  static let all = [
    Species(id: "otter", title: "Otter", food: "🐟", head: CGSize(width: 64, height: 53), eyes: 13.5, coats: [
      Coat(main: 0x9A6B4B, light: 0xF0D9BC, dark: 0x5D3C28, inner: 0x6B4630), Coat(main: 0x6E7787, light: 0xE4E8EE, dark: 0x3C4352, inner: 0x4A5161), Coat(main: 0xC99B6A, light: 0xFBEBD3, dark: 0x7E5732, inner: 0x94683F), Coat(main: 0x5A4238, light: 0xD9BFA6, dark: 0x2E1F19, inner: 0x3C2A22)]),
    Species(id: "cat", title: "Cat", food: "🐟", head: CGSize(width: 64, height: 51), eyes: 13.5, coats: [
      Coat(main: 0xF2A65A, light: 0xFFF1DE, dark: 0xC46F28, inner: 0xF7A9A0), Coat(main: 0x9BA3B0, light: 0xF3F5F8, dark: 0x5E6674, inner: 0xEFA9B4), Coat(main: 0x3B3D4A, light: 0x6A6D7E, dark: 0x1D1E27, inner: 0x8B6B7D, iris: 0xF2D65C), Coat(main: 0xF7ECDD, light: 0xFFFFFF, dark: 0x8A6A55, inner: 0xF3B2AE, iris: 0x63B8E8)]),
    Species(id: "dog", title: "Dog", food: "🦴", head: CGSize(width: 62, height: 53), eyes: 13, coats: [
      Coat(main: 0xD9A066, light: 0xFFF3E0, dark: 0x8A5A32, inner: 0xF0A79E), Coat(main: 0xF6F1EA, light: 0xFFFFFF, dark: 0x8B5E3C, inner: 0xF0A79E), Coat(main: 0x4A4552, light: 0xE9DCCB, dark: 0x262330, inner: 0xD98F8F), Coat(main: 0x8C5B3F, light: 0xEBCFB2, dark: 0x4F2F1E, inner: 0xDE9A8E)], wide: 2),
    Species(id: "fox", title: "Fox", food: "🍇", head: CGSize(width: 66, height: 50), eyes: 14, coats: [
      Coat(main: 0xF0803C, light: 0xFFF6EC, dark: 0x4A2A22, inner: 0x5B3228), Coat(main: 0xF1F4F8, light: 0xFFFFFF, dark: 0x9AA8B8, inner: 0xE9B9C2), Coat(main: 0x68707F, light: 0xEDF0F4, dark: 0x2B303B, inner: 0x3A404D), Coat(main: 0xE3BF86, light: 0xFFF7E8, dark: 0x7A5A38, inner: 0x8F6D49)]),
    Species(id: "bunny", title: "Bunny", food: "🥕", head: CGSize(width: 60, height: 51), eyes: 13.5, coats: [
      Coat(main: 0xFBF8F5, light: 0xFFFFFF, dark: 0xC9BDB6, inner: 0xF9B4BE), Coat(main: 0xB9A796, light: 0xF6EEE5, dark: 0x7D6B5C, inner: 0xF0A9AE), Coat(main: 0x8F98A8, light: 0xF1F3F6, dark: 0x596172, inner: 0xF0AFBD), Coat(main: 0xE9C6DC, light: 0xFFF6FB, dark: 0xB283A0, inner: 0xF78FB3)]),
    Species(id: "panda", title: "Panda", food: "🎋", head: CGSize(width: 66, height: 54), eyes: 14, coats: [
      Coat(main: 0xFAFAF8, light: 0xFFFFFF, dark: 0x2B2D36, inner: 0x4A4D59), Coat(main: 0xF9EFE3, light: 0xFFFFFF, dark: 0x7B4A33, inner: 0x9A6248), Coat(main: 0xEEF3FA, light: 0xFFFFFF, dark: 0x3D5A86, inner: 0x5C7BAA), Coat(main: 0xFDEFF4, light: 0xFFFFFF, dark: 0x9A5478, inner: 0xBC7699)]),
    Species(id: "penguin", title: "Penguin", food: "🦐", head: CGSize(width: 58, height: 54), eyes: 10.5, coats: [
      Coat(main: 0x3E4C6B, light: 0xFFFFFF, dark: 0x232D45, inner: 0xFFB03B), Coat(main: 0x2E3038, light: 0xFDFBF6, dark: 0x17181D, inner: 0xFF9D3B), Coat(main: 0x6C9BC4, light: 0xFFFFFF, dark: 0x3F6A92, inner: 0xFFB84D), Coat(main: 0xB77FA8, light: 0xFFF8FC, dark: 0x82507A, inner: 0xFFB24A)]),
    Species(id: "axolotl", title: "Axolotl", food: "🦐", head: CGSize(width: 68, height: 47), eyes: 19, coats: [
      Coat(main: 0xFFC2CF, light: 0xFFE8EC, dark: 0xF0668C, inner: 0xF0668C), Coat(main: 0xFFE08A, light: 0xFFF5D1, dark: 0xF29B3E, inner: 0xF29B3E), Coat(main: 0xA6E6D3, light: 0xE2FBF3, dark: 0x3FAE9A, inner: 0x3FAE9A), Coat(main: 0xC9BBF7, light: 0xEFEAFF, dark: 0x8468DB, inner: 0x8468DB)], wide: 8),
  ]
}

// MARK: How it moves

/// Where everything is at one moment. Kept as one row of numbers, so that all of it can glide from one mood to the next.
struct Pose {
  var v = SIMD16<Double>(repeating: 0)
  /// How far it hops: up is less than 0.
  var y: Double { get { v[0] } set { v[0] = newValue } }
  /// 1 is pressed flat, -1 is stretched.
  var squash: Double { get { v[1] } set { v[1] = newValue } }
  /// How far all of it leans, and only its head, in degrees.
  var lean: Double { get { v[2] } set { v[2] = newValue } }
  var nod: Double { get { v[5] } set { v[5] = newValue } }
  var headX: Double { get { v[3] } set { v[3] = newValue } }
  var headY: Double { get { v[4] } set { v[4] = newValue } }
  /// 0 is closed, 1 is open.
  var eye: Double { get { v[6] } set { v[6] = newValue } }
  /// From 0.5 on its eyes laugh.
  var smile: Double { get { v[7] } set { v[7] = newValue } }
  var gazeX: Double { get { v[8] } set { v[8] = newValue } }
  var gazeY: Double { get { v[9] } set { v[9] = newValue } }
  /// -1 hanging, 1 up.
  var ears: Double { get { v[10] } set { v[10] = newValue } }
  /// -1 sad, 1 happy.
  var grin: Double { get { v[11] } set { v[11] = newValue } }
  var open: Double { get { v[12] } set { v[12] = newValue } }
  /// Its paws: 0 down, 1 up.
  var left: Double { get { v[13] } set { v[13] = newValue } }
  var right: Double { get { v[14] } set { v[14] = newValue } }
  var tail: Double { get { v[15] } set { v[15] = newValue } }
  /// Around itself: 1 is towards you, -1 away.
  var turn = 1.0
  /// Seconds, for small movements such as kicking legs.
  var t = 0.0
  /// How strongly it kicks.
  var kick = 0.0
  static let rest: Pose = { var p = Pose(); p.eye = 1; p.grin = 0.5; return p }()
}

/// Something small that flies around it, such as a heart.
struct Bit { enum Kind { case heart, bubble, spark, crumb, drop, z, bang, food }; let kind: Kind, born: Double, lasts: Double, x: Double, y: Double, dx: Double, dy: Double, size: Double, seed: Double }

/// The pet is alive: it has a mood, does things by itself, and reacts to you.
@MainActor final class Life {
  enum Mood { case idle, asleep, listening, hearing, busy, swimming, asking, watching, sad }
  enum Act { case hello, dive, cheer, jump, spin, wave, look, yawn, eat, no }
  static let lasts: [Act: Double] = [.dive: 0.42, .hello: 1.7, .cheer: 1.9, .jump: 0.75, .spin: 0.85, .wave: 1.3, .look: 1.9, .yawn: 2.0, .eat: 2.6, .no: 0.8]

  /// Where the pointer is, counted from the top left corner of its window. Nil: the pet looks straight ahead, as in pictures.
  var pointer: () -> CGPoint? = { nil }
  /// Where the pet is, counted in the same way.
  var home = CGPoint.zero
  func toPointer() -> CGVector? { pointer().map { CGVector(dx: $0.x - home.x, dy: $0.y - home.y) } }
  private(set) var bits: [Bit] = []
  private var p = Pose.rest, late = 0.0, last = 0.0, act: Act?, began = 0.0, blink = 0.0, bored = 0.0, puff = 0.0, loved = -10.0, stroked = 0.0, strokedAt = 0.0, tricks = 0

  func play(_ a: Act) { act = a; began = -1 }
  /// The next thing the agent does, and what is going on around it.
  private(set) var job = Job.think
  private var jobAt = 0.0, gasped = -10.0
  var air = Air()
  func at(_ j: Job) { if j != job || [.click, .key, .oops].contains(j) { job = j; jobAt = Date.timeIntervalSinceReferenceDate } }
  /// You said something nice.
  func love() { loved = Date.timeIntervalSinceReferenceDate }
  /// Something came suddenly.
  func gasp() { gasped = Date.timeIntervalSinceReferenceDate }
  /// A press: each time something else.
  func trick() { let all: [Act] = [.jump, .wave, .spin, .cheer]; play(all[tricks % all.count]); tricks += 1 }
  /// The pointer moved over it. Enough of that is stroking.
  func stroke(_ far: Double) {
    let now = Date.timeIntervalSinceReferenceDate
    stroked = (now - strokedAt > 0.6 ? 0 : stroked) + far; strokedAt = now
    if stroked > 46 { loved = now }
  }
  var adored: Bool { Date.timeIntervalSinceReferenceDate - loved < 1.4 }

  /// Seconds from one picture to the next. Short while it does something, long while it only breathes, so that it costs next to nothing.
  let paces = PassthroughSubject<Double, Never>()
  private(set) var pace = 1.0 / 30
  private var gaze = 0.0, felt: Mood?, changedAt = -10.0
  private func hurry(_ now: Double, _ mood: Mood, _ to: Double) {
    let looks = abs(to - gaze) > 0.02; gaze = to
    // Into another mood it glides, and that takes more pictures than being in it.
    if mood != felt { felt = mood; changedAt = now }
    let lively = act != nil || now - changedAt < 0.8 || now - loved < 1.4 || now - gasped < 1 || now - strokedAt < 0.6 || mood == .swimming
    var want = 1.0 / 6
    if lively { want = 1.0 / 60 } else if mood != .asleep, mood == .busy || mood == .hearing || looks || !bits.isEmpty { want = 1.0 / 20 }
    if want == pace { return }
    pace = want
    // Not while the view is being drawn.
    DispatchQueue.main.async { self.paces.send(want) }
  }

  private func bit(_ k: Bit.Kind, _ now: Double, _ x: Double, _ y: Double, dx: Double = 0, dy: Double = -20, size: Double = 9, lasts: Double = 1.5) {
    if bits.count < 60 { bits.append(Bit(kind: k, born: now, lasts: lasts, x: x, y: y, dx: dx, dy: dy, size: size, seed: .random(in: 0...6.28))) }
  }
  private func every(_ s: Double, _ now: Double) -> Bool { if now - puff > s { puff = now; return true }; return false }

  /// The pose at a moment. `look` is the way to the pointer, `voice` how loud you are, `speed` how fast it swims.
  func pose(_ now: Double, _ mood: Mood, look: CGVector? = nil, voice: Double = 0, speed: CGVector = .zero) -> Pose {
    let dt = last == 0 ? 0 : min(0.1, max(0, now - last))
    last = now
    bits.removeAll { now - $0.born > $0.lasts }
    var g = Pose.rest, quick = 9.0
    // It breathes, its tail moves, and it blinks now and then.
    g.squash = 0.10 * sin(now * 2.2); g.tail = 0.35 * sin(now * 1.9); g.nod = 1.5 * sin(now * 0.8); g.ears = 0.15
    if now > blink + 0.13 { blink = now + .random(in: 1.8...5) }
    if now > blink { g.eye = 0 }
    if let look {
      let dx = look.dx, dy = look.dy, far = max(1, hypot(dx, dy)), much = min(1, far / 90)
      g.gazeX = dx / far * much; g.gazeY = dy / far * much
      g.headX = g.gazeX * 2.2; g.headY = g.gazeY * 1.6
    }
    switch mood {
    case .idle:
      if bored == 0 { bored = now + .random(in: 5...9) }
      if now > bored, act == nil { bored = now + .random(in: 8...17); play((air.late || air.tired ? [.yawn, .yawn, .look] : [.look, .look, .yawn, .wave, .jump, .spin]).randomElement()!) }
      if air.late || air.tired { g.eye = min(g.eye, 0.68); g.ears = air.tired ? -0.5 : -0.1; g.tail *= 0.4 }
      if air.tired { g.headY += 3; g.grin = 0.1 }
      if air.offline { g.ears = 0.8; if look == nil { g.gazeY = -0.7 }; g.grin = -0.2 }
      // Its tongue is out, and now and then it drips.
      if air.hot { g.open = 0.22 + 0.06 * sin(now * 7); if every(3.2, now) { bit(.drop, now, 76, 24, dx: 1, dy: 13, size: 6, lasts: 1.2) } }
    case .asleep:
      g.eye = 0; g.headY = 5; g.nod = 7 + 1.5 * sin(now * 1.1); g.ears = -0.5; g.squash = 0.25 + 0.16 * sin(now * 1.1); g.tail = 0; g.gazeX = 0; g.gazeY = 0; g.headX = 0; g.grin = 0.3; quick = 3
      if every(1.7, now) { bit(.z, now, 72, 24, dx: 7, dy: -15, size: 11, lasts: 2.6) }
    case .listening, .hearing:
      g.ears = 1; g.nod = 7 * sin(now * 0.9); g.eye = g.eye == 0 ? 0 : 1.08
      if mood == .hearing { g.headY += -2.6 * voice; g.squash -= 0.5 * voice; g.nod = 5; g.open = 0.12 * voice }
    case .busy:
      quick = 22; g.ears = 0.4; helps(now, &g, paws: true)
    case .swimming:
      let v = hypot(speed.dx, speed.dy)
      g.lean = max(-34, min(34, speed.dx / 13)); g.left = 0.42 + 0.3 * sin(now * 7); g.right = 0.42 - 0.3 * sin(now * 7); g.tail = sin(now * 9) * min(1, 0.4 + v / 300)
      g.y = 2.5 * sin(now * 2.1); g.squash = 0.12 * sin(now * 4) - min(0.35, v / 1600); g.ears = -0.3
      // On its way it looks where it is going. Where it has arrived it helps.
      if v < 60 { helps(now, &g, paws: false) }
    case .asking:
      g.right = 0.92 + 0.08 * sin(now * 6); g.ears = 1; g.nod = -5; g.eye = g.eye == 0 ? 0 : 1.1
      if every(1.5, now) { bit(.bang, now, 82, 18, dy: -5, size: 15, lasts: 1.3) }
    case .watching: g.ears = 0.7; g.headX *= 1.7
    case .sad:
      g.ears = -1; g.headY = 4; g.grin = -1; g.eye = min(g.eye, 0.78); g.tail = -0.4
      if every(2.4, now) { bit(.drop, now, 74, 26, dx: 1, dy: 13, size: 7, lasts: 1.2) }
    }
    if now - gasped < 0.9 { g.eye = 1.15; g.ears = 1.1; g.open = 0.3; g.smile = 0; g.squash = -0.4; g.left = 0.5; g.right = 0.5; g.grin = -0.2 }
    if now - loved < 1.4 {
      g.smile = 1; g.ears = -0.35; g.nod = 6 * sin(now * 3); g.squash = 0.3 + 0.12 * sin(now * 14); g.tail = sin(now * 8); g.grin = 1
      if every(0.28, now) { bit(.heart, now, .random(in: 24...76), 22, dx: .random(in: -9...9), dy: -24, size: .random(in: 7...11), lasts: 1.2) }
    }
    p.v += (g.v - p.v) * (1 - exp(-dt * quick))
    var out = p
    out.t = now; out.kick = mood == .swimming ? 1 : 0
    perform(now, &out)
    hurry(now, mood, g.gazeX + 3 * g.gazeY)
    // Its ears are soft and arrive a little later than the rest of it.
    let high = out.y + out.headY
    late += (high - late) * (1 - exp(-dt * 11))
    out.ears += max(-1.2, min(1.2, (high - late) * 0.09))
    return out
  }

  /// It does what the agent does. `paws`: they are free for it, because it stands and does not swim.
  private func helps(_ now: Double, _ g: inout Pose, paws: Bool) {
    let ago = max(0, now - jobAt), jab = exp(-ago * 6)
    var left = 0.0, right = 0.0
    switch job {
    // A paw at its chin, and small bubbles as it ponders.
    case .think: right = 0.62 + 0.04 * sin(now * 2); g.nod = 7; g.gazeX = 0.5; g.gazeY = -0.8; g.headY = -1.5; g.ears = 0.2; if every(0.9, now) { bit(.bubble, now, 80, 26, dx: 3, dy: -12, size: 5, lasts: 1.3) }
    case .look: left = 0.12; right = 0.12; g.gazeX = sin(now * 1.9); g.headX = 2.6 * sin(now * 1.9); g.gazeY = 0.25; g.ears = 0.9; if g.eye > 0 { g.eye = 1.08 }
    // It taps away.
    case .type: let beat = sin(now * 19); left = 0.24 + 0.15 * beat; right = 0.24 - 0.15 * beat; g.headY = 1.5 + 0.8 * abs(beat); g.gazeX = 0.4 * sin(now * 1.6); g.gazeY = 0.75
    case .key, .click: left = 0.12; right = 0.2 + 0.7 * jab; g.headY = 1.6 * jab; g.gazeX = 0.6; g.gazeY = 0.35; g.squash += 0.25 * jab
    // A paw over its eyes, to see far.
    case .open, .hover: left = 0.14; right = 0.84; g.headX = 4 * sin(now * 2.4); g.gazeX = sin(now * 2.4); g.gazeY = -0.1; g.ears = 1; if g.eye > 0 { g.eye = 1.1 }
    case .scroll: right = 0.45 + 0.3 * sin(now * 3.2); g.gazeY = 0.85 * sin(now * 3.2); g.headY = 2.2 * sin(now * 3.2)
    case .drag, .draw: left = 0.1; right = 0.5 + 0.3 * sin(now * 3.6); g.gazeX = 0.8 * cos(now * 3.6); g.gazeY = 0.3 + 0.4 * sin(now * 3.6); g.headX = 2.4 * cos(now * 3.6); g.tail = sin(now * 5); g.open = 0.1
    case .wait: right = 0.1 + 0.1 * max(0, sin(now * 6)); g.gazeX = -0.6; g.gazeY = 0.5; g.nod = 5 * sin(now * 1.1); g.eye = min(g.eye, 0.8); g.ears = 0
    case .oops: left = 0.7 * exp(-ago * 1.4); right = left; g.eye = 1.15; g.ears = 1.1 - 1.6 * min(1, ago); g.open = 0.3 * exp(-ago * 1.4); g.grin = -0.3; if ago < 0.2, every(1, now) { bit(.bang, now, 82, 18, dy: -5, size: 15, lasts: 1.1) }
    case .offline: g.ears = -0.8; g.gazeX = 0.7 * sin(now * 0.9); g.gazeY = -0.8; g.grin = -0.7; if every(2.4, now) { bit(.drop, now, 74, 26, dx: 1, dy: 13, size: 7, lasts: 1.2) }
    }
    if paws { g.left = left; g.right = right }
  }

  /// The one thing it is doing right now, on top of its mood.
  private func perform(_ now: Double, _ o: inout Pose) {
    guard let a = act else { return }
    let fresh = began < 0
    if fresh { began = now }
    let long = Life.lasts[a]!, u = (now - began) / long
    if u >= 1 { act = nil; return }
    /// Rises to 1 and goes back to 0 in this part of the time.
    func hump(_ from: Double, _ to: Double) -> Double { u <= from || u >= to ? 0 : sin(.pi * (u - from) / (to - from)) }
    /// 0 to 1 in this part, softly.
    func ramp(_ from: Double, _ to: Double) -> Double { let x = max(0, min(1, (u - from) / (to - from))); return x * x * (3 - 2 * x) }
    func hop(_ from: Double, _ to: Double, _ high: Double) {
      let gap = to - from
      o.y -= high * hump(from, to); o.squash += 0.9 * hump(from - gap * 0.22, from + gap * 0.1) + 0.8 * hump(to - gap * 0.06, to + gap * 0.3) - 0.55 * hump(from, from + gap * 0.7)
    }
    switch a {
    case .hello:
      // It comes up from below, a little too far, and waves.
      let x = min(1, u / 0.3) - 1
      o.y += 70 * -(x * x * (2.6 * x + 1.6))
      let up = ramp(0.3, 0.4) * (1 - ramp(0.88, 1)); o.right = max(o.right, up * (0.86 + 0.14 * sin(now * 15))); o.nod += 5 * up; o.smile = max(o.smile, up)
    case .dive:
      // A small hop, and down it goes.
      o.y += -9 * hump(0, 0.45) + 110 * ramp(0.32, 1); o.left = 1; o.right = 1; o.smile = 1
    case .cheer:
      hop(0.04, 0.38, 24); hop(0.46, 0.80, 24)
      let up = ramp(0, 0.1) * (1 - ramp(0.86, 1)); o.left = max(o.left, up); o.right = max(o.right, up); o.smile = max(o.smile, up); o.grin = 1; o.open = max(o.open, 0.55 * up); o.tail = sin(now * 14)
      if fresh { for i in 0..<9 { let w = Double(i) / 9 * 6.28; bit(i % 3 == 0 ? .heart : .spark, now, 50 + 20 * cos(w), 34 + 16 * sin(w), dx: 40 * cos(w), dy: 34 * sin(w) - 14, size: .random(in: 6...10), lasts: 1.1) } }
    case .jump: hop(0.08, 0.82, 27); o.smile = max(o.smile, hump(0.05, 0.95) > 0.3 ? 1 : 0)
    case .spin: hop(0.1, 0.8, 13); o.turn = cos(2 * .pi * ramp(0.08, 0.85)); o.smile = 1
    case .wave: let up = ramp(0, 0.16) * (1 - ramp(0.84, 1)); o.right = max(o.right, up * (0.86 + 0.14 * sin(now * 15))); o.nod += 6 * up; o.smile = max(o.smile, up)
    case .look: let s = -hump(0.02, 0.46) + hump(0.5, 0.96); o.gazeX = s; o.headX += 4 * s; o.nod += 5 * s; o.gazeY = -0.2
    case .yawn: let y = hump(0.08, 0.85); o.open = max(o.open, 0.95 * y); o.headY -= 3 * y; o.squash -= 0.4 * y; if y > 0.25 { o.eye = 0; o.smile = 0 }; o.left = max(o.left, 0.62 * y); o.ears -= 0.7 * y
    case .eat:
      if fresh { bit(.food, now, 50, -14, dy: 0, size: 17, lasts: long * 0.27) }
      o.gazeX = 0; o.gazeY = u < 0.27 ? -1 : 0; o.headY -= 2.5 * hump(0, 0.3)
      o.open = max(o.open, u < 0.27 ? ramp(0.05, 0.2) * 0.95 : 0.34 * abs(sin(now * 13)) * (1 - ramp(0.72, 0.8)))
      if u > 0.29 { o.smile = max(o.smile, u > 0.7 ? 1 : 0); o.squash += 0.12 * sin(now * 13) }
      if u > 0.29, u < 0.7, every(0.13, now) { bit(.crumb, now, 50 + .random(in: -5...5), 56, dx: .random(in: -14...14), dy: 16, size: .random(in: 1.6...3), lasts: 0.6) }
      if u > 0.76, every(0.3, now) { bit(.heart, now, .random(in: 26...74), 20, dx: .random(in: -8...8), dy: -24, size: 9, lasts: 1.2) }
    case .no: o.headX += 5 * sin(u * 6 * .pi) * (1 - u); o.ears -= 0.6 * hump(0, 1)
    }
  }
}

// MARK: How it is drawn

private func mix(_ a: UInt32, _ b: UInt32, _ t: Double) -> Color {
  func part(_ s: UInt32) -> Double { (Double(a >> s & 255) * (1 - t) + Double(b >> s & 255) * t) / 255 }
  return Color(.sRGB, red: part(16), green: part(8), blue: part(0), opacity: 1)
}
private func oval(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> Path { Path(ellipseIn: CGRect(x: x - w / 2, y: y - h / 2, width: w, height: h)) }
/// Rounder than an ellipse at its corners, like a cheek.
private func plump(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ k: Double = 0.64) -> Path {
  let a = w / 2, b = h / 2, i = a * k, j = b * k
  var p = Path()
  p.move(to: CGPoint(x: x, y: y - b))
  p.addCurve(to: CGPoint(x: x + a, y: y), control1: CGPoint(x: x + i, y: y - b), control2: CGPoint(x: x + a, y: y - j))
  p.addCurve(to: CGPoint(x: x, y: y + b), control1: CGPoint(x: x + a, y: y + j), control2: CGPoint(x: x + i, y: y + b))
  p.addCurve(to: CGPoint(x: x - a, y: y), control1: CGPoint(x: x - i, y: y + b), control2: CGPoint(x: x - a, y: y + j))
  p.addCurve(to: CGPoint(x: x, y: y - b), control1: CGPoint(x: x - a, y: y - j), control2: CGPoint(x: x - i, y: y - b))
  p.closeSubpath()
  return p
}
private func points(_ xy: [(Double, Double)], round: Double) -> Path {
  let all = xy.map { CGPoint(x: $0.0, y: $0.1) }, n = all.count
  var p = Path()
  p.move(to: CGPoint(x: (all[n - 1].x + all[0].x) / 2, y: (all[n - 1].y + all[0].y) / 2))
  for i in 0..<n { p.addArc(tangent1End: all[i], tangent2End: all[(i + 1) % n], radius: round) }
  p.closeSubpath()
  return p
}
private func line(_ from: (Double, Double), _ by: (Double, Double), _ to: (Double, Double)) -> Path {
  Path { $0.move(to: CGPoint(x: from.0, y: from.1)); $0.addQuadCurve(to: CGPoint(x: to.0, y: to.1), control: CGPoint(x: by.0, y: by.1)) }
}
private func heart(_ x: Double, _ y: Double, _ s: Double) -> Path {
  Path { p in
    p.move(to: CGPoint(x: x, y: y + s * 0.42))
    p.addCurve(to: CGPoint(x: x, y: y - s * 0.22), control1: CGPoint(x: x - s * 0.78, y: y - s * 0.12), control2: CGPoint(x: x - s * 0.36, y: y - s * 0.66))
    p.addCurve(to: CGPoint(x: x, y: y + s * 0.42), control1: CGPoint(x: x + s * 0.36, y: y - s * 0.66), control2: CGPoint(x: x + s * 0.78, y: y - s * 0.12))
  }
}
private func pen(_ w: Double) -> StrokeStyle { StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: .round) }

struct Portrait {
  let me: Personal, theme: Theme
  private var species: Species { me.species ?? Species.all[0] }
  private var coat: Coat { species.coats[min(me.coat, species.coats.count - 1)] }

  /// Fur with light from the upper left.
  private func fur(_ hex: UInt32, _ x: Double, _ y: Double, _ w: Double, _ h: Double) -> GraphicsContext.Shading {
    .radialGradient(Gradient(stops: [.init(color: mix(hex, 0xFFFFFF, 0.34), location: 0), .init(color: Color(hex), location: 0.48), .init(color: mix(hex, 0x10102A, 0.30), location: 1)]), center: CGPoint(x: x - w * 0.16, y: y - h * 0.30), startRadius: 0, endRadius: max(w, h) * 0.80)
  }
  private var outline: GraphicsContext.Shading { .color(mix(coat.dark, 0x000000, 0.25).opacity(0.42)) }

  /// `diving`: it wears its mask for work.
  func draw(_ base: GraphicsContext, _ p: Pose, diving: Bool = false) {
    var c = base
    // On the ground it leans from its feet. In the water it turns around its middle.
    let hub = p.kick > 0 ? 60.0 : 95
    c.translateBy(x: 50, y: hub + p.y); c.rotate(by: .degrees(p.lean)); c.translateBy(x: 0, y: 95 - hub)
    c.scaleBy(x: (1 + p.squash * 0.10) * (abs(p.turn) < 0.06 ? 0.06 : p.turn), y: 1 - p.squash * 0.11)
    c.translateBy(x: -50, y: -95)
    tail(c, p); body(c, p)
    var h = c
    h.translateBy(x: 50 + p.headX, y: 64 + p.headY); h.rotate(by: .degrees(p.nod)); h.translateBy(x: -50, y: -64)
    // The head throws a soft shadow on the body.
    c.fill(oval(50 + p.headX, 66 + p.headY, 40, 13), with: .radialGradient(Gradient(colors: [.black.opacity(0.28), .clear]), center: CGPoint(x: 50 + p.headX, y: 66 + p.headY), startRadius: 0, endRadius: 20))
    if me.extra == "scarf" { knot(c, p) }
    ears(h, p); head(h, p); face(h, p); wear(h, diving || me.extra == "mask" ? "mask" : me.extra)
    if diving && !["mask", "scarf", "bow", "glasses", "none"].contains(me.extra) { wear(h, me.extra) }
    if me.extra == "bow" { bow(c, p) }
    paws(c, p)
  }

  // MARK: Body

  private func body(_ c: GraphicsContext, _ p: Pose) {
    let k = coat, dark = species.id == "panda"
    for s in [-1.0, 1.0] {
      let lift = p.kick * 4 * sin(p.t * 11 + s * 1.5)
      c.fill(oval(50 + s * 10, 93.5 - lift, 15, 9), with: fur(species.id == "penguin" ? k.inner : dark ? k.dark : k.main, 50 + s * 10, 93.5, 15, 9))
    }
    let shape = plump(50, 78, 41, 35)
    c.fill(shape, with: fur(k.main, 50, 78, 41, 35))
    if dark { var d = c; d.clip(to: shape); d.fill(oval(50, 66, 46, 20), with: .color(Color(k.dark))) }
    c.fill(plump(50, 81, species.id == "penguin" ? 31 : 25, 25), with: .linearGradient(Gradient(colors: [Color(k.light), mix(k.light, k.main, 0.28)]), startPoint: CGPoint(x: 50, y: 66), endPoint: CGPoint(x: 50, y: 95)))
    c.stroke(shape, with: outline, lineWidth: 0.9)
  }
  private func paws(_ c: GraphicsContext, _ p: Pose) {
    let k = coat, dark = species.id == "panda" || species.id == "penguin"
    for (s, up) in [(-1.0, p.left), (1.0, p.right)] {
      let u = max(0, min(1.1, up)), long = 16 + 6 * u
      var a = c
      a.translateBy(x: 50 + s * (16.5 + 5 * u), y: 71 - 3 * u); a.rotate(by: .degrees(s * (12 - 158 * u)))
      let shape = plump(0, long / 2 - 2, 9.5, long, 0.6)
      a.fill(shape, with: .linearGradient(Gradient(colors: [Color(dark ? k.dark : k.main), dark ? mix(k.dark, 0xFFFFFF, 0.12) : mix(k.main, 0xFFFFFF, 0.24)]), startPoint: .zero, endPoint: CGPoint(x: 0, y: long)))
      a.stroke(shape, with: outline, lineWidth: 0.9)
    }
  }
  private func tail(_ base: GraphicsContext, _ p: Pose) {
    let k = coat
    var c = base
    c.translateBy(x: 63, y: 87); c.rotate(by: .degrees(p.tail * 16)); c.translateBy(x: -63, y: -87)
    switch species.id {
    case "otter":
      let t = Path { $0.move(to: CGPoint(x: 58, y: 80)); $0.addCurve(to: CGPoint(x: 97, y: 70), control1: CGPoint(x: 74, y: 80), control2: CGPoint(x: 86, y: 78)); $0.addCurve(to: CGPoint(x: 58, y: 95), control1: CGPoint(x: 94, y: 88), control2: CGPoint(x: 76, y: 97)); $0.closeSubpath() }
      c.fill(t, with: fur(k.main, 78, 82, 40, 20)); c.stroke(t, with: outline, style: pen(0.9))
    case "cat":
      let t = Path { $0.move(to: CGPoint(x: 62, y: 89)); $0.addCurve(to: CGPoint(x: 89, y: 59), control1: CGPoint(x: 92, y: 93), control2: CGPoint(x: 74, y: 66)) }
      c.stroke(t, with: outline, style: pen(8.8)); c.stroke(t, with: .color(Color(k.main)), style: pen(7.2)); c.stroke(t.trimmedPath(from: 0.82, to: 1), with: .color(Color(k.dark)), style: pen(7.2))
    case "dog":
      let t = line((64, 84), (86, 84), (82, 64))
      c.stroke(t, with: outline, style: pen(10.8)); c.stroke(t, with: .color(Color(k.main)), style: pen(9.2)); c.stroke(t.trimmedPath(from: 0.72, to: 1), with: .color(Color(k.light)), style: pen(7))
    case "fox":
      var f = c
      f.translateBy(x: 62, y: 88); f.rotate(by: .degrees(46))
      let t = Path { $0.move(to: .zero); $0.addCurve(to: CGPoint(x: 2, y: -46), control1: CGPoint(x: -22, y: -12), control2: CGPoint(x: -14, y: -38)); $0.addCurve(to: .zero, control1: CGPoint(x: 18, y: -36), control2: CGPoint(x: 20, y: -10)); $0.closeSubpath() }
      f.fill(t, with: fur(k.main, 0, -22, 26, 44))
      var w = f; w.clip(to: t); w.fill(oval(2, -45, 30, 26), with: .color(Color(k.light))); f.stroke(t, with: outline, style: pen(0.9))
    case "bunny": c.fill(oval(70, 85, 15, 14), with: fur(k.light, 70, 85, 15, 14)); c.stroke(oval(70, 85, 15, 14), with: outline, lineWidth: 0.9)
    case "panda": c.fill(oval(69, 87, 10, 9), with: fur(k.dark, 69, 87, 10, 9))
    case "axolotl":
      let t = Path { $0.move(to: CGPoint(x: 58, y: 84)); $0.addCurve(to: CGPoint(x: 95, y: 76), control1: CGPoint(x: 72, y: 66), control2: CGPoint(x: 90, y: 64)); $0.addCurve(to: CGPoint(x: 58, y: 94), control1: CGPoint(x: 90, y: 92), control2: CGPoint(x: 74, y: 99)); $0.closeSubpath() }
      c.fill(t, with: .linearGradient(Gradient(colors: [Color(k.main), Color(k.dark).opacity(0.85)]), startPoint: CGPoint(x: 60, y: 84), endPoint: CGPoint(x: 96, y: 78))); c.stroke(t, with: outline, style: pen(0.9))
    default: break
    }
  }

  // MARK: Head

  private var skull: Path { plump(50, 42, species.head.width, species.head.height) }
  private func head(_ c: GraphicsContext, _ p: Pose) {
    let k = coat, w = species.head.width, h = species.head.height
    c.fill(skull, with: fur(k.main, 50, 42, w, h))
    var i = c
    i.clip(to: skull)
    let light = GraphicsContext.Shading.linearGradient(Gradient(colors: [Color(k.light), mix(k.light, k.main, 0.22)]), startPoint: CGPoint(x: 50, y: 34), endPoint: CGPoint(x: 50, y: 70))
    switch species.id {
    case "otter": i.fill(plump(50, 57, 50, 34), with: light)
    case "cat":
      for x in [-7.0, 0, 7] { i.stroke(line((50 + x, 14), (50 + x * 0.9, 19), (50 + x * 0.8, x == 0 ? 25 : 22.5)), with: .color(Color(k.dark).opacity(0.75)), style: pen(2.6)) }
      for s in [-1.0, 1.0] { for y in [40.0, 47] { i.stroke(line((50 + s * 34, y), (50 + s * 30, y + 0.5), (50 + s * 26.5, y + 1.5)), with: .color(Color(k.dark).opacity(0.6)), style: pen(2.2)) } }
      i.fill(plump(50, 56, 26, 15), with: light)
    case "dog":
      if me.coat == 1 { i.fill(oval(65, 38, 25, 29), with: .color(Color(k.dark))) }
      if me.coat == 0 || me.coat == 2 { for s in [-1.0, 1.0] { i.fill(oval(50 + s * 12, 30, 7, 4.6), with: .color(Color(k.light).opacity(0.95))) } }
      i.fill(plump(50, 57, 34, 24), with: light); if me.coat != 1 { i.fill(oval(50, 40, 9, 26), with: light) }
    case "fox":
      for s in [-1.0, 1.0] { i.fill(Path { $0.move(to: CGPoint(x: 50 - s, y: 49)); $0.addQuadCurve(to: CGPoint(x: 50 + s * 36, y: 40), control: CGPoint(x: 50 + s * 22, y: 52)); $0.addLine(to: CGPoint(x: 50 + s * 36, y: 72)); $0.addLine(to: CGPoint(x: 50 - s, y: 72)); $0.closeSubpath() }, with: light) }
    case "bunny": i.fill(plump(50, 56, 24, 15), with: light)
    case "panda": for s in [-1.0, 1.0] { var e = i; e.translateBy(x: 50 + s * 14.5, y: 44); e.rotate(by: .degrees(s * -24)); e.fill(plump(0, 0, 17, 21), with: .color(Color(k.dark))) }
    case "penguin":
      let mask = Path { m in m.addPath(oval(40.5, 42, 25, 28)); m.addPath(oval(59.5, 42, 25, 28)); m.addPath(plump(50, 54, 40, 26)) }
      i.fill(mask, with: .color(Color(k.light)))
    case "axolotl": for (x, y) in [(27.0, 32.0), (31, 27.5), (73, 32), (69, 27.5), (36, 24.5)] { i.fill(oval(x, y, 2.4, 2.2), with: .color(Color(k.dark).opacity(0.4))) }
    default: break
    }
    // Light from below, and a soft gloss on its forehead.
    i.fill(oval(50, 70, w * 1.1, 22), with: .radialGradient(Gradient(colors: [theme.light[0].opacity(0.13), .clear]), center: CGPoint(x: 50, y: 72), startRadius: 0, endRadius: 24))
    i.fill(oval(39, 25, 34, 17), with: .radialGradient(Gradient(colors: [.white.opacity(0.42), .clear]), center: CGPoint(x: 39, y: 24), startRadius: 0, endRadius: 15))
    c.stroke(skull, with: outline, lineWidth: 0.9)
  }
  private func ears(_ base: GraphicsContext, _ p: Pose) {
    let k = coat, up = max(-1.4, min(1.6, p.ears))
    for s in [-1.0, 1.0] {
      var c = base
      /// Turns this ear around the place where it is fixed. More than 0 is outwards.
      func fix(_ x: Double, _ y: Double, _ turn: Double) { c.translateBy(x: 50 + s * x, y: y); c.rotate(by: .degrees(s * turn)); c.scaleBy(x: s, y: 1) }
      switch species.id {
      case "otter": fix(26, 26, -up * 8); c.fill(oval(1, -1, 14, 14), with: fur(k.main, 1, -1, 14, 14)); c.fill(oval(1, 0, 7.5, 8), with: .color(Color(k.inner))); c.stroke(oval(1, -1, 14, 14), with: outline, lineWidth: 0.9)
      case "cat":
        fix(20, 25, 10 - up * 12)
        let e = points([(-11, 5), (3, -22), (13, 8)], round: 3.2)
        c.fill(e, with: fur(k.main, 2, -6, 24, 28)); c.fill(points([(-5, 3), (2.6, -13), (8.4, 5)], round: 2), with: .color(Color(k.inner))); c.stroke(e, with: outline, style: pen(0.9))
      case "fox":
        fix(21, 25, 12 - up * 12)
        let e = points([(-13, 6), (4, -25), (14, 9)], round: 3)
        c.fill(e, with: fur(k.main, 2, -8, 26, 32)); var t = c; t.clip(to: e); t.fill(Path(CGRect(x: -20, y: -30, width: 40, height: 15)), with: .color(Color(k.dark)))
        c.fill(points([(-6, 4), (3, -14), (9, 6)], round: 2), with: .color(Color(k.inner))); c.stroke(e, with: outline, style: pen(0.9))
      case "bunny":
        fix(12, 23, 12 - up * 10 + max(0, -up) * 46)
        c.fill(plump(0, -13, 14, 31, 0.6), with: fur(k.main, 0, -13, 14, 31)); c.fill(plump(0, -12, 7, 22, 0.6), with: .color(Color(k.inner))); c.stroke(plump(0, -13, 14, 31, 0.6), with: outline, lineWidth: 0.9)
      case "panda": fix(25, 20, -up * 8); c.fill(oval(0, 0, 20, 20), with: fur(k.dark, 0, 0, 20, 20)); c.fill(oval(0, 1.5, 9.5, 10), with: .color(Color(k.inner)))
      case "axolotl":
        for (i, a) in [-34.0, -2, 30].enumerated() {
          var g = c
          g.translateBy(x: 50 + s * 31, y: 32 + Double(i) * 8.5); g.scaleBy(x: s, y: 1); g.rotate(by: .degrees(a - up * 11 + 4 * sin(p.t * 2 + Double(i))))
          for n in 0..<4 { let x = 5 + Double(n) * 4; for q in [-1.0, 1.0] { g.stroke(line((x - 2, 0), (x, q * 2.5), (x + 2.5, q * 5.5)), with: .color(Color(k.dark)), style: pen(2)) } }
          g.stroke(line((-4, 0), (8, -1), (19, 0)), with: .color(mix(k.dark, k.main, 0.35)), style: pen(4.2))
        }
      case "penguin": if s > 0 { for (x, y) in [(-5.0, 7.0), (0, 4.5), (5, 7)] { base.stroke(line((50 + x * 0.4, 17), (50 + x * 0.7, 11), (50 + x, y - up * 1.5)), with: .color(Color(k.main)), style: pen(3)) } }
      default: break
      }
    }
  }
  /// A dog's ears hang in front of its head.
  private func flaps(_ base: GraphicsContext, _ p: Pose) {
    let k = coat
    for s in [-1.0, 1.0] {
      var c = base
      c.translateBy(x: 50 + s * 25, y: 22); c.rotate(by: .degrees(s * (-16 - max(-1.2, min(1.6, p.ears)) * 20))); c.scaleBy(x: s, y: 1)
      let e = plump(4, 14, 17, 33, 0.6), tint = me.coat == 1 ? k.dark : me.coat == 0 ? 0xB8793F : k.dark
      c.fill(e, with: fur(tint, 4, 14, 17, 33)); c.stroke(e, with: outline, lineWidth: 0.9)
    }
  }
  private func face(_ c: GraphicsContext, _ p: Pose) {
    let k = coat, ink = Color(0x20151A), id = species.id
    if id == "dog" { flaps(c, p) }
    let gx = p.gazeX * 2, gy = p.gazeY * 1.7
    // Cheeks.
    let blush = 0.34 + 0.4 * max(0, min(1, p.smile))
    for s in [-1.0, 1.0] { let x = 50 + s * (species.eyes + 9.5) + gx * 0.5; c.fill(oval(x, 53, 13, 8), with: .radialGradient(Gradient(colors: [Color(0xFF6F91).opacity(blush), Color(0xFF6F91).opacity(0)]), center: CGPoint(x: x, y: 53), startRadius: 0, endRadius: 6.5)) }
    // Whiskers.
    if ["otter", "cat", "fox", "bunny"].contains(id) {
      let whisker = GraphicsContext.Shading.color(id == "otter" ? Color(k.dark).opacity(0.55) : .white.opacity(0.75))
      for s in [-1.0, 1.0] { for (i, y) in [52.0, 55.5].enumerated() { c.stroke(line((50 + s * 21, y), (50 + s * 28, y + Double(i) * 0.8 - 0.8), (50 + s * 35, y + Double(i) * 3 - 1.6 - p.grin)), with: whisker, style: pen(0.9)) } }
    }
    // Eyes.
    for s in [-1.0, 1.0] {
      let x = 50 + s * species.eyes + gx, y = (id == "axolotl" ? 41 : 43) + gy
      if p.smile > 0.5 { c.stroke(line((x - 5, y + 2.4), (x, y - 5.6), (x + 5, y + 2.4)), with: .color(eyeLine(ink)), style: pen(2.7)); continue }
      if p.eye < 0.16 { c.stroke(line((x - 4.8, y), (x, y + 4), (x + 4.8, y)), with: .color(eyeLine(ink)), style: pen(2.4)); continue }
      let w = id == "axolotl" || id == "penguin" ? 8.4 : 9.8, h = (id == "axolotl" ? 8.8 : 11.8) * p.eye
      if let iris = k.iris { c.fill(oval(x, y, w + 1.6, h + 1), with: .radialGradient(Gradient(colors: [mix(iris, 0xFFFFFF, 0.4), Color(iris)]), center: CGPoint(x: x, y: y + 2), startRadius: 0, endRadius: 7)); c.fill(oval(x, y, w * 0.62, h * 0.86), with: .color(ink)) }
      else {
        if id == "panda" { c.fill(oval(x, y, w + 1.8, h + 1.8), with: .color(.white.opacity(0.22))) }
        c.fill(oval(x, y, w, h), with: .radialGradient(Gradient(colors: [Color(0x5A3B33), ink]), center: CGPoint(x: x, y: y + h * 0.36), startRadius: 0, endRadius: 6.5))
      }
      c.fill(oval(x - 1.8 - gx * 0.2, y - h * 0.22, 3.9, 3.9 * min(1, p.eye)), with: .color(.white)); c.fill(oval(x + 1.9, y + h * 0.22, 1.9, 1.9 * min(1, p.eye)), with: .color(.white.opacity(0.85)))
    }
    // Nose and mouth.
    let x = 50 + gx * 0.8, y = 49.5 + gy * 0.7, open = max(0, min(1, p.open))
    if id == "penguin" {
      let lower = points([(x - 5.5, y + 2), (x, y + 6 + 7 * open), (x + 5.5, y + 2)], round: 1.4)
      c.fill(lower, with: .color(mix(k.inner, 0x000000, 0.25))); c.fill(points([(x - 7, y + 1.5), (x, y - 4), (x + 7, y + 1.5), (x, y + 5.5)], round: 1.6), with: fur(k.inner, x, y, 12, 9))
      return
    }
    let my = id == "axolotl" ? y - 1 : y + 3.4, night = id == "cat" && me.coat == 2
    if open > 0.08 {
      let m = Path { $0.move(to: CGPoint(x: x - 5.4, y: my)); $0.addQuadCurve(to: CGPoint(x: x + 5.4, y: my), control: CGPoint(x: x, y: my + 1.6)); $0.addCurve(to: CGPoint(x: x - 5.4, y: my), control1: CGPoint(x: x + 5, y: my + 15 * open), control2: CGPoint(x: x - 5, y: my + 15 * open)) }
      c.fill(m, with: .color(Color(0x7A2233))); var t = c; t.clip(to: m); t.fill(oval(x, my + 11.5 * open + 1, 7.5, 7), with: .color(Color(0xFF8FA3)))
    } else if p.grin < -0.2 { c.stroke(line((x - 4.6, my + 5), (x, my + 0.6), (x + 4.6, my + 5)), with: .color(night ? Color(k.light).opacity(0.85) : ink), style: pen(1.7)) }
    else if id == "axolotl" { c.stroke(line((x - 9, my), (x, my + 4 + 3 * p.grin), (x + 9, my)), with: .color(mix(k.dark, 0x3A1020, 0.55)), style: pen(1.9)) }
    else {
      let deep = 2.6 + 2 * max(0, p.grin)
      c.stroke(Path { m in m.move(to: CGPoint(x: x, y: y + 1)); m.addLine(to: CGPoint(x: x, y: my + 0.4)); m.move(to: CGPoint(x: x - 6, y: my + 0.6)); m.addQuadCurve(to: CGPoint(x: x, y: my + 0.4), control: CGPoint(x: x - 3, y: my + deep + 1.6)); m.addQuadCurve(to: CGPoint(x: x + 6, y: my + 0.6), control: CGPoint(x: x + 3, y: my + deep + 1.6)) }, with: .color(night ? Color(k.light).opacity(0.85) : ink.opacity(0.9)), style: pen(1.6))
      if id == "bunny" { c.fill(Path(roundedRect: CGRect(x: x - 2.3, y: my + 2, width: 4.6, height: 4.2), cornerRadius: 1.2), with: .color(.white)); c.stroke(line((x, my + 2.2), (x, my + 4), (x, my + 6)), with: .color(Color(k.dark).opacity(0.6)), style: pen(0.6)) }
    }
    if id != "axolotl" {
      let big = id == "otter" || id == "dog" || id == "panda", n = big ? plump(x, y - 0.6, 8.8, 6) : plump(x, y, 6, 4.4)
      c.fill(n, with: .color(id == "cat" || id == "bunny" ? mix(k.inner, 0x7A2038, 0.25) : ink)); c.fill(oval(x - 1.4, y - (big ? 2 : 1), 2.6, 1.3), with: .color(.white.opacity(0.55)))
    }
  }
  /// Closed eyes have to be seen on dark fur too.
  private func eyeLine(_ ink: Color) -> Color { species.id == "panda" ? .white : coat.iris != nil && me.coat == 2 ? Color(coat.iris!) : ink }

  // MARK: What it wears

  private var cloth: Color { theme.light[1] }
  private func wear(_ c: GraphicsContext, _ what: String) {
    let w = species.head.width, e = species.eyes, top = 42 - species.head.height / 2
    switch what {
    case "mask":
      let r = CGRect(x: 50 - e - 10.5, y: 32, width: 2 * e + 21, height: 21.5), glass = Path(roundedRect: r, cornerRadius: 9.5, style: .continuous)
      for s in [-1.0, 1.0] { c.stroke(line((50 + s * (e + 10), 42), (50 + s * (w / 2 - 3), 40.5), (50 + s * (w / 2 - 0.5), 38)), with: .color(Color(0x1C2230)), style: pen(4.4)) }
      // The snorkel.
      let tube = Path { $0.move(to: CGPoint(x: 50 + w / 2 + 1, y: 56)); $0.addCurve(to: CGPoint(x: 50 + w / 2 + 3, y: 2), control1: CGPoint(x: 50 + w / 2 + 9, y: 46), control2: CGPoint(x: 50 + w / 2 + 3, y: 24)) }
      c.stroke(tube, with: .color(.black.opacity(0.35)), style: pen(6.6)); c.stroke(tube, with: .color(cloth), style: pen(5.2)); c.stroke(tube.trimmedPath(from: 0.84, to: 1), with: .color(Color(0xFFB03B)), style: pen(5.2))
      c.fill(glass, with: .linearGradient(Gradient(colors: [Color(0xBFF1FF).opacity(0.42), Color(0x5AC8FF).opacity(0.16)]), startPoint: r.origin, endPoint: CGPoint(x: r.maxX, y: r.maxY)))
      var g = c; g.clip(to: glass); for (x, thick) in [(r.minX + 9.0, 4.0), (r.minX + 15.5, 1.8)] { g.stroke(line((x + 6, 30), (x, 42), (x - 6, 55)), with: .color(.white.opacity(0.42)), style: pen(thick)) }
      c.stroke(glass, with: .color(.black.opacity(0.35)), lineWidth: 4.6); c.stroke(glass, with: .color(cloth), lineWidth: 3.2); c.stroke(Path(roundedRect: r.insetBy(dx: -1, dy: -1), cornerRadius: 10.4, style: .continuous).trimmedPath(from: 0.5, to: 0.86), with: .color(.white.opacity(0.5)), style: pen(0.9))
    case "glasses":
      for s in [-1.0, 1.0] { let o = oval(50 + s * e, 43, 19, 18); c.fill(o, with: .color(.white.opacity(0.14))); c.stroke(o, with: .color(Color(0x2A2D38)), lineWidth: 2.2); c.stroke(line((50 + s * (e + 9.5), 42), (50 + s * (e + 13), 40), (50 + s * (w / 2 - 1), 39)), with: .color(Color(0x2A2D38)), style: pen(2)) }
      c.stroke(line((50 - e + 9, 42), (50, 38.5), (50 + e - 9, 42)), with: .color(Color(0x2A2D38)), style: pen(2.2))
    case "phones":
      let band = Path { $0.addArc(center: CGPoint(x: 50, y: 42), radius: w / 2 + 1, startAngle: .degrees(188), endAngle: .degrees(352), clockwise: false) }
      c.stroke(band, with: .color(.black.opacity(0.3)), style: pen(6.4)); c.stroke(band, with: .color(Color(0xF4F6FA)), style: pen(4.8))
      for s in [-1.0, 1.0] { let o = plump(50 + s * (w / 2 + 0.5), 44, 11.5, 20); c.fill(o, with: .color(cloth)); c.stroke(o, with: .color(.black.opacity(0.3)), lineWidth: 0.9); c.fill(plump(50 + s * (w / 2 + 2.4), 41, 3, 9), with: .color(.white.opacity(0.4))) }
    case "flower":
      let x = 50 + w * 0.36, y = top + 9
      for i in 0..<5 { let a = Double(i) / 5 * 2 * .pi - .pi / 2; c.fill(oval(x + 5.2 * cos(a), y + 5.2 * sin(a), 8, 8), with: .color(i % 2 == 0 ? Color(0xFF9CC2) : Color(0xFFB4D0))) }
      c.fill(oval(x, y, 6.6, 6.6), with: .color(Color(0xFFD45E))); c.fill(oval(x - 1, y - 1, 2.4, 2), with: .color(.white.opacity(0.6)))
    case "party":
      var h = c
      h.translateBy(x: 55, y: top + 3.5); h.rotate(by: .degrees(11))
      let cone = points([(-10.5, 2), (0, -21), (10.5, 2)], round: 1.6)
      h.fill(cone, with: .linearGradient(Gradient(colors: [theme.light[0], theme.light[1]]), startPoint: CGPoint(x: -8, y: -16), endPoint: CGPoint(x: 9, y: 2)))
      var i = h; i.clip(to: cone); for y in [-3.0, -10, -16] { i.stroke(line((-12, y + 2.5), (0, y + 3), (12, y - 2.5)), with: .color(.white.opacity(0.75)), style: pen(2)) }
      h.stroke(cone, with: .color(.black.opacity(0.22)), lineWidth: 0.9); h.fill(oval(0, -20, 7, 7), with: .color(Color(0xFFD45E)))
    case "crown":
      let y = top + 4.5, crown = points([(34, y), (32, y - 14), (41, y - 6.5), (50, y - 17), (59, y - 6.5), (68, y - 14), (66, y)], round: 0.9)
      c.fill(crown, with: .linearGradient(Gradient(colors: [Color(0xFFE69A), Color(0xF2AE2E)]), startPoint: CGPoint(x: 40, y: y - 16), endPoint: CGPoint(x: 60, y: y))); c.stroke(crown, with: .color(Color(0x9A6410).opacity(0.6)), style: pen(0.9))
      for (x, t) in [(41.0, Color(0xFF6B8B)), (50, theme.light[1]), (59, Color(0x59D6A5))] { c.fill(oval(x, y - 3.6, 4, 4), with: .color(t)) }
    default: break
    }
  }
  private func knot(_ c: GraphicsContext, _ p: Pose) {
    let end = Path { $0.move(to: CGPoint(x: 57, y: 69)); $0.addLine(to: CGPoint(x: 68 - p.lean * 0.15, y: 86)); $0.addLine(to: CGPoint(x: 59 - p.lean * 0.15, y: 89)); $0.addLine(to: CGPoint(x: 52, y: 71)); $0.closeSubpath() }
    c.fill(end, with: .color(cloth)); c.stroke(end, with: .color(.black.opacity(0.25)), style: pen(0.9))
    let around = plump(50, 68, 43, 12)
    c.fill(around, with: .linearGradient(Gradient(colors: [theme.light[0], cloth]), startPoint: CGPoint(x: 30, y: 62), endPoint: CGPoint(x: 66, y: 76)))
    var i = c; i.clip(to: around); for x in stride(from: 30.0, through: 72, by: 7) { i.stroke(line((x, 62), (x + 1, 68), (x - 1, 75)), with: .color(.white.opacity(0.32)), style: pen(2)) }
    c.stroke(around, with: .color(.black.opacity(0.25)), lineWidth: 0.9)
  }
  private func bow(_ c: GraphicsContext, _ p: Pose) {
    let y = 70.0
    for s in [-1.0, 1.0] { let b = points([(50 + s * 1, y), (50 + s * 13, y - 7), (50 + s * 13, y + 7)], round: 2); c.fill(b, with: .linearGradient(Gradient(colors: [theme.light[0], cloth]), startPoint: CGPoint(x: 50, y: y - 7), endPoint: CGPoint(x: 50, y: y + 7))); c.stroke(b, with: .color(.black.opacity(0.28)), style: pen(0.9)) }
    c.fill(plump(50, y, 6.5, 7.5), with: .color(cloth)); c.stroke(plump(50, y, 6.5, 7.5), with: .color(.black.opacity(0.3)), lineWidth: 0.9)
  }

  // MARK: What flies around

  func draw(_ c: GraphicsContext, _ bits: [Bit], at now: Double) {
    for b in bits {
      let age = now - b.born, u = max(0, min(1, age / b.lasts)), x = b.x + b.dx * age + sin(age * 4 + b.seed) * 1.6, y = b.y + b.dy * age
      var g = c
      g.opacity = min(1, u * 8) * (1 - max(0, (u - 0.55) / 0.45))
      switch b.kind {
      case .heart: let s = b.size * (0.5 + 0.5 * min(1, u * 5)); g.fill(heart(x, y, s), with: .linearGradient(Gradient(colors: [Color(0xFF9DB8), Color(0xFF4F7B)]), startPoint: CGPoint(x: x, y: y - s * 0.5), endPoint: CGPoint(x: x, y: y + s * 0.5)))
      case .bubble: bubble(g, x, y, b.size * (0.6 + 0.6 * u))
      case .spark:
        let s = b.size * (1 - 0.5 * u); g.translateBy(x: x, y: y + 24 * age * age); g.rotate(by: .degrees(age * 160 + b.seed * 57))
        g.fill(Path { for i in 0..<4 { let a = Double(i) * .pi / 2; let tip = CGPoint(x: s * 0.62 * cos(a), y: s * 0.62 * sin(a)); if i == 0 { $0.move(to: tip) } else { $0.addQuadCurve(to: tip, control: .zero) } }; $0.addQuadCurve(to: CGPoint(x: s * 0.62, y: 0), control: .zero) }, with: .color([theme.light[0], theme.light[2], Color(0xFFE08A)][Int(b.seed * 10) % 3]))
      case .crumb: g.fill(oval(x, y + 30 * age * age, b.size, b.size), with: .color(Color(0xE9C08A)))
      case .drop: g.fill(Path { $0.move(to: CGPoint(x: x, y: y - b.size * 0.7)); $0.addQuadCurve(to: CGPoint(x: x, y: y + b.size * 0.5), control: CGPoint(x: x + b.size * 0.9, y: y + b.size * 0.4)); $0.addQuadCurve(to: CGPoint(x: x, y: y - b.size * 0.7), control: CGPoint(x: x - b.size * 0.9, y: y + b.size * 0.4)) }, with: .color(Color(0x8FD8FF)))
      case .z:
        let s = b.size * (0.7 + 0.5 * u) * 0.26
        g.stroke(Path { $0.move(to: CGPoint(x: x - s, y: y - s)); $0.addLine(to: CGPoint(x: x + s, y: y - s)); $0.addLine(to: CGPoint(x: x - s, y: y + s)); $0.addLine(to: CGPoint(x: x + s, y: y + s)) }, with: .color(.on(white: theme.bold[0], dark: .white)), style: pen(s * 0.62))
      case .bang: g.draw(Text("!").font(.system(size: b.size, weight: .black, design: .rounded)).foregroundStyle(Tone.flame), at: CGPoint(x: b.x, y: b.y - 3 * sin(.pi * min(1, u * 3))))
      case .food: g.opacity = 1; g.draw(Text(species.food).font(.system(size: b.size)), at: CGPoint(x: b.x, y: b.y + 72 * u * u))
      }
    }
  }
}
