import AppKit
import SwiftUI

// What the windows have in common: they can be taken anywhere and moved, and they never do what the agent's own mouse presses.

/// Buttons work with the first click, even while another app has the keyboard.
final class Host<V: View>: NSHostingView<V> { override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true } }

/// Lets you take a window anywhere and move it, even by its buttons. Only where you write, and at a scroll bar, the mouse does what it always does.
@MainActor final class Grip {
  enum Step { case begin(NSEvent), move(CGSize), end }
  /// Where the pointer is on the screen. The tests have one of their own.
  var pointer: () -> NSPoint = { NSEvent.mouseLocation }
  private var down: NSEvent?, from = NSPoint.zero, moving = false

  /// Returns true if the event was used up here. `pass` hands an event to what is in the window.
  func takes(_ e: NSEvent, over free: Bool, in w: NSWindow, pass: (NSEvent) -> Void, go: (Step) -> Void) -> Bool {
    switch e.type {
    case .leftMouseDown: moving = false; from = pointer(); down = free ? e : nil
    case .leftMouseDragged:
      guard let d = down else { return false }
      let p = pointer(), way = CGSize(width: p.x - from.x, height: p.y - from.y)
      if !moving {
        if hypot(way.width, way.height) < 4 { return false }
        moving = true
        // What was pressed is let go far away from it, so that it does nothing.
        if let up = NSEvent.mouseEvent(with: .leftMouseUp, location: NSPoint(x: -9999, y: -9999), modifierFlags: [], timestamp: e.timestamp, windowNumber: w.windowNumber, context: nil, eventNumber: d.eventNumber, clickCount: 1, pressure: 0) { pass(up) }
        go(.begin(d))
      }
      go(.move(way)); return true
    case .leftMouseUp:
      down = nil
      if moving { moving = false; go(.end); return true }
    default: break
    }
    return false
  }
  enum Place { case free, text, bar }
  /// What is under the pointer: something to write in or to select, a scroll bar, or a place to take the window.
  static func place(_ e: NSEvent, in root: NSView) -> Place {
    guard var hit = root.hitTest(root.superview?.convert(e.locationInWindow, from: nil) ?? e.locationInWindow) as NSView? else { return .free }
    while hit !== root {
      if hit is NSScroller { return .bar }
      if hit is NSText || hit is NSTextField || hit.needsPanelToBecomeKey { return .text }
      guard let up = hit.superview else { break }
      hit = up
    }
    return .free
  }
}

/// Floats above every app without taking you out of the one you are in. It takes the keyboard only for its text field,
/// so pressing a button never sends what is being typed elsewhere to it.
final class Panel: NSPanel {
  /// What is shown in it.
  weak var root: NSView?
  /// It is being moved.
  var move: (Grip.Step) -> Void = { _ in }
  /// Command+D switches between talking and typing.
  var toggle: () -> Void = {}
  let grip = Grip()
  private(set) var wantsKeys = false
  /// When you last went to the text field, so the agent waits for your first letter too.
  private(set) var askedAt = 0.0
  override var canBecomeKey: Bool { wantsKeys }

  init(_ title: String) {
    super.init(contentRect: NSRect(x: 0, y: 0, width: 100, height: 100), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    self.title = title
    isOpaque = false; backgroundColor = .clear; hasShadow = false; hidesOnDeactivate = false; isReleasedWhenClosed = false; acceptsMouseMovedEvents = true; ignoresMouseEvents = true
    collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    level = .init(NSWindow.Level.statusBar.rawValue + 2)
    // Command+H hides the window. This stays, or it could listen without anything to show it.
    canHide = false
  }
  func takeKeys() { wantsKeys = true; askedAt = uptime(); makeKey() }
  func sent() { askedAt = 0 }
  override func resignKey() { super.resignKey(); wantsKeys = false }
  /// macOS would push it back below the menu bar.
  override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r }
  override func sendEvent(_ e: NSEvent) {
    // The agent must never press its own buttons or type itself new instructions.
    if let c = e.cgEvent, c.getIntegerValueField(.eventSourceUserData) == OURS { return }
    var free = true
    if e.type == .leftMouseDown, let r = root { let p = Grip.place(e, in: r); free = p == .free; if p == .text { takeKeys() } }
    if !grip.takes(e, over: free, in: self, pass: { super.sendEvent($0) }, go: move) { super.sendEvent(e) }
  }
  override func performKeyEquivalent(with e: NSEvent) -> Bool {
    if e.modifierFlags.intersection([.command, .shift, .option, .control]) == .command {
      if e.charactersIgnoringModifiers == "d" { toggle(); return true }
      // Without a menu bar these would not work in the text field.
      let edit: [String: Selector] = ["v": #selector(NSText.paste(_:)), "c": #selector(NSText.copy(_:)), "x": #selector(NSText.cut(_:)), "a": #selector(NSText.selectAll(_:)), "z": Selector(("undo:"))]
      if let k = e.charactersIgnoringModifiers, let s = edit[k] { return NSApp.sendAction(s, to: nil, from: self) }
    }
    return super.performKeyEquivalent(with: e)
  }
}
