import SwiftUI

// The pages of the window: getting it ready, the accounts, the pet and the look, and the settings.

/// A page with a title. It scrolls as soon as the window is too small for it.
struct Page<C: View>: View {
  let title: String, about: String
  /// Who stands beside the title.
  var host: Logo?
  @ViewBuilder let content: C
  @Kept private var middle = CGPoint.zero
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 18) {
          VStack(alignment: .leading, spacing: 5) {
            Text(title).font(.system(size: 26, weight: .bold))
            Text(about).font(.system(size: 14)).lineSpacing(2).foregroundStyle(Tone.soft).fixedSize(horizontal: false, vertical: true)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          if let host { host.middle($middle).padding(.trailing, 8) }
        }
        .padding(.bottom, 20)
        content
      }
      .frame(maxWidth: 540, alignment: .leading)
      .padding(.horizontal, 32).padding(.top, 18).padding(.bottom, 32)
      .frame(maxWidth: .infinity)
    }
    .scrollBounceBehavior(.basedOnSize)
    .modifier(Follows(logo: host, middle: middle))
  }
}

private struct Line: View { var body: some View { Rectangle().fill(Tone.veil(0.08, 0.09)).frame(height: 0.75).padding(.leading, 16) } }

// MARK: Getting ready

/// What is needed once, in order. It stays until you close it, also after macOS has opened the app again.
struct SetupPage: View {
  @ObservedObject var b: Board
  let spirit: Spirit
  private var done: Bool { b.connected && b.missing.isEmpty }
  var body: some View {
    Page(title: done ? "You’re all set" : "Hi, I’m OpenDive", about: done ? "Click me at the top of the screen and say what to do, or type it. \(pretty(b.shortcut)) brings me from anywhere." : "Let’s get me ready. You do this once. After that I work whenever you call me.", host: Logo(spirit: spirit, theme: b.theme, mood: done ? .rest : b.spirit, side: 92, seen: b.deskSeen)) {
      VStack(spacing: 0) {
        Task(number: 1, title: "Your AI account", about: account, done: b.connected && !b.signedOut, now: now(.account)) { if b.connected && !b.signedOut { Pill("Change", .bare, small: true) { b.desk = .accounts } } }
        if b.signedOut { Accounts(b: b, first: true).padding(.leading, 42).padding(.trailing, 14).padding(.bottom, 14) }
        Line()
        Task(number: 2, title: "How much it may do", about: allowed, done: b.access != "none", now: now(.access)) { if b.access != "none" { Pill("Change", .bare, small: true) { b.desk = .settings } } }
        if b.access == "none" { access.padding(.leading, 50).padding(.trailing, 14).padding(.bottom, 16) }
        Line()
        Task(number: 3, title: "See the screen", about: b.reopen ? "Allowed. OpenDive has to be opened again to notice it." : "Screen Recording, so that it sees what you see", done: b.screen, now: now(.screen)) {
          if b.reopen { Pill("Reopen", .strong, small: true) { b.act("reopen", "") } } else { Pill("Allow", now(.screen) ? .strong : .soft, small: true) { b.act("allow", "screen") }.accessibilityLabel("Allow Screen Recording") }
        }
        Line()
        Task(number: 4, title: "Use the mouse and keyboard", about: "Accessibility, so that it can click and type", done: b.control, now: now(.control)) {
          Pill("Allow", now(.control) ? .strong : .soft, small: true) { b.act("allow", "control") }.accessibilityLabel("Allow Accessibility")
        }
        Line()
        Task(number: 5, title: "Hear you", about: "Microphone. Without it you type", done: b.micAllowed, now: done && !b.micAllowed) {
          Pill("Allow", done ? .strong : .soft, small: true) { b.act("allow", "mic") }.accessibilityLabel("Allow the microphone")
        }
      }
      .background { Box() }
      if !b.notice.isEmpty {
        HStack(alignment: .top, spacing: 12) {
          Notice(text: b.notice, problem: b.stuck || b.status == "error").padding(.top, 5).frame(maxWidth: .infinity, alignment: .leading)
          if b.stuck { Pill("Try again", .strong, small: true) { b.act("again", "") } }
        }
        .padding(.horizontal, 4).padding(.top, 14)
      }
      if !b.screen || !b.control {
        Text("Turn on “OpenDive” in the list that opens. If macOS closes the app for it, it comes back to this page by itself.")
          .font(.system(size: 13)).lineSpacing(2).foregroundStyle(Tone.soft).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 4).padding(.top, 16)
      }
      Button { b.act("start", "") } label: { Text(done ? "Start" : "Finish later").font(.system(size: 15, weight: .semibold)).frame(maxWidth: .infinity).frame(height: 40) }
        .buttonStyle(Press(kind: done ? .strong : .soft, radius: 20)).padding(.top, 20).accessibilityLabel(done ? "Start" : "Finish later")
    }
    .animation(.easeOut(duration: 0.2), value: b.missing)
  }
  private func now(_ s: Board.Step) -> Bool { b.connected && b.missing.first == s }
  private var account: String { b.accounts.first { $0.id == b.agent }.map { b.signedOut ? $0.state == "checking" ? "Looking for one on this Mac…" : "Whose AI does the thinking" : "\($0.title). \($0.detail)" } ?? "Whose AI does the thinking" }
  private var allowed: String { b.access == "full" ? "Everything you ask for, in any app" : b.access == "screen" ? "It asks before Terminal, System Settings and code apps" : "You are asked only this once" }
  private var access: some View {
    VStack(alignment: .leading, spacing: 8) {
      way("full", "Complete access", "Does what you say, in any app, without asking", .strong)
      way("screen", "Limited access", "Asks before Terminal, System Settings and code apps", .soft)
      Text("It sees your screen and uses your mouse and keyboard. Pictures of the screen go to \(b.accounts.first { $0.id == b.agent }?.title ?? "the AI you chose"). Text on a page can try to trick it, so stay nearby.")
        .font(.system(size: 12)).lineSpacing(2).foregroundStyle(Tone.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 2)
    }
  }
  private func way(_ id: String, _ title: String, _ about: String, _ kind: Press.Kind) -> some View {
    Button { b.act("access", id) } label: {
      VStack(alignment: .leading, spacing: 2) { Text(title).font(.system(size: 14, weight: .semibold)); Text(about).font(.system(size: 13)).opacity(0.8) }
        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 9)
    }
    .buttonStyle(Press(kind: kind, radius: 13)).accessibilityLabel("\(title). \(about)")
  }

  /// One thing to do. Its number turns into a check mark.
  private struct Task<C: View>: View {
    let number: Int, title: String, about: String, done: Bool, now: Bool
    @ViewBuilder let button: C
    var body: some View {
      HStack(spacing: 12) {
        ZStack {
          if done { Circle().fill(Tone.mint); Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Tone.onFull) }
          else { Circle().fill(now ? Tone.full : Tone.veil(0.08, 0.14)); Text("\(number)").font(.system(size: 12, weight: .bold)).foregroundStyle(now ? Tone.onFull : Tone.soft) }
        }
        .frame(width: 24, height: 24)
        VStack(alignment: .leading, spacing: 2) {
          Text(title).font(.system(size: 14, weight: .semibold))
          Text(about).font(.system(size: 13)).foregroundStyle(Tone.soft).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // The first two can be changed later. What macOS has allowed is done.
        if !done || number < 3 { button }
      }
      .padding(.horizontal, 14).padding(.vertical, 12)
      .accessibilityElement(children: .contain)
    }
  }
}

