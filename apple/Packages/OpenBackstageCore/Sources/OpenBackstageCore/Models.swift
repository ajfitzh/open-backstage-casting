// Codable DTOs for the v1 JSON fixtures in docs/api-contracts.
// Key names match the fixtures. Unknown keys are ignored.

public struct AuthSession: Codable, Sendable, Equatable {
    public var accessToken: String
    public var refreshToken: String
    public var biometricToken: String?
    public var expiresIn: Int
    public var tokenType: String
    public var tenant: String
    public var email: String
    public var name: String
    public var role: String
    public var scope: String
    public var orgName: String?
    public var scenarioName: String?
    public var persona: String?
}

public struct QATesterAccount: Codable, Sendable, Equatable, Identifiable {
    public var id: String { email }
    public var label: String
    public var role: String
    public var email: String

    public init(label: String, role: String, email: String) {
        self.label = label
        self.role = role
        self.email = email
    }
}

public struct QAAccountsResponse: Codable, Sendable, Equatable {
    public var enabled: Bool
    public var tenant: String
    public var accounts: [QATesterAccount]
}

public struct DemoJourneyOption: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var title: String
    public var summary: String
    public var scenario: String
    public var persona: String

    public init(
        id: String,
        title: String,
        summary: String,
        scenario: String,
        persona: String
    ) {
        self.id = id
        self.title = title
        self.summary = summary
        self.scenario = scenario
        self.persona = persona
    }
}

public struct DemoScenarioOption: Codable, Sendable, Equatable, Identifiable {
    public var id: String { name }
    public var name: String
    public var title: String
    public var summary: String
    public var clockNow: String
    public var personas: [String]

    public init(
        name: String,
        title: String,
        summary: String,
        clockNow: String,
        personas: [String]
    ) {
        self.name = name
        self.title = title
        self.summary = summary
        self.clockNow = clockNow
        self.personas = personas
    }
}

public struct DemoPersonaOption: Codable, Sendable, Equatable, Identifiable {
    public var id: String { key }
    public var key: String
    public var label: String

    public init(key: String, label: String) {
        self.key = key
        self.label = label
    }
}

public struct DemoScenarioCatalogResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var journeys: [DemoJourneyOption]
    public var scenarios: [DemoScenarioOption]
    public var personas: [DemoPersonaOption]
}

public struct FamilyViewer: Codable, Sendable, Equatable {
    public var email: String
    public var name: String
    public var role: String
    public var scope: String
}

public struct FamilyMember: Codable, Sendable, Equatable {
    public var id: Int
    public var name: String
    public var roles: [String]
}

public struct CalledStudent: Codable, Sendable, Equatable {
    public var studentId: Int
    public var studentName: String
    public var roleName: String
}

public struct Rehearsal: Codable, Sendable, Equatable {
    public var eventId: Int
    public var productionId: Int
    public var productionTitle: String
    public var eventDate: String
    public var startTime: String
    public var endTime: String
    public var eventType: String
    public var location: String
    public var calledStudents: [CalledStudent]
    public var checkedInCount: Int?
    public var totalCastCount: Int?
}

public struct FamilyConflict: Codable, Sendable, Equatable {
    public var id: Int
    public var productionId: Int
    public var productionTitle: String
    public var studentId: Int
    public var studentName: String
    public var eventId: Int?
    public var eventDate: String?
    public var conflictType: String
    public var notes: String
    public var submittedVia: String
    public var createdAtIso: String
}

public struct FamilyHub: Codable, Sendable, Equatable {
    public var tenant: String
    public var orgName: String
    public var viewer: FamilyViewer
    public var members: [FamilyMember]
    public var rehearsals: [Rehearsal]
    public var conflicts: [FamilyConflict]
    public var checkedInCount: Int?
    public var totalCastCount: Int?

    public var nextCallCheckedInCount: Int? {
        checkedInCount ?? rehearsals.first?.checkedInCount
    }

    public var nextCallTotalCastCount: Int? {
        totalCastCount ?? rehearsals.first?.totalCastCount
    }
}

public struct ScheduleProduction: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
    public var status: String?

    public init(id: Int, title: String, status: String? = nil) {
        self.id = id
        self.title = title
        self.status = status
    }
}

