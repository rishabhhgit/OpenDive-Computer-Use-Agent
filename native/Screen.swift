import AppKit
import ApplicationServices
import AudioToolbox
import CoreAudio
import ScreenCaptureKit
import os

/// Marks the mouse and key events the agent makes, to tell them from yours.
let OURS: Int64 = 0x4F444956
struct Failure: Error { let text: String; init(_ t: String) { text = t } }
func uptime() -> Double { ProcessInfo.processInfo.systemUptime }

// MARK: - Watching the screen

/// Knows when each part of the screen changed. A film, a moving advertisement or a running text never stands still, and waiting for it would cost up to two seconds at every step.
/// So what was in motion before a step does not count after it, with everything around it that belongs to it. A whole new page always counts.
struct Motion {
  private static let step = 8, side = 10
  private var was: [UInt32] = [], wide = 0, high = 0
  /// Of each part: when it changed last, and how often lately. An old change counts for less and less, half after 0.7 seconds. The last one stands for things too small to be found in a part.
  private var last: [Double] = [], heat: [Double] = []
  private var turned = 0.0, asleep: [Bool] = []
  /// The same when the last step began.
  private var before: (last: [Double], heat: [Double]) = ([], [])
  private func warm(_ c: Int, _ now: Double) -> Double { heat[c] * exp(last[c] - now) }
  /// Compares a picture with the one before.
  mutating func see(_ p: CVPixelBuffer, _ now: Double) {
    CVPixelBufferLockBaseAddress(p, .readOnly); defer { CVPixelBufferUnlockBaseAddress(p, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(p) else { turned = now; return }
    let row = CVPixelBufferGetBytesPerRow(p), w = CVPixelBufferGetWidth(p) / Motion.step, h = CVPixelBufferGetHeight(p) / Motion.step
    if was.count != w * h || wide != w / Motion.side + 1 {
      was = Array(repeating: 0, count: w * h); wide = w / Motion.side + 1; high = h / Motion.side + 1
      last = Array(repeating: 0, count: wide * high + 1); heat = last; asleep = Array(repeating: false, count: last.count); turned = now
    }
    var hit = [Bool](repeating: false, count: last.count), strong = 0
    was.withUnsafeMutableBufferPointer { was in hit.withUnsafeMutableBufferPointer { hit in
      for y in 0..<h {
        let line = (base + y * Motion.step * row).assumingMemoryBound(to: UInt32.self), cells = (y / Motion.side) * wide, own = y * w
        for x in 0..<w {
          let v = line[x * Motion.step], o = was[own + x]
          if o == v { continue }
          was[own + x] = v; hit[cells + x / Motion.side] = true
          // The green of a pixel says most about how bright it is.
          if abs(Int((v >> 8) & 255) - Int((o >> 8) & 255)) > 40 { strong += 1 }
        }
      }
    } }
    if !hit.contains(true) { hit[hit.count - 1] = true }
    for c in hit.indices where hit[c] { heat[c] = warm(c, now) + 1; last[c] = now }
    // Another page or window, or a cut in a film.
    if strong * 4 > w * h { turned = now }
  }
  /// Every part that is in motion now, each time with the whole box around those that touch, because a film is a box and some of it is always still for a while.
  private func restless(_ now: Double, _ least: Double) -> [Bool] {
    var out = last.indices.map { warm($0, now) >= least }, seen = [Bool](repeating: false, count: out.count)
    let hot = out
    for start in 0..<(wide * high) where hot[start] && !seen[start] {
      var todo = [start], a = wide, b = high, c = 0, d = 0
      seen[start] = true
      while let i = todo.popLast() {
        let x = i % wide, y = i / wide
        a = min(a, x); b = min(b, y); c = max(c, x); d = max(d, y)
        for ny in max(0, y - 2)...min(high - 1, y + 2) { for nx in max(0, x - 2)...min(wide - 1, x + 2) where hot[ny * wide + nx] && !seen[ny * wide + nx] { seen[ny * wide + nx] = true; todo.append(ny * wide + nx) } }
      }
      for y in max(0, b - 1)...min(high - 1, d + 1) { for x in max(0, a - 1)...min(wide - 1, c + 1) { out[y * wide + x] = true } }
    }
    return out
  }
  /// A step begins. What is in motion now has nothing to do with it.
  mutating func mark(_ now: Double) { if !last.isEmpty { asleep = restless(now, 3); before = (last, heat) } }
  /// Everything that counts has come to rest. What moved until now was the last step, and it must not look like a film to the next one.
  mutating func rest() { for c in heat.indices where !asleep[c] { heat[c] = before.heat.count == heat.count ? before.heat[c] * exp(before.last[c] - last[c]) : 0 } }
  /// Whether something was in motion when the step began.
  var busy: Bool { asleep.contains(true) }
  /// When something changed last that counts. What the step itself has set in motion gets a good second to come to rest.
  func changed(_ begun: Double, _ now: Double) -> Double {
    let more = now - begun > 1.2 ? restless(now, 9) : []
    var at = turned
    for c in last.indices where last[c] > at && !asleep[c] && !(more.isEmpty ? false : more[c]) { at = last[c] }
    return at
  }
}

/// Keeps the newest picture of the main screen while an agent works, so looking takes no time and it is known when the screen has settled.
final class Watcher: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
  private struct State { var frame: CVPixelBuffer?; var motion = Motion(); var failed: String? }
  private let state = OSAllocatedUnfairLock(uncheckedState: State())
  private let queue = DispatchQueue(label: "agent.screen", qos: .userInteractive), pen = CIContext(options: [.cacheIntermediates: false])
  private var stream: SCStream?, used = 0.0
  /// The private apps that are cut out of the running stream, and those that had a window when it was started.
  private var hidden: Set<pid_t> = [], known: Set<pid_t> = []
  /// The picture's size, and the part of the desktop it shows. They always belong to the same display.
  private(set) var size = CGSize.zero, bounds = CGRect.zero
  private var main: (CGDirectDisplayID, CGRect) = (0, .zero)
  var private_: NSRegularExpression?
  /// Called when you end the recording from the macOS menu bar, which means stop.
  var ended: () -> Void = {}
  /// False once another display became the main one, or it changed its size.
  var current: Bool { let id = CGMainDisplayID(); return stream == nil || main.0 == id && main.1 == CGDisplayBounds(id) }
  func isPrivate(_ bundle: String) -> Bool { private_?.firstMatch(in: bundle, range: NSRange(bundle.startIndex..., in: bundle)) != nil }

  private func secretPids() -> Set<pid_t> {
    Set(NSWorkspace.shared.runningApplications.filter { isPrivate($0.bundleIdentifier ?? "") }.map(\.processIdentifier))
  }
  /// The ones that have a window now. `seen`: one that is on the screen, so it could be in a picture.
  private func secretWindows(seen: Bool) -> Set<pid_t> {
    let secret = secretPids()
    if secret.isEmpty { return [] }
    let list = CGWindowListCopyWindowInfo(seen ? [.optionOnScreenOnly] : [.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
    return secret.intersection(list.compactMap { ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value })
  }
  /// Leaves out the app's own panel and every password manager.
  private func filter() async throws -> (SCContentFilter, CGRect, Set<pid_t>) {
    let c = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
    guard let d = c.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? c.displays.first else { throw Failure("No screen was found.") }
    // macOS lists only apps that have a window, so one without any cannot be left out yet.
    let secret = secretPids(), skip = c.applications.filter { secret.contains($0.processID) || $0.processID == getpid() }
    return (SCContentFilter(display: d, excludingApplications: skip, exceptingWindows: []), CGDisplayBounds(d.displayID), Set(skip.map(\.processID)))
  }
  func start() async throws {
    used = uptime()
    // A password manager has opened a window since, or another display became the main one: it starts anew, because a picture made before a change could still arrive.
    if !current || !secretWindows(seen: false).isSubset(of: hidden.union(known)) || !secretWindows(seen: true).isSubset(of: hidden) { stop() }
    if stream != nil {
      if state.withLockUnchecked({ $0.failed }) == nil { return }
      stream = nil
    }
    guard CGPreflightScreenCaptureAccess() else { throw Failure("NO_SCREEN") }
    let id = CGMainDisplayID(), windows = secretWindows(seen: false)
    main = (id, CGDisplayBounds(id))
    let (f, b, out) = try await filter(), k = min(1, 1280 / max(b.width, b.height)), c = SCStreamConfiguration()
    bounds = b
    size = CGSize(width: (b.width * k).rounded(), height: (b.height * k).rounded())
    c.width = Int(size.width); c.height = Int(size.height); c.pixelFormat = kCVPixelFormatType_32BGRA
    c.minimumFrameInterval = CMTime(value: 1, timescale: 20); c.queueDepth = 5; c.showsCursor = true; c.scalesToFit = true
    state.withLockUnchecked { $0 = State() }
    let s = SCStream(filter: f, configuration: c, delegate: self)
    try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
    try await s.startCapture()
    stream = s; hidden = out; known = windows
  }
  func stop() { let s = stream; stream = nil; state.withLockUnchecked { $0 = State() }; Task { try? await s?.stopCapture() } }
  /// Nothing watches the screen once the agent is done.
  func stopIfUnused() { if stream != nil, uptime() - used > 20 { stop() }; if used > 0, uptime() - used > 600 { used = 0; Pages.rest() } }

  func stream(_ s: SCStream, didOutputSampleBuffer b: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, let info = (CMSampleBufferGetSampleAttachmentsArray(b, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
          let raw = info[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete, let p = b.imageBuffer else { return }
    let now = uptime()
    state.withLockUnchecked { $0.frame = p; $0.motion.see(p, now) }
  }
  func stream(_ s: SCStream, didStopWithError e: Error) {
    state.withLockUnchecked { $0.failed = e.localizedDescription }
    if (e as? SCStreamError)?.code == .userStopped { ended() }
  }

  /// A step begins now.
  func mark() { let now = uptime(); state.withLockUnchecked { $0.motion.mark(now) } }
  /// Waits until the screen has been still for a moment, apart from what never is, but not longer than `most`. `change`: so long it waits for the first change since `since`, because an app that is busy reacts late.
  func settle(least: Double, most: Double, change: Double = 0, since: Double = 0) async {
    let from = uptime(), begun = since > 0 ? min(since, from) : from
    while true {
      let now = uptime(), (changed, busy) = state.withLockUnchecked { ($0.motion.changed(begun, now), $0.motion.busy) }
      // With a film on the screen it cannot be seen for sure whether an app has already reacted, so it gets a moment more.
      if now - from > (busy ? max(least, min(0.35, most)) : least) && (changed > begun || now - from > change) && now - max(changed, from) > 0.16 { return state.withLockUnchecked { $0.motion.rest() } }
      if now - from > most { return }
      try? await Task.sleep(for: .milliseconds(20))
    }
  }
  /// One part of the screen in full sharpness, for text that is too small in the usual picture.
  func closeUp(_ area: CGRect) async throws -> (Data, CGSize) {
    guard CGPreflightScreenCaptureAccess() else { throw Failure("NO_SCREEN") }
    used = uptime()
    let (f, b, out) = try await filter(), r = area.intersection(CGRect(origin: .zero, size: b.size)), c = SCStreamConfiguration()
    guard r.width > 4, r.height > 4 else { throw Failure("That area is not on the screen.") }
    // Never larger than the usual picture, and never beyond what the display really shows.
    let k = min(Double(f.pointPixelScale), 1280 / max(r.width, r.height))
    c.sourceRect = r; c.width = Int(r.width * k); c.height = Int(r.height * k); c.showsCursor = false
    let i = try await SCScreenshotManager.captureImage(contentFilter: f, configuration: c)
    guard secretWindows(seen: true).isSubset(of: out) else { throw Failure("A password manager has just opened. Look again.") }
    return (try jpeg(CIImage(cgImage: i), 0.75), CGSize(width: i.width, height: i.height))
  }
  private func jpeg(_ i: CIImage, _ quality: Double) throws -> Data {
    guard let d = pen.jpegRepresentation(of: i, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): quality]) else { throw Failure("The screenshot could not be made.") }
    return d
  }
  func picture() async throws -> Data {
    let from = uptime()
    while true {
      let (frame, failed) = state.withLockUnchecked { ($0.frame, $0.failed) }
      if let failed { throw Failure("macOS stopped showing the screen: \(failed)") }
      if let frame {
        if secretWindows(seen: true).isSubset(of: hidden) { return try jpeg(CIImage(cvPixelBuffer: frame), 0.62) }
        if uptime() - from > 4 { throw Failure("A password manager is open and could not be cut out of the picture. Ask the user to close it.") }
        try await start()
      }
      if uptime() - from > 4 { throw Failure("macOS did not send a picture of the screen.") }
      try? await Task.sleep(for: .milliseconds(20))
    }
  }
}

// MARK: - What is where

struct Target { var app = "Unknown", bundle = "", title = "", pid: pid_t = 0
  var json: [String: Any] { ["app": app, "bundle": bundle, "title": title] } }

/// The app that would receive a click at a point, or typing when there is no point. The app's own panel is looked through.
func target(at p: CGPoint?) -> Target {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  let front = NSWorkspace.shared.frontmostApplication, main = NSScreen.screens.first
  for w in list {
    let pid = (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value ?? 0
    guard pid != getpid(), let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), ((w[kCGWindowAlpha as String] as? NSNumber)?.doubleValue ?? 1) > 0.01 else { continue }
    if let p { if !r.contains(p) { continue } } else if pid != front?.processIdentifier || (w[kCGWindowLayer as String] as? NSNumber)?.intValue != 0 { continue }
    // The menu bar itself belongs to the system, but what is in it belongs to the app in front.
    if p != nil, w[kCGWindowOwnerName as String] as? String == "Window Server" { if r.minY <= 0 && r.height < 60 { break } else { continue } }
    let a = NSRunningApplication(processIdentifier: pid)
    // The Dock and the notifications each have a window over the whole screen that lets everything through. Only at the Dock's own place it is really there.
    if let p, let main, ["com.apple.dock", "com.apple.notificationcenterui"].contains(a?.bundleIdentifier ?? ""), r.height >= main.frame.height, main.visibleFrame.contains(CGPoint(x: p.x, y: main.frame.height - p.y)) { continue }
    return Target(app: a?.localizedName ?? w[kCGWindowOwnerName as String] as? String ?? "Unknown", bundle: a?.bundleIdentifier ?? "", title: w[kCGWindowName as String] as? String ?? "", pid: pid)
  }
  if let p, p.y > 40 { return Target(app: "Desktop", bundle: "com.apple.finder") }
  return Target(app: front?.localizedName ?? "Unknown", bundle: front?.bundleIdentifier ?? "", pid: front?.processIdentifier ?? 0)
}

private func attr(_ e: AXUIElement, _ k: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil }
private let WANTED = [kAXRoleAttribute, kAXTitleAttribute, kAXDescriptionAttribute, kAXPlaceholderValueAttribute, kAXPositionAttribute, kAXSizeAttribute, kAXSubroleAttribute, kAXValueAttribute, kAXEnabledAttribute, kAXChildrenAttribute]
private let KINDS: [String: String] = ["AXButton": "button", "AXTextField": "text field", "AXTextArea": "text area", "AXCheckBox": "checkbox", "AXRadioButton": "option", "AXPopUpButton": "menu button", "AXMenuButton": "menu button", "AXLink": "link", "AXMenuItem": "menu item", "AXMenuBarItem": "menu", "AXComboBox": "text field", "AXSlider": "slider", "AXSwitch": "switch", "AXDisclosureTriangle": "disclosure", "AXIncrementor": "stepper", "AXCell": "cell", "AXRow": "row"]
private struct Part { var role = "", name = "", secure = false, on = true, set: Bool?, box = CGRect.zero, children: [AXUIElement] = [] }
private func part(_ e: AXUIElement) -> Part? {
  var raw: CFArray?
  guard AXUIElementCopyMultipleAttributeValues(e, WANTED as CFArray, [], &raw) == .success, let v = raw as? [Any], v.count == WANTED.count else { return nil }
  var p = Part(), at = CGPoint.zero, size = CGSize.zero
  p.role = v[0] as? String ?? ""
  if CFGetTypeID(v[4] as CFTypeRef) == AXValueGetTypeID() { AXValueGetValue(v[4] as! AXValue, .cgPoint, &at) }
  if CFGetTypeID(v[5] as CFTypeRef) == AXValueGetTypeID() { AXValueGetValue(v[5] as! AXValue, .cgSize, &size) }
  p.box = CGRect(origin: at, size: size)
  p.secure = v[6] as? String == kAXSecureTextFieldSubrole
  p.on = v[8] as? Bool ?? true
  p.children = v[9] as? [AXUIElement] ?? []
  if p.role == "AXCheckBox" || p.role == "AXRadioButton", let n = v[7] as? NSNumber { p.set = n.intValue != 0 }
  let given = [v[1], v[2], v[3]].compactMap { $0 as? String }.first { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  // What is in a password field is never read.
  p.name = given ?? (p.secure ? "password" : v[7] as? String ?? "")
  return p
}
/// Browsers and apps that are made of web pages keep what is on a page to themselves until somebody asks for it. Without that an agent has to guess every position from the picture.
enum Pages {
  /// Chrome and its relatives listen to one word, everything built with Electron to another.
  private static let browsers = try! NSRegularExpression(pattern: "^(com\\.google\\.chrome|com\\.brave\\.browser|com\\.microsoft\\.edgemac|org\\.chromium|com\\.vivaldi|company\\.thebrowser|com\\.operasoftware|ai\\.perplexity|com\\.openai\\.atlas)", options: .caseInsensitive)
  private static let open = OSAllocatedUnfairLock(initialState: [pid_t: String]())
  static func isBrowser(_ bundle: String) -> Bool { browsers.firstMatch(in: bundle, range: NSRange(bundle.startIndex..., in: bundle)) != nil }
  /// True if this app has only now been asked, so its page may take a moment.
  static func ask(_ app: AXUIElement, _ t: Target) -> Bool {
    if open.withLock({ $0[t.pid] != nil }) { return false }
    let word = isBrowser(t.bundle) ? "AXEnhancedUserInterface" : "AXManualAccessibility"
    let done = AXUIElementSetAttributeValue(app, word as CFString, kCFBooleanTrue) == .success
    open.withLock { $0[t.pid] = done ? word : "" }
    return done
  }
  /// It costs a browser a little work, so it ends when the agent has not been used for a while.
  static func rest() {
    let all = open.withLock { let o = $0; $0 = [:]; return o }
    for (pid, word) in all where !word.isEmpty { AXUIElementSetAttributeValue(AXUIElementCreateApplication(pid), word as CFString, kCFBooleanFalse) }
  }
}
/// Names of what is in the front window, so that speech about it is recognised.
func names(in list: [[String: Any]]) -> [String] {
  Array(Set(list.compactMap { $0["name"] as? String }.filter { $0.count > 2 && $0.count < 32 && $0.contains(where: \.isLetter) })).sorted().prefix(50).map { $0 }
}
/// The buttons, fields and links of the front window with their positions, so an agent need not guess from the picture.
/// And the words between them, because of several buttons with the same name only the words next to them tell which is which.
func controls(_ t: Target, screen: CGRect, most: Int = 110) -> (list: [[String: Any]], texts: [[String: Any]]) {
  guard AXIsProcessTrusted(), t.pid != 0 else { return ([], []) }
  let app = AXUIElementCreateApplication(t.pid)
  AXUIElementSetMessagingTimeout(app, 0.2)
  // The first time a page has to be put together. After that it is always there.
  if Pages.ask(app, t) { Thread.sleep(forTimeInterval: 0.25) }
  let until = uptime() + 0.3
  var out: [[String: Any]] = [], texts: [[String: Any]] = [], next: [AXUIElement] = [], at = 0, frame = screen
  if let w = attr(app, kAXFocusedWindowAttribute) ?? attr(app, kAXMainWindowAttribute) { next.append(w as! AXUIElement); if let p = part(w as! AXUIElement), p.box.width > 4 { frame = p.box } }
  let windows = next.count
  if let m = attr(app, kAXMenuBarAttribute) { next.append(m as! AXUIElement) }
  // The menu bar is not in the window. Everything else has to be inside it: a long page goes on far below what can be seen.
  var bar = Set<Int>(windows < next.count ? [windows] : [])
  while at < next.count, out.count < most, uptime() < until {
    let e = next[at]; at += 1
    guard let p = part(e) else { continue }
    let menu = bar.contains(at - 1), area = menu ? screen : frame.intersection(screen)
    if !menu, p.box.width > 4, p.box.height > 4, !p.box.intersects(area) { continue }
    // Closed menus have hundreds of items that are not on screen.
    if p.role == "AXMenuBarItem", (attr(e, kAXSelectedAttribute) as? Bool) != true { } else {
      if menu { bar.formUnion(next.count..<(next.count + min(200, p.children.count))) }
      next.append(contentsOf: p.children.prefix(200))
    }
    let name = p.name.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    guard p.on, p.box.width > 4, p.box.height > 4, area.contains(CGPoint(x: p.box.midX, y: p.box.midY)) else { continue }
    if p.role == "AXStaticText", !name.isEmpty, texts.count < 220 { texts.append(["text": String(name.prefix(40)), "x": p.box.midX, "y": p.box.midY]) }
    guard let kind = KINDS[p.role], !name.isEmpty || kind != "link" && !menu else { continue }
    out.append(["kind": p.set.map { "\(kind), \($0 ? "on" : "off")" } ?? kind, "name": String(name.prefix(60)), "x": p.box.midX, "y": p.box.midY])
  }
  return (out, texts)
}
/// What the control under a point is called, to notice buttons such as Send or Delete.
/// `text`: the words that are really there, not hidden below something else.
func label(at p: CGPoint, _ t: Target) -> (name: String, kind: String, text: String) {
  guard AXIsProcessTrusted(), t.pid != 0 else { return ("", "", "") }
  let app = AXUIElementCreateApplication(t.pid); AXUIElementSetMessagingTimeout(app, 0.2)
  var e: AXUIElement?
  guard AXUIElementCopyElementAtPosition(app, Float(p.x), Float(p.y), &e) == .success, var cur = e else { return ("", "", "") }
  var text = ""
  for i in 0..<3 {
    if let x = part(cur) {
      if i == 0, x.role == "AXStaticText" { text = String(x.name.prefix(80)) }
      if let kind = KINDS[x.role] { return (x.role.contains("Text") ? "" : String(x.name.prefix(80)), kind, text) }
    }
    guard let up = attr(cur, kAXParentAttribute) else { break }
    cur = up as! AXUIElement
  }
  return ("", "", text)
}

// MARK: - Sound

/// Changes how loud this Mac is: to a level from 0 to 1, by a step, or silent and back.
func setVolume(to: Double?, by: Double, mute: Bool?) throws {
  var device = AudioDeviceID(0), size = UInt32(MemoryLayout<AudioDeviceID>.size)
  var which = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &which, 0, nil, &size, &device) == noErr, device != 0 else { throw Failure("This Mac has no speaker to change.") }
  var silent = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyMute, mScope: kAudioDevicePropertyScopeOutput, mElement: kAudioObjectPropertyElementMain)
  var level = AudioObjectPropertyAddress(mSelector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume, mScope: kAudioDevicePropertyScopeOutput, mElement: kAudioObjectPropertyElementMain)
  func quiet(_ on: Bool) -> Bool { var v: UInt32 = on ? 1 : 0; return AudioObjectSetPropertyData(device, &silent, 0, nil, UInt32(MemoryLayout<UInt32>.size), &v) == noErr }
  if let mute { guard quiet(mute) else { throw Failure("The sound of this speaker cannot be switched off from here.") }; return }
  var now = Float32(0); size = UInt32(MemoryLayout<Float32>.size)
  guard AudioObjectGetPropertyData(device, &level, 0, nil, &size, &now) == noErr else { throw Failure("This speaker is only made louder or quieter on the speaker itself.") }
  var next = Float32(max(0, min(1, to ?? Double(now) + by)))
  guard AudioObjectSetPropertyData(device, &level, 0, nil, size, &next) == noErr else { throw Failure("The volume could not be changed.") }
  // Louder also means that it can be heard again.
  if by > 0 || (to ?? 0) > 0 { _ = quiet(false) }
}

// MARK: - Apps

/// Where apps are: the usual folders, and one level deeper, where suites and web apps put theirs.
private func appFolders() -> [String] {
  let own = ["/Applications", NSHomeDirectory() + "/Applications"], all = FileManager.default
  let deeper = own.flatMap { f in ((try? all.contentsOfDirectory(atPath: f)) ?? []).filter { !$0.hasSuffix(".app") && !$0.hasPrefix(".") && $0 != "Utilities" }.sorted().map { f + "/" + $0 } }
  return ["/Applications", "/System/Applications", "/System/Applications/Utilities", "/Applications/Utilities", "/System/Library/CoreServices", own[1]] + deeper
}
/// The names of the apps on this Mac, so that speech about them is recognised.
func appNames() -> [String] {
  appFolders().filter { !$0.hasSuffix("Utilities") && !$0.hasSuffix("CoreServices") }.flatMap { ((try? FileManager.default.contentsOfDirectory(atPath: $0)) ?? []).filter { $0.hasSuffix(".app") }.map { String($0.dropLast(4)) }.sorted() }
}
@MainActor func findApp(_ name: String) -> (url: URL, bundle: String, name: String)? {
  let w = NSWorkspace.shared
  func made(_ u: URL) -> (URL, String, String)? { guard let b = Bundle(url: u)?.bundleIdentifier else { return nil }; return (u, b, FileManager.default.displayName(atPath: u.path).replacingOccurrences(of: ".app", with: "")) }
  if let a = w.runningApplications.first(where: { $0.localizedName?.caseInsensitiveCompare(name) == .orderedSame && $0.activationPolicy == .regular }), let u = a.bundleURL { return made(u) }
  var near: URL?
  for f in appFolders() {
    for x in (try? FileManager.default.contentsOfDirectory(atPath: f)) ?? [] where x.hasSuffix(".app") {
      let n = String(x.dropLast(4)), u = URL(fileURLWithPath: f + "/" + x)
      if n.caseInsensitiveCompare(name) == .orderedSame { return made(u) }
      // "Chrome" for "Google Chrome", "Word" for "Microsoft Word".
      // Part of the name is enough, but "Photoshop" must not open its uninstaller.
      if near == nil, !n.lowercased().contains("uninstall"), " \(n.lowercased()) ".contains(" \(name.lowercased()) ") { near = u }
    }
  }
  if let near { return made(near) }
  return w.urlForApplication(withBundleIdentifier: name).flatMap(made)
}
