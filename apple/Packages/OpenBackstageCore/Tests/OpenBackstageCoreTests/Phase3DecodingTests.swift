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

    func testQAAndDemoQuickAuthClientAndDecoding() async throws {
        let capture = QuickAuthRequestCapture()
        let store = MemoryTokenStore()
        let qaBaseURL = URL(string: "https://open-backstage.org")!
        let qaClient = APIClient(baseURL: qaBaseURL, tokenStore: store) { request in
            await capture.append(request)
            let path = request.url?.path ?? ""
            if path == "/api/v1/auth/qa-accounts" {
                return (
                    Data("""
                    {"enabled":true,"tenant":"qa","accounts":[{"label":"Dana Director","role":"Director","email":"director@qa.test"}]}
                    """.utf8),
                    200
                )
            }
            return (
                Data("""
                {"accessToken":"qa-acc","refreshToken":"qa-ref","biometricToken":"qa-bio","expiresIn":900,"tokenType":"Bearer","tenant":"qa","email":"director@qa.test","name":"Dana Director","role":"Director","scope":"staff"}
                """.utf8),
                200
            )
        }

        let qaList = try await qaClient.qaAccounts()
        XCTAssertTrue(qaList.enabled)
        XCTAssertEqual(qaList.accounts.first?.email, "director@qa.test")

        let qaSession = try await qaClient.exchangeQATester(email: "director@qa.test")
        XCTAssertEqual(qaSession.biometricToken, "qa-bio")
        let storedQA = await store.load()
        XCTAssertEqual(storedQA?.tenant, "qa")
        XCTAssertEqual(storedQA?.serverURL, "https://open-backstage.org")

        let demoBaseURL = URL(string: "https://demo.open-backstage.org")!
        let demoClient = APIClient(baseURL: demoBaseURL, tokenStore: store) { request in
            await capture.append(request)
            let path = request.url?.path ?? ""
            if request.httpMethod == "GET" && path == "/api/v1/auth/demo-scenario" {
                return (
                    Data("""
                    {"ok":true,"journeys":[{"id":"casting-night","title":"Casting night","summary":"Review cast","scenario":"casting-night","persona":"artistic"}],"scenarios":[{"name":"casting-night","title":"Casting night","summary":"Draft cast","clockNow":"2027-02-15T19:00:00.000Z","personas":["director","artistic"]}],"personas":[{"key":"director","label":"Director"},{"key":"artistic","label":"Artistic Team"}]}
                    """.utf8),
                    200
                )
            }
            return (
                Data("""
                {"accessToken":"demo-acc","refreshToken":"demo-ref","biometricToken":"demo-bio","expiresIn":900,"tokenType":"Bearer","tenant":"scn-casting-night-abc123","email":"artistic@scn-casting-night-abc123.scn.test","name":"Artie Score","role":"Staff","scope":"staff","orgName":"Scenario Theater (Casting night)","scenarioName":"casting-night","persona":"artistic"}
                """.utf8),
                200
            )
        }

        let catalog = try await demoClient.demoScenarioCatalog()
        XCTAssertTrue(catalog.ok)
        XCTAssertEqual(catalog.journeys.first?.id, "casting-night")

        let entered = try await demoClient.enterDemoJourney(journeyId: "casting-night", passcode: "1357")
        XCTAssertEqual(entered.scenarioName, "casting-night")
        XCTAssertEqual(entered.persona, "artistic")
        let storedDemo = await store.load()
        XCTAssertEqual(storedDemo?.serverURL, "https://demo.open-backstage.org")
        XCTAssertEqual(storedDemo?.scenarioName, "casting-night")
        XCTAssertEqual(storedDemo?.persona, "artistic")

        _ = try await demoClient.switchDemoPersona(tenant: "scn-casting-night-abc123", persona: "director")
        let allRequests = await capture.all()
        let switchReq = try XCTUnwrap(allRequests.last)
        XCTAssertEqual(switchReq.value(forHTTPHeaderField: "Authorization"), "Bearer demo-acc")
    }

    func testListAndSwitchWorkspaceUpdatesStoredSession() async throws {
        let store = MemoryTokenStore(
            session: StoredSession(
                accessToken: "cytfred-access",
                refreshToken: "cytfred-refresh",
                expiresIn: 900,
                tokenType: "Bearer",
                tenant: "cytfred",
                email: "owner@example.com",
                name: "Fred Owner",
                role: "Admin",
                scope: "staff"
            )
        )
        let client = APIClient(
            baseURL: URL(string: "https://www.open-backstage.org")!,
            tokenStore: store
        ) { request in
            let path = request.url?.path ?? ""
            if path == "/api/v1/auth/workspaces" {
                return (
                    Data("""
                    {"workspaces":[{"slug":"cytfred","name":"CYT Fredericksburg","role":"Admin"},{"slug":"qa","name":"QA & Demo Theater","role":"Parent/Guardian"}]}
                    """.utf8),
                    200
                )
            }
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer cytfred-access")
            let body = try XCTUnwrap(request.httpBody)
            let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
            XCTAssertEqual(json["method"] as? String, "switch-workspace")
            XCTAssertEqual(json["tenant"] as? String, "qa")
            XCTAssertEqual(json["refreshToken"] as? String, "cytfred-refresh")
            return (
                Data("""
                {"accessToken":"qa-access","refreshToken":"qa-refresh","biometricToken":"qa-bio","expiresIn":900,"tokenType":"Bearer","tenant":"qa","email":"owner@example.com","name":"Fred Owner","role":"Parent/Guardian","scope":"parent"}
                """.utf8),
                200
            )
        }

        let workspaces = try await client.listWorkspaces()
        XCTAssertEqual(workspaces.map(\.slug), ["cytfred", "qa"])
        XCTAssertEqual(
            workspaces[1].accessibilityLabel(selected: false),
            "QA & Demo Theater, Parent/Guardian, not selected"
        )

        let switched = try await client.switchWorkspace(tenant: "qa")
        XCTAssertEqual(switched.tenant, "qa")
        XCTAssertEqual(switched.role, "Parent/Guardian")
        XCTAssertEqual(switched.scope, "parent")
        let stored = await store.load()
        XCTAssertEqual(stored?.tenant, "qa")
        XCTAssertEqual(stored?.role, "Parent/Guardian")
        XCTAssertEqual(stored?.accessToken, "qa-access")
        XCTAssertNotEqual(stored?.role, "Admin")
    }
}

private actor QuickAuthRequestCapture {
    var requests: [URLRequest] = []

    func append(_ request: URLRequest) {
        requests.append(request)
    }

    func all() -> [URLRequest] {
        requests
    }
}
