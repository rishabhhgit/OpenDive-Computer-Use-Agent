import Foundation

/// What the app remembers by itself. The tests have a file of their own, so that they change nothing of yours.
#if TESTS
let prefs = ProcessInfo.processInfo.environment["OPENDIVE_DATA"].flatMap { UserDefaults(suiteName: $0 + "/prefs") } ?? .standard
#else
let prefs = UserDefaults.standard
#endif

/// Runs the thinking part of the app (engine/main.ts) as a process of its own and talks to it over its input and output, one JSON object per line.
@MainActor final class Engine {
  /// Something the engine asks for or tells.
  var received: ([String: Any]) -> Void = { _ in }
  /// It ended without being asked to. The text is for the user, if starting again is no use.
  var ended: (String?) -> Void = { _ in }
  private var input: Int32 = -1, pid: pid_t = 0, run = 0, starts: [Double] = []
  private let writer = DispatchQueue(label: "engine.write", qos: .userInitiated)
  private static let usual = NSHomeDirectory() + "/Library/Application Support/OpenDive"
  /// Where settings are kept. Only a build for the tests can use another folder: with that, any program could give this app an engine of its own and use its permissions.
  #if TESTS
  static let folder = ProcessInfo.processInfo.environment["OPENDIVE_DATA"] ?? usual
  #else
  static let folder = usual
  #endif

  /// Written when the app was installed: where the engine is, and the PATH that finds node and the programs of the AIs. Apps opened from the Finder do not get it.
  private static func setup() -> (engine: String, env: [String: String], node: String?)? {
    // An app from the disk image has all of it inside. Where that app is, the engine has to know to update it.
    let own = Bundle.main.bundlePath, node = own + "/Contents/Helpers/node", main = own + "/Contents/Resources/engine/main.ts"
    if FileManager.default.isExecutableFile(atPath: node), FileManager.default.fileExists(atPath: main) { return (main, ["OPENDIVE_APP": own], node) }
    guard let d = FileManager.default.contents(atPath: folder + "/app.json"), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let e = o["engine"] as? String else { return nil }
    return (e, o["env"] as? [String: String] ?? [:], nil)
  }
  func start() {
    guard let (engine, extra, inside) = Engine.setup() else { return ended("It is not installed completely. Run \u{201C}npm start\u{201D} in its folder once.") }
    var env = ProcessInfo.processInfo.environment.merging(extra) { $1 }
    env["OPENDIVE_DATA"] = Engine.folder
    let places = (env["PATH"] ?? "").split(separator: ":").map(String.init) + ["/opt/homebrew/bin", "/usr/local/bin"]
    guard let node = inside ?? places.map({ $0 + "/node" }).first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else { return ended("Node.js was not found. Install it from nodejs.org, then open the app again.") }
    // Trying again and again would only heat the Mac.
    let now = uptime(); starts = starts.filter { now - $0 < 60 } + [now]
    if starts.count > 5 { return ended("Something keeps going wrong. Details are in engine.log in \(Engine.folder.replacingOccurrences(of: NSHomeDirectory(), with: "~")).") }

    var toChild: [Int32] = [0, 0], fromChild: [Int32] = [0, 0]
    guard pipe(&toChild) == 0, pipe(&fromChild) == 0 else { return ended("The engine could not be started.") }
    // At the very first start of an app from the disk image there is no such folder yet.
    try? FileManager.default.createDirectory(atPath: Engine.folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let log = Engine.folder + "/engine.log"
    if let size = (try? FileManager.default.attributesOfItem(atPath: log))?[.size] as? Int, size > 1_000_000 { try? FileManager.default.removeItem(atPath: log) }
    var files: posix_spawn_file_actions_t?, how: posix_spawnattr_t?
    posix_spawn_file_actions_init(&files); posix_spawnattr_init(&how)
    defer { posix_spawn_file_actions_destroy(&files); posix_spawnattr_destroy(&how) }
    posix_spawn_file_actions_adddup2(&files, toChild[0], 0); posix_spawn_file_actions_adddup2(&files, fromChild[1], 1)
    posix_spawn_file_actions_addopen(&files, 2, log, O_WRONLY | O_CREAT | O_APPEND, 0o600)
    posix_spawnattr_setflags(&how, Int16(POSIX_SPAWN_CLOEXEC_DEFAULT))
    // macOS would let everything the app starts see the screen and use the keyboard as well. The engine and the AI's program do not need that, so they get none of it.
    if let f = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "responsibility_spawnattrs_setdisclaim") {
      typealias Disclaim = @convention(c) (UnsafeMutablePointer<posix_spawnattr_t?>, Int32) -> Int32
      _ = unsafeBitCast(f, to: Disclaim.self)(&how, 1)
    }
    var argv = [node, engine].map { strdup($0) } + [nil], envp = env.map { strdup("\($0)=\($1)") } + [nil]
    defer { for p in argv + envp { free(p) } }
    var child: pid_t = 0
    let failed = posix_spawn(&child, node, &files, &how, &argv, &envp)
    close(toChild[0]); close(fromChild[1])
    guard failed == 0 else { close(toChild[1]); close(fromChild[0]); return ended("The engine could not be started (\(failed)).") }
    run += 1; pid = child; input = toChild[1]
    // Without this, writing to an engine that just ended would end the app too.
    signal(SIGPIPE, SIG_IGN)
    read(fromChild[0], child, run)
  }
  private func read(_ from: Int32, _ child: pid_t, _ mine: Int) {
    Thread.detachNewThread { [weak self] in
      var rest = Data(), part = [UInt8](repeating: 0, count: 1 << 16)
      while true {
        let n = Darwin.read(from, &part, part.count)
        if n <= 0 { break }
        rest.append(contentsOf: part[0..<n])
        while let end = rest.firstIndex(of: 10) {
          let line = rest[rest.startIndex..<end]
          rest = Data(rest[rest.index(after: end)...])
          guard let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
          DispatchQueue.main.async { MainActor.assumeIsolated { if let s = self, s.run == mine { s.received(o) } } }
        }
      }
      close(from)
      var status: Int32 = 0
      waitpid(child, &status, 0)
      DispatchQueue.main.async { MainActor.assumeIsolated { if let s = self, s.run == mine { s.shut(); s.ended(nil) } } }
    }
  }
  private func shut() { let i = input; input = -1; pid = 0; if i >= 0 { writer.async { close(i) } } }
  func send(_ o: [String: Any]) {
    guard input >= 0, var d = try? JSONSerialization.data(withJSONObject: o) else { return }
    d.append(10)
    let to = input
    writer.async { d.withUnsafeBytes { b in var at = 0; while at < b.count { let n = write(to, b.baseAddress! + at, b.count - at); if n <= 0 { return }; at += n } } }
  }
  /// It ends by itself when its input closes.
  func stop() { run += 1; shut() }
}
