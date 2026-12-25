import AppKit
import SwiftUI

// The window: everything that needs room. What you asked for today, getting it ready, your accounts, your pet and the settings.
// The agent works in whatever app is in front, and its pictures of the screen leave this app out. So this window gets out of the way
// as soon as the agent needs the screen, and the logo at the top shows how it is going.

/// One thing you asked for since the app was opened. Kept in memory only. What you said is never in it: spoken words are not shown anywhere.
struct Entry: Identifiable, Equatable {
  let id: Int, at: Date, spoken: Bool
  var asked: String
  var reply = ""
  /// running, done, stopped or error
  var state = "running"
}

struct DeskView: View {
  @ObservedObject var b: Board
  let m: Meter, life: Life, spirit: Spirit
  var body: some View {
    VStack(spacing: 0) {
      Tabs(b: b).frame(height: 52)
      ZStack {
        switch b.desk {
        case .setup: SetupPage(b: b, spirit: spirit).transition(.melt)
        case .home: Home(b: b, m: m, life: life, spirit: spirit).transition(.melt)
        case .accounts: AccountsPage(b: b).transition(.melt)
        case .look: LookPage(b: b, life: life).transition(.melt)
        case .settings: SettingsPage(b: b).transition(.melt)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      // What is scrolled fades out below the tabs instead of being cut off.
      .mask { VStack(spacing: 0) { LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: 18); Color.black } }
    }
    .foregroundStyle(Tone.ink).font(.system(size: 14))
    .background { Pane() }
    .ignoresSafeArea()
    .coordinateSpace(.stage)
    .environment(\.theme, b.theme).environment(\.colorScheme, b.me.scheme)
    .animation(.easeOut(duration: 0.18), value: b.desk)
  }
}

/// The glass of the whole window. The desktop shines through it a little, and its upper corner catches the colour you chose.
private struct Pane: View {
  @Environment(\.theme) private var theme
  @Environment(\.flat) private var flat
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceTransparency) private var solid
  var body: some View {
    let white = scheme == .light
    ZStack {
      if solid || flat { theme.base } else { Rectangle().fill(white ? theme.pale.opacity(0.78) : theme.glass.opacity(0.66)).glassEffect(.regular, in: Rectangle()) }
      RadialGradient(colors: [theme.light[0].opacity(white ? 0.20 : 0.12), .clear], center: UnitPoint(x: 0.5, y: -0.12), startRadius: 0, endRadius: 420)
    }
  }
}

private struct Tabs: View {
  @ObservedObject var b: Board
  @Namespace private var space
  @Environment(\.accessibilityReduceMotion) private var still
  /// The first page is only there while something is missing, or while you are on it. A dot on the settings tells that a newer version is ready there.
  private var all: [Board.Desk] { Board.Desk.allCases.filter { $0 != .setup || b.desk == .setup || !b.missing.isEmpty && b.connected } }
  var body: some View {
    HStack(spacing: 0) {
      HStack(spacing: 0) {
        ForEach(all, id: \.self) { t in
          Segment(title: t.rawValue, on: b.desk == t, space: space, high: 30, side: 14) { b.act("page", t.rawValue) }
            .overlay(alignment: .topTrailing) { if b.desk != t, t == .setup || t == .settings && b.update.ready { Circle().fill(t == .setup ? Tone.flame : b.theme.accent).frame(width: 6, height: 6).padding(.top, 7).padding(.trailing, 6) } }
            .fixedSize()
            .accessibilityAddTraits(b.desk == t ? .isSelected : [])
        }
      }
      .padding(3).background { Capsule(style: .circular).fill(Tone.veil(0.06, 0.12)) }
      .animation(still ? nil : .spring(duration: 0.32, bounce: 0.18), value: b.desk)
    }
    .frame(maxWidth: .infinity)
    .overlay(alignment: .trailing) { Close("Close the window", side: 26) { b.act("shut", "") }.padding(.trailing, 14) }
  }
}

private struct Home: View {
  @ObservedObject var b: Board
  let m: Meter, life: Life, spirit: Spirit
  @Kept private var text = ""
  @FocusState private var typing: Bool

  private var hello: String {
    let hour = Calendar.current.component(.hour, from: Date()), part = hour < 5 ? "Hello" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
    return b.me.who.isEmpty ? part : "\(part), \(b.me.who)"
  }
  private var line: String {
    switch b.phase {
    case .starting: return "Starting…"
    case .stuck: return b.notice
    case .setup: return b.missing.count == 1 ? "One step is left before it can start." : "\(b.missing.count) steps are left before it can start."
    case .working, .asking, .listening: return b.headline
    case .idle: return "I’m OpenDive. What should I do on your Mac?"
    }
  }

