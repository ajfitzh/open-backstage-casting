import Foundation

// MARK: - Auditions (TASK-066, TASK-067, TASK-068, TASK-069, TASK-070)

public struct AuditionProductionDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
}

public struct AuditionSlotDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var productionId: Int?
    public var timeLabel: String
    public var dateTime: String?
    public var capacity: Int
    public var bookedCount: Int
    public var remaining: Int
    public var isFull: Bool
}

public struct AuditionSubmissionDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var productionId: Int?
    public var performerId: Int?
    public var slotId: Int?
    public var auditionDate: String?
    public var song: String?
    public var monologue: String?
}

public struct AuditionsListResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var productions: [AuditionProductionDTO]
    public var slots: [AuditionSlotDTO]
    public var mySubmissions: [AuditionSubmissionDTO]
}

public struct AuditionBookResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var idempotent: Bool
    public var rescheduled: Bool
    public var auditionId: Int?
    public var slotId: Int
}

public struct AuditionCancelResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var auditionId: Int?
    public var slotId: Int
}

public struct AuditionDraftResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var draft: Bool
    public var auditionId: Int?
    public var productionId: Int
}

public struct EventConflictLockDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int { eventId }
    public var eventId: Int
    public var conflictAllowed: Bool
    public var isRequired: Bool
}

public struct AuditionConflictLocksResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var productionId: Int
    public var items: [EventConflictLockDTO]
}

// MARK: - Agreements (TASK-073, TASK-074, TASK-075)

public struct AgreementSummaryDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var productionId: Int?
    public var personId: Int?
    public var docType: String
    public var status: String
    public var signedAt: String?
}

public struct AgreementsListResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var items: [AgreementSummaryDTO]
}

public struct SignAgreementResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var id: Int
    public var alreadySigned: Bool
    public var signedAt: String
}

// MARK: - Compliance (TASK-076, TASK-077)

public struct ComplianceStatusItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int { personId }
    public var personId: Int
    public var status: String
    public var expiresAt: String?
}

public struct ComplianceStatusResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var items: [ComplianceStatusItemDTO]
}

// MARK: - Callbacks (TASK-078, TASK-079)

public struct CallbackNoticeDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var productionId: Int?
    public var status: String
    public var notifiedAt: String?
    public var acknowledged: Bool
}

public struct CallbacksListResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var items: [CallbackNoticeDTO]
}

public struct AcknowledgeCallbackResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var id: Int
    public var alreadyAcknowledged: Bool
    public var status: String
}
