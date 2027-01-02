import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import XCTest
@testable import OpenBackstageCore

final class ContractDecodingTests: XCTestCase {
    func testV1FixturesDecode() throws {
        let directory = try locateContractsDirectory()
        let fixtures = try FileManager.default.contentsOfDirectory(
            at: directory,
            includingPropertiesForKeys: nil
        )
        .filter { $0.lastPathComponent.hasPrefix("v1-") && $0.pathExtension == "json" }
        .sorted { $0.lastPathComponent < $1.lastPathComponent }

        XCTAssertFalse(fixtures.isEmpty, "expected v1 fixtures in \(directory.path)")

        for fixture in fixtures {
            let data = try Data(contentsOf: fixture)
            let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            XCTAssertNotNil(object, fixture.lastPathComponent)
            guard let object else { continue }

            if fixture.lastPathComponent == "v1-station-lifecycle.json" {
                let heartbeat = try XCTUnwrap(object["heartbeat"] as? [String: Any])
                let hbResp = try XCTUnwrap(heartbeat["response"])
                let hbData = try JSONSerialization.data(withJSONObject: hbResp)
                let decodedHb = try JSONDecoder().decode(StationHeartbeatResponse.self, from: hbData)
                XCTAssertTrue(decodedHb.ok)

                let revoke = try XCTUnwrap(object["revoke"] as? [String: Any])
                let revResp = try XCTUnwrap(revoke["response"])
                let revData = try JSONSerialization.data(withJSONObject: revResp)
                let decodedRev = try JSONDecoder().decode(StationRevokeResponse.self, from: revData)
                XCTAssertTrue(decodedRev.ok)
                XCTAssertFalse(decodedRev.alreadyRevoked)

                let repeatResp = try XCTUnwrap(revoke["repeatRevokeResponse"])
                let repeatData = try JSONSerialization.data(withJSONObject: repeatResp)
                let decodedRepeat = try JSONDecoder().decode(StationRevokeResponse.self, from: repeatData)
                XCTAssertTrue(decodedRepeat.alreadyRevoked)
                continue
            }

            var decodedPayload = false
            if let response = object["response"] {
                decodedPayload = true
                do {
                    try decodeResponse(file: fixture.lastPathComponent, value: response, fixture: object)
                } catch {
                    XCTFail("\(fixture.lastPathComponent) response failed to decode: \(error)")
                }
            }
            if let start = object["startResponse"] {
                decodedPayload = true
                do {
                    let startData = try JSONSerialization.data(withJSONObject: start)
                    let decoded = try JSONDecoder().decode(PairingStart.self, from: startData)
                    XCTAssertEqual(decoded.code.count, 6, fixture.lastPathComponent)
                } catch {
                    XCTFail("\(fixture.lastPathComponent) startResponse failed to decode: \(error)")
                }
            }
            if let approved = object["pollApprovedResponse"] {
                decodedPayload = true
                do {
                    let approvedData = try JSONSerialization.data(withJSONObject: approved)
                    _ = try JSONDecoder().decode(PairingApproved.self, from: approvedData)
                    _ = try JSONDecoder().decode(PairingPoll.self, from: approvedData)
                } catch {
                    XCTFail("\(fixture.lastPathComponent) pollApprovedResponse failed to decode: \(error)")
                }
            }
            XCTAssertTrue(
                decodedPayload,
                "\(fixture.lastPathComponent) has no response, startResponse, or pollApprovedResponse"
            )
        }
    }

