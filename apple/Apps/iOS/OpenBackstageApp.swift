import Foundation
import OpenBackstageCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
#if canImport(UserNotifications)
import UserNotifications
#endif

#if canImport(UIKit) && canImport(UserNotifications)
final class OpenBackstageAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    static var appModel: AppModel?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // UIKit invokes this on the main thread. The notification center is main-actor isolated.
        MainActor.assumeIsolated {
            UNUserNotificationCenter.current().delegate = self
        }
        return true
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let token = deviceToken
        MainActor.assumeIsolated {
            guard let client = Self.appModel?.client else { return }
            _ = Task {
                await NotificationRouter.shared.handleDeviceToken(token, client: client)
            }
        }
    }

    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        let handled = MainActor.assumeIsolated {
            NotificationRouter.shared.handleNotification(userInfo: userInfo)
        }
        completionHandler(handled ? .newData : .noData)
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let userInfo = response.notification.request.content.userInfo
        MainActor.assumeIsolated {
            _ = NotificationRouter.shared.handleNotification(userInfo: userInfo)
        }
        completionHandler()
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let userInfo = notification.request.content.userInfo
        MainActor.assumeIsolated {
            _ = NotificationRouter.shared.handleNotification(userInfo: userInfo)
        }
        completionHandler([.banner, .badge, .sound])
    }
}
#endif

@main
struct OpenBackstageApp: App {
    #if canImport(UIKit) && canImport(UserNotifications)
    @UIApplicationDelegateAdaptor(OpenBackstageAppDelegate.self) private var appDelegate
    #endif

    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var model = AppModel()
    @AppStorage("staged.colorScheme") private var themePreferenceRaw = AppThemeMode.system.rawValue

    private var themePreference: AppThemeMode {
        AppThemeMode(rawValue: themePreferenceRaw) ?? .system
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if !model.didRestore {
                    ProgressView("Opening Staged")
                } else if model.session == nil {
                    SignInView(model: model)
                } else {
                    RootView(model: model)
                }
            }
            .onOpenURL { url in
                NotificationRouter.shared.handleURL(url)
            }
            .onChange(of: scenePhase) { _, newPhase in
                if newPhase == .active {
                    Task { await model.offlineMonitor.flushIfNeeded() }
                }
            }
            .preferredColorScheme(themePreference.colorScheme)
            .task {
                #if canImport(UIKit) && canImport(UserNotifications)
                OpenBackstageAppDelegate.appModel = model
                #endif
                model.offlineMonitor.start()
                await model.restore()
            }
        }
    }
}

final class AppModel: ObservableObject {
    @Published private(set) var session: StoredSession?
    @Published private(set) var didRestore = false

    let client: APIClient
    let tokens: KeychainTokenStore
    let offlineStore: OfflineStore
    let offlineMonitor: OfflineMonitor

    var currentTenant: String {
        session?.tenant ?? "default"
    }

    init() {
        let tokens = KeychainTokenStore()
        self.tokens = tokens
        let baseURL = URL(string: "https://open-backstage.org") ?? URL(fileURLWithPath: "/")
        let client = APIClient(baseURL: baseURL, tokenStore: tokens)
        self.client = client
        let supportDir = FileManager.default
            .urls(for: .applicationSupportDirectory, in: .userDomainMask)
            .first ?? FileManager.default.temporaryDirectory
        let store = OfflineStore(directory: supportDir.appendingPathComponent("offline-store", isDirectory: true))
        self.offlineStore = store
        self.offlineMonitor = OfflineMonitor(store: store, sender: client)
    }

    @MainActor
    func restore() async {
        guard !didRestore else { return }
        session = await tokens.load()
        didRestore = true
    }

    @MainActor
    func adoptStoredSession() async {
        session = await tokens.load()
        didRestore = true
    }

    /// Writes the live viewer role back into Keychain so the next launch can
    /// gate the Crew tab before Family Hub returns.
    @MainActor
    func persistViewerRole(_ role: String?, scope: String?) async {
        guard var stored = await tokens.load() else { return }
        let trimmedRole = role?.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedScope = scope?.trimmingCharacters(in: .whitespacesAndNewlines)
        var changed = false
        if let trimmedRole, !trimmedRole.isEmpty, stored.role != trimmedRole {
            stored.role = trimmedRole
            changed = true
        }
        if let trimmedScope, !trimmedScope.isEmpty, stored.scope != trimmedScope {
            stored.scope = trimmedScope
            changed = true
        }
        guard changed else { return }
        await tokens.save(stored)
        session = stored
    }

    @MainActor
    func signOut() async {
        await NotificationRouter.shared.unregisterCurrentDevice(client: client)
        await tokens.clear()
        session = nil
    }

    /// Runs an authenticated call. A 401 refreshes the bearer session once.
    @MainActor
    func authorized<T>(_ operation: @escaping () async throws -> T) async throws -> T {
        do {
            return try await operation()
        } catch let error as APIError where error.statusCode == 401 {
            do {
                _ = try await client.refresh()
                session = await tokens.load()
            } catch {
                await signOut()
                throw error
            }
            do {
                return try await operation()
            } catch {
                if let api = error as? APIError, api.statusCode == 401 {
                    await signOut()
                }
                throw error
            }
        }
    }

    func message(for error: Error) -> String {
        if error is CancellationError { return "" }
        if let api = error as? APIError {
            return api.message.isEmpty ? "The request failed." : api.message
        }
        let text = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? "The request failed." : text
    }
}
