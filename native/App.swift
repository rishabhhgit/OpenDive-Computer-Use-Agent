// OpenDive: a logo at the top of the screen that does on your Mac what you say or type.
// This app listens, sees the screen and uses the mouse and keyboard. The engine it starts talks to Claude, ChatGPT or Gemini and decides what may happen.
import AppKit
import AVFoundation
import Carbon.HIToolbox
import Combine
import IOKit.ps
import Network
import SwiftUI

@main struct Main {
  @MainActor static func main() {
    // Asked by the app itself, see `lookAgain`.
    if CommandLine.arguments.contains("--may-see") { exit(CGPreflightScreenCaptureAccess() ? 0 : 1) }
    if !Main.alone() { return }
    let app = NSApplication.shared, d = Agent()
    app.setActivationPolicy(.accessory); app.delegate = d
    withExtendedLifetime(d) { app.run() }
  }
  /// Only one copy runs. After a permission macOS closes the app and opens it again, and the new copy is often there before the old one has gone.
  /// So it waits for it. If the old one stays, the app was only opened a second time, and that one shows its window.
  private static func alone() -> Bool {
    guard let id = Bundle.main.bundleIdentifier else { return true }
    let others = NSRunningApplication.runningApplications(withBundleIdentifier: id).map(\.processIdentifier).filter { $0 != getpid() && kill($0, 0) == 0 }
    if others.isEmpty { return true }
    DistributedNotificationCenter.default().postNotificationName(.init(id + ".show"), object: nil, userInfo: nil, deliverImmediately: true)
    let from = uptime()
    while uptime() - from < 8 { usleep(50_000); if !others.contains(where: { kill($0, 0) == 0 }) { return true } }
    return false
  }
}

@MainActor final class Agent: NSObject, NSApplicationDelegate {
  private let ui = Overlay(), watcher = Watcher(), hands = Hands(), engine = Engine()
  /// The window. Not in the tests.
  private var desk: Desk?
  /// What the agent needs the screen for. Before any of it the window gets out of the way.
  private static let onScreen: Set<String> = ["look", "settle", "target", "find", "click", "hover", "drag", "scroll", "type", "key", "launch", "quit", "browser", "draw"]
  private var b: Board { ui.board }
  private lazy var voice = Voice { [weak self] h in self?.heard(h) }
  private var bag: Set<AnyCancellable> = [], item: NSStatusItem?, hot: EventHotKeyRef?, monitors: [Any] = []
  /// Moments, in seconds since the Mac was started.
  private var lastEsc = 0.0, userAt = 0.0, touchedAt = 0.0, changedAt = 0.0, screenAt = 0.0, freeAt = 0.0, looked = 0.0, moved = 0.0, movedAt = 0.0, keyAt = 0.0, doneAt = 0.0, noticeAt = 0.0
  private var reviewing: CheckedContinuation<Bool, Never>?, reviewRun = 0, gotIt: Task<Void, Never>?
  private var words: [String: NSRegularExpression] = [:], expected: [String] = [], apps: [String] = []
  private var shortcut = "", hearsKeys = false
  /// Tests run without the logo, the microphone or anything else on screen.
  #if TESTS
  private let quiet = CommandLine.arguments.contains("--headless") || ProcessInfo.processInfo.environment["OPENDIVE_QUIET"] != nil
  #else
  private let quiet = false
  #endif
  /// Counts how often you stopped it, so a late "go on" from before that is ignored.
  private var stops = 0
  /// You called the task off, and it did something on the screen. This decides how the pet takes it.
  private var calledOff = false, acted = false
  /// Whether the Mac is connected through a phone, or should save data.
  private let net = NWPathMonitor()
  /// What the second listener has been asked and not answered yet.
  private var asking = 0, waiting: [Int: CheckedContinuation<Voice.Second, Never>] = [:]
  /// When something last happened here. After a while of nothing the pet falls asleep.
  private var stirred = 0.0
  /// When the last step began, so that what it changes on the screen is noticed also if that happens at once.
  private var actedAt = 0.0
  /// The window was opened at the start, if something was missing.
  private var greeted = false
  /// You asked macOS for the screen, and a fresh copy of the app is looking whether it may see it now.
  private var asked = false, looking = false
  /// You are getting it ready. This is kept, so that the page is there again after macOS has opened the app again.
  private var setting: Bool { get { prefs.bool(forKey: "setup") } set { if newValue { prefs.set(true, forKey: "setup") } else { prefs.removeObject(forKey: "setup") } } }
  /// How you gave instructions last. The shortcut goes on the same way.
  private var talks: Bool { get { prefs.bool(forKey: "talks") } set { prefs.set(newValue, forKey: "talks") } }