    private func decodeResponse(file: String, value: Any, fixture: [String: Any]) throws {
        let data = try JSONSerialization.data(withJSONObject: value)
        let decoder = JSONDecoder()
        switch file {
        case "v1-auth.json":
            let auth = try decoder.decode(AuthSession.self, from: data)
            XCTAssertEqual(auth.expiresIn, 900)
        case "v1-auth-workspaces.json":
            let listed = try decoder.decode(AuthorizedWorkspacesResponse.self, from: data)
            XCTAssertEqual(listed.workspaces.count, 2)
            XCTAssertEqual(listed.workspaces.last?.name, "QA & Demo Theater")
        case "v1-family-hub.json":
            let hub = try decoder.decode(FamilyHub.self, from: data)
            XCTAssertEqual(hub.checkedInCount, 1)
            XCTAssertEqual(hub.totalCastCount, 12)
        case "v1-schedule.json":
            _ = try decoder.decode(Schedule.self, from: data)
        case "v1-family-conflicts.json":
            _ = try decoder.decode(ConflictSubmission.self, from: data)
        case "v1-mailbox.json":
            _ = try decoder.decode(Mailbox.self, from: data)
        case "v1-mailbox-thread.json":
            _ = try decoder.decode(MailboxThreadDetail.self, from: data)
        case "v1-mailbox-recipients.json":
            _ = try decoder.decode(MailboxRecipients.self, from: data)
        case "v1-mailbox-compose.json":
            _ = try decoder.decode(ThreadCreated.self, from: data)
        case "v1-script.json":
            _ = try decoder.decode(ScriptDocument.self, from: data)
        case "v1-tv-green-room.json":
            let room = try decoder.decode(GreenRoom.self, from: data)
            XCTAssertNil(room.stageFeed.liveKit)
        case "v1-tv-stage-feed.json":
            let feed = try decoder.decode(TvStageFeed.self, from: data)
            XCTAssertEqual(feed.liveKit?.room, "cytfred-feed-stage")
            XCTAssertEqual(feed.feeds?.first?.key, "stage")
            let disabled = try XCTUnwrap(fixture["disabledResponse"], "missing disabledResponse")
            let disabledData = try JSONSerialization.data(withJSONObject: disabled)
            let disabledFeed = try decoder.decode(TvStageFeed.self, from: disabledData)
            XCTAssertNil(disabledFeed.liveKit)
        case "v1-devices-apns.json":
            _ = try decoder.decode(OkResult.self, from: data)
        case "v1-show-history.json":
            let history = try decoder.decode(ShowHistoryListResponse.self, from: data)
            XCTAssertEqual(history.items.first?.title, "Starlight Revue")
            XCTAssertEqual(history.items.first?.year, 2024)
        case "v1-show-history-detail.json":
            let detail = try decoder.decode(ShowHistoryDetailResponse.self, from: data)
            XCTAssertEqual(detail.production.cast.first?.role, "Host")
            XCTAssertEqual(detail.production.cast.first?.personId, 501)
            XCTAssertEqual(detail.production.media.first?.caption, "Show poster")
        case "v1-show-history-actor.json":
            let actor = try decoder.decode(ActorHistoryResponse.self, from: data)
            XCTAssertEqual(actor.name, "Remy Adler")
            XCTAssertEqual(actor.items.first?.role, "Host")
        case "v1-show-history-role.json":
            let role = try decoder.decode(RoleHistoryResponse.self, from: data)
            XCTAssertEqual(role.role, "Narrator")
            XCTAssertEqual(role.items.first?.actorName, "Riley Chen")
        case "v1-shifts.json":
            let list = try decoder.decode(ShiftsListResponse.self, from: data)
            XCTAssertFalse(list.items.isEmpty)
            let accept = try XCTUnwrap(fixture["acceptResponse"])
            let acceptData = try JSONSerialization.data(withJSONObject: accept)
            let decodedAccept = try decoder.decode(ShiftActionResponse.self, from: acceptData)
            XCTAssertTrue(decodedAccept.ok)
            let drop = try XCTUnwrap(fixture["dropResponse"])
            let dropData = try JSONSerialization.data(withJSONObject: drop)
            let decodedDrop = try decoder.decode(ShiftActionResponse.self, from: dropData)
            XCTAssertEqual(decodedDrop.grant.status, "dropped")
        default:
            XCTFail("No DTO for \(file)")
            throw ContractTestError.unknownFixture(file)
        }
    }
}

final class MemoryTokenStoreTests: XCTestCase {
    func testLoadSaveClear() async {
        let store = MemoryTokenStore()
        let session = StoredSession(
            accessToken: "access-token",
            refreshToken: "refresh-token",
            expiresIn: 900,
            tokenType: "Bearer",
            tenant: "cytfred",
            email: "parent@example.com",
            name: "Parent",
            role: "Parent",
            scope: "parent"
        )

        let before = await store.load()
        XCTAssertNil(before)
        await store.save(session)
        let stored = await store.load()
        XCTAssertEqual(stored, session)
        await store.clear()
        let after = await store.load()
        XCTAssertNil(after)
    }
}