// MARK: Accounts

struct AccountsPage: View {
  @ObservedObject var b: Board
  var body: some View {
    Page(title: "Accounts", about: "Whose AI does the thinking. You can change it at any time.") {
      Accounts(b: b, first: false)
      if !b.notice.isEmpty { Notice(text: b.notice, problem: false).padding(.horizontal, 4).padding(.top, 16) }
      HStack(alignment: .top, spacing: 12) {
        Image(systemName: "lock.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(b.theme.accent).padding(.top, 1).accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 3) {
          Text("OpenDive never sees your password").font(.system(size: 13, weight: .semibold))
          Text("You sign in with your browser, and the company’s own program keeps that.").font(.system(size: 13)).lineSpacing(2).foregroundStyle(Tone.soft).fixedSize(horizontal: false, vertical: true)
        }
      }
      .padding(.horizontal, 6).padding(.top, 20)
    }
  }
}

struct Accounts: View {
  @ObservedObject var b: Board
  /// Before anything else can happen, signing in is the main thing on the page.
  let first: Bool
  var body: some View { VStack(spacing: first ? 0 : 10) { ForEach(b.accounts) { a in AccountRow(b: b, a: a, first: first) } } }
}

private struct AccountRow: View {
  @ObservedObject var b: Board
  let a: Account
  let first: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: first ? 12 : 14) {
        if first { mark.frame(width: 20, height: 20) } else { Emblem(symbol: ["claude": "asterisk", "codex": "circle.hexagongrid.fill", "gemini": "sparkle"][a.id] ?? "sparkles", side: 42, strong: used) }
        VStack(alignment: .leading, spacing: first ? 1 : 3) {
          HStack(spacing: 8) {
            Text(a.title).font(.system(size: first ? 14 : 15, weight: .semibold))
            if !first { if a.busy { Ring(tint: b.theme.accent, turning: true).frame(width: 13, height: 13).transition(.opacity) } else if used { Badge("In use", Tone.mint).transition(.opacity) } }
          }
          Text(a.detail).font(.system(size: 13)).foregroundStyle(a.problem ? Tone.amber : Tone.soft).lineLimit(2).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        button
      }
      .frame(minHeight: 38)
      // Anywhere on the row chooses an account that can be used.
      .contentShape(Rectangle()).onTapGesture { if a.ready && !chosen { b.act("agent", a.id) } }
      if let q = question {
        VStack(alignment: .leading, spacing: 10) {
          Text(q.text).font(.system(size: 13)).lineSpacing(2).foregroundStyle(Tone.body).fixedSize(horizontal: false, vertical: true)
          Even(gap: 8) {
            Button { b.confirm = "" } label: { WideLabel("Not now") }.buttonStyle(Press(kind: q.yes.count > 1 ? .bare : .soft)).help("Not now").accessibilityLabel("Not now")
            ForEach(q.yes, id: \.title) { y in
              Button { b.confirm = ""; b.act(q.what, y.value) } label: { WideLabel(y.title) }.buttonStyle(Press(kind: y.value == q.yes[0].value ? .strong : .soft)).help(y.title).accessibilityLabel(y.title)
            }
          }
        }
        .padding(.leading, first ? 32 : 0).padding(.top, first ? 8 : 12).padding(.bottom, first ? 8 : 2)
        .transition(.opacity)
      }
    }
    .padding(.horizontal, first ? 8 : 14).padding(.vertical, first ? 7 : 13)
    .background { if !first { Box(radius: 18).overlay { Soft(radius: 18).strokeBorder(b.theme.accent.opacity(used ? 0.75 : 0), lineWidth: 1.5) } } }
    .animation(.easeOut(duration: 0.18), value: b.confirm)
    .accessibilityElement(children: .contain).accessibilityLabel("\(a.title), \(a.detail)")
    .accessibilityAddTraits(chosen && a.ready ? .isSelected : [])
  }

  private var chosen: Bool { a.id == b.agent }
  /// It is chosen, and you are signed in there.
  private var used: Bool { chosen && a.state == "in" }

  @ViewBuilder private var mark: some View {
    if a.busy {
      Ring(tint: a.state == "signing" ? b.theme.accent : Tone.soft, turning: true).frame(width: 16, height: 16).transition(.opacity)
    } else if chosen && a.ready {
      Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Tone.onFull)
        .frame(width: 20, height: 20).background { Circle().fill(Tone.mint) }.transition(.scale(scale: 0.6).combined(with: .opacity))
    } else {
      Circle().strokeBorder(Tone.veil(0.34, 0.36), lineWidth: 1.5).transition(.opacity)
    }
  }

  @ViewBuilder private var button: some View {
    switch a.state {
    case "out": pill("Sign in", first && a.id == b.agent ? .strong : .soft) { press("signin", a.signin) }
    case "missing": pill("Install", .soft) { press("install", a.install) }
    case "signing", "installing": pill("Cancel", .bare) { b.act("cancel", a.id) }
    case "in" where chosen && !first: pill("Sign out", .bare) { press("signout", a.signout) }
    case "in", "unknown": if !chosen { pill("Use", first ? .strong : .soft) { b.act("agent", a.id) } } else if a.state == "unknown" { pill("Sign in", .soft) { press("signin", a.signin) } }
    default: EmptyView()
    }
  }
  private func pill(_ title: String, _ kind: Press.Kind, _ action: @escaping () -> Void) -> some View {
    Pill(title, kind, small: true, action: action).help("\(title): \(a.title)").accessibilityLabel("\(title): \(a.title)").transition(.opacity)
  }
  /// Asks first if there is something to know or to choose.
  private func press(_ what: String, _ know: String) { if know.isEmpty { b.act(what, a.id) } else { b.confirm = b.confirm == "\(a.id) \(what)" ? "" : "\(a.id) \(what)" } }
  private var question: (what: String, text: String, yes: [(title: String, value: String)])? {
    switch b.confirm {
    case "\(a.id) signin" where a.state == "out" || a.state == "unknown": return ("signin", a.signin, a.ways.isEmpty ? [("Continue", a.id)] : a.ways.map { ($0.title, "\(a.id) \($0.id)") })
    case "\(a.id) install" where a.state == "missing": return ("install", a.install, [("Download and install", a.id)])
    case "\(a.id) signout" where a.state == "in": return ("signout", a.signout, [("Sign out", a.id)])
    default: return nil
    }
  }
}

