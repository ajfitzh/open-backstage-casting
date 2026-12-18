import Foundation

/// Disk cache and FIFO mutation queue. The directory is injected so tests use a temp folder.
/// Pairing tokens, LiveKit tokens, and device tokens are not cache keys.
public struct OfflineStore: Sendable {
    public let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    public enum CacheKey: Sendable, Equatable {
        case familyHub(tenant: String)
        case schedule(tenant: String, productionId: Int?)
        case mailbox(tenant: String)
        case thread(tenant: String, threadId: Int)
        case script(tenant: String, productionId: Int)
    }

    /// Conflict writes and mailbox reply. `createThread` is not queued.
    public enum PendingMutation: Codable, Sendable, Equatable {
        case submitConflict(
            productionId: Int,
            studentExternalId: Int,
            eventExternalId: Int?,
            conflictType: String,
            notes: String
        )
        case updateConflict(conflictId: Int, conflictType: String, notes: String)
        case withdrawConflict(conflictId: Int)
        case reply(threadId: Int, body: String)
    }

    public struct DroppedMutation: Sendable, Equatable {
        public var mutation: PendingMutation
        public var message: String

        public init(mutation: PendingMutation, message: String) {
            self.mutation = mutation
            self.message = message
        }
    }

    public struct FlushResult: Sendable, Equatable {
        public var completed: Int
        public var dropped: [DroppedMutation]
        public var pending: [PendingMutation]

        public init(completed: Int, dropped: [DroppedMutation], pending: [PendingMutation]) {
            self.completed = completed
            self.dropped = dropped
            self.pending = pending
        }
    }

    public func load<T: Decodable & OfflineCacheable>(_ key: CacheKey) throws -> T? {
        let url = cacheFile(for: key)
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        let data = try Data(contentsOf: url)
        return try JSONDecoder().decode(T.self, from: data)
    }

    public func save<T: Encodable & OfflineCacheable>(_ value: T, key: CacheKey) throws {
        let url = cacheFile(for: key)
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        let data = try JSONEncoder().encode(value)
        try data.write(to: url, options: [.atomic])
    }

    public func enqueue(_ mutation: PendingMutation) throws {
        var items = try queuedMutations()
        items.append(mutation)
        try writeQueue(items)
    }

    public func queuedMutations() throws -> [PendingMutation] {
        let url = queueFile()
        guard FileManager.default.fileExists(atPath: url.path) else { return [] }
        let data = try Data(contentsOf: url)
        return try JSONDecoder().decode([PendingMutation].self, from: data)
    }

    /// Sends the queue in order through `sender`.
    /// 2xx drops the item. 400, 403, 404, and 409 drop it and keep the error string.
    /// 401 stops the flush and leaves that item and the rest queued.
    /// A network failure leaves the item queued and stops.
    public func flush(using sender: any OfflineMutationSending) async throws -> FlushResult {
        var items = try queuedMutations()
        var completed = 0
        var dropped: [DroppedMutation] = []
        while let item = items.first {
            do {
                try await send(item, using: sender)
                items.removeFirst()
                completed += 1
                try writeQueue(items)
            } catch let error as APIError where Self.terminalStatuses.contains(error.statusCode) {
                dropped.append(DroppedMutation(mutation: item, message: error.message))
                items.removeFirst()
                try writeQueue(items)
            } catch {
                try writeQueue(items)
                return FlushResult(completed: completed, dropped: dropped, pending: items)
            }
        }
        return FlushResult(completed: completed, dropped: dropped, pending: items)
    }

    private static let terminalStatuses: Set<Int> = [400, 403, 404, 409]

    private func send(_ mutation: PendingMutation, using sender: any OfflineMutationSending) async throws {
        switch mutation {
        case let .submitConflict(productionId, studentExternalId, eventExternalId, conflictType, notes):
            _ = try await sender.submitConflict(
                productionId: productionId,
                studentExternalId: studentExternalId,
                eventExternalId: eventExternalId,
                conflictType: conflictType,
                notes: notes
            )
        case let .updateConflict(conflictId, conflictType, notes):
            _ = try await sender.updateConflict(
                conflictId: conflictId,
                conflictType: conflictType,
                notes: notes
            )
        case let .withdrawConflict(conflictId):
            _ = try await sender.withdrawConflict(conflictId: conflictId)
        case let .reply(threadId, body):
            _ = try await sender.reply(threadId: threadId, body: body)
        }
    }

    private func writeQueue(_ items: [PendingMutation]) throws {
        let url = queueFile()
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        let data = try JSONEncoder().encode(items)
        try data.write(to: url, options: [.atomic])
    }

    private func queueFile() -> URL {
        directory.appendingPathComponent("queue.json")
    }

    private func cacheFile(for key: CacheKey) -> URL {
        let name: String
        switch key {
        case let .familyHub(tenant):
            name = "family-hub-\(safe(tenant)).json"
        case let .schedule(tenant, productionId):
            let production = productionId.map(String.init) ?? "all"
            name = "schedule-\(safe(tenant))-\(production).json"
        case let .mailbox(tenant):
            name = "mailbox-\(safe(tenant)).json"
        case let .thread(tenant, threadId):
            name = "thread-\(safe(tenant))-\(threadId).json"
        case let .script(tenant, productionId):
            name = "script-\(safe(tenant))-\(productionId).json"
        }
        return directory
            .appendingPathComponent("cache", isDirectory: true)
            .appendingPathComponent(name)
    }

    private func safe(_ value: String) -> String {
        var encoded = ""
        for character in value {
            if character.isLetter || character.isNumber || character == "-" || character == "_" {
                encoded.append(character)
            } else {
                encoded.append("_")
            }
        }
        return encoded.isEmpty ? "_" : encoded
    }
}

/// Response bodies the offline cache is allowed to store. Token payloads are not members.
public protocol OfflineCacheable: Codable, Sendable {}

extension FamilyHub: OfflineCacheable {}
extension Schedule: OfflineCacheable {}
extension Mailbox: OfflineCacheable {}
extension MailboxThreadDetail: OfflineCacheable {}
extension ScriptDocument: OfflineCacheable {}

/// The four writes `OfflineStore.flush` replays. `APIClient` already implements them.
public protocol OfflineMutationSending: Sendable {
    func submitConflict(
        productionId: Int,
        studentExternalId: Int,
        eventExternalId: Int?,
        conflictType: String,
        notes: String
    ) async throws -> ConflictSubmission

    func updateConflict(
        conflictId: Int,
        conflictType: String,
        notes: String
    ) async throws -> OkResult

    func withdrawConflict(conflictId: Int) async throws -> OkResult

    func reply(threadId: Int, body: String) async throws -> ReplyResult
}

extension APIClient: OfflineMutationSending {}
