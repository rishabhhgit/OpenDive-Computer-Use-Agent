import AppKit
import Combine
import SwiftUI

// The logo is OpenDive itself, and it is alive: it looks at the pointer, blinks, hops when you click it and laughs when you stroke it.
// It holds a hand to its ear while it listens, pulls the mask over its eyes and dives while it works, and raises its hand when it needs you.
// At work it does what the agent does: it types, points, searches, draws, thinks or waits. And it notices what is around it, such as a late hour.
// How it is drawn is in Figure.swift.

/// A soft spring that pulls a number to where it should be.
private struct Spring {
  var at = 0.0, speed = 0.0
  mutating func pull(to goal: Double, _ dt: Double, stiff: Double, damp: Double) { speed += ((goal - at) * stiff - speed * damp) * dt; at += speed * dt }
  func rests(at goal: Double) -> Bool { abs(goal - at) < 0.004 && abs(speed) < 0.03 }
}

/// How it moves. This is kept apart from the view, so that nothing else that changes can interrupt it.
@MainActor final class Spirit {
  enum Mood { case rest, asleep, listening, working, waiting, speaking, sad }
  struct Frame { var pose = Figure.Pose(), glow = 0.0 }

  /// Whether anything moves. While nothing does, nothing is drawn, and it costs nothing.
  let wakes = PassthroughSubject<Bool, Never>()
  private(set) var awake = true
  /// Seconds from one picture to the next. Leaps and waves need every picture. For listening, working and looking around half of them do.
  /// Measured together with the calmer pet, that takes the drawing from about 22 to 13 % of a core.
  let paces = PassthroughSubject<Double, Never>()
  static let quick = 1.0 / 60, steady = 1.0 / 30
  private(set) var pace = Spirit.quick
  /// Moments. 0: with the next picture. Less than that: not for a long time.
  private var rose = -1.0, hopped = -1.0, cheered = -1.0, shook = -1.0, winked = -1.0, peeked = -1.0, pushedAt = -1.0, lovedAt = -1.0, gasped = -1.0, yawned = -1.0, danced = -1.0, jobAt = -1.0
  private(set) var job = Job.think
  var air = Air() { didSet { if air != oldValue { wake() } } }
  private var last = 0.0, run = 0.0, held = false, near: CGVector?, pushed = 0.0, stroked = 0.0, strokedAt = 0.0, side = 1.0, seen = true, nap: DispatchWorkItem?
  private var x = Spring(), y = Spring(), lean = Spring(), size = Spring(), mask = Spring(), under = Spring(), left = Spring(), right = Spring(), curl = Spring()
  private var glow = Spring(), joy = Spring(), smile = Spring(at: 1), eyes = Spring(at: 1), awe = Spring(), open = Spring()

  /// It comes up out of the bar and waves.
  func rise() { rose = 0; wake() }
  /// It is pressed, or let go again.
  func hold(_ on: Bool) { held = on; if !on { size.speed += 5 }; wake() }
  /// A click makes it hop.
  func hop() { hopped = 0; wake() }
  /// A task is done.
  func cheer() { cheered = 0; wake() }
  /// The next thing it does at work. Every click is a new one.
  func at(_ j: Job) { if j != job || [.click, .key, .oops].contains(j) { job = j; jobAt = 0 }; wake() }
  /// You said something nice.
  func love() { lovedAt = 0; wake() }
  /// Something came suddenly.
  func gasp() { gasped = 0; wake() }
  /// There is music.
  func dance() { danced = 0; wake() }
  /// Something did not work.
  func shake() { shook = 0; wake() }
  /// It is being moved over the screen, so many points to the side since the last time.
  func push(_ far: Double) { pushed = far; pushedAt = 0; wake() }
  /// The way from its middle to the pointer, as long as that is near. Back and forth over it, closer than `reach`, is stroking.
  func look(_ to: CGVector?, reach: CGFloat = 32) {
    if near == nil, to == nil { return }
    if let a = near, let b = to, hypot(b.dx, b.dy) < reach {
      let now = Date.timeIntervalSinceReferenceDate
      stroked = (now - strokedAt > 0.5 ? 0 : stroked) + hypot(b.dx - a.dx, b.dy - a.dy); strokedAt = now
      if stroked > reach * 4 { lovedAt = 0 }
    }
    near = to; wake()
  }
  func wake() { nap?.cancel(); nap = nil; if !awake { awake = true; last = 0; wakes.send(true) } }
  /// Nobody can see it, so it does not even blink.
  func show(_ on: Bool) { seen = on; if on { wake() } else { nap?.cancel(); nap = nil } }
  /// Nothing has to be drawn until it blinks or looks around, or something happens.
  private func sleep(_ mood: Mood) {
    awake = false
    DispatchQueue.main.async { if !self.awake { self.wakes.send(false) } }
    if mood == .asleep || !seen { return }
    let next = DispatchWorkItem { [weak self] in
      MainActor.assumeIsolated {
        guard let me = self, !me.awake else { return }
        me.winked = 0; if mood == .rest, me.air.late || me.air.tired, Int.random(in: 0..<6) == 0 { me.yawned = 0 } else if Int.random(in: 0..<7) == 0 { me.peeked = 0; me.side = Bool.random() ? 1 : -1 }
        me.wake()
      }
    }
    nap = next; DispatchQueue.main.asyncAfter(deadline: .now() + .random(in: 2.2...6.5), execute: next)
  }

