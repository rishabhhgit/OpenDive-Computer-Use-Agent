import Combine
import SwiftUI

/// In the newest SDK `@State` is a macro that only Xcode can expand. This names the property wrapper itself, so Apple's command line tools are enough.
typealias Kept = SwiftUI.State

struct Choice: Identifiable, Equatable { let id: String, title: String; var detail = "" }
struct Ask: Equatable { let id: String, title: String, detail: String, choices: [Choice] }
/// One of the companies whose AI can do the work, and whether you are signed in there.
struct Account: Identifiable, Hashable {
  /// checking, unknown, missing (its program is not installed), out, in, signing, installing or leaving
  let id: String, title: String, company: String, state: String, detail: String, problem: Bool
  /// What to know before each of these. Empty: nothing.
  let install: String, signin: String, signout: String
  /// The kinds of accounts its sign-in offers, if there is a choice.
  var ways: [Way] = []
  struct Way: Hashable { let id: String, title: String }
  var ready: Bool { ["checking", "unknown", "in"].contains(state) }
  var busy: Bool { ["checking", "signing", "installing", "leaving"].contains(state) }
}
struct Review: Equatable { let text: String, until: Date, seconds: Double }
/// The second listener: none (not on this Mac), off, missing (it comes when you talk), loading, ready or error.
struct Ears: Equatable { var state = "none", part = 0.0, text = "" }
/// How it is going with a newer version of the app. The engine looks for it, downloads it and builds it, see engine/update.ts.
struct Update: Equatable {
  /// off (this copy gets no updates), idle, checking, current, getting, ready, restarting or error
  var state = "off"
  /// The newer version, and what went wrong.
  var version = "", text = ""
  var ready: Bool { state == "ready" }
  var busy: Bool { ["checking", "getting", "restarting"].contains(state) }
  /// The version that is running.
  static let own = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
}

/// Everything there is to show. The words you say are never kept here: while it listens, you only see that it hears you.
@MainActor final class Board: ObservableObject {
  enum Phase { case starting, stuck, setup, asking, working, listening, idle }
  /// What can open under the bar.
  enum Card { case review, question, answer, notice, drawn }
  /// The pages of the window. The first one is there as long as something is missing.
  enum Desk: String, CaseIterable { case setup = "Setup", home = "Home", accounts = "Accounts", look = "Pet and look", settings = "Settings" }
  /// What has to be done once before it can start, in this order.
  enum Step { case account, access, screen, control }

  // What the agent is doing.
  @Published var connected = false
  /// It could not be started, and trying again waits for you.
  @Published var stuck = false
  /// idle, running, waiting (for your answer) or error
  @Published var status = "idle"
  /// The current step in a few words, for example "Opening Safari".
  @Published var doing = ""
  /// The answer, as Markdown.
  @Published var reply = ""
  /// A short message from the app itself.
  @Published var notice = ""
  /// You are using the mouse or keyboard, so the agent waits.
  @Published var you = false
  @Published var ask: Ask?
  @Published var review: Review?

  // Listening and typing.
  @Published var mic = false
  /// Someone is speaking right now.
  @Published var hearing = false
  /// True for a moment after an instruction was understood.
  @Published var heard = false
  /// It reads its answer to you.
  @Published var speaking = false
  @Published var ears = Ears()
  @Published var draft = ""
  /// The bar is open for you to write in.
  @Published var writing = false

  // Where the logo is on the screen.
  /// It is there, or on its way out.
  @Published var up = false
  /// macOS shows it. On a locked or sleeping screen nothing has to be drawn.
  @Published var seen = true
  /// The pointer is over it.
  @Published var over = false
  /// Cards open above the bar, because there is not enough room below.
  @Published var above = false
  /// How high a card may get, and how far it is from the middle of the logo to the edges of the screen.
  @Published var room: CGFloat = 520
  @Published var toLeft: CGFloat = 700
  @Published var toRight: CGFloat = 700
  /// The bar is that much higher than one line, because you are writing a longer text.
  @Published var extra: CGFloat = 0
  /// The card's window is there, so the card can open.
  @Published var open = false
  /// You have moved it away from its usual place.
  @Published var moved = false

  // Permissions macOS gives.
  @Published var screen = true
  @Published var control = true
  @Published var micAllowed = true
  /// You have allowed the screen, but macOS tells that only to an app that is opened again.
  @Published var reopen = false

  // What you have made your own.
  @Published var me = Personal()
  /// The pet has fallen asleep, because nothing has happened for a while.
  @Published var asleep = false
  /// The pet is out on the screen, next to the agent's pointer.
  @Published var away = false

