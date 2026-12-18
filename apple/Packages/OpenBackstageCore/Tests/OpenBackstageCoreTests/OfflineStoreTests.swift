import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import XCTest
@testable import OpenBackstageCore

final class OfflineStoreTests: XCTestCase {
    func testCachesDtosWithoutTokens() throws {
        let directory = try makeTempDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = OfflineStore(directory: directory)

        let hub = try decode(FamilyHub.self, json: """
        {"tenant":"cytfred","orgName":"Cypress","viewer":{"email":"parent@example.com","name":"Parent","role":"Parent","scope":"parent"},"members":[],"rehearsals":[],"conflicts":[]}
        """)
        let schedule = try decode(Schedule.self, json: """
        {"tenant":"cytfred","productionId":1,"items":[]}
        """)
        let mailbox = try decode(Mailbox.self, json: """
        {"tenant":"cytfred","orgName":"Cypress","unreadCount":2,"threads":[]}
        """)
        let thread = try decode(MailboxThreadDetail.self, json: """
        {"thread":{"id":7,"kind":"direct","replyPolicy":"open_two_way","subject":"Question","productionId":null,"productionTitle":null,"isUnread":false,"lastMessageAt":"2026-01-01T00:00:00Z","lastMessagePreview":"Hi","createdByName":"Parent","hasSignupSheet":false,"signupFilledCount":0,"signupTotalCapacity":0},"messages":[],"signupSheets":[],"canReply":true,"replyDisabledReason":null}
        """)
        let script = try decode(ScriptDocument.self, json: """
        {"productionId":1,"showTitle":"Show","licenseStatus":"licensed","characters":[],"scenes":[]}
        """)

        try store.save(hub, key: .familyHub(tenant: "cytfred"))
        try store.save(schedule, key: .schedule(tenant: "cytfred", productionId: 1))
        try store.save(mailbox, key: .mailbox(tenant: "cytfred"))
        try store.save(thread, key: .thread(tenant: "cytfred", threadId: 7))
        try store.save(script, key: .script(tenant: "cytfred", productionId: 1))

        let loadedHub: FamilyHub = try XCTUnwrap(store.load(.familyHub(tenant: "cytfred")))
        let loadedSchedule: Schedule = try XCTUnwrap(store.load(.schedule(tenant: "cytfred", productionId: 1)))
        let loadedMailbox: Mailbox = try XCTUnwrap(store.load(.mailbox(tenant: "cytfred")))
        let loadedThread: MailboxThreadDetail = try XCTUnwrap(store.load(.thread(tenant: "cytfred", threadId: 7)))
        let loadedScript: ScriptDocument = try XCTUnwrap(store.load(.script(tenant: "cytfred", productionId: 1)))

        XCTAssertEqual(loadedHub, hub)
        XCTAssertEqual(loadedSchedule, schedule)
        XCTAssertEqual(loadedMailbox, mailbox)
        XCTAssertEqual(loadedThread, thread)
        XCTAssertEqual(loadedScript, script)
        XCTAssertNil(try store.load(.familyHub(tenant: "other")) as FamilyHub?)

        XCTAssertFalse(isCacheable(StoredSession.self))
        XCTAssertFalse(isCacheable(LiveKitSession.self))
        XCTAssertTrue(isCacheable(FamilyHub.self))

        let files = try cachedFiles(in: directory)
        XCTAssertEqual(files.count, 5)
        let blob = try files.map { try String(contentsOf: $0, encoding: .utf8) }.joined(separator: "\n")
        for forbidden in ["accessToken", "refreshToken", "pollToken", "deviceToken", "\"token\""] {
            XCTAssertFalse(blob.contains(forbidden), forbidden)
        }
        for file in files {
            XCTAssertFalse(file.lastPathComponent.lowercased().contains("token"))
        }
    }

