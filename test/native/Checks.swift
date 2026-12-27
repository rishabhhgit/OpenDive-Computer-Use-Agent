import AppKit
import SwiftUI
// Checks the mouse, the keyboard and the ears of the app. Nothing real is clicked or typed: every event is only recorded, and sound comes from files.
final class Rec: @unchecked Sendable {
  struct Event { let type: CGEventType, at: CGPoint, text: String, code: Int64, flags: CGEventFlags, again: Bool, time: Double }
  private let lock = NSLock(); private var list: [Event] = []
  func add(_ e: CGEvent) {
    var n = 0, u = [UniChar](repeating: 0, count: 40)
    if e.type == .keyDown { e.keyboardGetUnicodeString(maxStringLength: 40, actualStringLength: &n, unicodeString: &u) }
    let x = Event(type: e.type, at: e.location, text: String(utf16CodeUnits: u, count: n), code: e.getIntegerValueField(.keyboardEventKeycode), flags: e.flags, again: e.getIntegerValueField(.keyboardEventAutorepeat) != 0, time: uptime())
    lock.lock(); list.append(x); lock.unlock()
  }
  var all: [Event] { lock.lock(); defer { lock.unlock() }; return list }
  func all(_ t: CGEventType) -> [Event] { all.filter { $0.type == t } }
  var typed: String { all(.keyDown).map { $0.code == 36 ? "\n" : $0.code == 48 ? "\t" : $0.text }.joined() }
  /// Does something as soon as an event of this kind has come.
  func when(_ t: CGEventType, _ more: Double = 0, _ f: @escaping @Sendable () -> Void) { Task.detached { while self.all(t).isEmpty { try? await Task.sleep(for: .milliseconds(1)) }; try? await Task.sleep(for: .seconds(more)); f() } }
}
func make(_ s: Speed = .balanced) -> (Hands, Rec) {
  let h = Hands(), r = Rec(); h.speed = s; h.send = { r.add($0) }
  h.find = { _ in var t = Target(); t.app = "Notes"; t.bundle = "n"; return t }
  return (h, r)
}
final class Flag: @unchecked Sendable { var on = false }
func check(_ ok: Bool, _ what: String) { print(ok ? "ok  " : "FAIL", what) }
func fails(_ f: () async throws -> Void) async -> String { do { try await f(); return "" } catch { return (error as? Failure)?.text ?? "\(error)" } }
func after(_ s: Double, _ f: @escaping @Sendable () -> Void) { DispatchQueue.global().asyncAfter(deadline: .now() + s, execute: f) }

