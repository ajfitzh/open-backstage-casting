import Foundation

public enum NotificationTab: String, Sendable, Equatable {
    case family
    case schedule
    case mailbox
    case script
    case crew
}

public struct NotificationRoute: Sendable, Equatable {
    public var tab: NotificationTab
    public var threadId: Int?
    public var refreshMailbox: Bool

    public init(tab: NotificationTab, threadId: Int? = nil, refreshMailbox: Bool = false) {
        self.tab = tab
        self.threadId = threadId
        self.refreshMailbox = refreshMailbox
    }
}

public enum NotificationRouting {
    /// Maps APNs `kind` / `type` values onto the Option 1 tabs.
    public static func route(kind: String, threadId: Int? = nil) -> NotificationRoute? {
        let normalized = kind.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch normalized {
        case "mailbox_reply", "mailbox", "signup_opened":
            return NotificationRoute(tab: .mailbox, threadId: threadId, refreshMailbox: true)
        case "call_board", "call_time", "call_time_reminder", "rehearsal_reminder", "shift_reminder":
            return NotificationRoute(tab: .schedule, refreshMailbox: false)
        case "conflict_status":
            return NotificationRoute(tab: .family, refreshMailbox: false)
        case "check_in", "check_in_alert", "checkin", "attendance", "attendance_alert":
            return NotificationRoute(tab: .family, refreshMailbox: false)
        case "crew", "intercom", "stage_manager", "stage_manager_broadcast", "broadcast", "shift_changed":
            return NotificationRoute(tab: .crew, refreshMailbox: normalized == "broadcast")
        default:
            return nil
        }
    }
}