final class APIClientAuthorizationTests: XCTestCase {
    func testBearerIsSentOnlyForAuthenticatedCalls() async throws {
        let store = MemoryTokenStore(session: sampleSession)
        let log = RequestLog()
        let client = APIClient(
            baseURL: URL(string: "https://theater.test")!,
            tokenStore: store,
            transport: { request in
                await log.add(request)
                return (Data("{}".utf8), 200)
            }
        )

        _ = try? await client.exchangeApple(identityToken: "apple", fullName: "Ada", tenant: "cytfred")
        _ = try? await client.exchangeBiometric(biometricToken: "bio", tenant: "cytfred")
        _ = try? await client.refresh()
        _ = try? await client.startPairing()
        _ = try? await client.pollPairing(code: "123456", pollToken: "tok")
        _ = try? await client.listWorkspaces()
        _ = try? await client.switchWorkspace(tenant: "qa")
        _ = try? await client.familyHub()
        _ = try? await client.schedule(productionId: 1)
        _ = try? await client.schedule()
        _ = try? await client.submitConflict(
            productionId: 1,
            studentExternalId: 2,
            eventExternalId: 3,
            conflictType: "Absent",
            notes: ""
        )
        _ = try? await client.updateConflict(conflictId: 4, conflictType: "Late", notes: "n")
        _ = try? await client.withdrawConflict(conflictId: 4)
        _ = try? await client.mailbox()
        _ = try? await client.thread(id: 1)
        _ = try? await client.reply(threadId: 1, body: "ok")
        _ = try? await client.claimSlot(slotId: 9)
        _ = try? await client.unclaimSlot(slotId: 9)
        _ = try? await client.script(productionId: 1)
        _ = try? await client.greenRoom(productionId: 1)
        _ = try? await client.showHistory()
        _ = try? await client.showHistoryDetail(productionId: 41)

        let calls = await log.calls
        let unauthenticatedExchange = calls.filter {
            $0.method == "POST" && $0.path == "/api/v1/auth/exchange" && $0.authorization == nil
        }
        XCTAssertFalse(unauthenticatedExchange.isEmpty)
        assertCall(calls, method: "POST", path: "/api/v1/auth/refresh", authorization: nil)
        assertCall(calls, method: "POST", path: "/api/v1/tv/pair/start", authorization: nil)
        assertCall(calls, method: "GET", path: "/api/v1/tv/pair/poll", authorization: nil)
        assertCall(calls, method: "GET", path: "/api/v1/auth/workspaces", authorization: "Bearer access-token")
        let switchExchange = calls.first {
            $0.method == "POST" && $0.path == "/api/v1/auth/exchange" && $0.authorization == "Bearer access-token"
        }
        XCTAssertNotNil(switchExchange)
        assertCall(calls, method: "GET", path: "/api/v1/family/hub", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/schedule", authorization: "Bearer access-token")
        assertCall(calls, method: "POST", path: "/api/v1/family/conflicts", authorization: "Bearer access-token")
        assertCall(calls, method: "PATCH", path: "/api/v1/family/conflicts", authorization: "Bearer access-token")
        assertCall(calls, method: "DELETE", path: "/api/v1/family/conflicts", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/mailbox", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/mailbox/1", authorization: "Bearer access-token")
        assertCall(calls, method: "POST", path: "/api/v1/mailbox/1/reply", authorization: "Bearer access-token")
        assertCall(calls, method: "POST", path: "/api/v1/mailbox/slots/9/claim", authorization: "Bearer access-token")
        assertCall(calls, method: "POST", path: "/api/v1/mailbox/slots/9/unclaim", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/scripts/1", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/tv/green-room", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/show-history", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/show-history/41", authorization: "Bearer access-token")

        let poll = try XCTUnwrap(calls.first { $0.path == "/api/v1/tv/pair/poll" })
        XCTAssertTrue(poll.query.contains("code=123456"))
        XCTAssertTrue(poll.query.contains("pollToken=tok"))
        let withdrawal = try XCTUnwrap(calls.first { $0.method == "DELETE" })
        XCTAssertTrue(withdrawal.query.contains("conflictId=4"))
    }

    func testBlockingSetPieceOverridesDecodeAndResolve() throws {
        let json = """
        {
          "productionId": 157,
          "stageWidthFt": 40,
          "stageDepthFt": 24,
          "setPieces": [
            {
              "id": "819-set-a",
              "sceneName": "Newsboys' Lodging House & Newsie Square",
              "label": "Set A",
              "shape": "rect",
              "x": 61.25,
              "y": 50,
              "w": 20,
              "h": 41.667,
              "rotation": 90,
              "color": "#475569",
              "visibility": "onstage",
              "widthFt": 8,
              "depthFt": 10,
              "heightFt": 5,
              "transition": { "rotateDeltaDeg": 90, "direction": "cw", "durationSec": 3 }
            },
            {
              "id": "819-set-c",
              "sceneName": "Newsboys' Lodging House & Newsie Square",
              "label": "Set C",
              "shape": "wedge",
              "x": 115,
              "y": 25,
              "w": 22.5,
              "h": 18.75,
              "rotation": 0,
              "visibility": "offstage_ur"
            }
          ],
          "beats": [
            {
              "id": 1,
              "sceneName": "Newsboys' Lodging House & Newsie Square",
              "label": "S1 - Street",
              "timestampSec": 0,
              "setPieceStates": {
                "819-set-c": {
                  "x": 77.5,
                  "y": 41.667,
                  "rotation": 180,
                  "visibility": "onstage",
                  "attachedToId": "819-set-a"
                }
              },
              "positions": []
            }
          ]
        }
        """
        let decoded = try JSONDecoder().decode(BlockingResponseDTO.self, from: Data(json.utf8))
        XCTAssertEqual(decoded.setPieces?.count, 2)
        let basePieces = try XCTUnwrap(decoded.setPieces)
        XCTAssertEqual(basePieces[1].isOffstage, true)

        let resolved = BlockingSetPieceDTO.resolveForBeat(decoded.beats[0], from: basePieces)
        XCTAssertEqual(resolved.count, 2)
        XCTAssertEqual(resolved[1].x, 77.5)
        XCTAssertEqual(resolved[1].rotation, 180)
        XCTAssertEqual(resolved[1].visibility, "onstage")
        XCTAssertEqual(resolved[1].isOffstage, false)
        XCTAssertEqual(resolved[1].attachedToId, "819-set-a")
        // Original base piece remains unchanged
        XCTAssertEqual(basePieces[1].isOffstage, true)
    }

    func testAuthenticatedCallWithoutASessionDoesNotHitTheNetwork() async {
        let log = RequestLog()
        let client = APIClient(
            baseURL: URL(string: "https://theater.test")!,
            tokenStore: MemoryTokenStore(),
            transport: { request in
                await log.add(request)
                return (Data("{}".utf8), 200)
            }
        )

        do {
            _ = try await client.familyHub()
            XCTFail("expected a missing session to throw")
        } catch let error as APIError {
            XCTAssertEqual(error.statusCode, 401)
        } catch {
            XCTFail("unexpected error \(error)")
        }
        let calls = await log.calls
        XCTAssertTrue(calls.isEmpty)
    }

    private func assertCall(
        _ calls: [RequestLog.Call],
        method: String,
        path: String,
        authorization: String?,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let matches = calls.filter { $0.method == method && $0.path == path }
        XCTAssertFalse(matches.isEmpty, "missing \(method) \(path)", file: file, line: line)
        for match in matches {
            XCTAssertEqual(match.authorization, authorization, "\(method) \(path)", file: file, line: line)
        }
    }

    private var sampleSession: StoredSession {
        StoredSession(
            accessToken: "access-token",
            refreshToken: "refresh-token",
            expiresIn: 900,
            tokenType: "Bearer",
            tenant: "cytfred",
            email: "parent@example.com",
            name: "Parent",
            role: "Parent",
            scope: "parent"
        )
    }
}

private actor RequestLog {
    struct Call: Sendable {
        var method: String
        var path: String
        var query: String
        var authorization: String?
    }

    private(set) var calls: [Call] = []

    func add(_ request: URLRequest) {
        calls.append(
            Call(
                method: request.httpMethod ?? "",
                path: request.url?.path ?? "",
                query: request.url?.query ?? "",
                authorization: request.value(forHTTPHeaderField: "Authorization")
            )
        )
    }
}

private func locateContractsDirectory() throws -> URL {
    let fileManager = FileManager.default
    let seeds = [
        URL(fileURLWithPath: #filePath).deletingLastPathComponent(),
        URL(fileURLWithPath: fileManager.currentDirectoryPath),
    ]
    for seed in seeds {
        var current = seed.standardizedFileURL
        while true {
            let candidate = current.appendingPathComponent("docs/api-contracts", isDirectory: true)
            var isDirectory: ObjCBool = false
            if fileManager.fileExists(atPath: candidate.path, isDirectory: &isDirectory), isDirectory.boolValue {
                return candidate
            }
            let parent = current.deletingLastPathComponent()
            if parent.path == current.path {
                break
            }
            current = parent
        }
    }
    throw ContractTestError.missingContracts
}

private enum ContractTestError: Error {
    case missingContracts
    case unknownFixture(String)
}
