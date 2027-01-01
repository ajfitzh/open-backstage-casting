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
    public var sceneName: String?
    public var label: String
    public var cueLine: String?
    public var notes: String?
    public var timestampSec: Double
    public var positions: [BlockingPositionDTO]

    public init(
        id: Int,
        sceneName: String? = nil,
        label: String,
        cueLine: String? = nil,
        notes: String? = nil,
        timestampSec: Double,
        positions: [BlockingPositionDTO]
    ) {
        self.id = id
        self.sceneName = sceneName
        self.label = label
        self.cueLine = cueLine
        self.notes = notes
        self.timestampSec = timestampSec
        self.positions = positions
    }
}

public struct BlockingResponseDTO: Codable, Sendable, Equatable {
    public var productionId: Int
    public var stageWidthFt: Double
    public var stageDepthFt: Double
    public var beats: [BlockingBeatDTO]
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