    func testFlushSendsQueuedReplyThroughStub() async throws {
        let directory = try makeTempDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = OfflineStore(directory: directory)
        let log = ReplyLog()
        let sender = StubSender(log: log, reply: .success(ReplyResult(ok: true, messageId: 9)))

        try store.enqueue(.reply(threadId: 4, body: "On our way"))
        let result = try await store.flush(using: sender)

        let calls = await log.calls
        XCTAssertEqual(calls.count, 1)
        XCTAssertEqual(calls[0].threadId, 4)
        XCTAssertEqual(calls[0].body, "On our way")
        XCTAssertEqual(result.completed, 1)
        XCTAssertTrue(result.dropped.isEmpty)
        XCTAssertTrue(result.pending.isEmpty)
        XCTAssertTrue(try store.queuedMutations().isEmpty)
        let queue = try String(contentsOf: directory.appendingPathComponent("queue.json"), encoding: .utf8)
        XCTAssertFalse(queue.contains("createThread"))
    }

    func testNetworkFailureLeavesReplyQueued() async throws {
        let directory = try makeTempDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = OfflineStore(directory: directory)
        let sender = StubSender(log: ReplyLog(), reply: .network)
        let mutation = OfflineStore.PendingMutation.reply(threadId: 4, body: "Still here")

        try store.enqueue(mutation)
        let result = try await store.flush(using: sender)

        XCTAssertEqual(result.completed, 0)
        XCTAssertTrue(result.dropped.isEmpty)
        XCTAssertEqual(result.pending, [mutation])
        XCTAssertEqual(try store.queuedMutations(), [mutation])
    }

    func testTerminalStatusDropsTheItemAndKeepsTheError() async throws {
        let directory = try makeTempDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = OfflineStore(directory: directory)
        let sender = StubSender(
            log: ReplyLog(),
            reply: .http(APIError(statusCode: 409, message: "Reply is closed."))
        )
        let mutation = OfflineStore.PendingMutation.reply(threadId: 4, body: "Too late")

        try store.enqueue(mutation)
        let result = try await store.flush(using: sender)

        XCTAssertEqual(result.completed, 0)
        XCTAssertEqual(result.dropped.count, 1)
        XCTAssertEqual(result.dropped[0].message, "Reply is closed.")
        XCTAssertEqual(result.dropped[0].mutation, mutation)
        XCTAssertTrue(result.pending.isEmpty)
        XCTAssertTrue(try store.queuedMutations().isEmpty)
    }

    func testUnauthorizedStopsAndLeavesTheQueue() async throws {
        let directory = try makeTempDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = OfflineStore(directory: directory)
        let log = ReplyLog()
        let sender = StubSender(
            log: log,
            reply: .http(APIError(statusCode: 401, message: "Sign in required."))
        )
        let first = OfflineStore.PendingMutation.reply(threadId: 1, body: "First")
        let second = OfflineStore.PendingMutation.reply(threadId: 2, body: "Second")

        try store.enqueue(first)
        try store.enqueue(second)
        let result = try await store.flush(using: sender)

        XCTAssertEqual(result.completed, 0)
        XCTAssertTrue(result.dropped.isEmpty)
        XCTAssertEqual(result.pending, [first, second])
        XCTAssertEqual(try store.queuedMutations(), [first, second])
        let calls = await log.calls
        XCTAssertEqual(calls.count, 1)
        XCTAssertEqual(calls[0].threadId, 1)
    }

    private func makeTempDirectory() throws -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("offline-store-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }

    private func decode<T: Decodable>(_ type: T.Type, json: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(json.utf8))
    }

    private func cachedFiles(in directory: URL) throws -> [URL] {
        let cache = directory.appendingPathComponent("cache", isDirectory: true)
        return try FileManager.default.contentsOfDirectory(at: cache, includingPropertiesForKeys: nil)
    }

    private func isCacheable<T>(_ type: T.Type) -> Bool {
        T.self is any OfflineCacheable.Type
    }
}

