import AppKit
import Combine
import SwiftUI

// The window: where it is, how it closes, and what it does when the agent needs the screen. What is in it is in Desk.swift.

final class DeskWindow: NSWindow {
  let grip = Grip()
  /// macOS moves it, with everything that belongs to that. The tests only look whether it would.
  lazy var drag: (NSEvent) -> Void = { [unowned self] in performDrag(with: $0) }
  override func sendEvent(_ e: NSEvent) {
    // The agent must never press its own buttons or type itself new instructions.
    if let c = e.cgEvent, c.getIntegerValueField(.eventSourceUserData) == OURS { return }
    var free = true
    if e.type == .leftMouseDown, let v = contentView {
      // At its edges macOS changes the size, and at its top it moves the window itself.
      let p = e.locationInWindow, f = NSRect(origin: .zero, size: frame.size)
      free = f.insetBy(dx: 7, dy: 7).contains(p) && Grip.place(e, in: v) == .free
    }
    if !grip.takes(e, over: free, in: self, pass: { super.sendEvent($0) }, go: { if case .begin(let down) = $0 { drag(down) } }) { super.sendEvent(e) }
  }
}

@MainActor final class Desk {
  let window: DeskWindow
  /// Its own, so that the pet and the logo here and those on the screen do not move each other.
  let life = Life(), spirit = Spirit()
  /// You have closed it yourself.
  var closed: () -> Void = {}
  private let board: Board, view: Host<DeskView>
  /// The app you were in before you came here. The agent goes on there.
  private var before: NSRunningApplication?
  private var bag: Set<AnyCancellable> = []

  init(_ b: Board, _ m: Meter) {
    board = b; view = Host(rootView: DeskView(b: b, m: m, life: life, spirit: spirit))
    window = DeskWindow(contentRect: NSRect(x: 0, y: 0, width: 680, height: 620), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: true)
    window.title = "OpenDive"; window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden
    window.isReleasedWhenClosed = false; window.minSize = NSSize(width: 580, height: 400)
    window.isOpaque = false; window.backgroundColor = .clear
    // The agent works on the screen behind this window, and full screen there is none.
    window.collectionBehavior = [.fullScreenNone]
    // An empty toolbar makes the title bar as high as the row of tabs, so that the buttons of macOS stand in line with them.
    let bar = NSToolbar(identifier: "tabs"); bar.showsBaselineSeparator = false; bar.allowsDisplayModeCustomization = false; window.toolbar = bar; window.toolbarStyle = .unified; window.titlebarSeparatorStyle = .none
    // The pages know nothing of the title bar. Otherwise they would reach up behind the tabs and take their clicks.
    view.safeAreaRegions = []
    view.sizingOptions = []; window.contentView = view
    place()
    #if !TESTS
    window.setFrameAutosaveName("window")
    #endif
    life.pointer = { [weak self] in self?.pointer }
    b.$me.sink { [weak self] me in self?.dress(me) }.store(in: &bag)
    let note = NotificationCenter.default
    // Without its window this app has nothing to show in front, and the agent works in the app that is in front.
    note.addObserver(forName: NSWindow.willCloseNotification, object: window, queue: .main) { [weak self] _ in Task { @MainActor in self?.board.deskSeen = false; self?.back(); self?.closed() } }
    note.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: window, queue: .main) { [weak self] _ in Task { @MainActor in if let s = self { let on = s.window.occlusionState.contains(.visible); if s.board.deskSeen != on { s.board.deskSeen = on } } } }
    for (n, on) in [(NSWindow.didBecomeKeyNotification, true), (NSWindow.didResignKeyNotification, false)] { note.addObserver(forName: n, object: window, queue: .main) { [weak self] _ in Task { @MainActor in self?.board.deskKey = on } } }
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] n in
      let app = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
      Task { @MainActor in if let app, app.processIdentifier != getpid() { self?.before = app } }
    }
    before = NSWorkspace.shared.frontmostApplication.flatMap { $0.processIdentifier == getpid() ? nil : $0 }
  }
  /// In the middle, and low enough that the logo at the top of the screen does not cover it.
  private func place() {
    guard let v = NSScreen.main?.visibleFrame else { return }
    let top = v.maxY - 8 - OrbView.high - 16, high = min(620, top - v.minY - 12)
    window.setFrame(NSRect(x: (v.midX - 340).rounded(), y: (top - high).rounded(), width: 680, height: high), display: false)
  }
  /// Counted from the upper left corner of the view.
  private var pointer: CGPoint { view.convert(window.mouseLocationOutsideOfEventStream, from: nil) }
  /// In the way of the agent: on the screen and not in the Dock.
  var visible: Bool { window.isVisible && !window.isMiniaturized }
  /// You are using it right now.
  var inUse: Bool { visible && window.isKeyWindow && NSApp.isActive }
  func show(_ tab: Board.Desk? = nil) {
    if let tab, board.desk != tab { board.desk = tab }
    if window.isMiniaturized { window.deminiaturize(nil) }
    let new = !window.isVisible
    window.makeKeyAndOrderFront(nil); window.orderFrontRegardless(); NSApp.activate()
    if new { spirit.rise(); life.play(.hello) }
  }
  func close() { if window.isVisible { window.close() } }
  /// White or dark, also for what macOS itself draws: the title bar, the scroll bars and the text fields.
  private func dress(_ me: Personal) {
    let look: NSAppearance.Name = me.scheme == .dark ? .darkAqua : .aqua
    if window.appearance?.name != look { window.appearance = NSAppearance(named: look) }
  }
  /// Makes room for the agent.
  func away() {
    guard window.isVisible else { return }
    window.orderOut(nil); back()
  }
  /// Gives the keyboard back to the app you were in.
  private func back() {
    guard NSApp.isActive else { return }
    if let a = before, !a.isTerminated { a.activate() } else { NSApp.deactivate() }
  }
}