@main struct Checks {
  static func main() async {
    if CommandLine.arguments.count > 1 { return await ears(CommandLine.arguments[1], open: CommandLine.arguments[2], stop: CommandLine.arguments[3], press: CommandLine.arguments.contains("press"), slow: CommandLine.arguments.contains("slow"), second: CommandLine.arguments.first { $0.hasPrefix("second=") }.map { String($0.dropFirst(7)) }) }
    async let a: Void = typing(); async let b: Void = mouse(); async let c: Void = drawing(); async let d: Void = long()
    await panel(); await windows()
    _ = await (a, b, c, d)
  }
  /// What is shown: your choices, the answer, and the pet.
  @MainActor static func panel() {
    let bad = Personal(["pet": "dragon", "coat": 99, "theme": "nope", "who": String(repeating: "x", count: 99), "extra": 7, "swims": "yes"])
    var mine = Personal(); mine.pet = "fox"; mine.coat = 2; mine.extra = "crown"; mine.name = "Momo"; mine.who = "Asha"; mine.swims = false; mine.theme = "rose"; mine.glass = "dark"
    check(bad.pet == "" && bad.coat == 3 && bad.theme == "cream" && bad.who.count == 24 && bad.extra == "none" && bad.swims && Personal(mine.saved) == mine && Personal([:]) == Personal(), "what you made your own is kept, and damaged settings do no harm")
    check(Personal([:]).species?.id == "otter" && Personal([:]).scheme == .light && Personal(["pet": ""]).species == nil && Personal(["glass": "blue"]).scheme == .light && mine.scheme == .dark, "there is a pet and white glass from the start, and no pet if you want none")
    // How well each colour can be read on the glass itself: at least 4.5 to 1, in every colour you can choose.
    var worst = 99.0
    for look in [ColorScheme.light, .dark] {
      var e = EnvironmentValues(); e.colorScheme = look
      func light(_ c: Color.Resolved, over b: Color.Resolved? = nil) -> Double {
        func part(_ t: Float, _ u: Float) -> Double { let v = Double(t * c.opacity + u * (1 - c.opacity)); return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        return 0.2126 * part(c.red, b?.red ?? 0) + 0.7152 * part(c.green, b?.green ?? 0) + 0.0722 * part(c.blue, b?.blue ?? 0)
      }
      for t in Theme.all {
        let glass = t.base.resolve(in: e), g = light(glass)
        for c in [Tone.ink, Tone.body, Tone.soft, Tone.hint, Tone.mint, Tone.amber, t.accent] { let x = light(c.resolve(in: e), over: glass); worst = min(worst, (max(x, g) + 0.05) / (min(x, g) + 0.05)) }
      }
    }
    check(worst >= 4.5, "every text can be read on white and on dark glass, at worst \(String(format: "%.1f", worst)) to 1")
    let text = "# Title\n\nSome **text**\ngoes on\n\n1. one\n   more\n- [x] done\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n> quote\n```\n# code\n| x |\n```\n~~~\nopen"
    let want: [Block] = [.head("Title"), .text("Some **text**\ngoes on"), .item(level: 0, mark: "1.", "one\nmore"), .item(level: 0, mark: "☑", "done"), .table([["a", "b"], ["1", "2"]]), .rule, .quote("quote"), .code("# code\n| x |"), .code("open")]
    check(Block.read(text) == want && Block.read("") == [] && Block.read("a_b*c [x](") == [.text("a_b*c [x](")], "an answer is read as headings, lists, tables and code, also while it is still being written")
    // Every mood with every trick, for a while: nothing may fly away or stop being a number.
    let life = Life(); var now = 1000.0, sane = true
    for mood in [Life.Mood.idle, .asleep, .listening, .hearing, .busy, .swimming, .asking, .watching, .sad] {
      for act in [Life.Act.hello, .dive, .cheer, .jump, .spin, .wave, .look, .yawn, .eat, .no] {
        life.play(act); life.stroke(30)
        for _ in 0..<45 {
          now += 1.0 / 15
          let p = life.pose(now, mood, look: CGVector(dx: 4000, dy: -3000), voice: 1, speed: CGVector(dx: 2000, dy: -2000))
          for i in 0..<16 where !p.v[i].isFinite || abs(p.v[i]) > 130 { sane = false }
          if !p.turn.isFinite || abs(p.turn) > 1.01 || abs(p.gazeX) > 1.01 || abs(p.lean) > 35 || life.bits.count > 60 || ![1.0 / 60, 1.0 / 30, 1.0 / 20, 1.0 / 6].contains(life.pace) { sane = false }
        }
      }
    }
    // At work it does what the agent does, one thing after the other, and at rest it feels what is around it.
    let airs = [Air(late: true), Air(tired: true), Air(hot: true), Air(offline: true), Air(late: true, tired: true, hot: true, offline: true)]
    for (i, job) in (Job.allCases + Job.allCases).enumerated() {
      life.at(job); if i % 5 == 0 { life.gasp() }; if i % 7 == 0 { life.love() }; life.air = airs[i % airs.count]
      for _ in 0..<30 {
        now += 1.0 / 20
        let p = life.pose(now, [.busy, .swimming, .idle][i % 3], look: i % 2 == 0 ? nil : CGVector(dx: 40, dy: -30))
        if (0..<16).contains { !p.v[$0].isFinite || abs(p.v[$0]) > 130 } || abs(p.gazeX) > 1.01 || abs(p.gazeY) > 1.01 || p.left > 1.05 || p.right > 1.05 || life.bits.count > 60 || ![1.0 / 60, 1.0 / 30, 1.0 / 20, 1.0 / 6].contains(life.pace) { sane = false }
      }
    }
    check(sane, "the pet stays itself in every mood and through every trick")
    // The same for OpenDive itself. Whatever happened, at rest it soon needs no more pictures.
    check(Theme.all.allSatisfy { t in [18, OrbView.logo, 120].allSatisfy { Figure.parts(t.wear, side: $0).whole } }, "every painted part of OpenDive is there, in every colour")
    var well = true, calm = true
    for mood in [Spirit.Mood.rest, .asleep, .listening, .working, .waiting, .speaking, .sad] {
      let own = Spirit(), all: [(Spirit) -> Void] = [{ $0.rise() }, { $0.hop() }, { $0.cheer() }, { $0.shake() }, { $0.hold(true) }, { $0.hold(false) }, { $0.push(-300) }, { $0.look(CGVector(dx: 9000, dy: -9000)) }, { $0.look(CGVector(dx: 4, dy: 3)) }, { $0.look(nil) }]
      for (i, act) in (all + all).enumerated() {
        act(own)
        for _ in 0..<(i % 3 == 0 ? 90 : 20) {
          now += i % 2 == 0 ? 1.0 / 60 : 1.0 / 11
          let p = own.frame(now, mood, voice: Double(i % 2)).pose, n = [p.lookX, p.lookY, p.x, p.y, p.lean, p.wide, p.high, p.left, p.right, p.curl, p.eyes, p.joy, p.awe, p.smile, p.open]
          if n.contains(where: { !$0.isFinite }) || abs(p.x) > 6 || p.y < -34 || p.y > 105 || abs(p.lean) > 40 || !(0.7...1.35).contains(p.high) || !(0.8...1.2).contains(p.wide) || p.left < -40 || p.left > 175 || p.right < -40 || p.right > 175 || !(0...1).contains(p.eyes) { well = false }
        }
      }
      for _ in 0..<300 where own.awake { now += 1.0 / 60; _ = own.frame(now, mood, voice: 0) }
      if own.awake == [.rest, .asleep, .sad].contains(mood) { calm = false }
      own.show(false)
    }
    // Every kind of work shows, and is another picture than the one before.
    let worker = Spirit(); var before: [Double] = []
    for job in Job.allCases {
      worker.at(job); worker.at(job)
      var p = Figure.Pose()
      for _ in 0..<40 { now += 1.0 / 30; p = worker.frame(now, .working, voice: 0).pose; if abs(p.lean) > 40 || p.left < -40 || p.left > 175 || p.right < -40 || p.right > 175 || !(0...1).contains(p.eyes) || !p.y.isFinite || p.y < -34 { well = false } }
      let is_ = [p.left / 100, p.right / 100, p.lookX, p.lookY, p.awe, p.smile]
      if !before.isEmpty, zip(before, is_).allSatisfy({ abs($0 - $1) < 0.05 }) { well = false }
      before = is_
      if !worker.awake || worker.pace != Spirit.steady { calm = false }
    }
    // Whatever is around it, at rest it soon stops, also after a fright, a dance or something nice.
    for (i, air) in airs.enumerated() {
      worker.air = air; [{ worker.gasp() }, { worker.dance() }, { worker.love() }][i % 3]()
      for _ in 0..<600 where worker.awake { now += 1.0 / 60; _ = worker.frame(now, .rest, voice: 0) }
      if worker.awake { calm = false }
    }
    worker.show(false)
    check(well, "OpenDive stays itself in every mood, whatever happens to it"); check(calm, "at rest it needs no more pictures, and at work it goes on moving")
    let s = Swimmer(); s.start(CGPoint(x: 700, y: -70)); s.goal = CGPoint(x: 200, y: 600)
    var most = 0.0, t = 50.0
    for _ in 0..<150 { t += 1.0 / 60; s.step(t); most = max(most, hypot(s.speed.dx, s.speed.dy)) }
    let near = hypot(s.at.x - 200, s.at.y - 600)
    for _ in 0..<12 { t += 0.4; s.step(t) }
    check(near < 26 && s.there && most > 300 && most < 4000 && hypot(s.at.x - 200, s.at.y - 600) < 3 && s.trail.count < 40, "the pet swims to where the agent works, quickly and without shooting past, even when pictures are skipped")
  }
  /// The windows, with real events: what is pressed, moved, scrolled and closed. They lie behind everything else on the screen and never take your keyboard.
  @MainActor static func windows() async {
    _ = NSApplication.shared; NSApp.setActivationPolicy(.accessory)
    let low = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 3), o = Overlay(), b = o.board, whole = NSScreen.screens[0].frame
    var done: [String] = [], at = NSPoint(x: -500, y: -500)
    b.act = { done.append($1.isEmpty ? $0 : "\($0) \($1)") }; b.connected = true; b.access = "full"; o.mouse = { at }; o.held = { false }
    o.panel.level = low; o.sheet.level = low
    func wait(_ s: Double) async { try? await Task.sleep(for: .seconds(s)) }
    func send(_ w: NSWindow, _ t: NSEvent.EventType) { w.sendEvent(NSEvent.mouseEvent(with: t, location: w.convertPoint(fromScreen: at), modifierFlags: [], timestamp: uptime(), windowNumber: w.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: t == .leftMouseUp ? 0 : 1)!) }
    /// A point in a view, counted from its upper left corner, as a place on the screen.
    func place(_ v: NSView, _ p: CGPoint) -> NSPoint { v.window!.convertPoint(toScreen: v.convert(p, to: nil)) }
    /// Everything that a click at one of these places does, each once.
    func press(_ v: NSView, _ all: [CGPoint]) async -> [String] {
      var out: [String] = []
      for p in all { done = []; at = place(v, p); send(v.window!, .leftMouseDown); await wait(0.015); send(v.window!, .leftMouseUp); await wait(0.015); for d in done where !out.contains(d) { out.append(d) } }
      return out
    }
    func along(_ r: CGRect, _ y: CGFloat) -> [CGPoint] { stride(from: r.minX - 12, through: r.maxX + 12, by: 8).map { CGPoint(x: $0, y: y) } }
    func middle(_ r: CGRect) -> CGPoint { CGPoint(x: r.midX, y: r.midY) }
    /// Takes something and moves it, in steps, as a hand does.
    func drag(_ v: NSView, _ p: CGPoint, by way: CGSize) async {
      done = []; at = place(v, p); let from = at; send(v.window!, .leftMouseDown)
      for i in 1...8 { at = NSPoint(x: from.x + way.width * Double(i) / 8, y: from.y + way.height * Double(i) / 8); send(v.window!, .leftMouseDragged); await wait(0.008) }
      send(v.window!, .leftMouseUp); await wait(0.03)
    }
    o.show(); await wait(0.7)
    var part = o.solid.parts
    let bar = await press(o.orb, along(part[.bar]!, part[.bar]!.midY)), logo = await press(o.orb, along(part[.logo]!, part[.logo]!.midY)), pet = await press(o.orb, [middle(part[.pet]!)])
    check(bar == ["hide", "typing", "mic on"] && logo == ["mic on"] && pet == [], "the logo, the bar, its cross and its button each do what they say, wherever you press them \(bar) \(logo)")
    b.mic = true; await wait(0.6); var spot = o.solid.parts[.bar]!; let mute = await press(o.orb, [CGPoint(x: spot.maxX - 18, y: spot.midY)])
    b.status = "running"; await wait(0.6); spot = o.solid.parts[.bar]!; let busy = await press(o.orb, [CGPoint(x: spot.maxX - 50, y: spot.midY)]); b.mic = false; let again = await press(o.orb, [CGPoint(x: spot.maxX - 50, y: spot.midY)]); b.status = "idle"; await wait(0.6); part = o.solid.parts
    check(mute == ["mic off"] && busy == ["mic off"] && again == ["mic on"], "the microphone is muted and unmuted with one press, also while it works \(mute) \(busy) \(again)")
    // Over the logo and the bar clicks are taken, beside them they go to the app behind.
    var taken: [Bool] = []
    for p in [middle(part[.logo]!), middle(part[.bar]!), CGPoint(x: part[.bar]!.minX - 30, y: part[.bar]!.midY), CGPoint(x: part[.logo]!.minX - 60, y: part[.logo]!.midY), CGPoint(x: part[.bar]!.midX, y: part[.bar]!.maxY + 20)] { at = place(o.orb, p); o.track(); taken.append(!o.panel.ignoresMouseEvents) }
    check(taken == [true, true, false, false, false], "a click beside the logo goes to the app behind it \(taken)")
    // The button for the settings stays while you go to it, however slowly, and over the gap before it. Beside it clicks still go to the app behind, and a moment after you have left it is gone.
    var stays: [String] = []
    for from in [middle(part[.logo]!), CGPoint(x: part[.logo]!.minX - 19, y: part[.bar]!.midY)] {
      at = NSPoint(x: -500, y: -500); o.track(); await wait(0.7); if b.over { stays.append("it does not go") }
      at = place(o.orb, from); o.track(); await wait(0.5)
      guard let g = o.solid.parts[.gear], g.width == 26, g.height == 26 else { stays.append("its size \(o.solid.parts[.gear] ?? .zero)"); continue }
      let to = middle(g)
      for i in 0...14 { at = place(o.orb, CGPoint(x: from.x + (to.x - from.x) * Double(i) / 14, y: from.y + (to.y - from.y) * Double(i) / 14)); o.track(); await wait(0.07); if !b.over { stays.append("gone after \(i) of 14") } }
      if o.panel.ignoresMouseEvents { stays.append("clicks go through it") }
      let does = await press(o.orb, [to]); if does != ["page Settings"] { stays.append("it does \(does)") }
      at = place(o.orb, CGPoint(x: g.minX - 9, y: g.midY)); o.track(); if !b.over || !o.panel.ignoresMouseEvents { stays.append("beside it") }
    }
    at = NSPoint(x: -500, y: -500); o.track(); await wait(0.7); if b.over { stays.append("it stays for ever") }
    check(stays == [], "the button for the settings stays while you go to it, opens them, and goes when you leave \(stays)")
    b.ask = Ask(id: "a", title: "Use Terminal?", detail: String(repeating: "A long text that has to scroll. ", count: 60), choices: [Choice(id: "allow", title: "Allow"), Choice(id: "deny", title: "Do not allow")]); b.status = "waiting"; o.layout(); await wait(0.8)
    // Everything can be taken to move it: the button, the words, the logo, the pet, a long text and even the cross of a card.
    part = o.solid.parts; let card = o.page.parts[.card] ?? .zero
    var off = 0.0, pressed: [String] = []
    for (v, p) in [(o.orb, CGPoint(x: part[.bar]!.maxX - 18, y: part[.bar]!.midY)), (o.orb, middle(part[.bar]!)), (o.orb, middle(part[.logo]!)), (o.orb, middle(part[.pet]!)), (o.stand, middle(card)), (o.stand, CGPoint(x: card.maxX - 24, y: card.minY + 24))] as [(NSView, CGPoint)] {
      let was = o.at, sheet = o.sheet.frame.origin; await drag(v, p, by: CGSize(width: -40, height: -14))
      off = max(off, abs(o.at.x - was.x + 40), abs(o.at.y - was.y + 14), abs(o.sheet.frame.minX - sheet.x + 40)); pressed += done
    }
    check(off < 1 && pressed == [] && b.moved && card.height > 200, "you can take it anywhere to move it, and nothing is pressed by that \(off) \(pressed)")
    let cross = await press(o.stand, [CGPoint(x: card.maxX - 24, y: card.minY + 24)])
    check(cross == ["answer deny"], "the cross of a question is a no \(cross)")
    // Into every corner: nothing leaves the screen, it still can be pressed there, and it is there again the next time.
    var out: [String] = []
    for (x, y) in [(-3000.0, 3000.0), (-3000, -3000), (3000, -3000), (3000, 3000)] {
      await drag(o.orb, middle(o.solid.parts[.logo]!), by: CGSize(width: x, height: y)); o.layout(); await wait(0.6)
      let v = NSScreen.screens[0].visibleFrame.insetBy(dx: -1, dy: -1), c = o.page.parts[.card] ?? .zero
      for (w, r) in [(o.orb, o.solid.parts[.logo]!), (o.orb, o.solid.parts[.bar]!), (o.orb, o.solid.parts[.pet]!), (o.stand, c)] as [(NSView, CGRect)] {
        let a = place(w, CGPoint(x: r.minX, y: r.maxY)), z = place(w, CGPoint(x: r.maxX, y: r.minY))
        if !v.contains(a) || !v.contains(z) || r.height < 30 { out.append("\(Int(x)) \(Int(y)): \(r)") }
      }
      let g = o.solid.parts[.gear] ?? .zero, ga = place(o.orb, CGPoint(x: g.minX, y: g.maxY)), gz = place(o.orb, CGPoint(x: g.maxX, y: g.minY))
      if !v.contains(ga) || !v.contains(gz) || g.width != 26 { out.append("\(Int(x)) \(Int(y)): the button for the settings \(g)") }
      if !whole.contains(o.panel.frame) || !whole.contains(o.sheet.frame) { out.append("a window sticks out") }
      let r = o.solid.parts[.bar]!, a = await press(o.orb, along(r, r.midY)), b = await press(o.stand, [CGPoint(x: c.maxX - 24, y: c.minY + 24)])
      if a != ["hide", "stop"] || b != ["answer deny"] { out.append("\(Int(x)) \(Int(y)): \(a) \(b)") }
      let next = Overlay(); if hypot(next.at.x - o.at.x, next.at.y - o.at.y) > 1.5 { out.append("it comes back elsewhere") }
    }
    check(out == [], "in every corner of the screen all of it can be seen and pressed, and it comes back there \(out)")
    o.home(); await wait(0.1); let back = o.at
    check(!b.moved && abs(back.x - whole.midX) < 1, "it goes back to the top when you ask")
    // A newer version never shows up at the logo, only in the settings.
    b.ask = nil; b.status = "idle"; b.update = Update(state: "ready", version: "1.1.0"); let calm = b.card == nil
    // The window: every tab, the cross, every page scrolls, and it can be taken anywhere but where you write.
    o.layout()
    let d = Desk(b, o.meter), w = d.window, v = w.contentView!; var moves = 0
    d.window.grip.pointer = { at }; w.drag = { _ in moves += 1 }; w.level = low; w.setContentSize(NSSize(width: 680, height: 420)); w.orderFrontRegardless(); await wait(0.5)
    func scroller(_ v: NSView) -> NSScrollView? { (v as? NSScrollView) ?? v.subviews.lazy.compactMap { scroller($0) }.first }
    let row = await press(v, stride(from: 90, through: 670, by: 10).map { CGPoint(x: $0, y: 26) })
    check(row == ["page Home", "page Accounts", "page Pet and look", "page Settings", "shut"], "every page of the window opens with one click, and its cross closes it \(row)")
    // Wherever its row is: down the column in which the buttons of the settings are.
    w.setContentSize(NSSize(width: 680, height: 620)); await wait(0.3)
    let update = stride(from: 100, through: 600, by: 8).map { CGPoint(x: 529, y: $0) }, home = await press(v, update)
    b.desk = .settings; await wait(0.4); let restart = await press(v, update)
    w.setContentSize(NSSize(width: 680, height: 420))
    check(calm && !home.contains("update restart") && restart.contains("update restart"), "a new version is put in place from the settings, and from nowhere else \(home) \(restart)")
    b.update = Update()
    b.accounts = ["claude", "codex", "gemini"].map { Account(id: $0, title: $0, company: "", state: "out", detail: "Not signed in", problem: false, install: "", signin: "", signout: "") }; b.agent = "claude"; b.screen = false; b.control = false; b.micAllowed = false; b.access = "none"
    var stiff: [String] = []
    for p in [Board.Desk.setup, .look, .settings] {
      b.desk = p; await wait(0.35)
      // On a busy Mac a page needs longer until all of it is there.
      for _ in 0..<40 { if let s = scroller(v), let d = s.documentView, d.frame.height - s.contentView.bounds.height > 60 { break }; await wait(0.1) }
      guard let s = scroller(v), let e = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: -90, wheel2: 0, wheel3: 0).flatMap({ NSEvent(cgEvent: $0) }) else { stiff.append("\(p) has nothing to scroll"); continue }
      let was = s.contentView.bounds.minY; for _ in 0..<3 { s.scrollWheel(with: e); await wait(0.02) }
      for _ in 0..<30 where s.contentView.bounds.minY - was < 40 { await wait(0.1) }
      if s.contentView.bounds.minY - was < 40 { stiff.append("\(p) \(was) to \(s.contentView.bounds.minY)") }
      moves = 0; await drag(v, CGPoint(x: 20, y: 300), by: CGSize(width: 60, height: 20)); if moves != 1 { stiff.append("\(p) cannot be moved") }
    }
    // There is nothing to scroll on Home, but it can be taken as well.
    b.desk = .home; await wait(0.35); moves = 0; await drag(v, CGPoint(x: 20, y: 300), by: CGSize(width: 60, height: 20)); if moves != 1 { stiff.append("home cannot be moved") }
    check(stiff == [], "every page scrolls, and the window can be taken on each \(stiff)")
    b.access = "full"; b.accounts = []; b.screen = true; b.control = true; b.desk = .home; await wait(0.4)
    // With nothing below it, the text field is in the middle of the window.
    func field(_ v: NSView) -> NSTextField? { (v as? NSTextField) ?? v.subviews.lazy.compactMap { field($0) }.first }
    moves = 0; if let f = field(v) { await drag(v, v.convert(CGPoint(x: f.bounds.midX, y: f.bounds.midY), from: f), by: CGSize(width: 60, height: 0)) }
    check(moves == 0 && field(v) != nil && !w.isKeyWindow && !o.panel.isKeyWindow, "where you write, the mouse selects text and does not move the window")
    w.orderOut(nil); o.hide(); await wait(0.4)
    check(!o.panel.isVisible && !o.sheet.isVisible, "nothing is left on the screen when it is hidden")
  }
  static func typing() async {
    let text = "Hello, नमस्ते 👩‍👩‍👧 grüße\nline two\tend", long = String(repeating: "abcdefghij", count: 100)
    var (h, r) = make(); check(await fails { try await h.type(text, "n") } == "" && r.typed == text, "types letters, Hindi, emoji, return and tab exactly")
    (h, r) = make(); let h1 = h; let t1 = uptime(); after(0.3) { h1.user() }
    var e = await fails { try await h1.type(long, "n") }
    check(e == "" && r.typed == long && uptime() - t1 > 0.7, "a click or key of yours only makes typing wait until you have finished the word")
    // Somebody who writes all the time, in another app.
    (h, r) = make(); let h6 = h, busy = Task.detached { while !Task.isCancelled { h6.user(); try? await Task.sleep(for: .milliseconds(80)) } }, t6 = uptime()
    e = await fails { try await h6.type(long, "n") }; busy.cancel(); check(e == "" && r.typed == long && uptime() - t6 < 12, "it types all of it while you go on using the keyboard, \(String(format: "%.1f", uptime() - t6)) s")
    (h, r) = make(); let h7 = h, away = Flag(), backs = Flag()
    h.find = { _ in var t = Target(); t.app = away.on ? "Chat" : "Notes"; t.bundle = away.on ? "c" : "n"; return t }; h.back = { id in if id == "n" { away.on = false; backs.on = true } }
    after(0.3) { h7.user(); away.on = true }
    e = await fails { try await h7.type(long, "n") }; check(e == "" && r.typed == long && backs.on, "if you go to another app, the right one comes back, and the rest of the text goes there")
    (h, r) = make(); let h2 = h; after(0.3) { h2.lost() }
    e = await fails { try await h2.type(long, "n") }; let n = r.typed.count; check(n > 0 && n < 1000 && e.contains("main screen") && e.contains("first \(n) of 1000"), "another main screen ends typing, and it says how much is there")
    (h, r) = make(); let h3 = h; after(0.3) { h3.stopped = true; h3.stopped = false }
    e = await fails { try await h3.type(long, "n") }; check(e == "STOPPED" && r.typed.count < 1000, "a stop ends typing, even if work may go on again at once")
    (h, r) = make(); h.panelHasKeys = true; h.patience = 0.3; e = await fails { try await h.type("x", "n") }; check(e != "" && r.typed == "", "nothing is typed while the panel has the keyboard")
    (h, r) = make(); h.panelHasKeys = true; let h8 = h; after(0.3) { h8.panelHasKeys = false }; e = await fails { try await h8.type("x", "n") }; check(e == "" && r.typed == "x", "it goes on as soon as you have finished your message")
    (h, r) = make(); let h4 = h; after(0.3) { h4.find = { _ in var t = Target(); t.app = "Mail"; t.bundle = "m"; return t } }
    e = await fails { try await h4.type(long, "n") }; check(e.contains("Mail is now in the way") && r.typed.count < 1000, "another app in front ends typing")
    (h, r) = make(); e = await fails { try await h.key("shift+cmd+k", "n") }; check(e == "" && r.all.map(\.code) == [40, 40] && r.all[0].flags.contains([.maskShift, .maskCommand]), "presses a shortcut")
    (h, r) = make(); e = await fails { try await h.key("space", "n", hold: 0.5) }
    check(e == "" && r.all.last!.type == .keyUp && r.all(.keyUp).count == 1 && r.all(.keyDown).dropFirst().allSatisfy(\.again) && r.all.last!.time - r.all[0].time > 0.45, "keeps a key down as long as asked")
    (h, r) = make(); let h5 = h; after(0.3) { h5.stopped = true }
    e = await fails { try await h5.key("right", "n", hold: 4) }; check(e == "STOPPED" && r.all.last!.type == .keyUp, "a stop lets go of a key that is held")
  }
  static func mouse() async {
    let a = CGPoint(x: 100, y: 100), b = CGPoint(x: 600, y: 400)
    var (h, r) = make(); check(await fails { try await h.drag(a, b, "n") } == "" && r.all.last!.type == .leftMouseUp && r.all.last!.at == b, "a drag ends at its destination")
    (h, r) = make(); let h1 = h; r.when(.leftMouseDragged, 0.12) { h1.stopped = true }
    var e = await fails { try await h1.drag(a, b, "n") }; check(e == "STOPPED" && r.all(.leftMouseUp).map(\.at) == [a] && r.all.last!.type == .leftMouseUp, "a stopped drag goes back to where it began")
    (h, r) = make(.deliberate); let h2 = h; r.when(.mouseMoved) { h2.user() }
    e = await fails { try await h2.click(b, "n", right: false, count: 1) }; check(e == "" && r.all(.leftMouseDown).map(\.at) == [b] && r.all(.leftMouseUp).map(\.at) == [b], "a click lands where it belongs, also while you use the mouse")
    (h, r) = make(); let h5 = h, away = Flag(); away.on = true; h.find = { _ in var t = Target(); t.app = away.on ? "Chat" : "Notes"; t.bundle = away.on ? "c" : "n"; return t }; h.back = { _ in away.on = false }
    e = await fails { try await h5.click(b, "n", right: false, count: 1) }; check(e.contains("Chat is now in the way") && r.all.isEmpty, "a window that came by itself is not pushed away")
    h5.user(); e = await fails { try await h5.click(b, "n", right: false, count: 1) }; check(e == "" && r.all(.leftMouseDown).map(\.at) == [b], "one that you went to is")
    (h, r) = make(); e = await fails { try await h.click(b, "n", right: false, count: 2) }; check(e == "" && r.all(.leftMouseDown).count == 2, "double click")
    (h, r) = make(); e = await fails { try await h.click(b, "n", right: false, count: 1, hold: "shift+cmd") }
    let down = r.all(.leftMouseDown), h4 = h; e += await fails { try await h4.click(b, "n", right: true, count: 1) }
    check(e == "" && down.count == 1 && down[0].flags.contains([.maskShift, .maskCommand]) && r.all(.rightMouseDown).count == 1 && !r.all(.rightMouseDown)[0].flags.contains(.maskCommand), "clicks with keys held down, and lets go of them")
    (h, r) = make(); e = await fails { try await h.hover(b, "n") }; check(e == "" && r.all.last!.at == b && r.all.allSatisfy { $0.type == .mouseMoved }, "rests the pointer without a click")
    (h, r) = make(); let h3 = h; r.when(.scrollWheel) { h3.stopped = true }
    e = await fails { try await h3.scroll(a, "n", dx: 0, dy: -60) }; check(e == "STOPPED" && r.all(.scrollWheel).count < 10, "a stop ends scrolling")
  }
  static func drawing() async {
    let circle = (0...16).map { let w = Double($0) / 16 * 2 * .pi; return CGPoint(x: 500 + 150 * cos(w), y: 400 + 150 * sin(w)) }
    for s in [Speed.deliberate, .balanced, .fast] {
      let (h, r) = make(s), e = await fails { try await h.stroke(circle, "n") }, moves = r.all(.leftMouseDragged).map(\.at)
      let off = moves.map { abs(hypot($0.x - 500, $0.y - 400) - 150) }.max() ?? 99, gap = zip(moves, moves.dropFirst()).map { hypot($0.x - $1.x, $0.y - $1.y) }.max() ?? 999
      check(e == "" && r.all(.leftMouseDown).count == 1 && r.all(.leftMouseUp).count == 1 && r.all.last!.type == .leftMouseUp && off < 2 && gap < 45, "draws a round circle in one stroke, \(s.rawValue)")
    }
    var (h, r) = make(.deliberate); let h1 = h; r.when(.leftMouseDragged, 0.2) { h1.stopped = true }
    var e = await fails { try await h1.stroke(circle, "n") }; check(e == "STOPPED" && r.all.last!.type == .leftMouseUp && r.all.last!.at == r.all(.leftMouseDragged).last!.at, "a stop lifts the pen where it is")
    let corner = CGPoint(x: 300, y: 100); (h, r) = make(); e = await fails { try await h.stroke([CGPoint(x: 100, y: 100), corner, corner, CGPoint(x: 300, y: 300)], "n") }
    check(e == "" && r.all(.leftMouseDragged).allSatisfy { $0.at.x < 301 && $0.at.y > 99 }, "a point given twice makes a sharp corner")
  }
  static func long() async {
    for s in [Speed.deliberate, .balanced, .fast] { let (h, r) = make(s), t = String(repeating: "ab cd ", count: 833), t0 = uptime(); let e = await fails { try await h.type(t, "n") }; check(e == "" && r.typed == t && uptime() - t0 < 25, "types 5000 characters without making you wait minutes, \(s.rawValue)") }
  }
  /// Prints each instruction it understands in a recording. `press`: Stop is pressed as soon as it understands the first words.
  /// `slow`: a new recognizer is ready only after the next instruction is over.
  /// `second`: what the second listener makes of it. With "!" in front it was a language that the first one does not know.
  @MainActor static func ears(_ file: String, open: String, stop: String, press: Bool, slow: Bool, second: String?) async {
    var heard = 0, v: Voice!
    v = Voice { h in
      switch h {
      case .final(let t, let o): print("said", t); if !o.isEmpty { print("also", o) }
      case .failed(let t): print("failed", t)
      case .hearing(let on): if on { heard += 1; if press, heard == 1 { Task { @MainActor in v.forget() } } }
      default: break
      }
    }
    if slow { v.delay = 6 }
    if let s = second { v.second = { _ in .init(text: s.hasPrefix("!") ? String(s.dropFirst()) : s, foreign: s.hasPrefix("!")) } }
    v.unfinished = { $0.range(of: open, options: [.regularExpression, .caseInsensitive]) != nil }
    v.urgent = { $0.range(of: stop, options: [.regularExpression, .caseInsensitive]) != nil }
    await v.start(file: URL(fileURLWithPath: file))
    // On a busy Mac the reading takes longer than the silence at the end of the recording.
    for _ in 0..<300 where v.talking || !v.unsent.isEmpty { try? await Task.sleep(for: .milliseconds(100)) }
    print("hearing", heard, v.unsent.isEmpty)
    v.stop()
  }
}
