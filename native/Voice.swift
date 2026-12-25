import AVFoundation
import Speech
import os

/// Turns speech into text on this Mac. Apple's Hindi model also understands English, the other languages of India, and
/// several of them mixed in one sentence, and the second listener knows more. So nobody has to choose a language.
@MainActor final class Voice {
  /// `hearing`: words are being recognised right now. The words themselves leave this class only when an instruction is complete.
  /// The second text of `final` is how another recognizer has read the same words, or nothing.
  /// `maybe`: the same as `final`, a moment earlier. You have paused, but not long enough yet to be surely done.
  enum Heard { case state(String), hearing(Bool), maybe(String, String), final(String, String), level(Float), failed(String) }
  private let tell: (Heard) -> Void
  /// Words that stop the agent. They are passed on at once instead of waiting for a longer pause.
  var urgent: (String) -> Bool = { _ in false }
  /// Whether a text stops in the middle of a sentence, as in "open the".
  var unfinished: (String) -> Bool = { _ in false }
  /// How another recognizer has read the same sound. `foreign`: it was a language that the first one here does not know, so this text is the right one.
  struct Second { var text = "", foreign = false }
  /// Another recognizer. It gets the sound of a stretch, 16,000 samples a second, and answers with nothing if it is not there or too slow.
  var second: (([Int16]) async -> Second)?
  /// The language of the first one. "hi" stands for Hindi, English and the other languages of India.
  var first: String { locale?.language.languageCode?.identifier ?? "hi" }
  /// Words the recognizer should expect, for example the names of what is on the screen.
  var expected: [String] = [] { didSet { if expected != oldValue { wanted = Set(expected.flatMap { $0.lowercased().split(separator: " ").map(String.init) }.filter { $0.count > 3 }); if let p = next { Task { for e in p.ears { try? await e.analyzer.setContext(hints) } } } } } }
  private var wanted: Set<String> = []
  /// How many expected words a reading has. The recognizer is told them but, measured, reads the same with or without. Its own
  /// second guess is often the app's name, so of its guesses the one with more of these words counts.
  private func known(_ t: String) -> Int { wanted.isEmpty ? 0 : t.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber }).filter { wanted.contains(String($0)) }.count }
  /// Seconds of silence that end an instruction. Short, so work starts while you are still describing the rest, but longer when the sentence is not finished.
  var pause = 0.65, longPause = 1.7
  /// What was said and has not been passed on yet.
  private(set) var unsent = "" { didSet { if unsent.isEmpty != oldValue.isEmpty { tell(.hearing(!unsent.isEmpty)) } } }
  private(set) var on = false
  /// For tests: a new recognizer takes so many seconds longer, as on a very busy Mac.
  var delay = 0.0
  /// The speech model is being downloaded, which happens once.
  private(set) var preparing = false
  private var run = 0, engine: AVAudioEngine?, feed: Feed?, watching: Task<Void, Never>?
  private var locale: Locale?, format: AVAudioFormat?
  /// Changes when what was being said no longer counts. `stale`: that is also true for what is still waiting for a recognizer.
  private var era = 0, stale = false
  private var next: Piece?, open: Piece?, closed: Piece?, closing = 0, said = "", last: Task<Void, Never>?, broke = 0
  /// The same as `said`, as the other recognizer has read it.
  private var also = ""

  init(_ tell: @escaping (Heard) -> Void) { self.tell = tell }

  /// English and the languages of India, which Apple's Hindi model understands.
  private static let home: Set<String> = ["en", "hi", "ur", "mr", "ne", "gu", "pa", "bn", "as", "or", "ta", "te", "kn", "ml", "sd", "sa", "kok", "mai", "ks", "doi", "brx", "sat", "mni"]
  static func language() async -> Locale? {
    // On a Mac that is set to other languages only, its own is the one that is most likely spoken. The second listener finds out about the rest.
    let own = Locale.preferredLanguages.map { Locale(identifier: $0) }
    if !own.isEmpty, !own.contains(where: { home.contains($0.language.languageCode?.identifier ?? "") }) { for l in own { if let there = await SpeechTranscriber.supportedLocale(equivalentTo: l) { return there } } }
    if let hindi = await SpeechTranscriber.supportedLocales.first(where: { $0.identifier(.bcp47) == "hi-IN" }) { return hindi }
    if let own = await SpeechTranscriber.supportedLocale(equivalentTo: Locale.current) { return own }
    return await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-US"))
  }

  /// One recognizer and what it has read.
  private final class Ear {
    let words: SpeechTranscriber, analyzer: SpeechAnalyzer, input: AsyncStream<AnalyzerInput>.Continuation, stream: AsyncStream<AnalyzerInput>
    var reader: Task<Void, Error>?, kept = "", guess = ""
    /// Every way to read all of it, put together from the guesses at its parts. Guesses at only its beginning are not here, or "stop music" would be a stop.
    var others = [""]
    var text: String { (kept + guess).trimmingCharacters(in: .whitespacesAndNewlines) }
    init(_ locale: Locale, quick: Bool) {
      words = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: quick ? [.volatileResults, .fastResults, .alternativeTranscriptions] : [.alternativeTranscriptions], attributeOptions: [])
      analyzer = SpeechAnalyzer(modules: [words], options: .init(priority: .userInitiated, modelRetention: .processLifetime))
      (stream, input) = AsyncStream<AnalyzerInput>.makeStream()
    }
  }
  /// One stretch of speech. Each gets its own recognizers: asking a running one for its last words early makes it drop some.
  /// Two hear the same sound. The quick one says at once that words are coming, but gets more of them wrong. The careful one
  /// says nothing for seconds, so its reading is what is passed on when the stretch is over.
  private final class Piece {
    let quick: Ear, careful: Ear
    var ears: [Ear] { [quick, careful] }
    /// Seconds of sound it has worked through, in all and when its words last changed. On a busy Mac it falls behind, so the clock says nothing about pauses.
    var reached = 0.0, wordsAt = 0.0, era = 0
    /// `over`: it was ended here. `broken`: it ended by itself, as when the speech service is restarted, and hears nothing more.
    var over = false, broken = false
    /// When its last sound was, and for how long it was quiet after it before somebody went on.
    var loudAt = 0.0, silence: Double?
    /// What the other recognizer makes of it, begun as soon as you may be done: up to which sound, and its answer.
    var early: (upTo: Double, read: Task<Second, Never>)?, reading = false
    var text: String { quick.text }
    var inputs: [AsyncStream<AnalyzerInput>.Continuation] { ears.map(\.input) }
    /// What was said, once the stretch is over.
    var read: String { careful.text.contains(where: { $0.isLetter || $0.isNumber }) ? careful.text : quick.text }
    init(_ locale: Locale) { quick = Ear(locale, quick: true); careful = Ear(locale, quick: false) }
  }
  private var hints: AnalysisContext { let c = AnalysisContext(); c.contextualStrings[.general] = expected; return c }
  private func piece() async throws -> Piece {
    let p = Piece(locale!)
    await p.quick.analyzer.setVolatileRangeChangedHandler { [weak p] r, _, _ in let end = r.end.seconds; Task { @MainActor in if end.isFinite { p?.reached = max(p?.reached ?? 0, end) } } }
    for e in p.ears {
      try await e.analyzer.setContext(hints)
      try await e.analyzer.prepareToAnalyze(in: format)
      try await e.analyzer.start(inputSequence: e.stream)
      e.reader = Task { [weak self, weak p, weak e] in
        guard let words = e?.words else { return }
        defer { if let p, !p.over { p.broken = true } }
        for try await r in words.results {
          guard let p, let e, let s = self else { return }
          let t = String(r.text.characters)
          if r.isFinal {
            let ways = [t] + r.alternatives.map { String($0.characters) }.filter { $0 != t }, most = ways.map(s.known).max() ?? 0
            e.kept += ways.first { s.known($0) == most } ?? t; e.guess = ""
            e.others = Array(e.others.flatMap { a in ways.map { a + $0 } }.prefix(200))
          } else { e.guess = t }
          guard e === p.quick else { continue }
          p.wordsAt = p.reached
          let all = s.joined(s.said, p.text)
          if !all.isEmpty, p.era == s.era, p === s.open || s.closing > 0 { s.unsent = all }
        }
      }
    }
    return p
  }

  /// Finds out the language and the form of sound this Mac needs, once. `load`: also gets the speech model from Apple if it is not there yet.
  private func learn(load: Bool) async throws {
    guard SpeechTranscriber.isAvailable, let l = await Voice.language() else { throw Failure("This Mac cannot turn speech into text.") }
    let words = SpeechTranscriber(locale: l, preset: .progressiveTranscription)
    if let get = try await AssetInventory.assetInstallationRequest(supporting: [words]) {
      if !load { return }
      tell(.state("Getting my ears ready. This happens once."))
      preparing = true; defer { preparing = false }
      try await get.downloadAndInstall()
    }
    guard let f = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [words]) else { throw Failure("No sound format works for speech on this Mac.") }
    locale = l; format = f
  }
  /// At the start of the app, so that the first click does not have to wait for it. The microphone stays closed.
  func warm() async { if format == nil { try? await learn(load: false) } }

  /// `file` replaces the microphone in tests. `cancel` takes out what the Mac itself is playing, so a video cannot give
  /// instructions. `before` is what was already said when listening has to start again.
  func start(file: URL? = nil, cancel: Bool = true, before: String = "") async {
    if on { return }
    on = true; run += 1
    let mine = run
    do {
      if file == nil {
        guard await AVCaptureDevice.requestAccess(for: .audio) else { throw Failure("The microphone is off for this app. Turn it on in System Settings > Privacy & Security > Microphone.") }
      }
      if format == nil { try await learn(load: true) }
      guard mine == run, let f = format else { return }
      next = nil; open = nil; closed = nil; closing = 0; said = before; also = before
      let from: AVAudioFormat, e = AVAudioEngine()
      var played: AVAudioFile?, clean = false
      if file == nil, cancel, (try? e.inputNode.setVoiceProcessingEnabled(true)) != nil {
        clean = true
        // Without this macOS turns down the music or video you are listening to.
        e.inputNode.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min)
      }
      if let file { played = try AVAudioFile(forReading: file); from = played!.processingFormat } else { from = e.inputNode.outputFormat(forBus: 0) }
      guard from.sampleRate > 0, from.channelCount > 0 else { throw Failure("No microphone was found.") }
      guard let one = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: from.sampleRate, channels: 1, interleaved: false) else { throw Failure("No microphone was found.") }
      let feed = Feed(one, f) { [weak self] v in Task { @MainActor in self?.tell(.level(v)) } }
      self.feed = feed
      // The recognizers get ready while the microphone opens. What you say meanwhile is kept, so you can begin right after the click.
      prepare()
      watching = Task { [weak self] in while !Task.isCancelled { try? await Task.sleep(for: .milliseconds(50)); self?.watch() } }
      if let played { tell(.state("")); return await play(played, feed) }
      e.inputNode.installTap(onBus: 0, bufferSize: 2048, format: from) { b, _ in feed.add(b) }
      e.prepare()
      do { try e.start() } catch {
        if !clean { throw error }
        e.inputNode.removeTap(onBus: 0); stop()
        return await start(cancel: false, before: before)
      }
      engine = e
      // On some Macs that filter gives no sound at all. Hearing you matters more.
      if clean { Task { [weak self] in try? await Task.sleep(for: .seconds(4)); if let s = self, s.run == mine, s.on, !feed.heard { s.stop(); await s.start(cancel: false) } } }
      let used = clean
      // macOS also reports a change shortly after every start and may pause the sound then. Going on with the same engine is enough,
      // and starting all over would cause the next report. Only another sample rate, as with some headphones, needs a new start.
      NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: e, queue: .main) { [weak self] _ in
        Task { @MainActor in
          guard let s = self, s.run == mine, s.on else { return }
          let now = e.inputNode.outputFormat(forBus: 0)
          if e.isRunning, now == from { return }
          if now.sampleRate == from.sampleRate, now.channelCount > 0 {
            e.stop(); e.inputNode.removeTap(onBus: 0)
            e.inputNode.installTap(onBus: 0, bufferSize: 2048, format: now) { b, _ in feed.add(b) }
            if (try? e.start()) != nil { return }
          }
          let t = s.soFar
          s.stop(); await s.start(cancel: used, before: t)
        }
      }
      tell(.state(""))
    } catch { if mine == run { stop(); tell(.failed((error as? Failure)?.text ?? error.localizedDescription)) } }
  }

  func stop() {
    run += 1; on = false
    engine?.inputNode.removeTap(onBus: 0); engine?.stop(); engine = nil
    feed?.end(); feed = nil
    watching?.cancel(); watching = nil
    for p in [next, open].compactMap({ $0 }) { p.over = true; for e in p.ears { e.input.finish(); e.reader?.cancel(); Task { await e.analyzer.cancelAndFinishNow() } } }
    next = nil; open = nil; closed = nil; stale = false; said = ""; also = ""; closing = 0; unsent = ""
  }

  /// Someone may be speaking, even if no word has been recognised yet.
  var talking: Bool { open != nil || closing > 0 || feed.map { $0.waiting || $0.speaking } == true }
  /// You pressed Stop: what you were just saying must not start anything afterwards. The recognizers go on until you pause or no
  /// more words come, so that the rest of the sentence is forgotten too and not taken for something new.
  func forget() { era += 1; said = ""; also = ""; unsent = ""; if let p = open { p.wordsAt = p.reached } else if feed?.waiting == true { stale = true } }

  private var soFar: String { joined(said, open.map { $0.era == era ? $0.text : "" } ?? "") }
  private func drop(_ p: Piece) async { p.over = true; for e in p.ears { await e.analyzer.cancelAndFinishNow() } }
  /// The recognizer puts a full stop after every stretch, also where you only paused in the middle of a sentence.
  private func joined(_ a: String, _ b: String) -> String {
    if a.isEmpty || b.isEmpty { return a + b }
    return (unfinished(a) ? a.trimmingCharacters(in: CharacterSet(charactersIn: " .।…")) : a) + " " + b
  }
  /// Seconds of silence that end what has been said so far.
  private var rest: Double { unfinished(said) ? longPause : pause }
  private func watch() {
    guard let feed else { return }
    let now = feed.now, quiet = now - feed.loudAt
    // An idle recognizer that broke is replaced before you speak, or your next sentence would be lost. One in use ends with what it has.
    if let p = next, p.broken {
      broke += 1; next = nil; feed.ready(nil)
      if broke > 3 { stop(); return tell(.failed("Listening stopped: this Mac's speech recognition is not answering.")) }
      Task { await drop(p) }; prepare()
    }
    if let p = open, p.broken { close(p) }
    if open == nil, feed.speaking, let p = next { p.era = stale ? -1 : era; stale = false; open = p; next = nil; if let c = closed { c.silence = feed.beganAt - c.loudAt; closed = nil }; prepare() }
    if let p = open {
      // A short burst is often a command such as "stop", so it is read quickly. If more follows, the parts are joined.
      let short = feed.loudAt - feed.beganAt < 1.2
      // In a noisy room there is never silence, so words that stopped changing also count.
      let gone = p.era != era, stuck = (gone || !p.text.isEmpty) && p.reached - p.wordsAt > (gone ? 2 : urgent(p.text) ? 0.5 : 2.5)
      // If you go on after all, that was for nothing, and it reads again at the end. In a long speech it waits for the end.
      if let f = second, quiet > 0.2, !p.reading, !gone, p.early?.upTo != feed.loudAt, now - feed.beganAt < 15, !urgent(p.text) {
        let sound = feed.soFar
        if sound.count > 4000 { p.reading = true; p.early = (feed.loudAt, Task { let t = await f(sound); p.reading = false; return t }) }
      }
      if quiet > (short ? 0.28 : 0.5) || stuck || now - feed.beganAt > 40 { close(p) }
    }
    if closing == 0, !said.isEmpty {
      // With music in the room there is always sound, but sound without words is not you going on. The first word can take two seconds to be recognised.
      if let p = open { if p.text.isEmpty, p.reached > (unfinished(said) ? 3.5 : 2.4) { send() } }
      else if feed.waiting, let c = closed { if feed.beganAt - c.loudAt > rest { send() } }
      else if quiet > rest || !feed.speaking && urgent(said) { send() }
    }
  }
  private func prepare() {
    let mine = run
    Task { [weak self] in
      guard let s = self else { return }
      do {
        if s.delay > 0 { try? await Task.sleep(for: .seconds(s.delay)) }
        let p = try await s.piece()
        guard mine == s.run else { return await s.drop(p) }
        s.next = p
        if s.open == nil { s.feed?.ready(p.inputs) }
      } catch { if mine == s.run { s.stop(); s.tell(.failed("Listening stopped: \(error.localizedDescription)")) } }
    }
  }
  private func close(_ p: Piece) {
    open = nil; closing += 1; p.over = true; closed = p; p.loudAt = feed?.loudAt ?? 0
    let sound = feed?.taken() ?? []
    var twice: Task<Second, Never>?
    if let e = p.early, e.upTo == p.loudAt { twice = e.read } else if let f = second, p.era == era, sound.count > 4000 { twice = Task { await f(sound) } }
    feed?.ready(next?.inputs)
    for e in p.ears { e.input.finish() }
    let mine = run, before = last, slow = p.careful.analyzer
    last = Task { [weak self] in
      async let other: Void? = try? slow.finalizeAndFinishThroughEndOfInput()
      try? await p.quick.analyzer.finalizeAndFinishThroughEndOfInput()
      _ = await other
      for e in p.ears { _ = try? await e.reader?.value }
      await before?.value
      // A stop word does not wait for anybody.
      let t = p.read, now = self.map { $0.urgent(t) || $0.urgent(p.text) } ?? true
      var o = "", foreign = false
      if !now, let twice { let r = await twice.value; o = r.text.trimmingCharacters(in: .whitespacesAndNewlines); foreign = r.foreign }
      guard let s = self, mine == s.run else { return }
      s.closing -= 1
      guard p.era == s.era else { return }
      let some = { (x: String) in x.contains(where: { $0.isLetter || $0.isNumber }) }
      if some(t), !foreign || !some(o) { s.also = s.joined(s.also, o.isEmpty ? t : o); s.said = s.joined(s.said, t); s.broke = 0 }
      // In a language it does not know, the first one writes down what it sounds like. That goes along too, in case the second one was wrong about that.
      else if some(o) { s.also = s.joined(s.also, some(t) ? t : o); s.said = s.joined(s.said, o); s.broke = 0 }
      s.unsent = s.soFar
      // One short word is easily misheard, and missing "stop" matters most, so the other guesses count too.
      if let stop = ([t] + (t.split(separator: " ").count < 3 ? [p.text] + p.careful.others + p.quick.others : []) + (foreign || o.split(separator: " ").count < 3 ? [o] : [])).first(where: s.urgent) { s.said = stop; s.also = stop; s.send() }
      // On a busy Mac the reading can take longer than your pause, and you are already saying the next thing. The pause still counts.
      else if let q = p.silence, q > s.rest { s.send() }
      else if s.closing == 0, s.open == nil, !s.said.isEmpty, !s.unfinished(s.said) { s.tell(.maybe(s.said, s.also == s.said ? "" : s.also)) }
    }
  }
  /// Seconds since the last sound of a voice.
  var quiet: Double { feed.map { $0.now - $0.loudAt } ?? 0 }
  /// It is clear already what to do, so nobody waits for the rest of the pause. If you have gone on meanwhile, this was not all of it.
  func take(_ t: String) { if closing == 0, open == nil, feed?.waiting != true, !said.isEmpty, said == t { send() } }
  private func send() { let t = said, o = also; said = ""; also = ""; unsent = soFar; if !t.isEmpty { tell(.final(t, o == t ? "" : o)) } }

  /// Plays a recording into it. On a thread of its own and by the clock, as a microphone does, so that a busy Mac does not stretch the pauses in it.
  private func play(_ f: AVAudioFile, _ feed: Feed) async {
    let from = f.processingFormat, size = AVAudioFrameCount(from.sampleRate / 10)
    await withCheckedContinuation { done in
      let t = Thread {
        var at = ProcessInfo.processInfo.systemUptime
        func add(_ b: AVAudioPCMBuffer) { feed.add(b); at += 0.1; Thread.sleep(forTimeInterval: max(0, at - ProcessInfo.processInfo.systemUptime)) }
        func quiet(_ n: Int) { for _ in 0..<n { let b = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: size)!; b.frameLength = size; add(b) } }
        quiet(5)
        while f.framePosition < f.length { let b = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: size)!; if (try? f.read(into: b, frameCount: size)) == nil { break }; add(b) }
        quiet(25)
        done.resume()
        // A microphone does not stop when the last word is said.
        while !feed.over { quiet(1) }
      }
      t.qualityOfService = .userInteractive; t.start()
    }
  }
}