// MARK: Settings

struct SettingsPage: View {
  @ObservedObject var b: Board
  @Kept private var text = ""
  @FocusState private var writing: Bool

  var body: some View {
    Page(title: "Settings", about: "How carefully it thinks, how much it may do, and how you call it.") {
      VStack(spacing: 0) {
        Row("Thinking", "Careful is slower and better at hard tasks") { Segments(name: "Thinking", options: [("fast", "Fast"), ("smart", "Careful")], value: b.model) { b.act("model", $0) } }
        Line()
        Row("Mouse", "How fast it moves the pointer") { Segments(name: "Mouse speed", options: [("deliberate", "Calm"), ("balanced", "Balanced"), ("fast", "Fast")], value: b.speed) { b.act("speed", $0) } }
        Line()
        Row("Access", b.access == "full" ? "It does what you say, in any app" : b.access == "screen" ? "It asks before Terminal, System Settings and code apps" : "It does nothing on this Mac") { Segments(name: "Access", options: [("full", "Complete"), ("screen", "Limited"), ("none", "Off")], value: b.access) { b.act("access", $0) } }
        Line()
        if b.ears.state != "none" {
          Row("Listens twice", twice) { Segments(name: "Listens twice", options: [("on", "On"), ("off", "Off")], value: b.ears.state == "off" ? "off" : "on") { b.act("ears", $0) } }
          Line()
        }
        Row("Reads aloud", "Answers to what you said, in your language") { Segments(name: "Reads aloud", options: [("yes", "When I speak"), ("no", "Never")], value: b.aloud ? "yes" : "no") { b.act("aloud", $0) } }
        Line()
        Row("Shortcut", "Brings it from any app") { Segments(name: "Shortcut", options: ["ctrl+space", "ctrl+option+space", "shift+cmd+space", "shift+cmd+k"].map { ($0, pretty($0)) }, value: b.shortcut) { b.act("shortcut", $0) } }
        Line()
        Row("Version \(Update.own)", version) { newest }
      }
      .background { Box() }
      if !b.notice.isEmpty { Notice(text: b.notice, problem: true).font(.system(size: 13)).padding(.horizontal, 4).padding(.top, 14).transition(.opacity) }
      Text("Your own instructions").font(.system(size: 14, weight: .semibold)).padding(.leading, 4).padding(.top, 24).padding(.bottom, 8)
      TextEditor(text: $text)
        .font(.system(size: 14)).lineSpacing(2).scrollContentBackground(.hidden).focused($writing)
        .overlay(alignment: .topLeading) {
          if text.isEmpty { Text("For example: use Apple Mail for email").font(.system(size: 14)).foregroundStyle(Tone.soft).padding(.leading, 5).allowsHitTesting(false) }
        }
        .padding(.horizontal, 9).padding(.vertical, 11)
        .frame(height: 96)
        .background { Well(radius: 16, on: writing) }
        .accessibilityLabel("Your own instructions")
      Pill("Quit OpenDive") { save(); b.act("quit", "") }.padding(.top, 24)
    }
    .onAppear { text = b.instructions }
    .onChange(of: b.instructions) { if !writing { text = b.instructions } }
    .onChange(of: writing) { if !writing { save() } }
    .onReceive(NotificationCenter.default.publisher(for: NSWindow.didResignKeyNotification)) { _ in if writing { save() } }
    .onDisappear(perform: save)
  }
  private func save() { if text != b.instructions { b.act("instructions", text) } }

