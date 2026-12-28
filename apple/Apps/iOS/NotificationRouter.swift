import Foundation
import OpenBackstageCore
import SwiftUI
#if canImport(UserNotifications)
import UserNotifications
#endif
#if canImport(UIKit)
import UIKit
#endif

@MainActor
public final class NotificationRouter: ObservableObject {
    public static let shared = NotificationRouter()

    @Published public var selectedTab: iOSAppTab = .family
    @Published public var targetThreadId: Int?
    @Published public var mailboxRefreshID = 0

    public static var currentToken: String?

    #if DEBUG
    public static let environment = "sandbox"
    #else
    public static let environment = "production"
    #endif

    public init() {}

    public func requestAuthorizationAndRegister() async {
        #if DEBUG
        if UITestConfig.isActive { return }
        #endif
        #if canImport(UserNotifications) && canImport(UIKit)
        do {
            let center = UNUserNotificationCenter.current()
            let granted = try await center.requestAuthorization(options: [.alert, .badge, .sound])
            if granted {
                UIApplication.shared.registerForRemoteNotifications()
            }
        } catch {
            // Silently ignore authorization errors
        }
        #endif
    }

    public func handleDeviceToken(_ deviceToken: Data, client: APIClient) async {
        let tokenString = deviceToken.map { String(format: "%02x", $0) }.joined()
        Self.currentToken = tokenString
        do {
            _ = try await client.registerDevice(token: tokenString, environment: Self.environment)
        } catch {
            // Ignore registration failures on launch/network transitions
        }
    }

    public func unregisterCurrentDevice(client: APIClient) async {
        guard let token = Self.currentToken else { return }
        do {
            _ = try await client.unregisterDevice(token: token)
        } catch {
            // Ignore unregister errors during sign out
        }
        Self.currentToken = nil
    }

    @discardableResult
    public func handleNotification(userInfo: [AnyHashable: Any]) -> Bool {
        // Server payload is `{ kind, threadId }` beside `aps` (`app/lib/apns-dispatch.ts`).
        let kind = (userInfo["kind"] as? String)
            ?? (userInfo["type"] as? String)
            ?? (userInfo["category"] as? String)
            ?? ""
        let threadId = Self.positiveIdentifier(userInfo["threadId"])
            ?? Self.positiveIdentifier(userInfo["thread_id"])
            ?? Self.positiveIdentifier(userInfo["targetId"])
        let handled = routeNotificationPayload(type: kind, threadId: threadId)
        if handled {
            mailboxRefreshID += 1
        }
        return handled
    }

    @discardableResult
    public func handleURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "openbackstage-native" else { return false }

        let host = url.host?.lowercased() ?? ""
        let pathComponents = url.pathComponents.filter { $0 != "/" }
        switch host {
        case "mailbox":
            let threadId = pathComponents.first.flatMap { Self.positiveIdentifier($0) }
            return routeNotificationPayload(type: "mailbox_reply", threadId: threadId)
        case "schedule":
            return routeNotificationPayload(type: "call_board")
        case "family":
            return routeNotificationPayload(type: "conflict_status")
        case "crew":
            return routeNotificationPayload(type: "crew")
        default:
            return false
        }
    }

    /// APNs `userInfo` values are Objective-C objects. `NSNumber` covers a JSON
    /// integer, and bridging also accepts a Swift `Int` stored in `Any`.
    private static func positiveIdentifier(_ value: Any?) -> Int? {
        let parsed: Int?
        if let number = value as? NSNumber {
            parsed = number.intValue
        } else if let string = value as? String {
            parsed = Int(string.trimmingCharacters(in: .whitespacesAndNewlines))
        } else {
            parsed = nil
        }
        guard let parsed, parsed > 0 else { return nil }
        return parsed
    }
}

public enum iOSAppTab: Hashable, Sendable {
    case family
    case schedule
    case mailbox
    case script
    case crew
}