  /// How it looks at a moment. `voice` is how loud you are, from 0 to 1.
  func frame(_ now: Double, _ mood: Mood, voice: Double) -> Frame {
    for k in [\Spirit.rose, \.hopped, \.cheered, \.shook, \.winked, \.peeked, \.pushedAt, \.lovedAt, \.gasped, \.yawned, \.danced, \.jobAt] where self[keyPath: k] == 0 { self[keyPath: k] = now }
    func since(_ t: Double) -> Double { t < 0 ? 1e6 : now - t }
    var step = last == 0 ? 0 : min(0.1, max(0, now - last))
    last = now; run += step
    let t = run, up = since(rose), jump = since(hopped), party = since(cheered), no = since(shook), peek = since(peeked), loved = since(lovedAt) < 1.3
    let works = mood == .working, listens = mood == .listening, asks = mood == .waiting, talks = mood == .speaking, sad = mood == .sad || no < 1.2, sleeps = mood == .asleep && near == nil, rests = mood == .rest
    let ago = since(jobAt), fright = since(gasped), song = since(danced), yawn = since(yawned) < 2 ? sin(.pi * since(yawned) / 2) : 0
    // Where it looks: at the pointer. At work its eyes go over the page.
    let far = near.map { max(1, hypot($0.dx, $0.dy)) } ?? 1, much = min(1, far / 70)
    var toX = near.map { $0.dx / far * much } ?? 0, toY = near.map { $0.dy / far * much } ?? 0
    if near == nil {
      if works, job != .look {
        switch job {
        case .think: toX = 0.55 + 0.25 * sin(t * 0.9); toY = -0.8
        case .type, .key: toX = 0.35 * sin(t * 2.3); toY = 0.85
        case .open, .hover: toX = -0.2 + 0.8 * sin(t * 2.4); toY = -0.15
        case .scroll: toY = 0.8 * sin(t * 3.2)
        case .drag, .draw: toX = -0.2 - 0.7 * cos(t * 3.6); toY = 0.35 + 0.4 * sin(t * 3.6)
        case .click: toX = -0.8; toY = 0.35
        case .wait: toX = -0.55; toY = 0.7
        case .offline: toX = 0.8 * sin(t * 0.9); toY = -0.85
        case .look, .oops: break
        }
      } else if works { let k = (t / 2.6).truncatingRemainder(dividingBy: 1); toX = k < 0.72 ? -0.75 + 1.5 * k / 0.72 : 0.75 - 1.5 * (k - 0.72) / 0.28; toY = 0.35 }
      else if listens { toX = -0.35; toY = -0.1 } else if sad { toY = 0.8 } else if peek < 1.7 { toX = side * (peek < 0.8 ? 0.9 : -0.7) } else if rests, air.offline { toX = 0.4; toY = -0.6 }
    }
    let drag = since(pushedAt) < 0.08 ? max(-1, min(1, pushed / 22)) : 0, glad = loved || jump < 0.75 || party < 1.9 || song < 2.6, waves = up > 0.45 && up < 1.75
    // Its arms: one at its ear, both paddling, one raised to ask, both up when it is glad.
    var toLeft = 0.0, toRight = 0.0
    if listens { toLeft = 118 + 10 * voice }
    else if works {
      switch job {
      // A hand at its head.
      case .think: toLeft = 12; toRight = 112 + 4 * sin(t * 2.2)
      case .type: let beat = sin(t * 21); toLeft = 34 + 18 * beat; toRight = 34 - 18 * beat
      case .key: toLeft = 26 + 44 * exp(-ago * 7); toRight = 26
      case .click: toLeft = 30 + 66 * exp(-ago * 5); toRight = 12
      // A hand over its eyes, to see far.
      case .open, .hover: toLeft = 132; toRight = 20 + 8 * sin(t * 2.4)
      case .scroll: toLeft = 62 + 34 * sin(t * 3.2); toRight = 14
      case .drag, .draw: toLeft = 74 + 32 * sin(t * 3.6); toRight = 18
      case .wait: toLeft = 6; toRight = 8 + 12 * max(0, sin(t * 6))
      case .oops: toLeft = 84 * exp(-ago * 1.4); toRight = toLeft
      case .offline: toLeft = 24; toRight = 24
      case .look: toLeft = 26 + 16 * sin(t * 3.4); toRight = 26 + 16 * sin(t * 3.4 + .pi)
      }
    }
    else if asks { toRight = 104 + 13 * sin(t * 5) }
    else if talks { toLeft = 14 + 10 * sin(t * 2.7); toRight = 24 + 20 * max(0, sin(t * 1.9)) }
    else if sad { toLeft = -7; toRight = -7 } else if rests, air.tired { toLeft = -5; toRight = -5 }
    if yawn > 0 { toLeft = 104 * yawn }
    if fright < 0.7 { toLeft = 70; toRight = 70 }
    if song < 2.6 { toLeft = 52 + 44 * sin(song * 9); toRight = 52 - 44 * sin(song * 9) }
    if waves { toRight = 92 + 20 * sin((up - 0.45) * 15) }
    if party < 1.9 { toLeft = 112 + 14 * sin(party * 16); toRight = 112 - 14 * sin(party * 16) } else if jump < 0.6 { toLeft = 82; toRight = 82 }
    let own = listens ? -4.5 : asks ? 3.5 : works ? (job == .think ? 4.5 : job == .drag || job == .draw ? 4 * cos(t * 3.6) : job == .wait ? 2.5 * sin(t * 1.1) : job == .type ? 0.8 * sin(t * 10.5) : 2.4 * sin(t * 1.7)) : sleeps ? 3 : rests && air.tired ? 2 : 0
    let leans = own - 13 * drag + (loved ? 3.5 * sin(t * 9) : song < 2.6 ? 7 * sin(song * 9) : 0) + 2.2 * toX, shine = listens ? 0.5 + 0.5 * voice : works ? 0.5 : asks ? 0.4 : talks ? 0.45 : 0
    // To act it pulls the mask over its eyes. To think it pushes it up again, so you see its face.
    let oh = max(works && job == .oops ? exp(-ago * 1.4) : 0, fright < 1.2 ? 1 - fright / 1.2 : 0), bare = works && [.think, .wait, .oops, .offline].contains(job)
    let speaks = talks ? 0.18 + 0.62 * abs(sin(t * 8.3) * sin(t * 3.1 + 1)) : glad ? 0.55 : oh > 0.1 ? 0.42 * oh : yawn > 0 ? 0.95 * yawn : listens ? 0.1 * voice : rests && air.hot ? 0.14 : 0
    // How far its eyes are open, how it smiles and how much it wonders.
    let lids = sleeps || yawn > 0.5 ? 0 : sad ? 0.82 : works && job == .wait ? 0.8 : rests && near == nil && !glad ? (air.tired ? 0.62 : air.late ? 0.72 : 1) : 1
    let grin = sad ? -0.9 : works ? (job == .offline ? -0.7 : job == .oops ? -0.4 : job == .think || job == .wait ? 0.3 : 1) : rests ? (air.offline ? -0.2 : air.tired ? 0.25 : 1) : 1
    let wonder = max(oh, listens ? 0.5 + 0.5 * voice : asks ? 0.6 : works && (job == .look || job == .open || job == .hover) ? 0.4 : 0)
    while step > 0 {
      let dt = min(1 / 120, step); step -= dt
      let was = lean.speed
      x.pull(to: toX, dt, stiff: 120, damp: 17); y.pull(to: toY, dt, stiff: 120, damp: 17); lean.pull(to: leans, dt, stiff: 110, damp: 11)
      size.pull(to: held ? -0.13 : listens ? 0.045 * voice : 0, dt, stiff: 420, damp: 17)
      mask.pull(to: works && !bare ? 1 : 0, dt, stiff: 150, damp: 17); under.pull(to: works && !bare ? 1 : 0, dt, stiff: 120, damp: 16)
      left.pull(to: toLeft, dt, stiff: 170, damp: 16); right.pull(to: toRight, dt, stiff: 170, damp: 16)
      // The curl is light: it follows everything a little late.
      curl.speed -= (lean.speed - was) * 1.1
      curl.pull(to: -lean.at * 0.6 - 5 * x.at + (listens ? 14 * voice : 0), dt, stiff: 150, damp: 7)
      glow.pull(to: shine, dt, stiff: 60, damp: 15); joy.pull(to: glad ? 1 : 0, dt, stiff: 320, damp: 34)
      awe.pull(to: wonder, dt, stiff: 120, damp: 18); smile.pull(to: grin, dt, stiff: 130, damp: 20)
      eyes.pull(to: lids, dt, stiff: 160, damp: 24); open.pull(to: speaks, dt, stiff: 380, damp: 32)
    }
    var f = Frame()
    f.glow = max(0, min(1, glow.at))
    f.pose.lookX = max(-1.1, min(1.1, x.at)); f.pose.lookY = max(-1.1, min(1.1, y.at)); f.pose.lean = lean.at
    f.pose.left = left.at; f.pose.right = right.at; f.pose.curl = max(-34, min(34, curl.at)); f.pose.mask = mask.at; f.pose.under = max(0, under.at)
    f.pose.joy = max(0, min(1, joy.at)); f.pose.awe = awe.at; f.pose.smile = smile.at; f.pose.open = max(0, open.at); f.pose.t = t
    f.pose.eyes = max(0, min(1, eyes.at)) * blink(since(winked))
    // While something goes on it blinks by itself.
    if works || listens || asks || talks { f.pose.eyes *= blink((t + 1).truncatingRemainder(dividingBy: 3.9)) }
    if works { f.pose.y = job == .type ? -0.9 * abs(sin(t * 10.5)) : job == .click || job == .key ? 1.6 * exp(-ago * 9) : -1.6 + 1.6 * sin(t * 2.6); let l = (t / 1.9).truncatingRemainder(dividingBy: 1); f.pose.light = l < 0.6 ? l / 0.6 : -1 }
    if listens { f.pose.y = -1.5 * voice }
    if talks { f.pose.y = -0.9 * abs(sin(t * 4.1)) }
    // A leap: up in an arc, and it gives way where it lands.
    var tall = size.at
    func leap(_ u: Double, _ high: Double) {
      if u > 0, u < 1 { f.pose.y -= high * 4 * u * (1 - u); tall += 0.06 * sin(u * .pi) } else if u >= 1, u < 1.5 { tall -= 0.12 * sin((u - 1) * 2 * .pi) }
    }
    leap(fright / 0.3, 9); leap(jump / 0.46, 15); leap(party / 0.42, 17); leap((party - 0.62) / 0.42, 13); leap((party - 1.22) / 0.36, 8)
    // It comes up out of the bar like out of water, a little too high, and settles.
    if up < 1.1 {
      let u = min(1, up / 0.42), e = 1 - pow(1 - u, 3)
      f.pose.rising = up < 0.6; f.pose.y += 104 * (1 - e) - 11 * sin(min(1, up / 0.8) * .pi) * e
      tall += up < 0.42 ? 0.10 * sin(u * .pi) : up < 0.95 ? -0.07 * sin((up - 0.42) / 0.53 * .pi) : 0
    }
    if no < 0.6 { f.pose.x = 5.5 * sin(no * 32) * (1 - no / 0.6) }
    f.pose.high = 1 + tall; f.pose.wide = 1 - tall * 0.55
    let want = held || loved || up < 1.9 || jump < 1 || party < 2 || no < 0.7 || fright < 0.6 || song < 2.6 || since(pushedAt) < 0.3 ? Spirit.quick : Spirit.steady
    // Not while the view is being drawn.
    if want != pace { pace = want; DispatchQueue.main.async { self.paces.send(want) } }
    let quiet = [.rest, .asleep, .sad].contains(mood) && !held && !loved && up > 1.8 && jump > 1 && party > 2 && no > 1.3 && peek > 1.8 && fright > 1.3 && song > 2.7 && yawn == 0 && since(winked) > 0.2 && since(pushedAt) > 0.1
    if quiet, x.rests(at: toX), y.rests(at: toY), [size, mask, under, glow, joy, awe].allSatisfy({ $0.rests(at: 0) }), open.rests(at: speaks), eyes.rests(at: lids), smile.rests(at: grin),
       abs(lean.at - leans) < 0.05, abs(lean.speed) < 0.3, abs(left.at - toLeft) + abs(right.at - toRight) < 0.4, abs(curl.speed) < 0.6 { sleep(mood) }
    return f
  }
  /// How far its eyes are open so long after a blink began.
  private func blink(_ t: Double) -> Double { t < 0 || t > 0.17 ? 1 : abs(t / 0.085 - 1) }

