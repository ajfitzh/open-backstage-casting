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

public struct BlockingSetPieceTransitionDTO: Codable, Sendable, Equatable {
    public var rotateDeltaDeg: Double?
    public var direction: String?
    public var durationSec: Double?

    public init(
        rotateDeltaDeg: Double? = nil,
        direction: String? = nil,
        durationSec: Double? = nil
    ) {
        self.rotateDeltaDeg = rotateDeltaDeg
        self.direction = direction
        self.durationSec = durationSec
    }
}

public struct BlockingSetPieceOverrideDTO: Codable, Sendable, Equatable {
    public var x: Double?
    public var y: Double?
    public var rotation: Double?
    public var visibility: String?
    public var attachedToId: String?
    public var transition: BlockingSetPieceTransitionDTO?

    public init(
        x: Double? = nil,
        y: Double? = nil,
        rotation: Double? = nil,
        visibility: String? = nil,
        attachedToId: String? = nil,
        transition: BlockingSetPieceTransitionDTO? = nil
    ) {
        self.x = x
        self.y = y
        self.rotation = rotation
        self.visibility = visibility
        self.attachedToId = attachedToId
        self.transition = transition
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
    public var setPieceStates: [String: BlockingSetPieceOverrideDTO]?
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
        setPieceStates: [String: BlockingSetPieceOverrideDTO]? = nil,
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
        self.setPieceStates = setPieceStates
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
    public var visibility: String?
    public var attachedToId: String?
    public var widthFt: Double?
    public var depthFt: Double?
    public var heightFt: Double?
    public var transition: BlockingSetPieceTransitionDTO?

    public var isOffstage: Bool {
        if let visibility, !visibility.isEmpty, visibility != "onstage" {
            return true
        }
        return x < 0 || x > 100
    }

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
        color: String? = nil,
        visibility: String? = nil,
        attachedToId: String? = nil,
        widthFt: Double? = nil,
        depthFt: Double? = nil,
        heightFt: Double? = nil,
        transition: BlockingSetPieceTransitionDTO? = nil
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
        self.visibility = visibility
        self.attachedToId = attachedToId
        self.widthFt = widthFt
        self.depthFt = depthFt
        self.heightFt = heightFt
        self.transition = transition
    }

    /// Filters `allPieces` to the beat's scene and applies optional mid-scene
    /// `beat.setPieceStates` overrides cleanly for both 2D and 3D views.
    public static func resolveForBeat(
        _ beat: BlockingBeatDTO,
        from allPieces: [BlockingSetPieceDTO],
        fallbackSceneName: String = ""
    ) -> [BlockingSetPieceDTO] {
        let target = (beat.sceneName ?? fallbackSceneName).trimmingCharacters(in: .whitespacesAndNewlines)
        let scoped = allPieces.filter { piece in
            if target.isEmpty { return true }
            return (piece.sceneName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "") == target
        }
        guard let states = beat.setPieceStates, !states.isEmpty else {
            return scoped
        }
        return scoped.map { piece in
            guard let ov = states[piece.id] else { return piece }
            var copy = piece
            if let x = ov.x, x.isFinite { copy.x = x }
            if let y = ov.y, y.isFinite { copy.y = y }
            if let rotation = ov.rotation, rotation.isFinite { copy.rotation = rotation }
            if let visibility = ov.visibility, !visibility.isEmpty { copy.visibility = visibility }
            if let attachedToId = ov.attachedToId { copy.attachedToId = attachedToId }
            if let transition = ov.transition { copy.transition = transition }
            return copy
        }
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
