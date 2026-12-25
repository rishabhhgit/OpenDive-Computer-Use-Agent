import AppKit
import SwiftUI

// The answer: Markdown, laid out so that nothing ever leaves its card. Long words and links wrap, lists keep their indent, code gets
// a field of its own. It takes the room it needs, as far as the screen has it, and only then it scrolls.

enum Block: Hashable {
  case text(String), head(String), item(level: Int, mark: String, String), quote(String), code(String), rule, table([[String]])

  /// Reads Markdown line by line. Unfinished code, while the answer is still being written, is code already.
  static func read(_ source: String) -> [Block] {
    var out: [Block] = [], text: [String] = [], table: [[String]] = [], code: [String]?, gap = true
    func close() {
      if !text.isEmpty { out.append(.text(text.joined(separator: "\n"))); text = [] }
      if !table.isEmpty { out.append(.table(table)); table = [] }
    }
    for raw in source.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n") {
      let line = raw.trimmingCharacters(in: .whitespaces)
      if line.hasPrefix("```") || line.hasPrefix("~~~") {
        if let c = code { out.append(.code(c.joined(separator: "\n"))); code = nil } else { close(); code = [] }
        continue
      }
      if code != nil { code!.append(raw); continue }
      if line.isEmpty { close(); gap = true; continue }
      defer { gap = false }
      if line.hasPrefix("|"), line.filter({ $0 == "|" }).count > 1 {
        if !text.isEmpty { close() }
        let cells = line.trimmingCharacters(in: CharacterSet(charactersIn: "|")).components(separatedBy: "|").map { $0.trimmingCharacters(in: .whitespaces) }
        if !cells.allSatisfy({ !$0.isEmpty && $0.allSatisfy { "-: ".contains($0) } }) { table.append(cells) }
        continue
      }
      if !table.isEmpty { close() }
      let marks = line.prefix { $0 == "#" }.count
      if (1...6).contains(marks), line.dropFirst(marks).first == " " { close(); out.append(.head(String(line.dropFirst(marks + 1)))); continue }
      if line.count > 2, Set(line.filter { $0 != " " }).count == 1, "-*_".contains(line.first!) { close(); out.append(.rule); continue }
      if line.hasPrefix(">") { close(); out.append(.quote(line.dropFirst().trimmingCharacters(in: .whitespaces))); continue }
      if let m = line.wholeMatch(of: #/([-*+•]|\d{1,3}[.)])\s+(.*)/#) {
        close()
        let indent = raw.prefix { $0 == " " || $0 == "\t" }.reduce(0) { $0 + ($1 == "\t" ? 4 : 1) }, mark = String(m.1), body = String(m.2)
        let box = body.hasPrefix("[ ] ") ? "☐" : body.lowercased().hasPrefix("[x] ") ? "☑" : nil
        out.append(.item(level: min(3, indent / 2), mark: box ?? (mark.first!.isNumber ? mark : "•"), box == nil ? body : String(body.dropFirst(4))))
        continue
      }
      // A line that goes on below a point of a list belongs to that point.
      if !gap, text.isEmpty, raw.first == " ", case .item(let l, let m, let t)? = out.last { out[out.count - 1] = .item(level: l, mark: m, t + "\n" + line); continue }
      text.append(line)
    }
    close()
    if let code, !code.isEmpty { out.append(.code(code.joined(separator: "\n"))) }
    return out
  }
}
/// Bold, links and the like within one line. Anything that is not proper Markdown stays as it was written.
private func inline(_ s: String) -> AttributedString {
  (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
}

struct Blocks: View {
  let text: String
  var size: CGFloat = 14
  /// Its words can be selected. On a card they cannot, because there the mouse moves the card.
  var select = true
  var body: some View {
    let all = Block.read(text)
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(all.enumerated()), id: \.offset) { i, b in
        one(b).padding(.top, i == 0 ? 0 : space(all[i - 1], b))
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .font(.system(size: size))
    .modifier(Words(select: select))
    // A link may come from a page the agent has read, so it opens nothing but web pages and mail.
    .environment(\.openURL, OpenURLAction { ["http", "https", "mailto"].contains($0.scheme?.lowercased() ?? "") ? .systemAction : .discarded })
  }
  private func space(_ a: Block, _ b: Block) -> CGFloat {
    if case .item = a, case .item = b { return 5 }
    if case .head = a { return 5 }
    if case .head = b { return 15 }
    return 10
  }
  @ViewBuilder private func one(_ b: Block) -> some View {
    switch b {
    case .text(let t): Text(inline(t)).lineSpacing(3.5).fixedSize(horizontal: false, vertical: true)
    case .head(let t): Text(inline(t)).font(.system(size: size + 1, weight: .semibold)).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
    case .item(let level, let mark, let t):
      HStack(alignment: .firstTextBaseline, spacing: 7) {
        Text(mark).font(.system(size: size, weight: .medium).monospacedDigit()).foregroundStyle(Tone.soft).fixedSize().frame(minWidth: 14, alignment: mark.first!.isNumber ? .trailing : .center)
        Text(inline(t)).lineSpacing(3.5).fixedSize(horizontal: false, vertical: true)
      }
      .padding(.leading, CGFloat(level) * 18)
    case .quote(let t):
      Text(inline(t)).lineSpacing(3.5).foregroundStyle(Tone.body).fixedSize(horizontal: false, vertical: true)
        .padding(.leading, 13).overlay(alignment: .leading) { Capsule().fill(Tone.veil(0.24, 0.34)).frame(width: 3) }
    case .code(let t):
      Text(t.isEmpty ? " " : t).font(.system(size: 12.5, design: .monospaced)).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 13).padding(.vertical, 10)
        .background { Soft(radius: 13).fill(Tone.veil(0.05, 0.08)) }.overlay { Soft(radius: 13).strokeBorder(Tone.veil(0.12, 0.10), lineWidth: 1).allowsHitTesting(false) }
    case .rule: Rectangle().fill(Tone.veil(0.14, 0.14)).frame(height: 1).padding(.vertical, 3)
    case .table(let rows): grid(rows)
    }
  }
  /// Columns next to each other as long as there is room for them, otherwise each row as one line.
  @ViewBuilder private func grid(_ rows: [[String]]) -> some View {
    let count = rows.map(\.count).max() ?? 0
    if count <= 4 {
      Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 14, verticalSpacing: 7) {
        ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
          GridRow { ForEach(0..<count, id: \.self) { n in Text(inline(n < row.count ? row[n] : "")).fontWeight(i == 0 ? .semibold : .regular).lineSpacing(2).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) } }
          if i == 0 { Rectangle().fill(Tone.veil(0.16, 0.16)).frame(height: 1) }
        }
      }
    } else {
      VStack(alignment: .leading, spacing: 6) { ForEach(Array(rows.enumerated()), id: \.offset) { i, row in Text(inline(row.joined(separator: "  ·  "))).fontWeight(i == 0 ? .semibold : .regular).fixedSize(horizontal: false, vertical: true) } }
    }
  }
}

