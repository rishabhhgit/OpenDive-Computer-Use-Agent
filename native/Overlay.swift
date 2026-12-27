import AppKit
import SwiftUI

/// The logo with its bar, the card that opens at it, and the layer that is drawn on. The logo stays where you put it, whatever opens.
@MainActor final class Overlay {
  let board = Board(), meter = Meter(), drawings = Drawings(), life = Life(), swimmer = Swimmer(), spirit = Spirit(), hand = Hand()
  let panel = Panel("OpenDive"), sheet = Panel("OpenDive answer"), layer: NSPanel
  let solid = Solid(), page = Solid()
  let orb: Host<OrbView>, stand: Host<CardStand>
  private var closers: [Panel] = [], fade: Task<Void, Never>?
  /// Where the mouse pointer is, and whether its button is down. The tests have a mouse of their own.
  var mouse: () -> NSPoint = { NSEvent.mouseLocation }, held: () -> Bool = { NSEvent.pressedMouseButtons & 1 != 0 }
  /// The middle of the logo's upper edge. macOS counts from the lower left corner of the first screen.
  private(set) var at = CGPoint.zero
  private var from = CGPoint.zero, screen = NSScreen.screens.first

  init() {
    layer = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    orb = Host(rootView: OrbView(b: board, m: meter, life: life, spirit: spirit, solid: solid)); stand = Host(rootView: CardStand(b: board, solid: page))
    for (w, v) in [(panel, orb), (sheet, stand)] as [(Panel, NSView)] {
      // The view keeps its size. What would stick out of the screen is moved inside the window instead.
      let box = NSView(); box.addSubview(v); w.contentView = box; w.root = v
      w.move = { [weak self] in self?.moved($0) }
      w.grip.pointer = { [weak self] in self?.mouse() ?? .zero }
    }
    orb.sizingOptions = []; stand.sizingOptions = []
    layer.isOpaque = false; layer.backgroundColor = .clear; layer.hidesOnDeactivate = false; layer.isReleasedWhenClosed = false; layer.canHide = false; layer.collectionBehavior = panel.collectionBehavior
    layer.level = .init(NSWindow.Level.statusBar.rawValue + 1); layer.ignoresMouseEvents = true; layer.hasShadow = false
    layer.contentView = NSHostingView(rootView: DrawingsView(d: drawings, life: life, swimmer: swimmer, hand: hand))
    dress()
    for s in [solid, page] { s.changed = { [weak self] in DispatchQueue.main.async { MainActor.assumeIsolated { self?.track() } } } }
    life.pointer = { [weak self] in self?.pointer }
    NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: panel, queue: .main) { [weak self] _ in Task { @MainActor in if let me = self { let on = me.panel.occlusionState.contains(.visible); if me.board.seen != on { me.board.seen = on } } } }
    NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in Task { @MainActor in self?.recall(); self?.layout() } }
    recall()
  }

  // MARK: Where it is

  /// How high the first screen is. The agent counts from its upper left corner.
  private var height: CGFloat { NSScreen.screens.first?.frame.height ?? 0 }
  /// Where you have put it: on which screen, and how far to the right and down, from 0 to 1.
  private func recall() {
    let d = prefs.array(forKey: "spot") as? [Double] ?? [], there = d.count == 3 ? NSScreen.screens.first { $0.number == d[0] } : nil
    screen = there ?? NSScreen.screens.first
    guard let v = screen?.visibleFrame else { return }
    at = inside(there == nil ? CGPoint(x: v.midX, y: v.maxY - 8) : CGPoint(x: v.minX + d[1] * v.width, y: v.maxY - d[2] * v.height))
    if board.moved != (there != nil) { board.moved = there != nil }
  }
  /// Back to its usual place at the top.
  func home() { prefs.removeObject(forKey: "spot"); recall(); layout(); spirit.rise() }
  /// The logo and its bar never leave the screen.
  private func inside(_ p: CGPoint) -> CGPoint {
    guard let v = screen?.visibleFrame else { return p }
    return CGPoint(x: max(v.minX + 40, min(p.x, v.maxX - 40)).rounded(), y: max(v.minY + OrbView.high + 6, min(p.y, v.maxY - 2)).rounded())
  }
  private func moved(_ s: Grip.Step) {
    switch s {
    case .begin: from = at
    case .move(let way):
      let m = mouse(), was = at.x
      if let s = NSScreen.screens.first(where: { NSMouseInRect(m, $0.frame, false) }) { screen = s }
      at = inside(CGPoint(x: from.x + way.width, y: from.y + way.height))
      spirit.push(at.x - was); arrange()
    case .end:
      guard let s = screen else { return }
      let v = s.visibleFrame
      prefs.set([s.number, (at.x - v.minX) / v.width, (v.maxY - at.y) / v.height], forKey: "spot")
      board.moved = true
    }
  }
  private func arrange() {
    guard let s = screen else { return }
    let v = s.visibleFrame, low = at.y - OrbView.high, down = low - Size.gap - v.minY - 8, up = v.maxY - at.y - Size.gap - 8
    func set<T: Equatable>(_ k: ReferenceWritableKeyPath<Board, T>, _ x: T) { if board[keyPath: k] != x { board[keyPath: k] = x } }
    // It does not turn back and forth when it is moved around the middle.
    let above = down < (board.above ? 380 : 320) && up > down
    set(\.above, above); set(\.room, max(160, min(CardStand.most, above ? up : down) / 20).rounded(.down) * 20)
    set(\.toLeft, at.x - v.minX); set(\.toRight, v.maxX - at.x)
    fit(panel, orb, NSRect(x: at.x - OrbView.size.width / 2, y: at.y + OrbView.top - OrbView.size.height, width: OrbView.size.width, height: OrbView.size.height), s.frame)
    let x = max(v.minX + Size.card / 2 + 8, min(at.x, v.maxX - Size.card / 2 - 8)), z = CardStand.size
    fit(sheet, stand, NSRect(x: x - z.width / 2, y: above ? at.y + Size.gap - CardStand.margin : low - Size.gap + CardStand.margin - z.height, width: z.width, height: z.height), s.frame)
  }
  /// macOS shows a window on one screen only. So the window stays inside this one, and what is in it moves on.
  private func fit(_ w: NSWindow, _ v: NSView, _ r: NSRect, _ s: NSRect) {
    let f = NSRect(x: max(s.minX, min(r.minX, s.maxX - r.width)), y: max(s.minY, min(r.minY, s.maxY - r.height)), width: r.width, height: r.height)
    let own = NSRect(x: r.minX - f.minX, y: r.minY - f.minY, width: r.width, height: r.height)
    if v.frame != own { v.frame = own }
    if w.frame.size != f.size { w.setFrame(f, display: true) } else if w.frame.origin != f.origin { w.setFrameOrigin(f.origin) }
  }
  /// Called after every change of the board.
  func layout() {
    if let s = NSScreen.screens.first, layer.frame != s.frame { layer.setFrame(s.frame, display: true) }
    arrange()
    // The card's window is there before the card, so that you see it open, and stays until it is gone.
    let want = shown && board.card != nil
    if want {
      folding?.cancel(); folding = nil
      if !sheet.isVisible { sheet.orderFrontRegardless(); stand.layoutSubtreeIfNeeded() }
    } else if sheet.isVisible, folding == nil { folding = Task { [weak self] in try? await Task.sleep(for: .milliseconds(320)); if !Task.isCancelled { self?.sheet.orderOut(nil); self?.folding = nil } } }
    if board.open != want { board.open = want }
  }
  private var folding: Task<Void, Never>?

  // MARK: Shown and hidden

  private(set) var shown = false
  private var away: Task<Void, Never>?
  func show() {
    away?.cancel(); away = nil
    arrange(); panel.orderFrontRegardless()
    if shown { return }
    shown = true
    orb.layoutSubtreeIfNeeded(); board.up = true; layout(); track()
    spirit.rise(); life.play(.hello)
  }
  func hide() {
    if !shown { return }
    // From now on it is only something to look at: the keyboard goes back at once, and clicks go through.
    shown = false; giveKeys(); board.writing = false; board.up = false; layout(); track()
    away = Task { [weak self] in try? await Task.sleep(for: .milliseconds(200)); if !Task.isCancelled { self?.panel.orderOut(nil) } }
  }
  /// Lets the app in front have the keyboard again.
  func giveKeys() { if panel.isKeyWindow { panel.orderOut(nil); panel.orderFrontRegardless() } }
  func focusText() {
    show(); if !board.writing { board.writing = true }
    panel.takeKeys(); DispatchQueue.main.async { NotificationCenter.default.post(name: .init("focus"), object: nil) }
  }

  // MARK: The pointer

  /// The windows that let a click of the agent through right now.
  private var aside: [NSWindow] = [], guardian: Timer?
  /// Where the pointer was the last time, and when.
  private var way0: (NSPoint, Double)?, again: Task<Void, Never>?
  /// Since when the pointer is somewhere else.
  private var left: Double?
  /// Where the pointer is, counted from the upper left corner of the logo's view.
  private var pointer: CGPoint { spot(mouse(), orb) }
  private func spot(_ p: NSPoint, _ v: NSView) -> CGPoint { v.window.map { v.convert($0.convertPoint(fromScreen: p), from: nil) } ?? .zero }
  /// Clicks count only where something is drawn. Everywhere else they go to the app behind. Called whenever the pointer or a part has moved.
  /// `ahead`: the pointer is moving, so it also counts where it will be in a moment. On a busy Mac a quick click would otherwise go to the app behind.
  func track(ahead: Bool = false) {
    // Whatever was pressed keeps the mouse until it is let go.
    if held(), !panel.ignoresMouseEvents || !sheet.ignoresMouseEvents { return }
    let p = mouse(), there = pointer
    let onOrb = shown && solid.holds(there, all: board.over), onCard = shown && page.holds(spot(p, stand), all: true)
    let now = uptime(), was = way0; way0 = (p, now)
    var soon = (false, false)
    if ahead, shown, let was, now - was.1 < 0.2, p != was.0, [panel, sheet].contains(where: { $0.isVisible && $0.frame.insetBy(dx: -90, dy: -90).contains(p) }) {
      // So far it comes in 70 milliseconds, but never further than 90 points.
      let k = 0.07 / max(now - was.1, 0.008), d = CGVector(dx: (p.x - was.0.x) * k, dy: (p.y - was.0.y) * k), less = min(1, 90 / max(1, hypot(d.dx, d.dy)))
      for i in 1...6 { let q = NSPoint(x: p.x + d.dx * less * Double(i) / 6, y: p.y + d.dy * less * Double(i) / 6); if solid.holds(spot(q, orb), all: board.over) { soon.0 = true }; if page.holds(spot(q, stand), all: true) { soon.1 = true } }
      // If it stops before that, the click is not for OpenDive.
      if soon.0 && !onOrb || soon.1 && !onCard { again?.cancel(); again = Task { [weak self] in try? await Task.sleep(for: .milliseconds(90)); if !Task.isCancelled { self?.track() } } }
    }
    for (w, on) in [(panel, onOrb || soon.0), (sheet, onCard || soon.1)] { let through = !on || aside.contains(w); if w.ignoresMouseEvents != through { w.ignoresMouseEvents = through } }
    // The button for the settings comes at once and goes a moment after the pointer, so that it does not vanish while you are on your way to it.
    if onOrb || onCard || shown && board.over && solid.near(there) { left = nil; if !board.over { board.over = true } }
    else if board.over { let since = left ?? uptime(); left = since; if !shown || uptime() - since > 0.4 { left = nil; board.over = false } }
    let way = CGVector(dx: there.x - OrbView.size.width / 2, dy: there.y - OrbView.top - OrbView.logo / 2)
    spirit.look(shown && hypot(way.dx, way.dy) < 260 ? way : nil)
    // While it takes clicks it looks again by itself, so that it can never keep one that is not for it.
    if onOrb || onCard || board.over { if guardian == nil { guardian = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.track() } } } } else { guardian?.invalidate(); guardian = nil }
  }
  /// Gives the keyboard back to the app in front while the agent acts, and lets its clicks through these windows. `nil` ends it.
  func stepAside(_ at: [CGPoint]?) {
    let h = height
    func under(_ w: NSWindow) -> Bool { at?.contains { w.frame.insetBy(dx: -4, dy: -4).contains(CGPoint(x: $0.x, y: h - $0.y)) } ?? false }
    aside = [panel, sheet].filter(under); for w in aside { w.ignoresMouseEvents = true }
    for w in closers { w.ignoresMouseEvents = under(w) }
    if at != nil { giveKeys() }
    track()
  }
  func point(_ p: CGPoint) {
    drawings.spot = p; drawings.press += 1; tidy()
    fade?.cancel(); fade = Task { try? await Task.sleep(for: .seconds(1.1)); if !Task.isCancelled { self.drawings.spot = nil; self.tidy() } }
  }
  /// The agent's cursor is here now. Without a place it stays where it was, or begins at the pointer.
  func hand(at p: CGPoint?, writes: Bool = false) {
    let m = mouse(), to = p ?? hand.at ?? CGPoint(x: m.x, y: height - m.y), new = hand.at == nil
    if hand.at != to { hand.at = to }; if hand.writes != writes { hand.writes = writes }
    if new { tidy() }
  }
  func glow(_ on: Bool) { if drawings.glow != on { drawings.glow = on; tidy() } }

  // MARK: The pet on the open screen

  private var way: Task<Void, Never>?, next = CGPoint.zero
  private var still: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }
  /// Something in the logo's view, counted from the upper left corner of the screen.
  private func outside(_ p: CGPoint) -> CGPoint { let q = panel.convertPoint(toScreen: orb.convert(p, to: nil)); return CGPoint(x: q.x, y: height - q.y) }
  /// Where the pet stands. While the logo is hidden: just above the screen.
  private var nest: CGPoint { shown ? outside(life.home) : CGPoint(x: at.x, y: -70) }
  /// The agent is about to do something there. The pet swims along, next to the pointer. The first time it dives into the bar and comes out below.
  func swim(to p: CGPoint) {
    guard shown || board.away, board.me.swims, board.me.species != nil, !still, let s = NSScreen.screens.first?.frame.size else { return }
    next = CGPoint(x: p.x + 96 > s.width ? p.x - 46 : p.x + 46, y: p.y + 90 > s.height ? p.y - 40 : p.y + 40)
    if board.away { way?.cancel(); way = nil; swimmer.goal = next; return }
    if way != nil { return }
    life.play(.dive)
    way = Task { [weak self] in
      try? await Task.sleep(for: .milliseconds(330))
      guard let me = self, !Task.isCancelled else { return }
      me.way = nil
      if !me.board.working { return }
      me.swimmer.start(me.nest); me.swimmer.goal = me.next
      me.drawings.diving = true; me.board.away = true; me.tidy()
    }
  }
  /// The pet comes home, because the work is done or needs you.
  private func surface() {
    if way != nil { return }
    swimmer.goal = nest
    way = Task { [weak self] in
      let from = uptime()
      while let me = self, !Task.isCancelled, !me.swimmer.there, uptime() - from < 1.6 { me.swimmer.goal = me.nest; try? await Task.sleep(for: .milliseconds(30)) }
      guard let me = self, !Task.isCancelled else { return }
      me.way = nil; me.drawings.diving = false; me.board.away = false; me.tidy()
      me.life.play(.hello)
    }
  }
  /// White or dark, also for what macOS itself draws in it, such as the text field.
  private func dress() {
    let look: NSAppearance.Name = board.me.scheme == .dark ? .darkAqua : .aqua
    for w in [panel, sheet] where w.appearance?.name != look { w.appearance = NSAppearance(named: look) }
  }
  /// Called after every change of the board.
  func follow() {
    if drawings.me != board.me { drawings.me = board.me; dress() }
    if !board.working || board.ask != nil, hand.at != nil { withAnimation(.easeOut(duration: 0.2)) { hand.at = nil }; hand.writes = false; tidy() }
    if board.away, !board.working || board.ask != nil || board.review != nil || !board.me.swims || board.me.species == nil { surface() }
  }
  /// Bubbles for a job that is done.
  func celebrate() {
    if still || !shown { return }
    Task { [weak self] in
      // The bar first takes the size of its new text.
      try? await Task.sleep(for: .milliseconds(180))
      guard let me = self, me.shown, let bar = me.solid.parts[.bar] else { return }
      let low = me.outside(CGPoint(x: bar.midX, y: bar.maxY)), place = Party.Place(x: low.x, y: low.y, wide: bar.width)
      me.drawings.party = place; me.tidy()
      try? await Task.sleep(for: .seconds(2.3))
      if me.drawings.party?.id == place.id { me.drawings.party = nil; me.tidy() }
    }
  }
  func draw(_ new: [Shape], clear: Bool) {
    if clear { drawings.shapes = [] }
    drawings.shapes += new
    for c in closers { c.orderOut(nil) }
    closers = drawings.shapes.map(closer)
    board.drawn = !drawings.shapes.isEmpty; tidy()
  }
  /// The small X at a drawing's corner that removes it.
  private func closer(_ s: Shape) -> Panel {
    let w = Panel("OpenDive drawing"); w.ignoresMouseEvents = false
    w.contentView = Host(rootView: Button { [weak self] in guard let me = self else { return }; me.drawings.shapes.removeAll { $0.id == s.id }; me.draw([], clear: false) } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 19)).foregroundStyle(.white, Color(white: 0.08)).frame(width: 28, height: 28).contentShape(Rectangle()) }.buttonStyle(.plain).help("Remove this drawing").accessibilityLabel("Remove this drawing"))
    let h = height
    w.setFrame(NSRect(x: max(0, min(s.a.x, s.b.x) - 16), y: h - min(s.a.y, s.b.y) - 12, width: 28, height: 28), display: true); w.orderFrontRegardless()
    return w
  }
  private var leaving: Task<Void, Never>?
  /// The layer is there only while something is on it.
  private func tidy() {
    leaving?.cancel(); leaving = nil
    if !drawings.shapes.isEmpty || drawings.spot != nil || drawings.glow || drawings.diving || drawings.party != nil || hand.at != nil { layer.orderFrontRegardless(); return }
    leaving = Task { try? await Task.sleep(for: .seconds(0.6)); if !Task.isCancelled { self.layer.orderOut(nil) } }
  }
}
extension NSScreen {
  /// Tells the screens apart, also after one was unplugged and connected again.
  var number: Double { (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.doubleValue ?? 0 }
}