/// Decides when someone is speaking and passes that sound on in the form the speech model wants. Runs on the audio thread.
/// Its time is the length of the sound it has heard, not the clock: on a busy Mac sound arrives late and in bursts, and a pause must not become longer by that.
private final class Feed: @unchecked Sendable {
  private let convert: AVAudioConverter?, to: AVAudioFormat, level: (Float) -> Void
  private var shown = 0.0, floor: Float = 0.002, steady: Float = 0, same = 0.0
  private let any = OSAllocatedUnfairLock(initialState: false)
  /// Whether the microphone has given any sound at all, even noise.
  var heard: Bool { any.withLock { $0 } }
  private struct State { var out: [AsyncStream<AnalyzerInput>.Continuation]?; var sound: [Int16] = []; var recent: [AVAudioPCMBuffer] = []; var length = 0.0; var speaking = false; var waiting = false; var now = 0.0; var began = -100.0; var loud = -100.0; var over = false }
  private let state = OSAllocatedUnfairLock(uncheckedState: State())
  var now: Double { state.withLockUnchecked { $0.now } }
  var loudAt: Double { state.withLockUnchecked { $0.loud } }
  var beganAt: Double { state.withLockUnchecked { $0.began } }
  var speaking: Bool { state.withLockUnchecked { $0.speaking } }
  /// Somebody has spoken, and no recognizer was ready for it yet. That can take seconds on a busy Mac.
  var waiting: Bool { state.withLockUnchecked { $0.waiting } }

