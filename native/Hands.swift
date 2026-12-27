import AppKit
import os

// MARK: - Mouse and keyboard

enum Speed: String { case deliberate, balanced, fast
  var glide: Double { self == .deliberate ? 0.45 : self == .balanced ? 0.1 : 0.04 }
  var chunk: Int { self == .deliberate ? 1 : self == .balanced ? 12 : 20 }
  var gap: Double { self == .deliberate ? 0.03 : 0.012 } }

private let KEYS: [String: CGKeyCode] = ["return": 36, "enter": 36, "tab": 48, "space": 49, "delete": 51, "backspace": 51, "escape": 53, "esc": 53, "left": 123, "right": 124, "down": 125, "up": 126, "home": 115, "end": 119, "pageup": 116, "pagedown": 121, "forwarddelete": 117,
  "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101, "f10": 109, "f11": 103, "f12": 111,
  "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34, "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46, ".": 47, "`": 50]
private let FLAGS: [String: CGEventFlags] = ["cmd": .maskCommand, "command": .maskCommand, "shift": .maskShift, "alt": .maskAlternate, "option": .maskAlternate, "ctrl": .maskControl, "control": .maskControl]

private let BUSY = "The user is using the mouse or keyboard, so this step was not finished."

/// Acts in one app at a time. Everything is checked again right before it happens, because the screen can change meanwhile.
final class Hands: @unchecked Sendable {
  private struct State { var stopped = false, halted = 0.0, moved = 0.0, touched = 0.0, panel = false }
  private let state = OSAllocatedUnfairLock(initialState: State())
  var stopped: Bool { get { state.withLock { $0.stopped } } set { let now = uptime(); state.withLock { $0.stopped = newValue; if newValue { $0.halted = now } } } }
  /// While you type to the agent, keys go to the panel and not to the app in front.
  var panelHasKeys: Bool { get { state.withLock { $0.panel } } set { state.withLock { $0.panel = newValue } } }
  /// Notes that you used the mouse, or clicked or pressed a key, which can send the rest of a text somewhere else.
  func user(touched: Bool) { let now = uptime(); state.withLock { $0.moved = now; if touched { $0.touched = now } } }
  var speed = Speed.balanced
  /// Replaced in tests, so that nothing real is clicked or typed.
  var send: (CGEvent) -> Void = { $0.post(tap: .cghidEventTap) }
  var find: (CGPoint?) -> Target = { target(at: $0) }
  /// Every place the pointer is moved to, for the agent's own cursor that you see.
  var moved: @Sendable (CGPoint) -> Void = { _ in }