  /// One moment that stands for the mood, for pictures and for people who want nothing to move.
  static func still(_ m: Mood, _ job: Job = .look, _ air: Air = Air(), voice: Double = 0) -> Frame {
    var f = Frame()
    switch m {
    case .rest:
      if air.late || air.tired { f.pose.eyes = 0.62 }; if air.tired { f.pose.left = -5; f.pose.right = -5; f.pose.lean = 2; f.pose.smile = 0.25 }
      if air.offline { f.pose.lookX = 0.4; f.pose.lookY = -0.6; f.pose.smile = -0.2 }; if air.hot { f.pose.open = 0.14 }
    case .asleep: f.pose.eyes = 0; f.pose.lean = 3
    case .listening: f.pose.left = 118; f.pose.lean = -4.5; f.pose.lookX = -0.35; f.pose.awe = 0.8; f.pose.curl = 8; f.glow = 0.5 + 0.5 * voice
    case .working: f.pose.mask = 1; f.pose.under = 1; f.pose.left = 38; f.pose.right = 16; f.pose.lookX = 0.35; f.pose.lookY = 0.3; f.pose.light = 0.66; f.pose.t = 0.9; f.glow = 0.5
      switch job {
      case .think: f.pose.mask = 0; f.pose.under = 0; f.pose.left = 12; f.pose.right = 112; f.pose.lean = 4.5; f.pose.lookX = 0.6; f.pose.lookY = -0.8; f.pose.smile = 0.3; f.pose.light = -1
      case .type, .key: f.pose.left = 48; f.pose.right = 20; f.pose.lookX = 0; f.pose.lookY = 0.85
      case .open, .hover: f.pose.left = 132; f.pose.right = 24; f.pose.lean = -3; f.pose.lookX = 0.7; f.pose.lookY = -0.15; f.pose.awe = 0.4
      case .click: f.pose.left = 92; f.pose.right = 12; f.pose.lean = -2; f.pose.lookX = -0.8; f.pose.lookY = 0.35
      case .scroll: f.pose.left = 90; f.pose.right = 14; f.pose.lookX = 0; f.pose.lookY = 0.8
      case .drag, .draw: f.pose.left = 74; f.pose.right = 18; f.pose.lean = -6; f.pose.lookX = -0.75; f.pose.lookY = 0.1
      case .wait: f.pose.mask = 0; f.pose.under = 0; f.pose.light = -1; f.pose.left = 6; f.pose.right = 18; f.pose.lookX = -0.55; f.pose.lookY = 0.7; f.pose.smile = 0.3; f.pose.eyes = 0.8
      case .oops: f.pose.mask = 0; f.pose.under = 0; f.pose.left = 80; f.pose.right = 80; f.pose.lookX = 0; f.pose.lookY = 0.1; f.pose.awe = 1; f.pose.open = 0.42; f.pose.smile = -0.4; f.pose.light = -1
      case .offline: f.pose.mask = 0; f.pose.under = 0; f.pose.left = 24; f.pose.right = 24; f.pose.lookX = 0.7; f.pose.lookY = -0.85; f.pose.smile = -0.7; f.pose.light = -1
      case .look: break
      }
    case .waiting: f.pose.right = 108; f.pose.lean = 3.5; f.pose.awe = 0.6; f.glow = 0.4
    case .speaking: f.pose.left = 14; f.pose.right = 44; f.pose.open = 0.55; f.glow = 0.45
    case .sad: f.pose.left = -7; f.pose.right = -7; f.pose.smile = -0.9; f.pose.lookY = 0.8; f.pose.eyes = 0.82
    }
    return f
  }
}

