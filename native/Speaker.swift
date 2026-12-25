import AVFoundation

/// Reads answers aloud with the voices of macOS, in the language of the answer. Nothing leaves this Mac for that.
@MainActor final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
  /// It has begun or ended.
  var changed: (Bool) -> Void = { _ in }
  /// What it is reading right now.
  private(set) var text = "" { didSet { if text.isEmpty != oldValue.isEmpty { changed(!text.isEmpty) } } }
  private lazy var mouth: AVSpeechSynthesizer = { let s = AVSpeechSynthesizer(); s.delegate = self; return s }()

  func say(_ answer: String) {
    stop()
    let t = Speaker.plain(answer)
    // Without a voice for this language it would only be noise.
    guard !t.isEmpty, let voice = Speaker.voice(for: Speaker.language(t)) else { return }
    let u = AVSpeechUtterance(string: t)
    u.voice = voice; u.rate = AVSpeechUtteranceDefaultSpeechRate * 1.04
    text = t; mouth.speak(u)
  }
  func stop() { if !text.isEmpty { mouth.stopSpeaking(at: .immediate); text = "" } }
  /// Whether these words are only what the microphone caught of its own reading. A person who speaks into it says something else.
  func echoes(_ heard: String) -> Bool {
    if text.isEmpty { return false }
    let words = Speaker.words(heard), own = Set(Speaker.words(text))
    return words.count < 3 || Double(words.filter(own.contains).count) >= Double(words.count) * 0.5
  }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { let t = u.speechString; Task { @MainActor in if self.text == t { self.text = "" } } }

  private nonisolated static func words(_ t: String) -> [String] { t.lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init) }
  /// Hindi in its own script, Hindi in Latin letters, or something else.
  nonisolated static func language(_ t: String) -> String {
    if t.unicodeScalars.contains(where: { (0x0900...0x097F).contains($0.value) }) { return "hi-IN" }
    let mixed: Set = ["hai", "hain", "nahi", "kar", "karo", "kiya", "gaya", "gayi", "aap", "aapka", "aapki", "mein", "ka", "ki", "ke", "ko", "se", "aur", "yeh", "woh", "kya", "raha", "rahi", "diya", "liya", "abhi", "theek"]
    return words(t).filter(mixed.contains).count > 1 ? "en-IN" : "en"
  }
  /// The best voice there is. The better ones are those you have downloaded in the settings of macOS.
  private static func voice(for language: String) -> AVSpeechSynthesisVoice? {
    if language == "en", let own = AVSpeechSynthesisVoice(language: AVSpeechSynthesisVoice.currentLanguageCode()), own.language.hasPrefix("en") { return own }
    let all = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix(language) && !$0.voiceTraits.contains(.isNoveltyVoice) }
    return all.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: language == "en" ? "en-US" : language)
  }
  /// What can be said of an answer: no code, no signs of Markdown and no long addresses.
  nonisolated static func plain(_ t: String) -> String {
    var s = t
    for (find, put) in [("(?s)```.*?(```|$)", " "), (#"!?\[([^\]]*)\]\([^)]*\)"#, "$1"), (#"https?://(www\.)?([^\s/]+)\S*"#, "$2"), (#"(?m)^[\s|:-]+$"#, ""), (#"(?m)^\s*(#{1,6}|>|[-*+•])\s+"#, ""), (#"[*`~]+|(?<!\w)_+|_+(?!\w)"#, ""), (#"\s*\|\s*"#, ", "), (#"\n+"#, ". "), (#"([.!?।:,])\s*\.\s"#, "$1 "), (#"\s+"#, " ")] { s = s.replacingOccurrences(of: find, with: put, options: .regularExpression) }
    return s.trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
