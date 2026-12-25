import SwiftUI

// What opens at the bar when there is something to say: an answer, a question, a step that is about to happen, or a problem.
// Each is one card. You can take it anywhere and move it together with the logo, it scrolls when it is long, and the cross in its corner always closes it.

/// The card's window. It is as large as a card can get, and only the card itself takes clicks.
struct CardStand: View {
  @ObservedObject var b: Board
  let solid: Solid
  @Environment(\.accessibilityReduceMotion) private var still
  /// How high a card may get at most, and the space around it for its shadow and for a bar that has grown.
  static let most: CGFloat = 560, margin: CGFloat = 24, size = CGSize(width: Size.card + 2 * margin, height: most + 2 * margin + 60)

  var body: some View {
    let edge: UnitPoint = b.above ? .bottom : .top
    ZStack(alignment: b.above ? .bottom : .top) {
      Color.clear
      if b.open, let k = b.card {
        CardView(b: b, kind: k).solid(solid, .card).offset(y: b.above ? -b.extra : b.extra)
          .transition(still ? .opacity : .asymmetric(insertion: .scale(scale: 0.92, anchor: edge).combined(with: .opacity), removal: .scale(scale: 0.96, anchor: edge).combined(with: .opacity).animation(.easeOut(duration: 0.14))))
      }
    }
    .padding(CardStand.margin)
    .frame(width: CardStand.size.width, height: CardStand.size.height)
    .foregroundStyle(Tone.ink).font(.system(size: 14))
    .animation(still ? .easeOut(duration: 0.15) : .spring(duration: 0.38, bounce: 0.18), value: state)
    .coordinateSpace(.stage)
    .environment(\.theme, b.theme).environment(\.colorScheme, b.me.scheme)
  }
  /// Everything that changes the layout, so that one spring moves it.
  private var state: [AnyHashable] { [b.open, b.card, b.reply, b.notice, b.drawn, b.above, b.room, b.extra, b.working] }
}

struct CardView: View {
  @ObservedObject var b: Board
  let kind: Board.Card

  var body: some View {
    let shape = Soft(radius: Size.corner)
    Wide(width: Size.card) { ZStack(alignment: .top) { content }.frame(maxWidth: .infinity, alignment: .top) }
      .clipShape(shape)
      .background { Glass(shape: shape, veil: 0.7) }
      .overlay { if let r = b.review { Countdown(review: r).allowsHitTesting(false) } }
      .contentShape(shape)
  }
  @ViewBuilder private var content: some View {
    switch kind {
    case .review: if let r = b.review { ReviewCard(b: b, review: r).transition(.melt) }
    case .question: if let a = b.question { QuestionCard(b: b, ask: a).transition(.melt) }
    case .answer: AnswerCard(b: b).transition(.melt)
    case .notice: NoticeCard(b: b).transition(.melt)
    case .drawn: Top(close: "Clear the drawings") { b.act("clear", "") } left: { Text("Drawn on the screen").fontWeight(.medium) }.padding(.bottom, 12).transition(.melt)
    case .update: UpdateCard(b: b).transition(.melt)
    }
  }
}

/// The first line of a card, with the cross at its end.
private struct Top<Left: View, Right: View>: View {
  let close: String, shut: () -> Void
  @ViewBuilder let left: Left
  @ViewBuilder let right: Right
  var body: some View {
    HStack(alignment: .top, spacing: 4) {
      left.frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
      right
      Close(close, action: shut)
    }
    .padding(.leading, Size.text).padding(.trailing, 12).padding(.top, 12)
  }
}
private extension Top where Right == EmptyView { init(close: String, shut: @escaping () -> Void, @ViewBuilder left: () -> Left) { self.init(close: close, shut: shut, left: left, right: { EmptyView() }) } }

private struct AnswerCard: View {
  @ObservedObject var b: Board
  /// One or two lines need no line of their own for the buttons.
  private var short: Bool { b.reply.count < 150 && !b.reply.contains("\n") }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if short {
        Top(close: "Close", shut: shut) { Blocks(text: b.reply, size: 15, select: false).padding(.top, 2) } right: { CopyButton(text: b.reply) }.padding(.bottom, 14)
      } else {
        Top(close: "Close", shut: shut) { title } right: { CopyButton(text: b.reply) }
        Answer(text: b.reply, room: b.room - 40).padding(.top, 2)
      }
      if !b.notice.isEmpty { Notice(text: b.notice, problem: b.status == "error").font(.system(size: 13)).padding(.horizontal, Size.text).padding(.bottom, 14) }
    }
  }
  private var title: some View {
    HStack(spacing: 7) {
      if b.working { Ring(tint: Tone.soft, turning: true).frame(width: 13, height: 13); Text("Writing") }
      else { Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Tone.mint); Text("Done") }
    }
    .font(.system(size: 13, weight: .semibold)).foregroundStyle(Tone.soft)
  }
  private func shut() { b.act("dismiss", "") }
}

private struct NoticeCard: View {
  @ObservedObject var b: Board
  var body: some View {
    Top(close: "Close") { b.act("dismiss", "") } left: { Notice(text: b.notice, problem: b.status == "error" || b.phase == .stuck).padding(.top, 3) }.padding(.bottom, 14)
  }
}