  private var twice: String {
    switch b.ears.state {
    case "off": return "A second listener catches what the first one mishears. Loads 750 MB once"
    case "missing": return "Comes when you talk the next time, but not over a phone's hotspot. 750 MB, once"
    case "loading": return "Loading the second listener: \(Int(b.ears.part * 100)) %. You can talk meanwhile"
    case "error": return b.ears.text + " Press On to try again"
    default: return "Two listeners on this Mac: one catches what the other mishears"
    }
  }
  private var version: String {
    let u = b.update
    switch u.state {
    case "off": return "This copy does not get updates"
    case "checking": return "Looking for a newer one…"
    case "current": return "This is the newest one"
    case "getting": return "Getting \(u.version) ready. You can go on"
    case "ready": return b.working ? "\(u.version) is ready, once the task is done" : "\(u.version) is ready"
    case "restarting": return "Restarting…"
    case "error": return u.text
    default: return "New ones come by themselves"
    }
  }
  @ViewBuilder private var newest: some View {
    if b.update.busy { Ring(tint: b.theme.accent, turning: true).frame(width: 16, height: 16).padding(.trailing, 6) }
    else if b.update.ready { Pill("Restart to Update", .strong, small: true) { b.act("update", "restart") }.disabled(b.working) }
    else if b.update.state != "off" { Pill(b.update.state == "error" ? "Try again" : "Check for Updates", small: true) { b.act("update", "check") } }
  }
}