struct Answer: View {
  let text: String
  /// How high it may get before it scrolls.
  let room: CGFloat
  /// Whether there is more text above and below what you see.
  private struct More: Equatable { var above = false, below = false }
  @Kept private var more = More()
  @Kept private var place = ScrollPosition(edge: .top)
  @Kept private var seen: CGFloat = 0

  var body: some View {
    VStack(spacing: 0) {
      Cap(high: max(160, min(520, room))) {
        ScrollView {
          Blocks(text: text, size: 15, select: false).padding(.horizontal, Size.text).padding(.top, 8).padding(.bottom, 18)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollPosition($place)
        .onScrollGeometryChange(for: More.self) { g in
          More(above: g.contentOffset.y > 6, below: g.contentSize.height - g.contentOffset.y - g.containerSize.height > 6)
        } action: { _, new in more = new }
        .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y + $0.containerSize.height * 0.8 } action: { _, new in seen = new }
        // Only where there is more, the text melts into the glass. At rest, a short answer is never touched.
        .mask { Fade(top: more.above ? 26 : 0, bottom: more.below ? 46 : 0).animation(.easeOut(duration: 0.18), value: more) }
        .overlay(alignment: .bottom) {
          if more.below {
            Button { withAnimation(.smooth(duration: 0.4)) { place.scrollTo(y: seen) } } label: { Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)).frame(width: 40, height: 22) }
              .buttonStyle(Press(kind: .soft, radius: 11)).help("More").accessibilityLabel("More").padding(.bottom, 7).transition(.opacity)
          }
        }
        .animation(.easeOut(duration: 0.18), value: more)
      }
    }
  }
}

/// Puts the answer on the clipboard, and says so.
struct CopyButton: View {
  let text: String
  @Kept private var done = false
  var body: some View {
    IconButton(done ? "checkmark" : "square.on.square", done ? "Copied" : "Copy the answer", side: 24) {
      NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string)
      done = true
      Task { @MainActor in try? await Task.sleep(for: .seconds(1.4)); done = false }
    }
    .contentTransition(.symbolEffect(.replace))
  }
}

/// As high as its content, up to a limit. Then the content scrolls.
struct Cap: Layout {
  let high: CGFloat
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let s = subviews.first?.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil)) else { return .zero }
    return CGSize(width: proposal.width ?? s.width, height: min(s.height, high))
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size))
  }
}

/// Softens the edge where text scrolls away.
struct Fade: View {
  var top: CGFloat = 0, bottom: CGFloat = 0
  var body: some View {
    VStack(spacing: 0) {
      LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: top)
      Color.black
      LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom).frame(height: bottom)
    }
  }
}

private struct Words: ViewModifier {
  let select: Bool
  func body(content: Content) -> some View { if select { content.textSelection(.enabled) } else { content.textSelection(.disabled) } }
}
