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

    public static var currentToken: String?

    #if DEBUG
    public static let environment = "sandbox"
    #else
    public static let environment = "production"
    #endif

    public init() {}

    public func requestAuthorizationAndRegister() async {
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
        let type = userInfo["type"] as? String ?? ""

        switch type {
        case "mailbox_reply":
            selectedTab = .mailbox
            if let threadIdString = userInfo["threadId"] as? String, let tid = Int(threadIdString) {
                targetThreadId = tid
            } else if let tid = userInfo["threadId"] as? Int {
                targetThreadId = tid
            } else if let threadIdString = userInfo["thread_id"] as? String, let tid = Int(threadIdString) {
                targetThreadId = tid
            } else if let tid = userInfo["thread_id"] as? Int {
                targetThreadId = tid
            }
            return true

        case "call_board":
            selectedTab = .schedule
            return true

        case "conflict_status":
            selectedTab = .family
            return true

        default:
            return false
        }
    }

    @discardableResult
    public func handleURL(_ url: URL) -> Bool {
        guard url.scheme == "openbackstage-native" else { return false }

        let host = url.host ?? ""
        let pathComponents = url.pathComponents.filter { $0 != "/" }

        if host == "mailbox" {
            selectedTab = .mailbox
            if let first = pathComponents.first, let tid = Int(first) {
                targetThreadId = tid
            }
            return true
        } else if host == "schedule" {
            selectedTab = .schedule
            return true
        } else if host == "family" {
            selectedTab = .family
            return true
        }

        return false
    }
}

public enum iOSAppTab: Hashable, Sendable {
    case family
    case schedule
    case mailbox
    case script
}