public struct Schedule: Codable, Sendable, Equatable {
    public var tenant: String
    public var productionId: Int?
    public var items: [Rehearsal]
    public var productions: [ScheduleProduction]?
}

public struct ConflictSubmission: Codable, Sendable, Equatable {
    public var ok: Bool
    public var conflictId: Int
}

public struct OkResult: Codable, Sendable, Equatable {
    public var ok: Bool
}

public struct MailboxThread: Codable, Sendable, Equatable {
    public var id: Int
    public var kind: String
    public var replyPolicy: String
    public var subject: String
    public var productionId: Int?
    public var productionTitle: String?
    public var isUnread: Bool
    public var lastMessageAt: String
    public var lastMessagePreview: String
    public var createdByName: String
    public var hasSignupSheet: Bool
    public var signupFilledCount: Int
    public var signupTotalCapacity: Int
}

public struct Mailbox: Codable, Sendable, Equatable {
    public var tenant: String
    public var orgName: String
    public var unreadCount: Int
    public var threads: [MailboxThread]
}

public struct MailboxMessage: Codable, Sendable, Equatable {
    public var id: Int
    public var senderName: String
    public var body: String
    public var createdAt: String
}

public struct SignupSlot: Codable, Sendable, Equatable {
    public var id: Int
    public var label: String
    public var filled: Bool
}

public struct SignupSheet: Codable, Sendable, Equatable {
    public var id: Int
    public var title: String
    public var slots: [SignupSlot]
}

public struct MailboxThreadDetail: Codable, Sendable, Equatable {
    public var thread: MailboxThread
    public var messages: [MailboxMessage]
    public var signupSheets: [SignupSheet]
    public var canReply: Bool
    public var replyDisabledReason: String?
}

public struct ReplyResult: Codable, Sendable, Equatable {
    public var ok: Bool
    public var messageId: Int
}

public struct ThreadCreated: Codable, Sendable, Equatable {
    public var ok: Bool
    public var threadId: Int
}

public struct MailboxComposeViewer: Codable, Sendable, Equatable {
    public var id: Int
    public var name: String
    public var persona: String
}

public struct MailboxComposeRecipient: Codable, Sendable, Equatable {
    public var id: Int
    public var name: String
    public var persona: String
    public var title: String
}

public struct MailboxComposeProduction: Codable, Sendable, Equatable {
    public var id: Int
    public var title: String
    public var status: String?
}

public struct MailboxRecipients: Codable, Sendable, Equatable {
    public var viewer: MailboxComposeViewer
    public var canCompose: Bool
    public var composeBlockedReason: String?
    public var recipients: [MailboxComposeRecipient]
    public var productions: [MailboxComposeProduction]
}

public struct SlotResult: Codable, Sendable, Equatable {
    public var ok: Bool
    public var slotId: Int
}

public struct ScriptCharacter: Codable, Sendable, Equatable {
    public var id: String
    public var scriptName: String
}

public struct ScriptElement: Codable, Sendable, Equatable {
    public var id: String
    public var type: String
    public var text: String
    public var characterIds: [String]
}

public struct ScriptScene: Codable, Sendable, Equatable {
    public var id: String
    public var act: Int
    public var sceneNumber: Int
    public var title: String
    public var elements: [ScriptElement]
}

public struct ScriptDocument: Codable, Sendable, Equatable {
    public var productionId: Int
    public var showTitle: String
    public var licenseStatus: String
    public var characters: [ScriptCharacter]
    public var scenes: [ScriptScene]
    public var backupPdfUrl: String?
    public var backupPdfFileName: String?
}

public struct ScriptLibraryItem: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
    public var author: String?
    public var status: String
    public var tags: [String]
    public var notes: String?
    public var sourceProductionId: Int?
    public var hasScript: Bool
    public var sceneCount: Int
    public var characterCount: Int
}

public struct ScriptLibraryResponse: Codable, Sendable, Equatable {
    public var items: [ScriptLibraryItem]
}

public struct PairingStart: Codable, Sendable, Equatable {
    public var code: String
    public var pollToken: String
    public var expiresAt: String
}

