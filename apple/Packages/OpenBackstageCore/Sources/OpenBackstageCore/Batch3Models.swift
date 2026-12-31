import Foundation

// MARK: - Shifts (TASK-057, TASK-062)

public struct ShiftGrantDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var organizationId: Int
    public var personId: Int
    public var eventId: Int?
    public var productionId: Int?
    public var productionTitle: String?
    public var eventDate: String?
    public var startTime: String?
    public var endTime: String?
    public var eventType: String?
    public var role: String
    public var startsAt: String
    public var expiresAt: String
    public var acceptedAt: String?
    public var droppedAt: String?
    public var status: String
    public var createdAt: String
    public var updatedAt: String

    /// True when this grant or role-derived duty entry can unlock intercom, scanning, and check-in.
    public var isDutyReady: Bool {
        guard droppedAt == nil, eventId != nil else { return false }
        let normalized = status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return acceptedAt != nil || normalized == "accepted" || normalized == "active"
    }
}

public struct ShiftsListResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var items: [ShiftGrantDTO]
}

public struct ShiftActionResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var grant: ShiftGrantDTO
}

// MARK: - Shift Roster (TASK-059, TASK-062)

public struct ShiftRosterEntry: Codable, Sendable, Equatable, Identifiable {
    public var id: Int { personId }
    public var personId: Int
    public var displayName: String
    public var roleName: String?
    public var checkedIn: Bool
    public var hasAllergyFlag: Bool
    public var hasSafetyFlag: Bool
    public var pickupAuthorizedFlag: Bool
}

public struct ShiftRosterResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var eventId: Int
    public var shiftGrantId: Int
    public var items: [ShiftRosterEntry]
}

// MARK: - Shift Check-In (TASK-060, TASK-062)

public struct ShiftCheckInResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var eventId: Int
    public var subjectPersonId: Int
    public var action: String
    public var noOp: Bool
    public var status: String
    public var checkInTime: String?
    public var checkOutTime: String?
    public var auditId: Int?
}

// MARK: - Runner Alerts (TASK-061, TASK-062)

public struct RunnerAlertDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var actorName: String
    public var location: String
    public var createdAt: String
    public var createdBy: String
}

public struct RunnerAlertsResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var eventId: Int
    public var productionId: Int?
    public var alerts: [RunnerAlertDTO]
}

public struct AcknowledgeRunnerAlertResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var eventId: Int
    public var productionId: Int?
    public var alertId: String
    public var alreadyAcknowledged: Bool
    public var remainingCount: Int
}

// MARK: - Station Lifecycle (TASK-055, TASK-062)

public struct StationHeartbeatInfo: Codable, Sendable, Equatable {
    public var id: Int
    public var lastHeartbeatAt: String
    public var heartbeatStatus: String
}

public struct StationHeartbeatResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var station: StationHeartbeatInfo
}

public struct StationRevokeResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var stationDeviceId: Int
    public var organizationId: Int
    public var revokedAt: String
    public var revokedByEmail: String
    public var alreadyRevoked: Bool
}

// MARK: - Mobile Crew Intercom (TASK-065)

public struct IntercomMobileTokenResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var eventId: Int
    public var productionId: Int
    public var channel: String
    public var room: String
    public var url: String
    public var token: String
    public var expiresIn: Int
}
