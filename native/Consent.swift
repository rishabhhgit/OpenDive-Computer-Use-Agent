import AppKit
import AVFoundation

/// What macOS has to allow. It keeps your answer together with the signature of the app. If OpenDive came to this Mac another way before, built here instead of downloaded or the other way round, the old answer still says "on" in the settings, but it does not count for this app, and macOS does not ask again.
/// So an answer that does not count is cleared before you are asked. One that counts is never touched.
@MainActor final class Consent {
  static let services = ["screen": "ScreenCapture", "control": "Accessibility", "mic": "Microphone"]
  /// Whether it may already, and what forgets the old answer. Tests put their own ones here.
  var counts: (String) async -> Bool = Consent.allowed
  var forget: (String) async -> Void = { if let id = Bundle.main.bundleIdentifier { _ = await Consent.run("/usr/bin/tccutil", ["reset", $0, id]) } }
  /// Once each time the app runs is enough. After that the entry in the settings is the one of this app, and you may be about to switch it on.
  private var done: Set<String> = []

  func prepare(_ what: String) async {
    guard let service = Consent.services[what], done.insert(what).inserted, !(await counts(what)) else { return }
    await forget(service)
  }

  static func allowed(_ what: String) async -> Bool {
    switch what {
    // A running app hears about the screen only after it was opened again. A fresh copy of it knows.
    case "screen": if CGPreflightScreenCaptureAccess() { return true }; return await run(Bundle.main.executablePath ?? "", ["--may-see"]) == 0
    case "control": return AXIsProcessTrusted()
    default: return [.authorized, .notDetermined].contains(AVCaptureDevice.authorizationStatus(for: .audio))
    }
  }
  /// Runs a program and returns how it ended, or -1 if it could not start.
  static func run(_ file: String, _ arguments: [String]) async -> Int32 {
    await withCheckedContinuation { done in
      let p = Process()
      p.executableURL = URL(fileURLWithPath: file); p.arguments = arguments; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
      p.terminationHandler = { done.resume(returning: $0.terminationStatus) }
      do { try p.run() } catch { p.terminationHandler = nil; done.resume(returning: -1) }
    }
  }
}
