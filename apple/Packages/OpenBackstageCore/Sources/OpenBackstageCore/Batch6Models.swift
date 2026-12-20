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

// MARK: - Mailbox Mute, Read State & Next Call Widget Model (TASK-092, TASK-093, TASK-101)

public struct MailboxThreadMuteResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var threadId: Int
    public var muted: Bool
}

public struct MailboxThreadReadResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var threadId: Int
    public var read: Bool
}

public struct NextCallWidgetSnapshot: Codable, Sendable, Equatable {
    public var title: String
    public var location: String?
    public var startsAtISO8601: String

    public init(title: String, location: String?, startsAtISO8601: String) {
        self.title = title
        self.location = location
        self.startsAtISO8601 = startsAtISO8601
    }
}