struct Logo: View {
  let spirit: Spirit, theme: Theme, mood: Spirit.Mood, side: CGFloat
  var meter: Meter?
  /// Somebody can see it.
  var seen = true
  /// The room around it, where it hops, waves and lets bubbles go, in parts of its size.
  private static let air: CGFloat = 0.36
  @Kept private var awake = true
  @Kept private var pace = Spirit.quick
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.flat) private var flat
  @Environment(\.displayScale) private var scale

  var body: some View {
    let calm = still || flat, parts = Figure.parts(theme.wear, side: side, scale: max(2, scale)), light = Color(theme.wear.fur[4])
    TimelineView(.animation(minimumInterval: pace, paused: calm || !awake || !seen)) { t in
      let voice = meter?.level ?? 0, f = calm ? Spirit.still(mood, spirit.job, spirit.air, voice: voice) : spirit.frame(t.date.timeIntervalSinceReferenceDate, mood, voice: voice)
      Canvas { c, s in
        // While something goes on it shines a little on what is around it, and with a voice more.
        if f.glow > 0.01 {
          let m = CGPoint(x: s.width / 2, y: s.height / 2 + side * 0.04), r = side * (0.56 + 0.12 * f.glow)
          var g = c; g.opacity = f.glow
          g.fill(Path(ellipseIn: CGRect(x: m.x - r, y: m.y - r, width: r * 2, height: r * 2)), with: .radialGradient(Gradient(colors: [light.opacity(0.75), light.opacity(0.34), light.opacity(0)]), center: m, startRadius: side * 0.2, endRadius: r))
        }
        var g = c
        g.translateBy(x: (s.width - side) / 2, y: (s.height - side) / 2)
        Figure.draw(g, side: side, f.pose, parts)
      }
      .frame(width: side * (1 + 2 * Logo.air), height: side * (1 + 2 * Logo.air))
      .frame(width: side, height: side)
    }
    .onReceive(spirit.wakes) { awake = $0 }
    .onReceive(spirit.paces) { pace = $0 }
    .onChange(of: mood) { spirit.wake() }
    .onChange(of: seen) { spirit.show(seen) }
    .onAppear { awake = spirit.awake; pace = spirit.pace }
  }
}