  init(_ from: AVAudioFormat, _ to: AVAudioFormat, _ level: @escaping (Float) -> Void) {
    convert = AVAudioConverter(from: from, to: to); convert?.primeMethod = .none
    self.to = to; self.level = level
  }
  /// The recognizers for the next stretch of speech, or nil while they are still being made ready.
  func ready(_ out: [AsyncStream<AnalyzerInput>.Continuation]?) { state.withLockUnchecked { $0.out = out; $0.speaking = false; if $0.waiting { Feed.begin(&$0) } } }
  /// Nobody listens any more.
  func end() { state.withLockUnchecked { $0.over = true; $0.out = nil } }
  var over: Bool { state.withLockUnchecked { $0.over } }
  /// A stretch begins. The moment before belongs to it, or the first sound of the first word is lost.
  private static func begin(_ s: inout State) {
    guard let o = s.out else { return }
    s.speaking = true; s.waiting = false; s.sound = []
    for r in s.recent { for x in o { x.yield(AnalyzerInput(buffer: r)) }; s.sound += samples(r) }
    s.recent = []; s.length = 0
  }
  /// The sound of the stretch that is over, for the other recognizer. Empty if the speech model wants a form that one does not know.
  func taken() -> [Int16] { state.withLockUnchecked { let s = $0.sound; $0.sound = []; return s } }
  /// The same while it is still going on.
  var soFar: [Int16] { state.withLockUnchecked { $0.sound } }
  private static func samples(_ b: AVAudioPCMBuffer) -> [Int16] {
    guard b.format.sampleRate == 16000 else { return [] }
    let n = Int(b.frameLength), step = b.format.isInterleaved ? Int(b.format.channelCount) : 1
    if let d = b.int16ChannelData?[0] { return (0..<n).map { d[$0 * step] } }
    if let d = b.floatChannelData?[0] { return (0..<n).map { Int16(max(-1, min(1, d[$0 * step])) * 32767) } }
    return []
  }