  // The window.
  @Published var desk = Desk.home
  /// Somebody can see it, and it is the one you are using.
  @Published var deskSeen = false
  @Published var deskKey = false
  /// What you asked for since the app was opened, the newest last. Never saved.
  @Published var log: [Entry] = []

  // Settings.
  @Published var accounts: [Account] = []
  /// What was pressed for an account and still needs a yes, for example "gemini signin".
  @Published var confirm = ""
  @Published var agent = "claude"
  /// fast or smart
  @Published var model = "fast"
  /// deliberate, balanced or fast
  @Published var speed = "balanced"
  /// none, screen (limited) or full
  @Published var access = "none"
  @Published var shortcut = "ctrl+space"
  @Published var instructions = ""
  /// The agent has drawn something on the screen that is still there.
  @Published var drawn = false
  @Published var update = Update()

  /// What you pressed, and its value.
  var act: (String, String) -> Void = { _, _ in }

  var working: Bool { status == "running" || status == "waiting" }
  /// Nobody is signed in with the AI you chose, so nothing can be done yet.
  var signedOut: Bool { accounts.first { $0.id == agent }.map { !$0.ready } ?? false }
  var missing: [Step] {
    let all: [(step: Step, open: Bool)] = [(.account, signedOut), (.access, access == "none"), (.screen, !screen), (.control, !control)]
    return all.filter(\.open).map(\.step)
  }
  var phase: Phase {
    if !connected { return stuck ? .stuck : .starting }
    if review != nil || question != nil { return .asking }
    return working ? .working : !missing.isEmpty ? .setup : mic ? .listening : .idle
  }
  /// How much it may do is asked in the window, together with everything else that is needed once.
  var question: Ask? { ask.flatMap { $0.id == "access" ? nil : $0 } }
  var card: Card? {
    if review != nil { return .review }
    if question != nil { return .question }
    if phase == .starting { return nil }
    // The pages of the window show such messages themselves.
    return !reply.isEmpty ? .answer : !notice.isEmpty && !deskKey ? .notice : drawn ? .drawn : nil
  }
  var theme: Theme { Theme.named(me.theme) }
  /// What the pet feels like.
  var mood: Life.Mood {
    if phase == .asking { return .asking }
    if status == "error" || phase == .stuck { return .sad }
    if working { return you ? .watching : .busy }
    if mic { return hearing ? .hearing : .listening }
    return asleep ? .asleep : .idle
  }
  /// What OpenDive itself does.
  var spirit: Spirit.Mood {
    switch phase {
    case .stuck: return .sad
    case .asking: return .waiting
    case .working: return you ? .waiting : .working
    case .listening: return speaking ? .speaking : .listening
    case .starting, .setup, .idle: return speaking ? .speaking : status == "error" ? .sad : asleep ? .asleep : .rest
    }
  }
  /// Stands in the empty text field.
  var hint: String { working ? "Change direction…" : me.who.isEmpty ? "What should I do?" : "Hi \(me.who), what should I do?" }
  /// The one line under the logo.
  var headline: String {
    switch phase {
    case .starting: return "Starting…"
    case .stuck: return "Could not start"
    case .setup: return missing.count == 1 ? "One step to go" : "\(missing.count) steps to go"
    case .asking: return review != nil ? "Is this right?" : "Needs your answer"
    case .working: return heard ? "Got it" : you ? "Waiting for you…" : doing.isEmpty ? "Thinking…" : doing
    case .listening: return heard ? "Got it" : "Listening"
    case .idle: return hint
    }
  }
}

/// What the agent is at right now. The engine says it before every step, see engine/computer.ts, and the logo and the pet show it.
enum Job: String, CaseIterable { case think, look, open, click, type, key, scroll, drag, draw, hover, wait, oops, offline }
/// What is going on around them: late at night, a battery that is nearly empty, a Mac that is hot, no internet.
struct Air: Equatable { var late = false, tired = false, hot = false, offline = false }

/// How loud you are, from 0 to 1. It changes many times a second, so it is kept apart from the rest: only the logo and the pet follow it.
@MainActor final class Meter {
  private(set) var level = 0.0
  func add(_ v: Float) { level = Double(max(0, min(1, v))) }
  func clear() { level = 0 }
}

/// "ctrl+space" as macOS writes it: ⌃Space
func pretty(_ shortcut: String) -> String {
  shortcut.split(separator: "+").map { ["ctrl": "⌃", "option": "⌥", "shift": "⇧", "cmd": "⌘"][String($0)] ?? String($0).capitalized }.joined()
}