/// Its eyes follow the pointer, wherever that is on the page.
struct Follows: ViewModifier {
  let logo: Logo?, middle: CGPoint
  func body(content: Content) -> some View {
    content.onContinuousHover(coordinateSpace: .global) { phase in
      guard let l = logo else { return }
      if case .active(let p) = phase { l.spirit.look(CGVector(dx: p.x - middle.x, dy: p.y - middle.y), reach: l.side * 0.44) } else { l.spirit.look(nil) }
    }
  }
}
extension View {
  /// Notes where its middle is.
  func middle(_ at: Binding<CGPoint>) -> some View { onGeometryChange(for: CGPoint.self) { let r = $0.frame(in: .global); return CGPoint(x: r.midX, y: r.midY) } action: { at.wrappedValue = $0 } }
}

/// Gives way while it is pressed.
struct Springy: ButtonStyle {
  let spirit: Spirit
  func makeBody(configuration c: Configuration) -> some View { c.label.contentShape(Circle()).onChange(of: c.isPressed) { spirit.hold(c.isPressed) } }
}

/// Its head for the menu bar, in one colour that macOS chooses. While the agent works it wears its mask.
@MainActor enum MenuIcon {
  static func image(working: Bool) -> NSImage? {
    let r = ImageRenderer(content: Canvas { c, s in Figure.plain(c, side: s.width, .black, works: working) }.frame(width: 18, height: 18))
    r.scale = 2
    let i = r.cgImage.map { NSImage(cgImage: $0, size: NSSize(width: 18, height: 18)) }
    i?.isTemplate = true; i?.accessibilityDescription = working ? "OpenDive is working" : "OpenDive"
    return i
  }
}