  var body: some View {
    GeometryReader { page in ScrollView { content.frame(minHeight: b.log.isEmpty ? page.size.height : nil) } }
    .scrollBounceBehavior(.basedOnSize)
    .modifier(Follows(logo: logo, middle: middle))
    .onAppear { typing = true }
  }
  /// In the middle of the window, until there is a list below it.
  private var content: some View {
    VStack(spacing: 0) {
      Button { spirit.hop(); b.act("desk-talk", b.mic ? "off" : "on") } label: { logo }
        .buttonStyle(Springy(spirit: spirit)).help(b.mic ? "Stop listening" : "Talk").accessibilityLabel(b.mic ? "Stop listening" : "Talk")
        .middle($middle)
      Text(hello).font(.system(size: 28, weight: .bold)).padding(.top, 10)
      Text(line).font(.system(size: 15)).foregroundStyle(Tone.soft).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.top, 5).contentTransition(.opacity)
      if b.connected, b.missing.isEmpty { facts.padding(.top, 14) }
      if b.phase == .setup { Pill("Finish the setup", .strong) { b.desk = .setup }.padding(.top, 16) }
      if b.phase == .stuck { Pill("Try again", .strong) { b.act("again", "") }.padding(.top, 16) }
      box.padding(.top, 36)
      if !b.log.isEmpty { Today(b: b).padding(.top, 28) }
    }
    .frame(maxWidth: 540)
    .padding(.horizontal, 32).padding(.top, 20).padding(.bottom, 40)
    .frame(maxWidth: .infinity)
  }
  /// Who thinks, how much it may do, and what brings it. Each leads to where you change it.
  private var facts: some View {
    HStack(spacing: 6) {
      if let a = b.accounts.first(where: { $0.id == b.agent }) { fact("sparkles", a.title, "Change the account", .accounts) }
      fact(b.access == "full" ? "checkmark.shield.fill" : "shield.lefthalf.filled", b.access == "full" ? "Complete access" : "Limited access", "Change how much it may do", .settings)
      fact("keyboard", pretty(b.shortcut), "Change the shortcut", .settings)
    }
  }
  private func fact(_ symbol: String, _ title: String, _ help: String, _ to: Board.Desk) -> some View {
    Button { b.act("page", to.rawValue) } label: {
      HStack(spacing: 6) { Image(systemName: symbol).font(.system(size: 11, weight: .semibold)).foregroundStyle(b.theme.accent); Text(title).font(.system(size: 12, weight: .medium)).lineLimit(1) }
        .padding(.horizontal, 11).frame(height: 26)
    }
    .buttonStyle(Press(kind: .soft, radius: 13)).help(help).accessibilityLabel("\(title). \(help)")
  }
  @Kept private var middle = CGPoint.zero
  private var logo: Logo { Logo(spirit: spirit, theme: b.theme, mood: b.spirit, side: 120, meter: b.mic ? m : nil, seen: b.deskSeen) }

  private var box: some View {
    HStack(alignment: .bottom, spacing: 8) {
      let hint = b.working ? "Change direction…" : "Type it, or click the microphone and say it"
      TextField(hint, text: $text, prompt: Text(hint).foregroundStyle(Tone.hint), axis: .vertical)
        .textFieldStyle(.plain).tint(b.theme.accent).font(.system(size: 16)).lineLimit(1...6).focused($typing)
        .onSubmit(send).padding(.leading, 18).padding(.vertical, 16)
      Group {
        if b.working && empty { Round("stop.fill", "Stop", side: 32) { b.act("stop", "") } }
        else if empty { Round(b.mic ? "stop.fill" : "mic.fill", b.mic ? "Stop listening" : "Say it. Hindi, English or both mixed", side: 32) { b.act("desk-talk", b.mic ? "off" : "on") } }
        else { Round("arrow.up", "Send", side: 32, action: send) }
      }
      .padding(.trailing, 10).padding(.bottom, 10)
    }
    .background { Well(radius: 24, on: typing) }
    .overlay(alignment: .topTrailing) { if !b.me.pet.isEmpty { Perch(b: b, life: life, m: m, size: 56, seen: b.deskSeen).offset(x: -26, y: -56 * Perch.high) } }
  }
  private var empty: Bool { text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  private func send() {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if t.isEmpty { return }
    text = ""; b.act("desk", t)
  }
}

/// What you asked for since the app was opened, the newest first.
private struct Today: View {
  @ObservedObject var b: Board
  private static let clock: DateFormatter = { let f = DateFormatter(); f.timeStyle = .short; f.dateStyle = .none; return f }()
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Text("Today").font(.system(size: 14, weight: .semibold)).padding(.leading, 4)
        Spacer(minLength: 0)
        Pill("Clear", .bare, small: true) { b.act("forget", "") }.help("Forget this list. It is never saved anyway")
      }
      ForEach(b.log.reversed()) { e in card(e) }
    }
  }
  private func mark(_ e: Entry) -> (String, Color) {
    switch e.state {
    case "done": return ("Done", Tone.mint)
    case "stopped": return ("Stopped", Tone.soft)
    case "error": return ("Did not work", Tone.amber)
    default: return (b.working ? "Working" : "Waiting", b.theme.accent)
    }
  }
  private func card(_ e: Entry) -> some View {
    let m = mark(e)
    return VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .center, spacing: 11) {
        Emblem(symbol: e.spoken ? "waveform" : "keyboard", side: 28)
        // What you said is not shown, only that you said something.
        Text(e.spoken ? "Spoken request" : e.asked).font(.system(size: 14, weight: .semibold)).lineLimit(4).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
        Spacer(minLength: 8)
        Badge(m.0, m.1)
        Text(Today.clock.string(from: e.at)).font(.system(size: 12)).foregroundStyle(Tone.soft)
      }
      if !e.reply.isEmpty { Blocks(text: e.reply).padding(.leading, 39) }
    }
    .padding(.horizontal, 14).padding(.vertical, 12)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background { Box() }
  }
}