public struct PairingApproved: Codable, Sendable, Equatable {
    public var status: String
    public var accessToken: String
    public var expiresIn: Int
    public var tokenType: String
    public var tenant: String
    public var productionId: Int
    public var scope: String
}

public enum PairingPoll: Codable, Sendable, Equatable {
    case pending
    case expired
    case approved(PairingApproved)

    private enum CodingKeys: String, CodingKey {
        case status
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let status = try container.decode(String.self, forKey: .status)
        switch status {
        case "pending":
            self = .pending
        case "expired":
            self = .expired
        case "approved":
            self = .approved(try PairingApproved(from: decoder))
        default:
            throw DecodingError.dataCorruptedError(
                forKey: .status,
                in: container,
                debugDescription: "Unknown pairing status \(status)."
            )
        }
    }

    public func encode(to encoder: Encoder) throws {
        switch self {
        case .pending:
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode("pending", forKey: .status)
        case .expired:
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode("expired", forKey: .status)
        case .approved(let approved):
            try approved.encode(to: encoder)
        }
    }
}

public struct StageClockCallout: Codable, Sendable, Equatable {
    public var id: String
    public var message: String
    public var urgency: String
    public var createdAt: String
    public var createdBy: String
}

public struct StageClock: Codable, Sendable, Equatable {
    public var status: String
    public var label: String
    public var durationSeconds: Int
    public var targetEndsAtIso: String?
    public var pausedRemainingSeconds: Int?
    public var holdReason: String?
    public var callout: StageClockCallout?
    public var updatedAt: String
}

public struct GreenRoomLive: Codable, Sendable, Equatable {
    public var currentSceneLabel: String?
    public var onDeckSceneLabel: String?
    public var onDeckCastNames: [String]
    public var stageClock: StageClock?
    public var rehearsalDismissed: Bool
    public var updatedAt: String?
}

public struct CallBoardItem: Codable, Sendable, Equatable {
    public var id: Int
    public var eventType: String
    public var startTime: String
    public var endTime: String
    public var location: String
    public var notes: String
}

public struct CallBoard: Codable, Sendable, Equatable {
    public var date: String
    public var calls: [CallBoardItem]
}

public struct GreenRoomCallout: Codable, Sendable, Equatable {
    public var message: String
    public var urgency: String
    public var createdAt: String
}

public struct GreenRoomAnnouncements: Codable, Sendable, Equatable {
    public var lobby: [String]
    public var greenRoom: GreenRoomCallout?
}

/// Later batches may replace null with `{ url, token, room }`.
public struct LiveKitSession: Codable, Sendable, Equatable {
    public var url: String
    public var token: String
    public var room: String
}

public struct StageFeed: Codable, Sendable, Equatable {
    public var watchEnabled: Bool
    public var liveKit: LiveKitSession?
}

public struct GreenRoom: Codable, Sendable, Equatable {
    public var tenant: String
    public var productionId: Int
    public var productionTitle: String
    public var asOf: String
    public var live: GreenRoomLive
    public var callBoard: CallBoard
    public var announcements: GreenRoomAnnouncements
    public var stageFeed: StageFeed
}

public struct TvStageFeedCamera: Codable, Sendable, Equatable, Identifiable {
    public var id: String { key }
    public var key: String
    public var label: String
    public var liveKit: LiveKitSession?

    public init(key: String, label: String, liveKit: LiveKitSession? = nil) {
        self.key = key
        self.label = label
        self.liveKit = liveKit
    }
}

public struct TvStageFeed: Codable, Sendable, Equatable {
    public var productionId: Int
    public var watchEnabled: Bool
    public var liveKit: LiveKitSession?
    public var feeds: [TvStageFeedCamera]?

    public var availableCameras: [TvStageFeedCamera] {
        if let feeds, !feeds.isEmpty { return feeds }
        if let liveKit {
            return [TvStageFeedCamera(key: "stage", label: "Stage", liveKit: liveKit)]
        }
        return []
    }
}

public struct WorkspaceChoice: Codable, Sendable, Equatable {
    public var slug: String
    public var name: String

    public init(slug: String, name: String) {
        self.slug = slug
        self.name = name
    }
}