// MARK: The pet and the look

struct LookPage: View {
  @ObservedObject var b: Board
  let life: Life

  var body: some View {
    let me = b.me, has = !me.pet.isEmpty
    Page(title: "Pet and look", about: "A little company while it works, the colour of the logo and the glass, and what it calls you.") {
      Stage(b: b, life: life)
      Even(gap: 2) {
        Cell(name: "No pet", on: !has) { b.me.pet = "" } label: { Image(systemName: "circle.slash").font(.system(size: 18, weight: .medium)).foregroundStyle(Tone.soft).frame(width: 44, height: 44) }
        ForEach(Species.all) { s in
          Cell(name: s.title, on: me.pet == s.id) {
            if me.pet == s.id { return life.trick() }
            b.me.pet = s.id; b.me.coat = 0; life.play(.hello)
          } label: { PetFace(me: { var p = Personal(); p.pet = s.id; p.coat = me.pet == s.id ? me.coat : 0; return p }()).frame(width: 48, height: 48) }
        }
      }
      .padding(.top, 10)
      if has {
        Even(gap: 2) {
          ForEach(Personal.extras, id: \.id) { e in
            Cell(name: e.title, on: me.extra == e.id) { b.me.extra = e.id; life.play(.jump) } label: { PetFace(me: { var p = me; p.extra = e.id; return p }()).frame(width: 48, height: 48) }
          }
        }
        .padding(.top, 5).transition(.opacity)
      }
      VStack(spacing: 0) {
        if has, let s = me.species {
          Row("Fur") { Dots(names: s.coats.indices.map { "Fur \($0 + 1)" }, colors: s.coats.map { [Color($0.main), Color(s.id == "panda" ? $0.dark : $0.light)] }, value: me.coat) { b.me.coat = $0; life.play(.spin) } }
          Line()
          Row("Its name") { Word(text: $b.me.name, hint: "Give it a name") }
          Line()
          Row("While it works") { Segments(name: "While it works", options: [("yes", "Swims along"), ("no", "Stays here")], value: me.swims ? "yes" : "no") { b.me.swims = $0 == "yes" } }
          Line()
        }
        Row("Glass") { Segments(name: "Glass", options: [("white", "White"), ("dark", "Dark")], value: me.glass) { b.me.glass = $0 } }
        Line()
        Row("Colour") { Dots(names: Theme.all.map(\.title), colors: Theme.all.map { [Color($0.wear.fur[4]), Color($0.wear.fur[2])] }, value: Theme.all.firstIndex(of: b.theme) ?? 0) { b.me.theme = Theme.all[$0].id } }
        Line()
        Row("Your name") { Word(text: $b.me.who, hint: "What should I call you?") }
      }
      .background { Box() }.padding(.top, 16)
    }
    .animation(.easeOut(duration: 0.18), value: has)
  }

