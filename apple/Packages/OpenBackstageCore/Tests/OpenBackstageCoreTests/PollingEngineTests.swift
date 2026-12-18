import Foundation
import XCTest
@testable import OpenBackstageCore

final class PollingEngineTests: XCTestCase {
    func testStubFetchRecordsTwoTicksWithoutANetworkCall() async {
        let engine = PollingEngine(sleeper: { _ in })
        let log = TickLog()

        await engine.start(interval: 2.5) {
            let count = await log.record()
            if count == 2 {
                await engine.stop()
            }
        }

        let deadline = Date().addingTimeInterval(2)
        while await log.count < 2 && Date() < deadline {
            await Task.yield()
        }
        await engine.stop()
        for _ in 0..<30 {
            await Task.yield()
        }

        let ticks = await log.count
        XCTAssertEqual(ticks, 2)
    }
}

private actor TickLog {
    private(set) var count = 0

    func record() -> Int {
        count += 1
        return count
    }
}
