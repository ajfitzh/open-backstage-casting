import XCTest
@testable import OpenBackstageCore

final class PracticeCompanionTests: XCTestCase {
    func testProgressivePrefixHideKeepsEarlierWordsHidden() {
        let line = element(
            id: "line-1",
            type: "dialogue",
            text: "one two three four",
            characterIds: ["charlie"]
        )

        let rendered = PracticeCompanion.hidePercents.map { percent in
            PracticeCompanion.concealLine(line, selectedCharacterId: "charlie", percent: percent)
        }

        XCTAssertEqual(
            rendered,
            [
                "███ two three four",
                "███ ███ three four",
                "███ ███ █████ four",
                "███ ███ █████ ████",
            ]
        )

        for index in 0..<(rendered.count - 1) {
            let earlier = rendered[index].split(separator: " ")
            let later = rendered[index + 1].split(separator: " ")
            for wordIndex in earlier.indices where earlier[wordIndex].contains("█") {
                XCTAssertTrue(
                    later[wordIndex].contains("█"),
                    "word \(wordIndex) hidden at \(PracticeCompanion.hidePercents[index]) must stay hidden"
                )
            }
        }

        let punctuated = element(
            id: "punct",
            type: "lyric",
            text: "Don't go, please",
            characterIds: ["charlie"]
        )
        XCTAssertEqual(
            PracticeCompanion.concealLine(punctuated, selectedCharacterId: "charlie", percent: 100),
            "███'█ ██, ██████"
        )
        XCTAssertEqual(
            PracticeCompanion.concealLine(punctuated, selectedCharacterId: "charlie", percent: 25),
            "███'█ go, please"
        )

        let withGap = element(
            id: "gap",
            type: "dialogue",
            text: "Hello ... there friend now",
            characterIds: ["charlie"]
        )
        XCTAssertEqual(
            PracticeCompanion.concealLine(withGap, selectedCharacterId: "charlie", percent: 25),
            "█████ ... there friend now"
        )
        XCTAssertEqual(
            PracticeCompanion.concealLine(withGap, selectedCharacterId: "charlie", percent: 100),
            "█████ ... █████ ██████ ███"
        )

        let cafe = element(id: "cafe", type: "dialogue", text: "Café", characterIds: ["charlie"])
        XCTAssertEqual(
            PracticeCompanion.concealLine(cafe, selectedCharacterId: "charlie", percent: 100),
            "████"
        )

        XCTAssertEqual(
            PracticeCompanion.concealLine(line, selectedCharacterId: "", percent: 100),
            line.text
        )
        XCTAssertFalse(PracticeCompanion.shouldConcealElement(line, selectedCharacterId: ""))
    }

    func testPeekReturnsTheOriginalLine() {
        let line = element(
            id: "line-1",
            type: "dialogue",
            text: "one two three four",
            characterIds: ["charlie"]
        )

        let peeked = PracticeCompanion.concealLine(
            line,
            selectedCharacterId: "charlie",
            percent: 100,
            peekedElementIds: ["line-1"]
        )
        XCTAssertEqual(peeked, "one two three four")

        let stillHidden = PracticeCompanion.concealLine(
            line,
            selectedCharacterId: "charlie",
            percent: 100,
            peekedElementIds: ["other-line"]
        )
        XCTAssertEqual(stillHidden, "███ ███ █████ ████")
    }

    func testPauseMsVectors() {
        XCTAssertEqual(PracticeCompanion.pauseMs(""), 1500)
        XCTAssertEqual(PracticeCompanion.pauseMs("..."), 1500)
        XCTAssertEqual(PracticeCompanion.pauseMs("♪"), 1500)
        XCTAssertEqual(PracticeCompanion.pauseMs("two words"), 1700)
        XCTAssertEqual(PracticeCompanion.pauseMs("Yes please"), 1700)
        XCTAssertEqual(PracticeCompanion.pauseMs("Yes."), 1500)
    }

    func testStageDirectionIsDroppedAndCueLineStaysVisible() {
        let direction = element(
            id: "dir",
            type: "stage_direction",
            text: "They cross downstage.",
            characterIds: []
        )
        let cue = element(
            id: "cue",
            type: "dialogue",
            text: "♪ Enter laughing",
            characterIds: ["sally"]
        )
        let actor = element(
            id: "actor",
            type: "lyric",
            text: "two words",
            characterIds: ["charlie"]
        )
        let musical = element(
            id: "music",
            type: "musical_cue",
            text: "Band starts.",
            characterIds: []
        )
        let scene = ScriptScene(
            id: "scene-1",
            act: 1,
            sceneNumber: 1,
            title: "Opening",
            elements: [direction, cue, actor, musical]
        )

        XCTAssertFalse(PracticeCompanion.shouldConcealElement(cue, selectedCharacterId: "charlie"))
        XCTAssertFalse(PracticeCompanion.shouldConcealElement(direction, selectedCharacterId: "charlie"))
        XCTAssertEqual(
            PracticeCompanion.concealLine(cue, selectedCharacterId: "charlie", percent: 100),
            "♪ Enter laughing"
        )
        XCTAssertEqual(
            PracticeCompanion.concealLine(direction, selectedCharacterId: "charlie", percent: 100),
            "They cross downstage."
        )

        let queue = PracticeCompanion.buildCueQueue(scenes: [scene], selectedCharacterId: "charlie")
        XCTAssertEqual(queue.map(\.elementId), ["cue", "actor"])
        XCTAssertEqual(queue[0].role, .cue)
        XCTAssertEqual(queue[0].speechText, "Enter laughing")
        XCTAssertEqual(queue[0].pauseMs, 0)
        XCTAssertEqual(queue[1].role, .actor)
        XCTAssertEqual(queue[1].speechText, "")
        XCTAssertEqual(queue[1].pauseMs, 1700)
        XCTAssertFalse(queue.contains { $0.elementId == "dir" })
        XCTAssertFalse(queue.contains { $0.elementId == "music" })
    }

    private func element(
        id: String,
        type: String,
        text: String,
        characterIds: [String]
    ) -> ScriptElement {
        ScriptElement(id: id, type: type, text: text, characterIds: characterIds)
    }
}