/// A newer version only waits for the restart.
private struct UpdateCard: View {
  @ObservedObject var b: Board
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Top(close: "Later") { b.act("later", "") } left: { UpdateWords(b: b).padding(.top, 2) }
      Button { b.act("update", "restart") } label: { WideLabel("Restart to Update") }
        .buttonStyle(Press(kind: .strong)).help("Restart to Update").accessibilityLabel("Restart to Update").padding(.horizontal, 12)
    }
    .padding(.bottom, 12)
  }
}
struct UpdateWords: View {
  @ObservedObject var b: Board
  var body: some View {
    HStack(spacing: 10) {
      Image(systemName: "arrow.down.circle.fill").font(.system(size: 18)).foregroundStyle(b.theme.accent).accessibilityHidden(true)
      Text("OpenDive \(b.update.version) is ready").font(.system(size: 14, weight: .semibold)).lineLimit(1)
    }
  }
}

struct Notice: View {
  let text: String, problem: Bool
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 9) {
      if problem { Image(systemName: "exclamationmark.circle.fill").font(.system(size: 14)).foregroundStyle(Tone.amber).accessibilityLabel("Problem") }
      Text(text).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
    }
  }
}

// MARK: Careful moments

private struct ReviewCard: View {
  @ObservedObject var b: Board
  let review: Review

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Top(close: "Cancel") { b.act("review", "no") } left: {
        HStack(alignment: .top, spacing: 12) {
          TimelineView(.periodic(from: review.until.addingTimeInterval(-review.seconds), by: 0.25)) { t in
            let left = max(0, Int(review.until.timeIntervalSince(t.date).rounded(.up)))
            Text("\(left)")
              .font(.system(size: 17, weight: .bold, design: .rounded).monospacedDigit())
              .contentTransition(.numericText(countsDown: true)).animation(.snappy(duration: 0.2), value: left)
              .foregroundStyle(.black).frame(width: 32, height: 32).background { Circle().fill(Tone.sun) }
              .accessibilityLabel("\(left) seconds left")
          }
          VStack(alignment: .leading, spacing: 4) {
            Text(review.text).font(.system(size: 16, weight: .semibold)).lineLimit(6)
            Text(b.mic ? "Goes ahead by itself. Say “no” to cancel." : "Goes ahead by itself unless you cancel.").font(.system(size: 13)).foregroundStyle(Tone.soft)
          }
          .fixedSize(horizontal: false, vertical: true).padding(.top, 5)
        }
      }
      Even(gap: 8) {
        // Doing nothing means it goes ahead, so the button you may need in a hurry is the strong one.
        Button { b.act("review", "no") } label: { WideLabel("Cancel") }.buttonStyle(Press(kind: .strong)).help("Do not do it").accessibilityLabel("Cancel")
        Button { b.act("review", "yes") } label: { WideLabel("Do it now") }.buttonStyle(Press(kind: .soft)).help("Do it without waiting").accessibilityLabel("Do it now")
      }
      .padding(.horizontal, 12).padding(.bottom, 12)
    }
  }
}

/// The edge of the card is the time that is left. It burns down from the top on both sides.
private struct Countdown: View {
  let review: Review
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    let shape = Soft(radius: Size.corner)
    TimelineView(.animation(minimumInterval: still ? 1 : 1 / 60)) { t in
      let left = min(1, max(0, review.until.timeIntervalSince(t.date) / max(0.1, review.seconds)))
      ZStack {
        shape.strokeBorder(Tone.flame.opacity(0.30), lineWidth: 3)
        shape.inset(by: 1.5).trim(from: (1 - left) / 2, to: (1 + left) / 2).stroke(Tone.flame, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
      }
    }
    .accessibilityHidden(true)
  }
}

private struct QuestionCard: View {
  @ObservedObject var b: Board
  let ask: Ask
  /// The cross is the careful answer. If there is none, it calls the task off.
  private func shut() { if let no = ask.choices.first(where: { ["deny", "none", "no"].contains($0.id) }) { b.act("answer", no.id) } else { b.act("stop", "") } }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Top(close: "Do not allow", shut: shut) { Text(ask.title).font(.system(size: 16, weight: .semibold)).lineLimit(6).fixedSize(horizontal: false, vertical: true).padding(.top, 2) }
      if !ask.detail.isEmpty {
        Cap(high: max(80, min(200, b.room - 220))) {
          ScrollView {
            Text(ask.detail).font(.system(size: 14)).lineSpacing(2.5).foregroundStyle(Tone.body)
              .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
              .padding(.horizontal, Size.text).padding(.vertical, 6)
          }
          .scrollBounceBehavior(.basedOnSize).mask { Fade(bottom: 6) }
        }
      }
      if !b.notice.isEmpty { Notice(text: b.notice, problem: true).font(.system(size: 13)).padding(.horizontal, Size.text).padding(.top, 6).transition(.opacity) }
      choices.padding(.horizontal, 12).padding(.top, 10)
    }
  }
  @ViewBuilder private var choices: some View {
    ViewThatFits(in: .horizontal) {
      Even(gap: 8) { ForEach(ask.choices) { one($0) } }.padding(.bottom, 12)
      // The limit cuts through a button, so you see that there are more.
      Cap(high: 226) {
        ScrollView { VStack(spacing: 6) { ForEach(ask.choices) { one($0) } }.padding(.bottom, 12) }
          .scrollBounceBehavior(.basedOnSize).mask { Fade(bottom: 12) }
      }
    }
  }
  private func one(_ c: Choice) -> some View {
    Button { b.act("answer", c.id) } label: { WideLabel(c.title) }
      .buttonStyle(Press(kind: c.id == ask.choices.first?.id ? .strong : .soft)).help(c.title).accessibilityLabel(c.title)
  }
}
