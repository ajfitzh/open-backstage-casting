import Foundation

// MARK: - Notification Preferences (TASK-099, TASK-100)

public struct NotificationPreferencesDTO: Codable, Sendable, Equatable {
    public var mailbox: Bool
    public var callBoard: Bool
    public var conflicts: Bool
    public var shifts: Bool

    public init(mailbox: Bool, callBoard: Bool, conflicts: Bool, shifts: Bool) {
        self.mailbox = mailbox
        self.callBoard = callBoard
        self.conflicts = conflicts
        self.shifts = shifts
    }
}

public struct NotificationPreferencesResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var preferences: NotificationPreferencesDTO
}

public struct NotificationPreferencesUpdateResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var tenant: String
    public var preferences: NotificationPreferencesDTO
}