  /// The echo filter delivers several channels. The first one is your voice.
  private func first(_ b: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
    if b.format.channelCount == 1 { return b }
    guard let c = convert, let o = AVAudioPCMBuffer(pcmFormat: c.inputFormat, frameCapacity: b.frameLength), let from = b.floatChannelData, let to = o.floatChannelData else { return nil }
    o.frameLength = b.frameLength
    let step = b.format.isInterleaved ? Int(b.format.channelCount) : 1
    for i in 0..<Int(b.frameLength) { to[0][i] = from[0][i * step] }
    return o
  }
  func add(_ raw: AVAudioPCMBuffer) {
    guard let b = first(raw), let d = b.floatChannelData?[0], b.frameLength > 0 else { return }
    var sum: Float = 0
    for i in 0..<Int(b.frameLength) { sum += d[i] * d[i] }
    if sum > 0 { any.withLock { $0 = true } }
    let clock = ProcessInfo.processInfo.systemUptime, volume = (sum / Float(b.frameLength)).squareRoot()
    // The room's own noise: falls quickly, rises slowly. A fan is steady and a voice never is (the steadiest synthetic voice held
    // this narrow band for half a second), so sound that stayed the same for a second and a half is the room, however loud.
    // Otherwise it would take a quarter of a minute to stop counting as someone speaking.
    if volume > steady * 0.85, volume < steady * 1.18 { same += Double(b.frameLength) / b.format.sampleRate } else { steady = volume; same = 0 }
    floor = volume < floor ? floor * 0.7 + volume * 0.3 : min(0.03, same > 1.5 ? max(floor, steady) : floor * 1.004 + 0.000002)
    // A voice from across the room is ten times quieter than one at the screen, and the recognizer still reads it.
    let loud = volume > max(0.003, floor * 3)
    // In decibels above that noise, which is how loud it sounds.
    if clock - shown > 0.06 { shown = clock; level(max(0, min(1, (20 * log10(max(volume, 1e-6) / max(floor, 0.0015)) - 8) / 26))) }

    guard let c = convert, let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(b.frameLength) * to.sampleRate / b.format.sampleRate) + 32) else { return }
    var given = false
    c.convert(to: out, error: nil) { _, s in
      if given { s.pointee = .noDataNow; return nil }
      given = true; s.pointee = .haveData; return b
    }
    guard out.frameLength > 0 else { return }
    let seconds = Double(out.frameLength) / to.sampleRate
    state.withLockUnchecked { s in
      s.now += seconds
      let now = s.now
      if loud { if now - s.loud > 0.28 || !s.speaking && s.began <= s.loud - 40 { if !s.speaking, !s.waiting { s.began = now } }; s.loud = now }
      if s.out == nil, now - s.loud < 0.28 { s.waiting = true }
      if !s.speaking, s.waiting || now - s.loud < 0.28 { Feed.begin(&s) }
      if s.speaking { for x in s.out ?? [] { x.yield(AnalyzerInput(buffer: out)) }; s.sound += Feed.samples(out); return }
      // What is said while no recognizer is ready is kept, all of it.
      s.recent.append(out); s.length += seconds
      while s.length > (s.waiting ? 60 : 0.4), let f = s.recent.first { s.length -= Double(f.frameLength) / to.sampleRate; s.recent.removeFirst() }
    }
  }
}
