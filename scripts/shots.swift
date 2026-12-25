// Draws every state of the logo, its cards and the window into a picture, without showing anything on the screen. Run with: npm run pictures
import AppKit
import SwiftUI

/// The three accounts, each in the state given for it.
func three(_ claude: String = "in", _ chatgpt: String = "out", _ gemini: String = "missing", problem: String = "") -> [Account] {
  func one(_ id: String, _ title: String, _ company: String, _ program: String, _ state: String, _ plan: String) -> Account {
    let detail = ["in": plan, "out": "Not signed in", "missing": "Needs \(program) from \(company)", "signing": "Finish in your browser", "installing": "Installing. This can take a minute", "checking": "Checking…"][state] ?? ""
    let bad = !problem.isEmpty && state == "out"
    return Account(id: id, title: title, company: company, state: state, detail: bad ? problem : detail, problem: bad, install: "This downloads \(program) from \(company) and runs its installer.", signin: id == "claude" ? "Both open Anthropic’s own sign-in in Claude Code. An API account from the Claude Console is billed by use, and it is the kind Anthropic asks apps like this one to use. A Claude plan counts toward the limits of your plan." : id == "gemini" ? "With a personal account, Google may use what you say and pictures of your screen to improve its products, and people may review them. You can turn that off in the settings of Antigravity." : "", signout: "This also signs you out of \(program) in your terminal.", ways: id == "claude" ? [.init(id: "console", title: "API account"), .init(id: "plan", title: "Claude plan")] : [])
  }
  return [one("claude", "Claude", "Anthropic", "Claude Code", claude, "Signed in, Max plan"), one("codex", "ChatGPT", "OpenAI", "Codex", chatgpt, "Signed in"), one("gemini", "Gemini", "Google", "Antigravity CLI", gemini, "Signed in")]
}

func pet(_ kind: String, _ name: String = "", _ theme: String = "cream", who: String = "", glass: String = "white") -> Personal { var p = Personal(); p.pet = kind; p.name = name; p.theme = theme; p.who = who; p.glass = glass; return p }
let rich = """
## Your week

I looked at **Calendar** and *Mail*. This is what matters:

1. Send the slides to Asha before Tuesday noon, because the printer needs them a day earlier than last time
2. Book the train
   - the 07:15 is cheaper
   - the 09:40 has a table
3. Call the bank

> The meeting on Thursday has moved to 3 pm.

```
open -a Calendar
echo "a line of code that is clearly much longer than the box is wide, so it has to wrap"
```

Shall I send the slides now?
"""