  func applicationDidFinishLaunching(_ n: Notification) {
    b.act = { [weak self] what, value in
      guard let s = self else { return }
      s.pressed(what, value)
      // A button pressed while it listens must not keep the keyboard from the app you are working in.
      if s.b.mic, what != "mic" { s.ui.giveKeys() }
    }
    ui.panel.toggle = { [weak self] in self?.swap() }
    b.me = Personal(prefs.dictionary(forKey: "personal") ?? [:])
    voice.second = { [weak self] in await self?.listenTwice($0) ?? .init() }; net.start(queue: .main)
    // So that the first click on the microphone is as quick as the next ones.
    if AVCaptureDevice.authorizationStatus(for: .audio) == .authorized { Task { try? await Task.sleep(for: .seconds(2)); await voice.warm() } }
    b.$draft.map(\.isEmpty).removeDuplicates().sink { [weak self] empty in if !empty { self?.getReady() } }.store(in: &bag)
    b.$me.dropFirst().debounce(for: .milliseconds(300), scheduler: RunLoop.main).sink { prefs.set($0.saved, forKey: "personal") }.store(in: &bag)
    // The card opens and closes with what there is to show.
    b.objectWillChange.debounce(for: .milliseconds(12), scheduler: RunLoop.main).sink { [weak self] _ in self?.changed() }.store(in: &bag)
    watcher.ended = { [weak self] in Task { @MainActor in self?.stopNow() } }
    let note = NotificationCenter.default
    for (n, on) in [(NSWindow.didBecomeKeyNotification, true), (NSWindow.didResignKeyNotification, false)] { note.addObserver(forName: n, object: ui.panel, queue: .main) { [weak self] _ in Task { @MainActor in self?.keys(on) } } }
    // With another main screen, positions from the last picture are wrong, so the agent has to look again.
    note.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in Task { @MainActor in if let s = self, !s.watcher.current { s.watcher.stop(); s.screenAt = uptime(); s.hands.lost() } } }
    // On a locked or sleeping screen nobody is there: it does not listen, and it types nothing into a locked Mac.
    DistributedNotificationCenter.default().addObserver(forName: .init("com.apple.screenIsLocked"), object: nil, queue: .main) { [weak self] _ in Task { @MainActor in if let s = self { s.listen(false, keep: false); if s.b.working { s.stopNow() } } } }
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.screensDidSleepNotification, object: nil, queue: .main) { [weak self] _ in Task { @MainActor in self?.listen(false, keep: false) } }
    _ = permissions()
    if !quiet {
      // An app like any other: in the Dock, with a window and a menu bar. The logo is what you call from anywhere.
      NSApp.setActivationPolicy(.regular); menuBar(); statusItem(); watchKeys(); apps = appNames()
      let d = Desk(b, ui.meter); desk = d
      d.closed = { [weak self] in self?.windowClosed() }
      if let id = Bundle.main.bundleIdentifier { DistributedNotificationCenter.default().addObserver(forName: .init(id + ".show"), object: nil, queue: .main) { [weak self] _ in Task { @MainActor in self?.desk?.show() } } }
      // Whatever is missing is on one page of the window. Otherwise only the logo comes out.
      if setting || !b.screen || !b.control { greeted = true; d.show(.setup) } else { ui.show() }
    }
    Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in Task { @MainActor in self?.second() } }
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] n in
      let app = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
      MainActor.assumeIsolated { self?.went(to: app) }
    }
    hands.stopped = true
    hands.back = { [weak self] id in _ = await self?.bring(id) }
    engine.received = { [weak self] o in self?.received(o) }
    engine.ended = { [weak self] why in self?.ended(why) }
    begin()
    // After an update only the logo comes out again, so it says that it worked.
    if !quiet { if let was = prefs.string(forKey: "version"), was != Update.own { say("OpenDive is now version \(Update.own).") }; prefs.set(Update.own, forKey: "version") }
  }
  /// Opened again from the Dock, the Finder or Spotlight.
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { window(); return false }
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
  func applicationDockMenu(_ a: NSApplication) -> NSMenu? {
    let m = NSMenu()
    for (t, s) in [(micTitle, #selector(menuTalk)), ("Type…", #selector(menuType)), ("Show or Hide", #selector(toggle)), ("Stop the Task", #selector(menuStop))] { let x = NSMenuItem(title: t, action: s, keyEquivalent: ""); x.target = self; m.addItem(x) }
    return m
  }
  /// System Settings closes the app after a permission. Then it comes back by itself, also if macOS does not see to it.
  func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply {
    if let e = NSAppleEventManager.shared().currentAppleEvent, e.eventID == kAEQuitApplication, e.attributeDescriptor(forKeyword: kAEQuitReason) == nil, let from = e.attributeDescriptor(forKeyword: keySenderPIDAttr)?.int32Value, Agent.isSettings(program(from)) { comeBack() }
    return .terminateNow
  }
  /// Its privacy page may be a program of its own.
  private static func isSettings(_ path: String) -> Bool {
    #if TESTS
    if let p = ProcessInfo.processInfo.environment["OPENDIVE_SETTINGS"] { return path.hasPrefix(p) }
    #endif
    return path.hasPrefix("/System/") && ["System Settings", "SecurityPrivacy", "PrivacySecurity"].contains { path.contains($0) }
  }
  private func program(_ pid: pid_t) -> String { var b = [CChar](repeating: 0, count: 4096); return proc_pidpath(pid, &b, 4096) > 0 ? String(cString: b) : "" }
  /// Opens the app again as soon as this copy of it has ended.
  private func comeBack() {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = ["-c", "while /bin/kill -0 \"$0\" 2>/dev/null; do /bin/sleep 0.1; done; exec /usr/bin/open \"$1\"", String(getpid()), Bundle.main.bundlePath]
    try? p.run()
  }
  func applicationWillTerminate(_ n: Notification) {
    // What you changed a moment ago has not been written down yet.
    if !quiet, b.me != Personal(prefs.dictionary(forKey: "personal") ?? [:]) { prefs.set(b.me.saved, forKey: "personal") }
    voice.stop(); engine.stop()
  }
  private func changed() {
    guard !quiet else { return }
    ui.layout(); ui.glow(b.working); ui.follow()
    if shownIcon != b.working { shownIcon = b.working; item?.button?.image = MenuIcon.image(working: b.working) }
  }
  private var shownIcon: Bool?

  /// The first picture of the screen takes up to half a second. So it is asked for while you are still speaking or typing, and is there when you are done.
  /// It stays in this app until the agent looks, and without a task the recording ends after 20 seconds.
  private func getReady() {
    if quiet || !able || b.working || eyes != nil { return }
    Task { try? await openEyes() }
  }
  private var eyes: Task<Void, Error>?
  /// One start at a time, or the screen would be recorded twice.
  private func openEyes() async throws {
    if let e = eyes { return try await e.value }
    let e = Task { try await watcher.start() }
    eyes = e; defer { eyes = nil }
    try await e.value
  }

  // MARK: The engine

  private func begin() { b.stuck = false; b.notice = ""; engine.start(); event("hello", ["stops": stops]) }
  private func ended(_ why: String?) {
    b.connected = false; b.status = "idle"; b.doing = ""; b.ask = nil; b.you = false; hands.stopped = true; endReview(false)
    if b.update.busy { b.update = Update(state: "idle") }
    if voice.on { listen(false, keep: false) }
    if let why { b.stuck = true; b.notice = why } else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in self?.begin() } }
  }
  private func received(_ o: [String: Any]) {
    guard let op = o["op"] as? String else { return }
    let id = o["id"]
    Task { @MainActor in
      var out: [String: Any]
      do { out = try await self.run(op, o) } catch let e as Failure { out = ["error": e.text] } catch { out = ["error": error.localizedDescription] }
      if let id { out["id"] = id; self.engine.send(out) }
    }
  }
  private func event(_ t: String, _ o: [String: Any] = [:]) { var o = o; o["event"] = t; engine.send(o) }

  private func num(_ o: [String: Any], _ k: String) -> Double { (o[k] as? NSNumber)?.doubleValue ?? 0 }
  private func spot(_ o: [String: Any], _ x: String = "x", _ y: String = "y") throws -> CGPoint {
    guard o[x] is NSNumber, o[y] is NSNumber else { throw Failure("A position is missing.") }
    return CGPoint(x: num(o, x), y: num(o, y))
  }
  /// Whether a text is one of the kinds the engine described: stop, no, yes, open (unfinished) or noise.
  private func hits(_ kind: String, _ t: String) -> Bool { let t = t.trimmingCharacters(in: .whitespacesAndNewlines); return words[kind]?.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)) != nil }
  private func say(_ t: String) { b.notice = t; noticeAt = uptime() }

  private func run(_ op: String, _ o: [String: Any]) async throws -> [String: Any] {
    // The agent sees and uses what is in front, and this app is not in its pictures. So its window goes first, but not while you are using it.
    if Agent.onScreen.contains(op), let d = desk, d.visible {
      let from = uptime()
      defer { if b.you { b.you = false } }
      // In front but not touched for a few seconds, it is not needed any more.
      while d.inUse, uptime() - userAt < 4 {
        if hands.stopped { throw Failure("STOPPED") }
        if uptime() - from > 8 { break }
        if !b.you { b.you = true }
        try? await Task.sleep(for: .milliseconds(100))
      }
      if d.visible { d.away(); try? await Task.sleep(for: .milliseconds(320)) }
    }
    switch op {
    case "config":
      for k in ["stop", "no", "yes", "open", "noise", "secrets"] { words[k] = (o[k] as? String).flatMap { try? NSRegularExpression(pattern: $0, options: .caseInsensitive) } }
      watcher.private_ = words["secrets"]
      voice.urgent = { [weak self] t in guard let s = self else { return false }; return s.hits("stop", t) || s.b.review != nil && s.hits("no", t) }
      voice.unfinished = { [weak self] t in self?.hits("open", t) ?? false }
      expected = o["expected"] as? [String] ?? []; expect([])
      hands.speed = Speed(rawValue: o["speed"] as? String ?? "") ?? .balanced; b.speed = hands.speed.rawValue
      b.model = o["model"] as? String ?? "fast"; b.agent = o["agent"] as? String ?? ""; b.access = o["access"] as? String ?? "none"; b.instructions = o["instructions"] as? String ?? ""
      b.accounts = accounts(o["accounts"]); b.ears = ears(o["ears"] as? [String: Any] ?? [:])
      if let k = o["shortcut"] as? String { b.shortcut = k; if k != shortcut, !quiet { hotkey(k) } }
      b.connected = true
      let have = permissions()
      greet()
      return have
    case "accounts":
      let was = b.accounts
      b.accounts = accounts(o["accounts"])
      // You were in the browser or waiting for a download. Here it goes on.
      if !quiet, b.accounts.contains(where: { a in !a.busy && was.contains { $0.id == a.id && ["signing", "installing"].contains($0.state) } }) { if let d = desk, d.visible { d.show() } else { ui.show() } }
      greet()
      return [:]
    case "status": return permissions()
    case "heard": answered(Int(num(o, "n")), .init(text: o["text"] as? String ?? "", foreign: o["foreign"] as? Bool ?? false)); return [:]
    case "ears": b.ears = ears(o); return [:]
    case "update":
      let u = Update(state: o["state"] as? String ?? "off", version: o["version"] as? String ?? "", text: o["text"] as? String ?? "")
      b.update = u
      // The new version is put in place as soon as this one has ended, and then opens by itself.
      if u.state == "restarting" { listen(false, keep: false); NSApp.terminate(nil) }
      return [:]
    case "listen": listen(o["on"] as? Bool == true, keep: o["drop"] as? Bool != true); return [:]
    case "state":
      let was = b.working
      b.status = o["status"] as? String ?? b.status
      if let d = o["doing"] as? String { b.doing = d }
      if let r = o["reply"] as? String { b.reply = r }
      if let n = o["notice"] as? String { say(n) }
      stir()
      if b.working && !was { b.notice = ""; calledOff = false; acted = false; both { $0.at(.think); $1.at(.think) } }
      if let j = (o["job"] as? String).flatMap(Job.init) { both { $0.at(j); $1.at(j) } }
      if o["feel"] as? String == "loved" { both { $0.love(); $1.love() } }
      if was && !b.working { doneAt = uptime(); if !quiet, !ui.shown, !b.reply.isEmpty || !b.notice.isEmpty { ui.show() }; finished() }
      return [:]
    case "ask":
      if let id = o["ask"] as? String { b.ask = Ask(id: id, title: o["title"] as? String ?? "", detail: o["detail"] as? String ?? "", choices: choices(o["choices"])); if !quiet, b.question != nil { ui.show() } } else { b.ask = nil }
      return [:]
    case "resume": if Int(num(o, "n")) >= stops { hands.stopped = false }; return [:]
    case "halt": hands.stopped = true; endReview(false); return [:]

    case "look":
      if let a = o["area"] as? [NSNumber], a.count == 4 {
        let (d, size) = try await watcher.closeUp(CGRect(x: a[0].doubleValue, y: a[1].doubleValue, width: a[2].doubleValue - a[0].doubleValue, height: a[3].doubleValue - a[1].doubleValue))
        return ["image": d.base64EncodedString(), "width": size.width, "height": size.height]
      }
      try await openEyes()
      await watcher.settle(least: num(o, "least"), most: max(0.05, num(o, "most")), change: num(o, "change"), since: actedAt)
      let d = try await watcher.picture()
      // Looking on the way, for a name, is not what the agent has seen.
      if o["inside"] as? Bool != true { looked = uptime() }
      var t = target(at: nil)
      let screen = watcher.bounds, app = t, hide = watcher.isPrivate(t.bundle)
      // Password managers are cut out of the picture, so their contents must not come along as text either.
      if hide { t.title = "" }
      let (list, texts) = hide ? ([], []) : await Task.detached { controls(app, screen: screen) }.value
      expect(names(in: list))
      return ["image": d.base64EncodedString(), "width": watcher.size.width, "height": watcher.size.height, "screenWidth": screen.width, "screenHeight": screen.height, "front": t.json, "controls": list, "texts": texts]
    case "settle": await watcher.settle(least: num(o, "least"), most: num(o, "most"), change: num(o, "change"), since: actedAt); return [:]
    case "target":
      let p = o["x"] == nil ? nil : try spot(o), t = target(at: p)
      var j = t.json
      if let p { let l = await Task.detached { label(at: p, t) }.value; j["label"] = l.name; j["kind"] = l.kind; j["text"] = l.text }
      return j
    case "yours":
      // You may go on using the mouse and keyboard. It only lets you finish what you are doing at this moment.
      let from = uptime()
      defer { if b.you { b.you = false } }
      while lets(uptime() - from) {
        if hands.stopped { throw Failure("STOPPED") }
        if !b.you, uptime() - from > 0.8 { b.you = true }
        try? await Task.sleep(for: .milliseconds(30))
      }
      let used = looked > 0 && changedAt > max(looked, freeAt)
      freeAt = uptime(); hands.ready()
      return ["used": used, "writing": drafting, "front": target(at: nil).json]
    case "bring": return ["ok": await bring(o["bundle"] as? String ?? "")]
    case "click", "hover", "drag", "scroll", "type", "key": try await act(op, o); return [:]
    case "find":
      guard let a = findApp(o["app"] as? String ?? "") else { throw Failure("There is no app called \"\(o["app"] as? String ?? "")\".") }
      return ["app": a.name, "bundle": a.bundle]
    case "launch": try await launch(o["bundle"] as? String ?? "", o["url"] as? String, file: o["file"] as? String, show: o["show"] as? Bool == true); return [:]
    // Which app a file opens in, so that it is known before it happens.
    case "opener":
      let u = URL(fileURLWithPath: o["file"] as? String ?? "")
      guard FileManager.default.fileExists(atPath: u.path) else { throw Failure("This file is not there any more.") }
      if u.pathExtension.lowercased() == "app", let id = Bundle(url: u)?.bundleIdentifier { return ["app": FileManager.default.displayName(atPath: u.path), "bundle": id] }
      guard let a = NSWorkspace.shared.urlForApplication(toOpen: u), let id = Bundle(url: a)?.bundleIdentifier else { throw Failure("No app on this Mac opens files of this kind. Try it with an app.") }
      return ["app": FileManager.default.displayName(atPath: a.path), "bundle": id]
    case "quit": return ["done": try await quit(o["bundle"] as? String ?? "")]
    case "browser":
      guard let u = URL(string: "https://example.com"), let a = NSWorkspace.shared.urlForApplication(toOpen: u), let id = Bundle(url: a)?.bundleIdentifier else { throw Failure("No web browser was found.") }
      return ["app": FileManager.default.displayName(atPath: a.path), "bundle": id]
    case "review": return ["ok": await review(o["text"] as? String ?? "", num(o, "seconds"))]
    case "draw":
      let s = (o["shapes"] as? [[String: Any]] ?? []).map { Shape(kind: $0["kind"] as? String ?? "", a: CGPoint(x: num($0, "x"), y: num($0, "y")), b: CGPoint(x: num($0, "x2"), y: num($0, "y2")), text: $0["text"] as? String ?? "", color: .named($0["color"] as? String ?? "red")) }
      if !quiet { ui.draw(s, clear: o["clear"] as? Bool == true) }
      return [:]
    default: throw Failure("Unknown command \(op)")
    }
  }
  private func choices(_ o: Any?) -> [Choice] { (o as? [[String: String]] ?? []).map { Choice(id: $0["id"] ?? "", title: $0["title"] ?? "", detail: $0["detail"] ?? "") } }

  private func ears(_ o: [String: Any]) -> Ears { Ears(state: o["state"] as? String ?? "none", part: num(o, "part"), text: o["text"] as? String ?? "") }
  private func accounts(_ o: Any?) -> [Account] {
    (o as? [[String: Any]] ?? []).map { a in
      func s(_ k: String) -> String { a[k] as? String ?? "" }
      let ways = (a["ways"] as? [[String: Any]] ?? []).compactMap { w in (w["id"] as? String).map { Account.Way(id: $0, title: w["title"] as? String ?? $0) } }
      return Account(id: s("id"), title: s("title"), company: s("company"), state: s("state"), detail: s("detail"), problem: a["problem"] as? Bool ?? false, install: s("install"), signin: s("signin"), signout: s("signout"), ways: ways)
    }
  }

  // MARK: Mouse, keyboard and apps

  private func act(_ op: String, _ o: [String: Any]) async throws {
    guard AXIsProcessTrusted() else { throw Failure("NO_ACCESS") }
    guard let bundle = o["bundle"] as? String else { throw Failure("No app was approved.") }
    try await letWrite()
    let mouse = op != "type" && op != "key"
    if mouse, screenAt > looked { throw Failure("The main screen is another one now, so nothing was done. Look again.") }
    let path = (o["path"] as? [[NSNumber]] ?? []).filter { $0.count == 2 }.map { CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) }
    ui.stepAside(!mouse ? [] : !path.isEmpty ? smooth(path) : [try spot(o)] + (op == "drag" ? [try spot(o, "x2", "y2")] : [])); defer { ui.stepAside(nil) }
    if !ui.panel.isKeyWindow { hands.panelHasKeys = false }
    if op == "click" { ui.point(try spot(o)) }
    actedAt = uptime()
    if mouse { ui.swim(to: try path.last ?? (op == "drag" ? spot(o, "x2", "y2") : spot(o))) }
    acted = true
    switch op {
    case "click": try await hands.click(try spot(o), bundle, right: o["button"] as? String == "right", count: Int(num(o, "count")), hold: o["hold"] as? String ?? "")
    case "hover": try await hands.hover(try spot(o), bundle)
    case "drag": if path.isEmpty { try await hands.drag(try spot(o), try spot(o, "x2", "y2"), bundle) } else { try await hands.stroke(path, bundle) }
    case "scroll": try await hands.scroll(try spot(o), bundle, dx: Int(num(o, "dx")), dy: Int(num(o, "dy")))
    case "type": try await hands.type(o["text"] as? String ?? "", bundle)
    default: try await hands.key(o["key"] as? String ?? "", bundle, hold: num(o, "seconds"))
    }
  }
  /// Whether a step still lets you go first, after `w` seconds. Never until you are done, because you may be at it for hours.
  private func lets(_ w: Double) -> Bool {
    let now = uptime()
    // On the way to its Stop button the pointer is yours.
    return drafting && w < 12 || b.over && now - userAt < 2 && w < 4 || NSEvent.pressedMouseButtons != 0 && w < 3 || now - touchedAt < 0.4 && w < 1.5 || now - userAt < 0.2 && w < 0.6
  }
  /// What you write to the agent must not get mixed up with what it does.
  private func letWrite() async throws {
    let from = uptime()
    while drafting {
      if hands.stopped { throw Failure("STOPPED") }
      if uptime() - from > 12 { throw Failure("The user is writing a message to you, so nothing was done yet. Do it again now.") }
      try? await Task.sleep(for: .milliseconds(50))
    }
  }
  /// The app the agent works in comes back to the front, after you went to another one. Returns whether it is there.
  private func bring(_ bundle: String) async -> Bool {
    func there() -> Bool { NSWorkspace.shared.frontmostApplication?.bundleIdentifier == bundle }
    func wait(_ s: Double) async -> Bool { let from = uptime(); while !there() { if uptime() - from > s || hands.stopped { return false }; try? await Task.sleep(for: .milliseconds(20)) }; return true }
    if there() { return true }
    guard !hands.stopped, let a = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first(where: { $0.activationPolicy == .regular && $0.processIdentifier != getpid() }) else { return false }
    a.activate()
    if await wait(0.3) { return true }
    // macOS does not always let one app put another one in front this way.
    guard !hands.stopped, let u = a.bundleURL else { return false }
    let how = NSWorkspace.OpenConfiguration(); how.activates = true
    _ = try? await NSWorkspace.shared.openApplication(at: u, configuration: how)
    return await wait(1)
  }
  /// Asks an app to quit, as its own menu does, so it can still ask about what is not saved. Returns whether it has gone.
  private func quit(_ bundle: String) async throws -> Bool {
    if hands.stopped { throw Failure("STOPPED") }
    try await letWrite()
    let all = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).filter { $0.processIdentifier != getpid() && !$0.isTerminated }
    if all.isEmpty { return true }
    acted = true; actedAt = uptime()
    for a in all { a.terminate() }
    let from = uptime()
    while !all.allSatisfy(\.isTerminated), uptime() - from < 4 { if hands.stopped { throw Failure("STOPPED") }; try? await Task.sleep(for: .milliseconds(40)) }
    return all.allSatisfy(\.isTerminated)
  }
  private func launch(_ bundle: String, _ url: String?, file: String? = nil, show: Bool = false) async throws {
    if hands.stopped { throw Failure("STOPPED") }
    acted = true; actedAt = uptime()
    let w = NSWorkspace.shared, how = NSWorkspace.OpenConfiguration(); how.activates = true
    guard let app = w.urlForApplication(withBundleIdentifier: bundle) else { throw Failure("That app could not be opened.") }
    if let file {
      let u = URL(fileURLWithPath: file)
      guard file.hasPrefix("/"), FileManager.default.fileExists(atPath: file) else { throw Failure("This file is not there any more.") }
      if show { w.activateFileViewerSelecting([u]) } else if u.pathExtension.lowercased() == "app" { _ = try await w.openApplication(at: u, configuration: how) } else { _ = try await w.open([u], withApplicationAt: app, configuration: how) }
    } else if let url {
      guard let u = URL(string: url), ["http", "https"].contains(u.scheme?.lowercased() ?? "") else { throw Failure("Only web addresses can be opened.") }
      _ = try await w.open([u], withApplicationAt: app, configuration: how)
    } else { _ = try await w.openApplication(at: app, configuration: how) }
    let from = uptime()
    while w.frontmostApplication?.bundleIdentifier != bundle, uptime() - from < 6 { try? await Task.sleep(for: .milliseconds(40)) }
  }

  // MARK: Permissions

  private func permissions() -> [String: Any] {
    let m = AVCaptureDevice.authorizationStatus(for: .audio), screen = CGPreflightScreenCaptureAccess(), control = AXIsProcessTrusted(), mic = m == .authorized
    if b.screen != screen { b.screen = screen }
    if b.control != control { b.control = control }
    if b.micAllowed != mic { b.micAllowed = mic }
    return ["screen": screen, "control": control, "mic": m == .authorized]
  }
  private func second() {
    watcher.stopIfUnused()
    let now = uptime()
    if b.over { stirred = now }
    if now - airAt > 3 { airAt = now; breathe() }
    // Late at night it falls asleep sooner.
    if !b.asleep, b.phase == .idle, now - max(stirred, keyAt) > (air.late ? 40 : 75) { b.asleep = true }
    if b.connected, b.status != "error", !b.notice.isEmpty, !voice.preparing, now - noticeAt > 8 { b.notice = "" }
    // An answer goes away once you had time to read it and are doing something else.
    if !b.reply.isEmpty, !b.working, !b.over, b.status == "idle", now - doneAt > max(20, Double(b.reply.count) / 12), userAt > doneAt + 5 { b.reply = "" }
    let had = b.control, saw = b.screen
    if had && saw && (b.micAllowed || b.desk != .setup || !b.deskSeen) { return }
    let is_ = permissions()
    if asked, !b.screen, !b.reopen { lookAgain() }
    if b.control != had || b.screen != saw { if b.control && !had && !quiet { watchKeys() }; event("permissions", is_) }
  }
  /// macOS tells a running app about the screen only after it was opened again. A fresh copy of the app knows, and does nothing else.
  private func lookAgain() {
    if looking { return }
    looking = true
    let p = Process()
    p.executableURL = Bundle.main.executableURL; p.arguments = ["--may-see"]
    p.terminationHandler = { [weak self] p in
      let yes = p.terminationStatus == 0
      Task { @MainActor in guard let s = self else { return }; if yes, !s.b.screen { s.b.reopen = true }; try? await Task.sleep(for: .seconds(1)); s.looking = false }
    }
    do { try p.run() } catch { looking = false }
  }
  /// At the start, and once it is known whether you are signed in: the page with what is missing.
  private func greet() {
    guard !quiet, !greeted, b.connected, !b.accounts.contains(where: { $0.id == b.agent && $0.state == "checking" }) || !b.missing.isEmpty else { return }
    greeted = true
    if !b.missing.isEmpty { desk?.show(.setup) }
  }
  /// The window, as you left it. As long as something is missing, on the page that tells what.
  private func window(_ tab: Board.Desk? = nil) {
    guard let d = desk else { return }
    let page = tab ?? (b.connected && !b.missing.isEmpty ? .setup : b.desk == .setup ? .home : nil)
    d.show(page)
    if [.setup, .accounts].contains(b.desk) { event("account", ["do": "check"]) }
  }
  /// You closed it, so it does not come back by itself. The logo is there instead.
  private func windowClosed() {
    if b.desk == .setup { setting = false; b.desk = .home }
    b.confirm = ""; ui.show()
  }
  private func allow(_ what: String) {
    setting = true
    if what == "screen" { asked = true }
    // macOS asks by itself the first time. After a no, only its settings can change that.
    if what == "mic", AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined { Task { _ = await AVCaptureDevice.requestAccess(for: .audio); _ = permissions() }; return }
    let pane = ["screen": "Privacy_ScreenCapture", "control": "Privacy_Accessibility", "mic": "Privacy_Microphone"][what] ?? ""
    if what == "screen" { CGRequestScreenCaptureAccess() }
    if what == "control" { _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary) }
    if let u = URL(string: "x-apple.systempreferences:com.apple.preference.security?\(pane)") { NSWorkspace.shared.open(u) }
  }

  // MARK: Voice

  /// Tells the recognizer what is on the screen. Much longer lists make it worse, not better.
  private func expect(_ screen: [String]) { voice.expected = expected + screen.prefix(40) + apps.prefix(max(0, 96 - expected.count - min(40, screen.count))) }
  private func heard(_ h: Voice.Heard) {
    switch h {
    case .state(let t): say(t)
    case .level(let l): ui.meter.add(l)
    case .hearing(let on): b.hearing = on; if on { stir(); getReady() }
    case .final(let t, let other):
      if hits("stop", t) { return stopNow(t) }
      if hits("noise", t) || decided(t) { return }
      understood(); event("said", ["text": t, "other": other])
    case .failed(let t): b.mic = false; b.hearing = false; ui.meter.clear(); say(t)
    }
  }
  /// "Got it" for a moment. This is all you see of what you said.
  private func understood() {
    b.heard = true; gotIt?.cancel()
    gotIt = Task { try? await Task.sleep(for: .seconds(1.1)); if !Task.isCancelled { self.b.heard = false } }
  }
  /// Your answer in the few seconds before a step. Anything but a yes is a change of mind, so the step does not go ahead.
  /// Returns true if the words were only that answer, and not also a new instruction.
  private func decided(_ t: String) -> Bool {
    if b.review == nil { return false }
    let yes = hits("yes", t)
    endReview(yes)
    return yes || t.split(separator: " ").count < 3 && hits("no", t)
  }
  /// `keep`: what you were just saying still counts.
  private func listen(_ on: Bool, keep: Bool = true) {
    if quiet || on == b.mic || on && !b.connected { return }
    let unsent = voice.unsent
    b.mic = on; b.hearing = false; b.notice = ""; ui.meter.clear()
    if on { event("ears", ["do": "wake", "limited": net.currentPath.isExpensive || net.currentPath.isConstrained]); Task { await voice.start() }; return }
    voice.stop()
    event("ears", ["do": "rest"])
    if keep && !unsent.isEmpty { heard(.final(unsent, "")) }
  }
  /// Another recognizer reads the same sound, see engine/ears.ts. It gets as long as it needs on a Mac that is not busy, and then you do not wait for it.
  private func listenTwice(_ sound: [Int16]) async -> Voice.Second {
    if b.ears.state != "ready" { return .init() }
    asking += 1
    let n = asking
    event("ears", ["do": "hear", "n": n, "first": voice.first, "sound": sound.withUnsafeBytes { Data($0) }.base64EncodedString()])
    Task { try? await Task.sleep(for: .seconds(1 + Double(sound.count) / 16000 * 0.25)); self.answered(n, .init()) }
    return await withCheckedContinuation { waiting[n] = $0 }
  }
  private func answered(_ n: Int, _ t: Voice.Second) { waiting.removeValue(forKey: n)?.resume(returning: t) }
  private func stir() { stirred = uptime(); if b.asleep { b.asleep = false } }
  // MARK: What the logo and the pet notice

  /// They are at the bar and in the window.
  private func both(_ f: (Spirit, Life) -> Void) { f(ui.spirit, ui.life); if let d = desk { f(d.spirit, d.life) } }
  private var air = Air(), airAt = 0.0, plugged: Bool?, curious = 0.0
  /// What is going on around them. All of it is known without asking for a permission, and none of it leaves the Mac.
  private func breathe() {
    let hour = Calendar.current.component(.hour, from: Date()), (full, power) = battery(), heat = ProcessInfo.processInfo.thermalState
    let now = Air(late: hour >= 23 || hour < 5, tired: !power && full <= 0.12, hot: heat == .serious || heat == .critical, offline: net.currentPath.status == .unsatisfied)
    if let p = plugged, p != power, !b.working { if power { both { $0.hop(); $1.play(.jump) } } else { both { $1.play(.look) } } }
    plugged = power
    if now != air { air = now; both { $0.air = now; $1.air = now } }
  }
  /// How full it is, from 0 to 1, and whether the Mac gets power. A Mac without a battery always does.
  private func battery() -> (Double, Bool) {
    let all = IOPSCopyPowerSourcesInfo().takeRetainedValue()
    for s in IOPSCopyPowerSourcesList(all).takeRetainedValue() as [CFTypeRef] {
      guard let d = IOPSGetPowerSourceDescription(all, s)?.takeUnretainedValue() as? [String: Any], d[kIOPSTypeKey] as? String == kIOPSInternalBatteryType, let is_ = d[kIOPSCurrentCapacityKey] as? Double, let most = d[kIOPSMaxCapacityKey] as? Double, most > 0 else { continue }
      return (is_ / most, d[kIOPSPowerSourceStateKey] as? String == kIOPSACPowerValue)
    }
    return (1, true)
  }
  /// You went to another app. Music makes them dance, a game makes them jump, and now and then they look what it is.
  private func went(to app: NSRunningApplication?) {
    guard !quiet, ui.shown, b.phase == .idle, !b.asleep, app?.processIdentifier != getpid(), uptime() - curious > 20, let u = app?.bundleURL else { return }
    curious = uptime()
    let kind = Bundle(url: u)?.object(forInfoDictionaryKey: "LSApplicationCategoryType") as? String ?? ""
    if kind.hasSuffix(".music") { both { $0.dance(); $1.play(.spin) } } else if kind.contains("game") { both { $0.hop(); $1.play(.jump) } } else { both { $1.play(.look) } }
  }

  /// The pet takes part in how it went.
  private func finished() {
    if quiet || calledOff { return }
    if b.status == "error" { ui.spirit.shake(); return ui.life.play(.no) }
    // A question is not the end of the job.
    if b.reply.trimmingCharacters(in: .whitespacesAndNewlines).hasSuffix("?") { return ui.life.play(.look) }
    ui.life.play(.cheer); ui.spirit.cheer()
    if acted { ui.celebrate() }
  }
  private func swap() { talks = !b.mic; listen(!b.mic); if !b.mic { ui.focusText() } }
  // MARK: What you press

  private func stopNow(_ text: String = "") {
    // Hands stop here at once; the agent itself is stopped by the engine a moment later.
    if b.working { both { $0.gasp(); $1.gasp() } }
    hands.stopped = true; endReview(false); stops += 1; calledOff = true
    // Words after a spoken stop are new. After a press, what you were saying is what you did not want.
    if text.isEmpty { voice.forget() }
    event("stop", ["text": text, "n": stops])
  }
  private func pressed(_ what: String, _ v: String) {
    stir()
    switch what {
    case "mic":
      if v == "on" && !b.missing.isEmpty { return window(.setup) }
      talks = v == "on"; b.writing = false; ui.giveKeys(); listen(v == "on")
    case "typing": talks = false; listen(false, keep: false); ui.focusText()
    case "stop": stopNow()
    case "again": if b.stuck { begin() }
    // Nothing goes ahead that you can no longer see.
    case "hide": b.confirm = ""; endReview(false); listen(false, keep: false); ui.hide()
    case "home": ui.home()
    case "typed":
      ui.panel.sent(); b.writing = false; ui.giveKeys()
      if hits("stop", v) { return stopNow(v) }
      if !decided(v) { event("typed", ["text": v]) }
    // From the window. It makes room at once, so the first look already sees the app behind it.
    case "desk": if b.missing.isEmpty { desk?.away(); ui.show() } else { window(.setup) }; pressed("typed", v)
    case "desk-talk":
      if v == "off" { return listen(false) }
      if !b.missing.isEmpty { return window(.setup) }
      desk?.away(); ui.show(); event("opened"); if able { talks = true; listen(true) }
    case "shut": desk?.close()
    // The page that gets it ready is done, or put off.
    case "start": desk?.close(); ui.spirit.hop(); ui.life.play(.hello)
    case "reopen": setting = true; comeBack(); NSApp.terminate(nil)
    case "allow": allow(v)
    case "review": endReview(v == "yes")
    case "answer": if let a = b.ask { event("answer", ["ask": a.id, "choice": v]); b.ask = nil }
    case "clear": ui.draw([], clear: true)
    // It never interrupts a task.
    case "update": if v == "check" || b.update.ready && !b.working { event("update", ["do": v]) }
    // What was drawn belongs to the answer.
    case "ears": event("ears", ["do": v])
    case "dismiss": b.reply = ""; b.notice = ""; if b.status == "error" { b.status = "idle" }; if b.drawn { ui.draw([], clear: true) }
    case "speed": b.speed = v; hands.speed = Speed(rawValue: v) ?? .balanced; event("prefs", ["speed": v])
    case "model": b.model = v; event("prefs", ["model": v])
    case "agent": b.agent = v; event("prefs", ["agent": v])
    case "access":
      // Less access takes effect here at once, whatever is going on.
      if b.access == "full" && v != "full" || v == "none" { stopNow() }
      b.access = v
      // What you asked for before it was allowed starts with the answer to the open question.
      if let a = b.ask, a.id == "access", v != "none" { b.ask = nil; event("answer", ["ask": a.id, "choice": v]) } else { event("prefs", ["access": v]) }
    case "shortcut": event("prefs", ["shortcut": v])
    case "instructions": b.instructions = v; event("prefs", ["instructions": v])
    case "page": b.confirm = ""; window(Board.Desk(rawValue: v))
    case "signin", "signout", "install", "cancel":
      // "claude console": whose account, and which kind.
      let p = v.split(separator: " ").map(String.init)
      event("account", ["do": what, "id": p.first ?? "", "way": p.count > 1 ? p[1] : ""])
    case "quit": listen(false, keep: false); stopNow(); NSApp.terminate(nil)
    default: break
    }
  }
  /// Pauses before something that is hard to undo. It goes ahead unless you say no.
  private func review(_ text: String, _ seconds: Double) async -> Bool {
    if hands.stopped { return false }
    endReview(false); reviewRun += 1
    let mine = reviewRun
    b.review = Review(text: text, until: Date().addingTimeInterval(seconds), seconds: seconds)
    if !quiet { ui.show(); NSSound(named: "Tink")?.play() }
    Task {
      try? await Task.sleep(for: .seconds(seconds))
      // Someone still talking, typing, or moving to the Cancel button may be saying no.
      let late = uptime()
      while mine == reviewRun, b.hearing || voice.talking && uptime() - late < 3 || drafting || b.over && uptime() - userAt < 2, uptime() - late < 8 { try? await Task.sleep(for: .milliseconds(80)) }
      if mine == reviewRun { endReview(true) }
    }
    return await withCheckedContinuation { reviewing = $0 }
  }
  private func endReview(_ ok: Bool) { if b.review != nil { b.review = nil }; reviewRun += 1; reviewing?.resume(returning: ok); reviewing = nil }

  // MARK: Keyboard shortcut, Esc twice, and noticing you

  private func watchKeys() {
    for m in monitors { NSEvent.removeMonitor(m) }
    monitors = []
    let what: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDown, .leftMouseUp, .rightMouseDown, .otherMouseDown, .leftMouseDragged, .scrollWheel, .keyDown]
    let outside = NSEvent.addGlobalMonitorForEvents(matching: what) { [weak self] e in
      if e.cgEvent?.getIntegerValueField(.eventSourceUserData) == OURS { return }
      let esc = e.type == .keyDown && e.keyCode == 53, far = e.type == .mouseMoved ? abs(e.deltaX) + abs(e.deltaY) : 100, touched = ![.mouseMoved, .leftMouseUp, .leftMouseDragged, .scrollWheel].contains(e.type), scrolled = e.type == .scrollWheel
      Task { @MainActor in guard let s = self else { return }; s.ui.track(); s.used(far, touched: touched); if touched || scrolled { s.changedAt = uptime() }; if esc { s.escape() } }
    }
    // macOS does not report what happens in the app's own windows to the monitor above.
    let inside = NSEvent.addLocalMonitorForEvents(matching: what) { [weak self] e in
      if e.cgEvent?.getIntegerValueField(.eventSourceUserData) == OURS { return e }
      let key = e.type == .keyDown, esc = key && e.keyCode == 53, far = e.type == .mouseMoved ? abs(e.deltaX) + abs(e.deltaY) : 100
      // An input method, for example for Hindi, closes its list with Esc.
      if esc, (e.window?.firstResponder as? NSTextView)?.hasMarkedText() == true { return e }
      let at = e.window
      Task { @MainActor in guard let s = self else { return }; s.ui.track(); s.used(far, touched: key); if key { s.keyAt = uptime() }; if esc { s.escaped(at) } }
      return esc ? nil : e
    }
    monitors = [outside, inside].compactMap { $0 }
  }
  private func used(_ far: Double, touched: Bool) {
    let now = uptime()
    // A nudge of the desk is not you taking over, but slow movement adds up.
    moved = now - movedAt > 0.5 ? far : moved + far; movedAt = now
    if touched { touchedAt = now }
    if touched || moved > 12 { userAt = now }
    if touched { hands.user() }
  }
  /// The text field got the keyboard, or lost it. An empty field folds up again.
  private func keys(_ on: Bool) { hands.panelHasKeys = on; if !on, b.writing, b.draft.isEmpty { b.writing = false } }
  /// You are writing to the agent. Text left standing in the field does not hold it up for long.
  private var drafting: Bool { ui.panel.isKeyWindow && b.writing && uptime() - (b.draft.isEmpty ? ui.panel.askedAt : max(keyAt, ui.panel.askedAt)) < 8 }
  /// Esc closes what is open: a question in the window or the window, what you were writing, the text field, the card.
  private func escaped(_ w: NSWindow?) {
    if let d = desk, w === d.window { if b.confirm.isEmpty { d.close() } else { b.confirm = "" } }
    else if !b.draft.isEmpty { b.draft = "" }
    else if b.writing { b.writing = false; ui.giveKeys() }
    else if b.card == .answer || b.card == .notice { pressed("dismiss", "") }
    escape()
  }
  private func escape() { if b.review != nil { endReview(false) }; let now = uptime(); if now - lastEsc < 1 { lastEsc = 0; stopNow() } else { lastEsc = now } }

  private func hotkey(_ s: String) {
    var mods = 0, code: Int?
    for p in s.split(separator: "+") { switch p { case "ctrl": mods |= controlKey; case "cmd": mods |= cmdKey; case "option": mods |= optionKey; case "shift": mods |= shiftKey; case "space": code = kVK_Space; case "k": code = kVK_ANSI_K; default: return } }
    guard let code, mods != 0 else { return }
    if let h = hot { UnregisterEventHotKey(h); hot = nil }
    if !hearsKeys {
      hearsKeys = true
      var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
      InstallEventHandler(GetApplicationEventTarget(), { _, _, me in
        let a = Unmanaged<Agent>.fromOpaque(me!).takeUnretainedValue()
        Task { @MainActor in a.toggle() }
        return noErr
      }, 1, &kind, Unmanaged.passUnretained(self).toOpaque(), nil)
    }
    // macOS accepts a shortcut that it uses itself, but then it may not arrive here.
    var list: Unmanaged<CFArray>?
    CopySymbolicHotKeys(&list)
    let taken = (list?.takeRetainedValue() as? [[String: Any]] ?? []).contains { ($0[kHISymbolicHotKeyEnabled as String] as? Bool) == true && ($0[kHISymbolicHotKeyCode as String] as? Int) == code && ($0[kHISymbolicHotKeyModifiers as String] as? Int) == mods }
    if RegisterEventHotKey(UInt32(code), UInt32(mods), EventHotKeyID(signature: OSType(0x4F444956), id: 1), GetApplicationEventTarget(), 0, &hot) != noErr || taken { say("\(pretty(s)) is also used by \(taken ? "macOS" : "another app"). Choose another shortcut in the settings.") }
    shortcut = s
  }
  @objc private func toggle() { if ui.shown { pressed("hide", "") } else { open() } }
  /// Nothing is missing, so it can be told what to do.
  private var able: Bool { b.connected && b.missing.isEmpty && b.ask == nil }
  /// Shows the logo, ready for you to talk or type, whichever you did last.
  private func open() {
    if quiet { return }
    stir(); ui.show()
    if b.stuck { return begin() }
    event("opened")
    if b.connected, !b.missing.isEmpty { return window(.setup) }
    if !able { return }
    if talks { listen(true) } else if !b.mic { ui.focusText() }
  }
  private func statusItem() {
    let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength), m = NSMenu()
    i.button?.image = MenuIcon.image(working: false); i.button?.toolTip = "OpenDive"
    for (t, s) in [(micTitle, #selector(menuTalk)), ("Type…", #selector(menuType)), ("Show or Hide", #selector(toggle)), ("Stop the Task", #selector(menuStop)), ("", nil), ("Open the Window", #selector(menuHome)), ("Settings…", #selector(menuSettings)), ("Pet and Look…", #selector(menuPet)), ("", nil), ("Check for Updates…", #selector(menuUpdate)), ("Quit OpenDive", #selector(menuQuit))] {
      let x = s == nil ? NSMenuItem.separator() : NSMenuItem(title: t, action: s, keyEquivalent: ""); x.target = self; m.addItem(x)
    }
    i.menu = m; item = i
  }
  /// The menus every Mac app has. Without them Command+C, V, W and Q would do nothing in the window.
  private func menuBar() {
    let bar = NSMenu()
    func menu(_ title: String, _ items: [(String, Selector?, String, Bool)]) {
      let m = NSMenu(title: title), top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
      for (t, s, k, mine) in items { if let s { let x = NSMenuItem(title: t, action: s, keyEquivalent: k); if mine { x.target = self }; m.addItem(x) } else { m.addItem(.separator()) } }
      top.submenu = m; bar.addItem(top)
    }
    menu("OpenDive", [("About OpenDive", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", false), ("Check for Updates…", #selector(menuUpdate), "", true), ("", nil, "", false), ("Settings…", #selector(menuSettings), ",", true), ("Pet and Look…", #selector(menuPet), "", true), ("", nil, "", false),
                      ("Hide OpenDive", #selector(NSApplication.hide(_:)), "h", false), ("", nil, "", false), ("Quit OpenDive", #selector(menuQuit), "q", true)])
    menu("Edit", [("Undo", Selector(("undo:")), "z", false), ("Redo", Selector(("redo:")), "Z", false), ("", nil, "", false), ("Cut", #selector(NSText.cut(_:)), "x", false), ("Copy", #selector(NSText.copy(_:)), "c", false), ("Paste", #selector(NSText.paste(_:)), "v", false), ("Select All", #selector(NSText.selectAll(_:)), "a", false)])
    menu("Control", [(micTitle, #selector(menuTalk), "t", true), ("Type…", #selector(menuType), "n", true), ("Show or Hide", #selector(toggle), "d", true), ("Stop the Task", #selector(menuStop), ".", true)])
    menu("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m", false), ("Close", #selector(NSWindow.performClose(_:)), "w", false), ("", nil, "", false), ("OpenDive", #selector(menuHome), "0", true)])
    NSApp.mainMenu = bar
  }
  @objc private func menuHome() { window(b.connected && !b.missing.isEmpty ? .setup : .home) }
  @objc private func menuSettings() { window(.settings) }
  @objc private func menuPet() { window(.look) }
  /// The microphone is muted and unmuted by the same entry in every menu.
  private var micTitle: String { b.mic ? "Mute Microphone" : "Unmute Microphone" }
  func validateMenuItem(_ i: NSMenuItem) -> Bool { if i.action == #selector(menuTalk) { i.title = micTitle }; return true }
  @objc private func menuTalk() { ui.show(); pressed("mic", b.mic ? "off" : "on") }
  @objc private func menuType() { ui.show(); if b.connected, !b.missing.isEmpty { window(.setup) } else { pressed("typing", "") } }
  @objc private func menuStop() { stopNow() }
  /// The button for it is in the settings, and only there.
  @objc private func menuUpdate() { window(.settings); if !b.update.ready { pressed("update", "check") } }
  @objc private func menuQuit() { pressed("quit", "") }
}
