import Foundation

/// Progressive line hide and the cold-read cue queue.
/// Percents are 25, 50, 75, and 100. Cue lines and stage directions stay visible.
public enum PracticeCompanion {
    public static let hidePercents = [25, 50, 75, 100]

    public enum CueRole: String, Sendable, Equatable {
        case actor
        case cue
    }

    /// A cold-read item. Actor lines are not spoken (`speechText` is empty).
    public struct Cue: Sendable, Equatable {
        public var elementId: String
        public var role: CueRole
        public var speechText: String
        public var pauseMs: Int

        public init(elementId: String, role: CueRole, speechText: String, pauseMs: Int) {
            self.elementId = elementId
            self.role = role
            self.speechText = speechText
            self.pauseMs = pauseMs
        }
    }

    /// True only for `dialogue` or `lyric` spoken by the selected character.
    public static func shouldConcealElement(
        _ element: ScriptElement,
        selectedCharacterId: String
    ) -> Bool {
        guard !selectedCharacterId.isEmpty else { return false }
        guard element.type == "dialogue" || element.type == "lyric" else { return false }
        return element.characterIds.contains(selectedCharacterId)
    }

    /// Hides a prefix of concealable words. A peeked element id returns the original text.
    /// An empty character id, a cue line, and `stage_direction` are returned unchanged.
    public static func concealLine(
        _ element: ScriptElement,
        selectedCharacterId: String,
        percent: Int,
        peekedElementIds: Set<String> = []
    ) -> String {
        if peekedElementIds.contains(element.id) {
            return element.text
        }
        guard hidePercents.contains(percent) else {
            return element.text
        }
        guard shouldConcealElement(element, selectedCharacterId: selectedCharacterId) else {
            return element.text
        }
        return maskPrefix(element.text, percent: percent)
    }

    /// Actor and cue turns in document order. `stage_direction` and every other
    /// non-performance type stay out of the queue.
    public static func buildCueQueue(
        scenes: [ScriptScene],
        selectedCharacterId: String
    ) -> [Cue] {
        var queue: [Cue] = []
        for scene in scenes {
            for element in scene.elements {
                guard element.type == "dialogue" || element.type == "lyric" else { continue }
                let spoken = coldReadSpeechText(element.text)
                if shouldConcealElement(element, selectedCharacterId: selectedCharacterId) {
                    queue.append(
                        Cue(
                            elementId: element.id,
                            role: .actor,
                            speechText: "",
                            pauseMs: pauseMs(element.text)
                        )
                    )
                } else if !spoken.isEmpty {
                    queue.append(
                        Cue(
                            elementId: element.id,
                            role: .cue,
                            speechText: spoken,
                            pauseMs: 0
                        )
                    )
                }
            }
        }
        return queue
    }

    /// Actor pause at the cold-read defaults. Zero spoken words is 1500.
    /// A two-word line is 1700. The result is clamped to 1500...30000 and rounded to 100.
    public static func pauseMs(_ line: String) -> Int {
        let words = countSpokenWords(line)
        if words == 0 {
            return 1500
        }
        let speakingMs = (Double(words) / 150.0) * 60_000.0
        let rawMs = 900.0 + speakingMs
        let clamped = min(30_000.0, max(1_500.0, rawMs))
        return Int((clamped / 100.0).rounded()) * 100
    }

    private static func maskPrefix(_ text: String, percent: Int) -> String {
        var tokens = splitKeepingWhitespace(text)
        let concealable = tokens.indices.filter { index in
            !tokens[index].isWhitespace && containsLetterOrNumber(tokens[index].text)
        }
        let hideCount = concealable.isEmpty ? 0 : (concealable.count * percent + 99) / 100
        for index in concealable.prefix(hideCount) {
            tokens[index].text = maskWordBlackout(tokens[index].text)
        }
        return tokens.map(\.text).joined()
    }

    /// Same visible result as `maskWordBlackout`: letters and numbers become `█`.
    private static func maskWordBlackout(_ token: String) -> String {
        var masked = ""
        masked.reserveCapacity(token.count)
        for character in token {
            if character.isLetter || character.isNumber {
                masked.append("█")
            } else {
                masked.append(character)
            }
        }
        return masked
    }

    private static func containsLetterOrNumber(_ token: String) -> Bool {
        token.contains { $0.isLetter || $0.isNumber }
    }

    private struct LineToken {
        var text: String
        var isWhitespace: Bool
    }

    private static func splitKeepingWhitespace(_ text: String) -> [LineToken] {
        var tokens: [LineToken] = []
        var current = ""
        var currentIsWhitespace: Bool?
        for character in text {
            let isWhitespace = character.isWhitespace
            if currentIsWhitespace == nil {
                currentIsWhitespace = isWhitespace
                current.append(character)
            } else if currentIsWhitespace == isWhitespace {
                current.append(character)
            } else {
                tokens.append(LineToken(text: current, isWhitespace: currentIsWhitespace ?? false))
                current = String(character)
                currentIsWhitespace = isWhitespace
            }
        }
        if !current.isEmpty {
            tokens.append(LineToken(text: current, isWhitespace: currentIsWhitespace ?? false))
        }
        return tokens
    }

    /// Leading `♪` / `♫` plus the whitespace after that run, then collapsed spaces.
    private static func coldReadSpeechText(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let stripped = stripLeadingMusicNotes(trimmed)
        return stripped.split { $0.isWhitespace }.joined(separator: " ")
    }

    private static func countSpokenWords(_ text: String) -> Int {
        let spoken = coldReadSpeechText(text)
        if spoken.isEmpty { return 0 }
        return spoken.split { $0.isWhitespace }.reduce(into: 0) { count, token in
            if token.contains(where: { $0.isLetter || $0.isNumber }) {
                count += 1
            }
        }
    }

    private static func stripLeadingMusicNotes(_ text: String) -> String {
        let characters = Array(text)
        var index = 0
        var sawNote = false
        while index < characters.count, characters[index] == "♪" || characters[index] == "♫" {
            sawNote = true
            index += 1
        }
        if sawNote {
            while index < characters.count, characters[index].isWhitespace {
                index += 1
            }
        }
        return String(characters[index...])
    }
}