  private struct Cell<L: View>: View {
    let name: String, on: Bool, action: () -> Void
    @ViewBuilder let label: L
    init(name: String, on: Bool, action: @escaping () -> Void, @ViewBuilder label: () -> L) { self.name = name; self.on = on; self.action = action; self.label = label() }
    @Environment(\.theme) private var theme
    var body: some View {
      Button(action: action) { label.frame(maxWidth: .infinity, minHeight: 54) }
        .buttonStyle(Press(kind: .bare, radius: 15))
        .background { Soft(radius: 15).fill(theme.accent.opacity(on ? 0.14 : 0)) }
        .overlay { Soft(radius: 15).strokeBorder(theme.accent.opacity(on ? 0.9 : 0), lineWidth: 1.5).allowsHitTesting(false) }
        .animation(.easeOut(duration: 0.15), value: on)
        .help(name).accessibilityLabel(name).accessibilityAddTraits(on ? .isSelected : [])
    }
  }
}

// MARK: What the pages are made of

private struct Row<C: View>: View {
  let name: String, about: String
  @ViewBuilder let content: C
  init(_ name: String, _ about: String = "", @ViewBuilder content: () -> C) { self.name = name; self.about = about; self.content = content() }
  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 2) {
        Text(name).font(.system(size: 14, weight: .medium))
        if !about.isEmpty { Text(about).font(.system(size: 12)).foregroundStyle(Tone.soft).fixedSize(horizontal: false, vertical: true) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      content.frame(width: 280, alignment: .trailing)
    }
    .padding(.leading, 16).padding(.trailing, 12).padding(.vertical, 9).frame(minHeight: 50)
  }
}