@main struct Shots {
  @MainActor static func main() {
    _ = NSApplication.shared
    let out = CommandLine.arguments[1]
    let only = CommandLine.arguments.dropFirst(2)
    func wanted(_ name: String) -> Bool { only.isEmpty || only.contains { name.contains($0) } }
    func board(_ set: (Board) -> Void) -> Board {
      let b = Board()
      b.connected = true; b.access = "full"; b.up = true; b.accounts = three()
      set(b); b.open = b.card != nil
      return b
    }
    func draw<V: View>(_ v: V, _ size: CGSize?, _ b: Personal, _ name: String, wait: Double = 0.05, crop: (NSSize) -> NSRect = { NSRect(origin: .zero, size: $0) }) {
      let h = NSHostingView(rootView: v), z = size ?? h.fittingSize
      let w = NSWindow(contentRect: NSRect(origin: .zero, size: z), styleMask: .borderless, backing: .buffered, defer: false)
      w.appearance = NSAppearance(named: b.scheme == .dark ? .darkAqua : .aqua)
      w.contentView = h; h.frame = NSRect(origin: .zero, size: z); h.layoutSubtreeIfNeeded()
      // A long answer finds out a moment later that there is more below.
      RunLoop.main.run(until: Date().addingTimeInterval(wait))
      let part = crop(z), r = h.bitmapImageRepForCachingDisplay(in: part)!
      h.cacheDisplay(in: part, to: r)
      try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
    }
    /// The logo and its card, on a light and on a dark page, because they float above every app.
    func snap(_ name: String, _ set: (Board) -> Void) {
      if !wanted(name) { return }
      for (tone, back) in [("on-light", Color(red: 0.96, green: 0.96, blue: 0.97)), ("on-dark", Color(red: 0.13, green: 0.14, blue: 0.17))] {
        let b = board(set), m = Meter(), parts = Solid(), card = Solid()
        if b.mic { m.add(b.hearing ? 0.8 : 0) }
        // The two windows, as they lie on the screen.
        let low = OrbView.top + OrbView.high, all = b.above ? CardStand.size.height + low : low + CardStand.size.height, middle = OrbView.size.width / 2
        let shift = max(0, Size.card / 2 + 8 - b.toLeft) - max(0, Size.card / 2 + 8 - b.toRight), lift = b.above ? CardStand.size.height - CardStand.margin + Size.gap - OrbView.top : 0
        let below = b.above ? 0 : low + Size.gap - CardStand.margin
        let v = ZStack(alignment: .top) {
          back
          CardStand(b: b, solid: card).offset(x: shift, y: below)
          OrbView(b: b, m: m, life: Life(), spirit: Spirit(), solid: parts).offset(y: lift)
        }
        draw(v.frame(width: OrbView.size.width, height: all).environment(\.flat, true), CGSize(width: OrbView.size.width, height: all), b.me, "\(name)-\(tone)", wait: b.mic ? 0.25 : b.card == nil ? 0.05 : 0.45) { z in
          // Each of the two measures what it draws from its own corner.
          let bar = parts.parts.filter { $0.key != .gear || b.over }.values.map { $0.offsetBy(dx: 0, dy: lift) }, cards = card.parts.values.map { $0.offsetBy(dx: middle - CardStand.size.width / 2 + shift, dy: below) }
          let drawn = (bar + cards).reduce(CGRect(x: middle - 100, y: lift + OrbView.top, width: 200, height: 1)) { $0.union($1) }.insetBy(dx: -22, dy: -20).intersection(CGRect(origin: .zero, size: z))
          return drawn.integral
        }
      }
    }
    func desk(_ name: String, _ size: CGSize = CGSize(width: 680, height: 620), _ set: (Board) -> Void) {
      if !wanted(name) { return }
      let b = board(set)
      draw(DeskView(b: b, m: Meter(), life: Life(), spirit: Spirit()).environment(\.flat, true), size, b.me, name, wait: 0.4)
    }
    let days = [Entry(id: 1, at: Date().addingTimeInterval(-900), spoken: false, asked: "Open Safari and show the weather in Delhi", reply: "Done. Delhi is at **14 °C** with fog.", state: "done"),
                Entry(id: 2, at: Date().addingTimeInterval(-300), spoken: true, asked: "", reply: rich, state: "done"),
                Entry(id: 3, at: Date(), spoken: false, asked: "Make a new note with a shopping list\nand add oat milk", state: "running")]
    let use = Ask(id: "1", title: "Use Terminal on your computer", detail: "It wants to click and type in Terminal (window: zsh). This app can run commands.", choices: [Choice(id: "allow", title: "Allow"), Choice(id: "always", title: "Always allow"), Choice(id: "deny", title: "Do not allow")])
    let lines = (1...14).map { "\($0). A line of a longer answer, which has to scroll and stay easy to read." }.joined(separator: "\n")

    // The logo and its bar.
    snap("01-starting") { $0.connected = false }
    snap("02-could-not-start") { $0.connected = false; $0.stuck = true; $0.notice = "Node.js was not found. Install it from nodejs.org, then open the app again." }
    snap("03-setup") { $0.screen = false; $0.control = false }
    snap("04-idle") { _ in }
    snap("04b-no-pet") { $0.me.pet = "" }
    snap("04c-pointer-over") { $0.over = true }
    snap("04d-your-name") { $0.me.who = "Asha" }
    snap("05-typing") { $0.writing = true; $0.draft = "Open Notes and start a shopping list" }
    snap("05b-typing-empty") { $0.writing = true }
    snap("05c-typing-long") { $0.writing = true; $0.draft = "Open Notes and start a shopping list with oat milk, bread, six eggs and some of the coffee that I bought last time, then send it to Asha" }
    snap("06-listening") { $0.mic = true }
    snap("07-hearing") { $0.mic = true; $0.hearing = true }
    snap("08-got-it") { $0.mic = true; $0.heard = true }
    snap("09-working") { $0.status = "running"; $0.doing = "Opening Safari" }
    snap("10-working-listening") { $0.status = "running"; $0.doing = "Typing the address of the weather page"; $0.mic = true; $0.hearing = true }
    snap("11-your-mouse") { $0.status = "running"; $0.you = true; $0.mic = true }
    snap("11b-change-direction") { $0.status = "running"; $0.doing = "Opening Safari"; $0.writing = true; $0.draft = "use Chrome instead" }
    snap("11c-long-step") { $0.status = "running"; $0.doing = "Safari me Delhi ke mausam ka page khol raha hoon aur padh raha hoon"; $0.over = true }
    // The cards.
    snap("12-review") { $0.status = "running"; $0.doing = "Sending the email"; $0.mic = true; $0.review = Review(text: "Send this email to Asha?", until: Date().addingTimeInterval(3), seconds: 4) }
    snap("13-question") { $0.status = "waiting"; $0.doing = "Waiting for you"; $0.ask = use }
    snap("13b-question-long") { $0.status = "waiting"; $0.ask = Ask(id: "1", title: "Use WhatsApp on your computer", detail: String(repeating: "It wants to read the last messages of a chat and answer one of them. ", count: 9), choices: use.choices) }
    snap("14-answer") { $0.reply = "Delhi is at **14 °C** with fog. It gets up to 21 °C today." }
    snap("15-answer-listening") { $0.mic = true; $0.reply = "Safari me Delhi ka mausam khul gaya hai: abhi **14 °C** aur kohra." }
    snap("16-long-answer") { $0.reply = lines }
    snap("16b-rich-answer") { $0.reply = rich }
    snap("16c-hindi-answer") { $0.mic = true; $0.reply = "सफ़ारी में दिल्ली का मौसम खुल गया है। अभी **14 °C** है और कोहरा है।" }
    snap("16d-writing-answer") { $0.status = "running"; $0.doing = "Reading the page"; $0.reply = "The page lists four trains to Agra today. The first one leaves at 07:15 and is the cheapest.\n\nThe second" }
    snap("17-problem") { $0.status = "error"; $0.notice = "Claude has reached its limit: your 5-hour limit resets at 6 pm." }
    snap("18-notice") { $0.mic = true; $0.notice = "Getting Hindi and English ready…" }
    snap("19-drawn") { $0.drawn = true }
    // Where it is.
    snap("20-left-edge") { $0.toLeft = 40; $0.over = true; $0.reply = "Delhi is at **14 °C** with fog." }
    snap("21-right-edge") { $0.toRight = 40; $0.over = true; $0.reply = "Delhi is at **14 °C** with fog." }
    snap("22-low") { $0.above = true; $0.reply = "Delhi is at **14 °C** with fog. It gets up to 21 °C today.\n\nTomorrow it is a little warmer." }
    // Dark glass, the pets and the colours.
    snap("30-dark-idle") { $0.me = pet("otter", glass: "dark") }
    snap("31-dark-listening") { $0.me = pet("cat", "", "violet", glass: "dark"); $0.mic = true; $0.hearing = true }
    snap("32-dark-answer") { $0.me = pet("otter", glass: "dark"); $0.reply = rich }
    snap("33-dark-question") { $0.me = pet("otter", glass: "dark"); $0.status = "waiting"; $0.ask = use }
    snap("34-dark-typing") { $0.me = pet("otter", glass: "dark"); $0.writing = true; $0.draft = "Open Notes and start a shopping list" }
    for (i, s) in Species.all.enumerated() { snap("35-pet-\(s.id)") { $0.me = pet(s.id, "", Theme.all[i % Theme.all.count].id) } }
    snap("36-pet-working") { $0.me = pet("otter"); $0.status = "running"; $0.doing = "Opening Safari" }
    snap("37-pet-away") { $0.me = pet("otter"); $0.status = "running"; $0.doing = "Opening Safari"; $0.away = true }

    // The window.
    desk("40-desk-home") { $0.me = pet("otter", "Momo", who: "Rishabh") }
    desk("41-desk-today") { $0.me = pet("fox", "Kit", "violet"); $0.log = days; $0.status = "running"; $0.doing = "Opening Notes" }
    desk("42-desk-need") { $0.screen = false; $0.control = false }
    desk("43-desk-accounts") { $0.desk = .accounts; $0.accounts = three("in", "out", "missing") }
    desk("43b-desk-sign-in") { $0.desk = .accounts; $0.accounts = three("out", "in", "missing"); $0.confirm = "claude signin" }
    desk("44-desk-look") { $0.desk = .look; $0.me = pet("panda", "Bao", "lagoon", who: "Asha") }
    desk("44b-desk-no-pet") { $0.desk = .look; $0.me.pet = "" }
    desk("45-desk-settings") { $0.desk = .settings; $0.instructions = "Use Apple Mail for email."; $0.ears = Ears(state: "ready", part: 0, text: "") }
    desk("45a-desk-settings-ears") { $0.desk = .settings; $0.ears = Ears(state: "loading", part: 0.42, text: "") }
    desk("45b-desk-settings-notice") { $0.desk = .settings; $0.notice = "⌃Space is also used by macOS. Choose another shortcut in the settings." }
    desk("45c-desk-settings-update") { $0.desk = .settings; $0.update = Update(state: "ready", version: "1.1.0") }
    desk("45d-desk-settings-getting") { $0.desk = .settings; $0.update = Update(state: "getting", version: "1.1.0") }
    desk("45e-desk-settings-failed") { $0.desk = .settings; $0.update = Update(state: "error", text: "There is no connection to the updates. Try again later.") }
    desk("45f-desk-home-update") { $0.me = pet("otter", "Momo", who: "Asha"); $0.update = Update(state: "ready", version: "1.1.0") }
    desk("46-desk-home-dark") { $0.me = pet("otter", "Momo", who: "Asha", glass: "dark") }
    desk("47-desk-look-dark") { $0.desk = .look; $0.me = pet("cat", "Miso", "violet", glass: "dark") }
    desk("48-desk-setup-account") { $0.desk = .setup; $0.access = "none"; $0.screen = false; $0.control = false; $0.micAllowed = false; $0.accounts = three("out", "out", "missing") }
    desk("48b-desk-setup-access") { $0.desk = .setup; $0.access = "none"; $0.screen = false; $0.control = false; $0.micAllowed = false }
    desk("48c-desk-setup-screen") { $0.desk = .setup; $0.screen = false; $0.control = false; $0.micAllowed = false }
    desk("48d-desk-setup-reopen") { $0.desk = .setup; $0.screen = false; $0.reopen = true }
    desk("48e-desk-setup-done") { $0.desk = .setup }
    desk("48f-desk-setup-stuck") { $0.desk = .setup; $0.connected = false; $0.stuck = true; $0.accounts = []; $0.notice = "Node.js was not found. Install it from nodejs.org, then open the app again." }
    desk("49-desk-small", CGSize(width: 580, height: 400)) { $0.desk = .settings }
    desk("49b-desk-small-home", CGSize(width: 580, height: 400)) { $0.me = pet("otter", who: "Asha") }
    desk("49c-desk-setup-dark") { $0.desk = .setup; $0.screen = false; $0.control = false; $0.micAllowed = false; $0.me = pet("otter", glass: "dark") }

    // All the pets, for the README.
    if wanted("50-pets") {
      let extras = ["mask", "none", "scarf", "glasses", "bow", "crown", "phones", "flower"]
      draw(HStack(spacing: 14) { ForEach(Array(Species.all.enumerated()), id: \.offset) { i, s in
        VStack(spacing: 8) { PetFace(me: { var p = pet(s.id); p.extra = extras[i % extras.count]; return p }()).frame(width: 84, height: 84); Text(s.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(Tone.body) }
      } }.padding(26).background(Theme.all[0].pale).environment(\.colorScheme, .light), nil, pet("otter"), "50-pets", wait: 0.2)
    }
    // The logo in every colour, and what it does.
    if wanted("51-logo") {
      let moods: [(String, Spirit.Mood)] = [("Hello", .rest), ("Listening", .listening), ("Asking you", .waiting), ("Asleep", .asleep), ("Sorry", .sad)]
      let jobs: [(String, Job)] = [("Thinking", .think), ("Reading", .look), ("Opening", .open), ("Clicking", .click), ("Typing", .type), ("Drawing", .draw), ("Waiting", .wait), ("Oops", .oops), ("No internet", .offline)]
      draw(VStack(spacing: 34) {
        HStack(spacing: 26) { ForEach(moods, id: \.0) { n, m in VStack(spacing: 8) { Logo(spirit: Spirit(), theme: Theme.all[0], mood: m, side: 110, meter: { let x = Meter(); x.add(0.7); return x }()); Text(n).font(.system(size: 13, weight: .semibold)).foregroundStyle(Tone.body) } } }
        HStack(spacing: 16) { ForEach(jobs, id: \.0) { n, j in VStack(spacing: 8) { Logo(spirit: { let s = Spirit(); s.at(j); return s }(), theme: Theme.all[0], mood: .working, side: 84); Canvas { c, s in var g = c; g.scaleBy(x: s.width / 100, y: s.width / 100); Portrait(me: pet("otter"), theme: Theme.all[0]).draw(g, Pose.still(.busy, j)) }.frame(width: 66, height: 70); Text(n).font(.system(size: 13, weight: .semibold)).foregroundStyle(Tone.body) } } }
        HStack(spacing: 22) { ForEach(Theme.all) { t in VStack(spacing: 8) { Logo(spirit: Spirit(), theme: t, mood: .rest, side: 84); Text(t.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(Tone.body) } } }
      }.padding(26).background(.white).environment(\.colorScheme, .light).environment(\.flat, true), nil, pet("otter"), "51-logo", wait: 0.2)
    }
  }
}
