import Foundation

// MARK: - Batch 8 Staff Operations, Daily Call & Stage Tools (TASK-114..120)

public struct DailyCallEventDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
    public var eventDate: String
    public var startTime: String?
    public var endTime: String?
    public var location: String?
    public var productionId: Int?
}

public struct StaffDailyCallResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var date: String
    public var events: [DailyCallEventDTO]
}

public struct LiveStateSnapshotDTO: Codable, Sendable, Equatable {
    public var callState: String?
    public var activeScene: String?
    public var runnerNote: String?
    public var updatedBy: String?
    public var updatedAt: String?
}

public struct StaffLiveStateResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var productionId: Int
    public var state: LiveStateSnapshotDTO?
}

public struct ConflictQueueItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var studentName: String
    public var conflictType: String
    public var status: String
    public var notes: String?
}

public struct ScriptRevisionDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var versionLabel: String
    public var publishedAt: String
    public var summary: String?
}

public struct CommitteeTaskDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var committeeName: String
    public var title: String
    public var dueDate: String?
    public var isComplete: Bool
}