final class Batch2APIClientTests: XCTestCase {
    func testNewRoutesDecodeAndSendBearer() async throws {
        let log = RequestLog()
        let client = APIClient(
            baseURL: URL(string: "https://theater.test")!,
            tokenStore: MemoryTokenStore(session: sampleSession),
            transport: { request in
                await log.add(request)
                let path = request.url?.path ?? ""
                if path == "/api/v1/tv/stage-feed" {
                    let production = request.url?.query?.contains("productionId=9") == true
                    let body = production ? enabledStageFeed : disabledStageFeed
                    return (Data(body.utf8), 200)
                }
                if path == "/api/v1/mailbox/recipients" {
                    return (Data(recipientsJSON.utf8), 200)
                }
                if path == "/api/v1/mailbox/threads" {
                    return (Data(#"{"ok":true,"threadId":1}"#.utf8), 200)
                }
                return (Data(#"{"ok":true}"#.utf8), 200)
            }
        )

        let registered = try await client.registerDevice(
            token: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
            environment: "sandbox"
        )
        XCTAssertTrue(registered.ok)
        let removed = try await client.unregisterDevice(
            token: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        )
        XCTAssertTrue(removed.ok)

        let recipients = try await client.mailboxRecipients()
        XCTAssertEqual(recipients.viewer.persona, "parent")
        XCTAssertTrue(recipients.canCompose)
        XCTAssertNil(recipients.composeBlockedReason)
        XCTAssertEqual(recipients.recipients.first?.title, "Stage Manager")

        let direct = try await client.createThread(
            kind: "direct",
            subject: "Question",
            body: "Can we leave at 8?",
            recipientPersonIds: [2]
        )
        XCTAssertEqual(direct.threadId, 1)

        let announcement = try await client.createThread(
            kind: "production_announcement",
            subject: "Call",
            body: "Call is at 6.",
            replyPolicy: "private_replies_only",
            audienceType: "production",
            productionId: 1
        )
        XCTAssertTrue(announcement.ok)

        let off = try await client.stageFeed(productionId: 1)
        XCTAssertEqual(off.productionId, 1)
        XCTAssertFalse(off.watchEnabled)
        XCTAssertNil(off.liveKit)

        let on = try await client.stageFeed(productionId: 9)
        XCTAssertTrue(on.watchEnabled)
        XCTAssertEqual(on.liveKit?.url, "wss://example.livekit.cloud")
        XCTAssertEqual(on.liveKit?.token, "jwt")
        XCTAssertEqual(on.liveKit?.room, "cytfred-feed-stage")

        let calls = await log.calls
        assertCall(calls, method: "POST", path: "/api/v1/devices/apns", authorization: "Bearer access-token")
        assertCall(calls, method: "DELETE", path: "/api/v1/devices/apns", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/mailbox/recipients", authorization: "Bearer access-token")
        assertCall(calls, method: "POST", path: "/api/v1/mailbox/threads", authorization: "Bearer access-token")
        assertCall(calls, method: "GET", path: "/api/v1/tv/stage-feed", authorization: "Bearer access-token")

        let register = try XCTUnwrap(calls.first { $0.method == "POST" && $0.path == "/api/v1/devices/apns" })
        let registerBody = try jsonObject(register.body)
        XCTAssertEqual(registerBody["token"] as? String, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        XCTAssertEqual(registerBody["environment"] as? String, "sandbox")

        let unregister = try XCTUnwrap(calls.first { $0.method == "DELETE" })
        let unregisterBody = try jsonObject(unregister.body)
        XCTAssertEqual(unregisterBody["token"] as? String, registerBody["token"] as? String)
        XCTAssertNil(unregisterBody["environment"])

        let directCall = try XCTUnwrap(calls.first { $0.method == "POST" && $0.path == "/api/v1/mailbox/threads" })
        let directBody = try jsonObject(directCall.body)
        XCTAssertEqual(directBody["kind"] as? String, "direct")
        XCTAssertEqual(directBody["recipientPersonIds"] as? [Int], [2])
        XCTAssertNil(directBody["attachments"])
        XCTAssertNil(directBody["signupSheet"])
        XCTAssertNil(directBody["sendEmailNotification"])
        XCTAssertNil(directBody["replyPolicy"])

        let staffCall = calls.last { $0.method == "POST" && $0.path == "/api/v1/mailbox/threads" }
        let staffBody = try jsonObject(try XCTUnwrap(staffCall).body)
        XCTAssertEqual(staffBody["kind"] as? String, "production_announcement")
        XCTAssertEqual(staffBody["replyPolicy"] as? String, "private_replies_only")
        XCTAssertEqual(staffBody["audienceType"] as? String, "production")
        XCTAssertEqual(staffBody["productionId"] as? Int, 1)
        XCTAssertNil(staffBody["recipientPersonIds"])

        let disabledCall = try XCTUnwrap(calls.first { $0.path == "/api/v1/tv/stage-feed" })
        XCTAssertTrue(disabledCall.query.contains("productionId=1"))
    }

    private func assertCall(
        _ calls: [RequestLog.Call],
        method: String,
        path: String,
        authorization: String?
    ) {
        let matches = calls.filter { $0.method == method && $0.path == path }
        XCTAssertFalse(matches.isEmpty, "missing \(method) \(path)")
        for match in matches {
            XCTAssertEqual(match.authorization, authorization, "\(method) \(path)")
        }
    }

    private func jsonObject(_ data: Data?) throws -> [String: Any] {
        let payload = try XCTUnwrap(data)
        let object = try JSONSerialization.jsonObject(with: payload) as? [String: Any]
        return try XCTUnwrap(object)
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

private let disabledStageFeed = """
{"productionId":1,"watchEnabled":false,"liveKit":null}
"""

private let enabledStageFeed = """
{"productionId":9,"watchEnabled":true,"liveKit":{"url":"wss://example.livekit.cloud","token":"jwt","room":"cytfred-feed-stage"}}
"""

private let recipientsJSON = """
{"viewer":{"id":1,"name":"Parent","persona":"parent"},"canCompose":true,"composeBlockedReason":null,"recipients":[{"id":2,"name":"Stage Manager","persona":"staff","title":"Stage Manager"}],"productions":[]}
"""

private struct StubSender: OfflineMutationSending {
    var log: ReplyLog
    var reply: StubReply

    func submitConflict(
        productionId: Int,
        studentExternalId: Int,
        eventExternalId: Int?,
        conflictType: String,
        notes: String
    ) async throws -> ConflictSubmission {
        throw UnexpectedSend()
    }

    func updateConflict(conflictId: Int, conflictType: String, notes: String) async throws -> OkResult {
        throw UnexpectedSend()
    }

    func withdrawConflict(conflictId: Int) async throws -> OkResult {
        throw UnexpectedSend()
    }

    func reply(threadId: Int, body: String) async throws -> ReplyResult {
        await log.add(threadId: threadId, body: body)
        switch reply {
        case let .success(result):
            return result
        case let .http(error):
            throw error
        case .network:
            throw URLError(.notConnectedToInternet)
        }
    }
}

private enum StubReply: Sendable {
    case success(ReplyResult)
    case http(APIError)
    case network
}

private struct UnexpectedSend: Error {}

private actor ReplyLog {
    struct Call: Sendable {
        var threadId: Int
        var body: String
    }

    private(set) var calls: [Call] = []

    func add(threadId: Int, body: String) {
        calls.append(Call(threadId: threadId, body: body))
    }
}

private actor RequestLog {
    struct Call: Sendable {
        var method: String
        var path: String
        var query: String
        var authorization: String?
        var body: Data?
    }

    private(set) var calls: [Call] = []

    func add(_ request: URLRequest) {
        calls.append(
            Call(
                method: request.httpMethod ?? "",
                path: request.url?.path ?? "",
                query: request.url?.query ?? "",
                authorization: request.value(forHTTPHeaderField: "Authorization"),
                body: request.httpBody
            )
        )
    }
}
