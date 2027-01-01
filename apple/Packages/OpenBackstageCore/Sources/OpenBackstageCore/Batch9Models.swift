import Foundation

// MARK: - Batch 9 Selective Blocking, Education, Worship & Rentals (TASK-128..139)

public struct BlockingPositionDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String { actorName }
    public var actorName: String
    public var x: Double
    public var y: Double
    public var facingDeg: Double?
    public var choreoMove: String?
    public var choreoDirection: String?
    public var choreoRippleOffset: Int?

    public init(
        actorName: String,
        x: Double,
        y: Double,
        facingDeg: Double? = nil,
        choreoMove: String? = nil,
        choreoDirection: String? = nil,
        choreoRippleOffset: Int? = nil
    ) {
        self.actorName = actorName
        self.x = x
        self.y = y
        self.facingDeg = facingDeg
        self.choreoMove = choreoMove
        self.choreoDirection = choreoDirection
        self.choreoRippleOffset = choreoRippleOffset
    }
}

public struct BlockingBeatDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var sceneName: String?
    public var label: String
    public var cueLine: String?
    public var notes: String?
    public var bpm: Double?
    public var countNotes: String?
    public var timestampSec: Double
    public var positions: [BlockingPositionDTO]

    public init(
        id: Int,
        sceneName: String? = nil,
        label: String,
        cueLine: String? = nil,
        notes: String? = nil,
        bpm: Double? = nil,
        countNotes: String? = nil,
        timestampSec: Double,
        positions: [BlockingPositionDTO]
    ) {
        self.id = id
        self.sceneName = sceneName
        self.label = label
        self.cueLine = cueLine
        self.notes = notes
        self.bpm = bpm
        self.countNotes = countNotes
        self.timestampSec = timestampSec
        self.positions = positions
    }
}

public struct BlockingSetPieceDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var sceneName: String?
    public var label: String
    public var shape: String
    public var x: Double
    public var y: Double
    public var w: Double
    public var h: Double
    public var rotation: Double
    public var color: String?

    public init(
        id: String,
        sceneName: String? = nil,
        label: String,
        shape: String,
        x: Double,
        y: Double,
        w: Double,
        h: Double,
        rotation: Double = 0,
        color: String? = nil
    ) {
        self.id = id
        self.sceneName = sceneName
        self.label = label
        self.shape = shape
        self.x = x
        self.y = y
        self.w = w
        self.h = h
        self.rotation = rotation
        self.color = color
    }
}

public struct BlockingResponseDTO: Codable, Sendable, Equatable {
    public var productionId: Int
    public var stageWidthFt: Double
    public var stageDepthFt: Double
    public var beats: [BlockingBeatDTO]
    public var setPieces: [BlockingSetPieceDTO]?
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