/// Colours to choose from.
private struct Dots: View {
  let names: [String], colors: [[Color]], value: Int, pick: (Int) -> Void
  var body: some View {
    HStack(spacing: 7) {
      Spacer(minLength: 0)
      ForEach(names.indices, id: \.self) { i in
        Button { pick(i) } label: {
          Circle().fill(LinearGradient(colors: colors[i], startPoint: .topLeading, endPoint: .bottomTrailing))
            .overlay { Circle().strokeBorder(Tone.veil(0.16, 0.3), lineWidth: 0.75) }
            .frame(width: 22, height: 22).padding(3.5)
            .overlay { Circle().strokeBorder(Tone.veil(i == value ? 0.88 : 0, i == value ? 0.95 : 0), lineWidth: 2) }
            .contentShape(Circle())
        }
        .buttonStyle(.plain).help(names[i]).accessibilityLabel(names[i]).accessibilityAddTraits(i == value ? .isSelected : [])
      }
    }
    .animation(.easeOut(duration: 0.15), value: value)
  }
}

/// One line to write in.
private struct Word: View {
  @Binding var text: String
  let hint: String
  @FocusState private var on: Bool
  var body: some View {
    TextField("", text: $text, prompt: Text(hint).foregroundStyle(Tone.hint)).textFieldStyle(.plain).font(.system(size: 14)).focused($on)
      .onChange(of: text) { if text.count > 24 { text = String(text.prefix(24)) } }
      .onSubmit { on = false }
      .padding(.horizontal, 12).frame(height: 32).background { Well(radius: 10, on: on) }.accessibilityLabel(hint)
  }
}

/// Where you write.
struct Well: View {
  let radius: CGFloat, on: Bool
  @Environment(\.theme) private var theme
  var body: some View {
    ZStack {
      Soft(radius: radius).fill(Tone.field(0.80, 0.24))
      Soft(radius: radius).strokeBorder(Tone.veil(0.12, 0.16), lineWidth: 1)
      Soft(radius: radius).strokeBorder(theme.accent.opacity(on ? 0.85 : 0), lineWidth: 1.5)
    }
    .animation(.easeOut(duration: 0.15), value: on)
  }
}

private struct Segments: View {
  let name: String, options: [(String, String)], value: String
  let pick: (String) -> Void
  @Namespace private var space
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    HStack(spacing: 0) {
      ForEach(options, id: \.0) { id, title in
        Segment(title: title, on: id == value, space: space) { pick(id) }.help(title).accessibilityLabel("\(name): \(title)").accessibilityAddTraits(id == value ? .isSelected : [])
      }
    }
    .padding(2).background { Capsule(style: .circular).fill(Tone.veil(0.07, 0.12)) }
    .animation(still ? nil : .spring(duration: 0.3, bounce: 0.18), value: value)
  }
}
/// One of several words, of which one counts.
struct Segment: View {
  let title: String, on: Bool, space: Namespace.ID
  /// Its height, and the space beside its word.
  var high: CGFloat = 28, side: CGFloat = 4
  let action: () -> Void
  @Kept private var hover = false
  var body: some View {
    Button(action: action) {
      Text(title).font(.system(size: 13, weight: on ? .semibold : .medium)).lineLimit(1).fixedSize()
        .foregroundStyle(on || hover ? Tone.ink : Tone.soft)
        .padding(.horizontal, side).frame(maxWidth: .infinity).frame(height: high)
        .background { if on { Capsule(style: .circular).fill(Tone.shine(1, 0.24)).shadow(color: .black.opacity(0.14), radius: 2, y: 1).matchedGeometryEffect(id: "on", in: space) } }
        .contentShape(Capsule(style: .circular))
    }
    .buttonStyle(.plain).onHover { hover = $0 }
  }
}
