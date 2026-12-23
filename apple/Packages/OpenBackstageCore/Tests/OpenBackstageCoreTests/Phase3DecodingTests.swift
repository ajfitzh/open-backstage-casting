import Foundation
import XCTest
@testable import OpenBackstageCore

final class Phase3DecodingTests: XCTestCase {
    func testFamilyHubDecodesCheckInCountsAndRemainsBackwardsCompatible() throws {
        let decoder = JSONDecoder()
        let live = try decoder.decode(FamilyHub.self, from: Data("""
        {"tenant":"cytfred","orgName":"Cypress","viewer":{"email":"parent@example.com","name":"Parent","role":"Parent","scope":"parent"},"members":[],"rehearsals":[{"eventId":1,"productionId":1,"productionTitle":"Show","eventDate":"2026-12-17","startTime":"18:00","endTime":"21:00","eventType":"Rehearsal","location":"Studio","calledStudents":[],"checkedInCount":4,"totalCastCount":12}],"conflicts":[],"checkedInCount":4,"totalCastCount":12}
        """.utf8))
        XCTAssertEqual(live.checkedInCount, 4)
        XCTAssertEqual(live.totalCastCount, 12)
        XCTAssertEqual(live.nextCallCheckedInCount, 4)
        XCTAssertEqual(live.nextCallTotalCastCount, 12)
        XCTAssertEqual(live.rehearsals.first?.checkedInCount, 4)

        let legacy = try decoder.decode(FamilyHub.self, from: Data("""
        {"tenant":"cytfred","orgName":"Cypress","viewer":{"email":"parent@example.com","name":"Parent","role":"Parent","scope":"parent"},"members":[],"rehearsals":[],"conflicts":[]}
        """.utf8))
        XCTAssertNil(legacy.checkedInCount)
        XCTAssertNil(legacy.totalCastCount)
        XCTAssertNil(legacy.nextCallCheckedInCount)
    }

    func testStoredSessionPersistsRoleAndDecodesLegacyKeychainPayloads() async throws {
        let encoder = JSONEncoder()
        let decoder = JSONDecoder()
        let session = StoredSession(
            accessToken: "access-token",
            refreshToken: "refresh-token",
            expiresIn: 900,
            tokenType: "Bearer",
            tenant: "cytfred",
            email: "crew@example.com",
            name: "Crew",
            role: "Stage Manager",
            scope: "staff"
        )
        let encoded = try encoder.encode(session)
        let decoded = try decoder.decode(StoredSession.self, from: encoded)
        XCTAssertEqual(decoded.role, "Stage Manager")
        XCTAssertEqual(decoded, session)

        let store = MemoryTokenStore()
        await store.save(session)
        let loaded = await store.load()
        XCTAssertEqual(loaded?.role, "Stage Manager")

        let legacy = try decoder.decode(StoredSession.self, from: Data("""
        {"accessToken":"access-token","refreshToken":"refresh-token","expiresIn":900,"tokenType":"Bearer","tenant":"cytfred","email":"parent@example.com","name":"Parent","scope":"parent"}
        """.utf8))
        XCTAssertNil(legacy.role)
        XCTAssertEqual(legacy.scope, "parent")

        let auth = try decoder.decode(AuthSession.self, from: Data("""
        {"accessToken":"a","refreshToken":"r","expiresIn":900,"tokenType":"Bearer","tenant":"cytfred","email":"crew@example.com","name":"Crew","role":"Stage Manager","scope":"staff"}
        """.utf8))
        XCTAssertEqual(StoredSession(auth: auth).role, "Stage Manager")
    }

    func testStageFeedDecodesOptionalCameraList() throws {
        let decoder = JSONDecoder()
        let legacy = try decoder.decode(TvStageFeed.self, from: Data("""
        {"productionId":9,"watchEnabled":true,"liveKit":{"url":"wss://example.livekit.cloud","token":"jwt","room":"cytfred-feed-stage"}}
        """.utf8))
        XCTAssertEqual(legacy.availableCameras.first?.key, "stage")

        let multi = try decoder.decode(TvStageFeed.self, from: Data("""
        {"productionId":9,"watchEnabled":true,"liveKit":{"url":"wss://example.livekit.cloud","token":"jwt","room":"cytfred-feed-stage"},"feeds":[{"key":"stage","label":"Stage","liveKit":{"url":"wss://example.livekit.cloud","token":"jwt","room":"cytfred-feed-stage"}},{"key":"lobby","label":"Lobby","liveKit":{"url":"wss://example.livekit.cloud","token":"jwt2","room":"cytfred-feed-lobby"}}]}
        """.utf8))
        XCTAssertEqual(multi.availableCameras.map(\.key), ["stage", "lobby"])
    }

    func testNotificationRoutingMapsCrewCheckInAndCallTimePayloads() {
        XCTAssertEqual(NotificationRouting.route(kind: "mailbox_reply", threadId: 9)?.tab, .mailbox)
        XCTAssertEqual(NotificationRouting.route(kind: "mailbox_reply", threadId: 9)?.threadId, 9)
        XCTAssertEqual(NotificationRouting.route(kind: "call_time_reminder")?.tab, .schedule)
        XCTAssertEqual(NotificationRouting.route(kind: "shift_reminder")?.tab, .schedule)
        XCTAssertEqual(NotificationRouting.route(kind: "check_in_alert")?.tab, .family)
        XCTAssertEqual(NotificationRouting.route(kind: "stage_manager_broadcast")?.tab, .crew)
        XCTAssertEqual(NotificationRouting.route(kind: "broadcast")?.refreshMailbox, true)
        XCTAssertNil(NotificationRouting.route(kind: "unknown"))
    }
}