  /// Ends the step when it was stopped, or when you took over after it began.
  private func going(_ since: Double) throws {
    let s = state.withLock { $0 }
    if s.stopped || s.halted > since { throw Failure("STOPPED") }
    if s.touched > since || s.moved > since { throw Failure(BUSY) }
  }
  private func check(_ bundle: String, _ p: CGPoint?, _ since: Double) throws {
    let s = state.withLock { $0 }
    if s.stopped || s.halted > since { throw Failure("STOPPED") }
    if s.touched > since || (p != nil ? s.moved > since : s.panel) { throw Failure(BUSY) }
    let now = find(p)
    if now.bundle != bundle { throw Failure("\(now.app) is now in the way, so nothing was done. Look again.") }
  }
  /// Moving the mouse does not change where text goes, so typing only waits for it.
  private func letMove(_ since: Double) async throws {
    let from = uptime()
    while true {
      let s = state.withLock { $0 }
      if s.stopped || s.touched > since || s.moved <= since || uptime() - s.moved > 0.9 { return }
      if uptime() - from > 10 { throw Failure(BUSY) }
      await rest(0.05)
    }
  }
  private func post(_ e: CGEvent?) { guard let e else { return }; e.setIntegerValueField(.eventSourceUserData, value: OURS); send(e) }
  private var flags: CGEventFlags = []
  private func mouse(_ t: CGEventType, _ p: CGPoint, _ b: CGMouseButton = .left, _ n: Int64 = 1) { let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: b); e?.setIntegerValueField(.mouseEventClickState, value: n); if !flags.isEmpty { e?.flags = flags }; post(e); moved(p) }
  private func rest(_ s: Double) async { try? await Task.sleep(for: .seconds(s)) }
  private func glide(_ to: CGPoint, _ since: Double, _ t: CGEventType? = .mouseMoved, from: CGPoint? = nil, _ over: Double? = nil) async throws {
    let from = from ?? CGEvent(source: nil)?.location ?? to, n = max(2, Int((over ?? speed.glide) * 90))
    for i in 1...n {
      try going(since)
      let k = Double(i) / Double(n), e = k * k * (3 - 2 * k)
      mouse(t ?? .mouseMoved, CGPoint(x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e)); await rest(1.0 / 90)
    }
  }
  func hover(_ p: CGPoint, _ bundle: String) async throws { let from = uptime(); try check(bundle, p, from); try await glide(p, from); mouse(.mouseMoved, p) }
  /// `hold`: keys such as "cmd" or "shift+cmd" that are down meanwhile.
  func click(_ p: CGPoint, _ bundle: String, right: Bool, count: Int, hold: String = "") async throws {
    let from = uptime()
    try check(bundle, p, from); try await glide(p, from); try check(bundle, p, from)
    flags = hold.split(separator: "+").reduce(into: CGEventFlags()) { if let f = FLAGS[String($1)] { $0.insert(f) } }
    defer { flags = [] }
    for i in 1...max(1, min(3, count)) {
      if i > 1 { try going(from) }
      mouse(right ? .rightMouseDown : .leftMouseDown, p, right ? .right : .left, Int64(i)); await rest(0.012)
      mouse(right ? .rightMouseUp : .leftMouseUp, p, right ? .right : .left, Int64(i)); await rest(0.02)
    }
  }
  func drag(_ a: CGPoint, _ b: CGPoint, _ bundle: String) async throws {
    let from = uptime()
    try check(bundle, a, from); try await glide(a, from); try check(bundle, a, from)
    mouse(.leftMouseDown, a); await rest(0.06)
    do { try await glide(b, from, .leftMouseDragged, from: a, max(0.25, speed.glide)); await rest(0.05); try going(from) } catch {
      // Letting go at the destination would finish what you just stopped, so it goes back to where it was.
      mouse(.leftMouseDragged, a); await rest(0.03); mouse(.leftMouseUp, a)
      throw error
    }
    mouse(.leftMouseUp, b)
  }
  /// One stroke by hand: a smooth curve through all points, without lifting the pen.
  func stroke(_ path: [CGPoint], _ bundle: String) async throws {
    guard let a = path.first, path.count > 1 else { throw Failure("A stroke needs at least two points.") }
    let from = uptime(), curve = smooth(path), length = zip(curve, curve.dropFirst()).reduce(0.0) { $0 + hypot($1.1.x - $1.0.x, $1.1.y - $1.0.y) }
    // Apps take about one point per frame, so a stroke that is too quick would get corners.
    let steps = max(8, Int(min(4, max(0.12, length / (speed == .deliberate ? 700 : speed == .balanced ? 1600 : 2600))) * 90))
    try check(bundle, a, from); try await glide(a, from, nil, 0.05); try check(bundle, a, from)
    mouse(.leftMouseDown, a); await rest(0.02)
    var at = a
    // The pen is lifted wherever it is when you stop it. Going back would only draw another line.
    defer { mouse(.leftMouseUp, at) }
    var done = 0.0, next = 1.0
    for (p, q) in zip(curve, curve.dropFirst()) {
      done += hypot(q.x - p.x, q.y - p.y)
      while next <= Double(steps), done >= length * next / Double(steps) { try going(from); at = q; mouse(.leftMouseDragged, q); await rest(1.0 / 90); next += 1 }
    }
    at = curve.last!; mouse(.leftMouseDragged, at); await rest(0.02)
  }
  func scroll(_ p: CGPoint, _ bundle: String, dx: Int, dy: Int) async throws {
    let from = uptime()
    try check(bundle, p, from); try await glide(p, from); try check(bundle, p, from)
    var x = dx, y = dy
    while x != 0 || y != 0 {
      try going(from)
      let sx = max(-6, min(6, x)), sy = max(-6, min(6, y)); x -= sx; y -= sy
      post(CGEvent(scrollWheelEvent2Source: nil, units: .line, wheelCount: 2, wheel1: Int32(sy), wheel2: Int32(sx), wheel3: 0)); await rest(0.015)
    }
  }
  func type(_ text: String, _ bundle: String) async throws {
    // Long texts go in bigger pieces, so nobody waits minutes for them.
    let from = uptime(), total = text.count, chunk = max(speed.chunk, Int((Double(total) * (speed.gap + 0.003) / 12).rounded(.up)))
    var left = Substring(text)
    while let first = left.first {
      do {
        try await letMove(from); try check(bundle, nil, from)
        if uptime() - from > 30 { throw Failure("Typing took too long.") }
      } catch let e as Failure {
        let n = total - left.count
        throw e.text == "STOPPED" || n == 0 ? e : Failure("\(e.text) The first \(n) of \(total) characters are already typed.")
      }
      if first == "\n" || first == "\r\n" || first == "\t" { left.removeFirst(); await press(first == "\t" ? 48 : 36, []); continue }
      let part = left.prefix(chunk).prefix { $0 != "\n" && $0 != "\t" && $0 != "\r\n" }
      left = left.dropFirst(part.count)
      // One key event carries about 20 characters at most.
      var u = Array(String(part).utf16)[...]
      while !u.isEmpty {
        var n = min(20, u.count)
        if n < u.count, UTF16.isLeadSurrogate(u[u.startIndex + n - 1]) { n -= 1 }
        let now = Array(u.prefix(n)); u = u.dropFirst(n)
        for down in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down); e?.keyboardSetUnicodeString(stringLength: now.count, unicodeString: now); e?.flags = []; post(e) }
        if !u.isEmpty { await rest(0.004) }
      }
      await rest(speed.gap)
    }
  }
  private func press(_ c: CGKeyCode, _ f: CGEventFlags) async { for down in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: c, keyDown: down); e?.flags = f; post(e); await rest(0.012) } }
  /// `hold`: seconds to keep it down, for games.
  func key(_ name: String, _ bundle: String, hold: Double = 0) async throws {
    let from = uptime()
    try check(bundle, nil, from)
    var flags: CGEventFlags = [], code: CGKeyCode?
    for part in name.lowercased().split(separator: "+").map(String.init) { if let f = FLAGS[part] { flags.insert(f) } else if let c = KEYS[part], code == nil { code = c } else { throw Failure("Unknown key: \(part)") } }
    guard let c = code else { throw Failure("No key was given.") }
    if hold <= 0 { return await press(c, flags) }
    func send(_ down: Bool, _ again: Bool = false) { let e = CGEvent(keyboardEventSource: nil, virtualKey: c, keyDown: down); e?.flags = flags; if again { e?.setIntegerValueField(.keyboardEventAutorepeat, value: 1) }; post(e) }
    send(true); defer { send(false) }
    while uptime() - from < min(5, hold) { await rest(0.05); try check(bundle, nil, from); send(true, true) }
  }
}

/// A curve through all points (Catmull-Rom), as many short lines. Corners given by two equal points in a row stay corners.
func smooth(_ p: [CGPoint]) -> [CGPoint] {
  if p.count < 3 { return p }
  var out = [p[0]]
  for i in 0..<(p.count - 1) {
    let a = p[max(0, i - 1)], b = p[i], c = p[i + 1], d = p[min(p.count - 1, i + 2)], n = max(1, Int(hypot(c.x - b.x, c.y - b.y) / 4))
    for k in 1...n {
      let t = Double(k) / Double(n), t2 = t * t, t3 = t2 * t
      func at(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> Double { 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3) }
      out.append(CGPoint(x: at(a.x, b.x, c.x, d.x), y: at(a.y, b.y, c.y, d.y)))
    }
  }
  return out
}
