import Foundation

// MARK: - Batch 9 Selective Blocking, Education, Worship & Rentals (TASK-128..139)

public struct BlockingPositionDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String { actorName }
    public var actorName: String
    public var x: Double
    public var y: Double
}

public struct BlockingBeatDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var label: String
    public var timestampSec: Double
    public var positions: [BlockingPositionDTO]
}

public struct CueTimelineItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var cueNumber: String
    public var department: String
    public var timestampSec: Double
    public var note: String
}

public struct ClassCatalogItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
    public var instructor: String?
    public var scheduleLabel: String?
}

public struct RollCallStudentDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var name: String
    public var mark: String
}

public struct ServicePlanItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
    public var durationMinutes: Int
    public var notes: String?
}

public struct RentalChecklistItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var label: String
    public var pickedUp: Bool
    public var returned: Bool
}
