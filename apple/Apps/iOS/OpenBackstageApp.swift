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
            Self.configureLiquidGlassTabBar()
        }
        return true
    }

    @MainActor
    private static func configureLiquidGlassTabBar() {
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(Color.stagedCard)
        appearance.shadowColor = UIColor(Color.stagedGlassStrokeTop)

        let selectedColor = UIColor(Color.stagedAccent)
        let normalColor = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(Color(stagedHex: "CBD5E1"))
                : UIColor(Color(stagedHex: "4B5563"))
        }

        for itemAppearance in [
            appearance.stackedLayoutAppearance,
            appearance.inlineLayoutAppearance,
            appearance.compactInlineLayoutAppearance,
        ] {
            itemAppearance.selected.iconColor = selectedColor
            itemAppearance.selected.titleTextAttributes = [.foregroundColor: selectedColor]
            itemAppearance.normal.iconColor = normalColor
            itemAppearance.normal.titleTextAttributes = [.foregroundColor: normalColor]
        }

        let tabBar = UITabBar.appearance()
        tabBar.standardAppearance = appearance
        tabBar.scrollEdgeAppearance = appearance
        tabBar.isTranslucent = false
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

    private var effectiveColorScheme: ColorScheme? {
        #if DEBUG
        if let override = UITestConfig.current?.colorSchemeOverride {
            return override
        }
        #endif
        return themePreference.colorScheme
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if !model.didRestore {
                    ProgressView("Opening Staged")
                } else if model.session == nil {
                    SignInView(model: model)
                } else if model.isStationRevokedPreview {
                    StationModeView(model: model, roomLabel: "Stage Door Check-In")
                } else {
                    RootView(model: model)
                        .id(model.sessionIdentity)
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
            .preferredColorScheme(effectiveColorScheme)
            .tint(Color.stagedAccent)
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

enum AppEnvironment {
    static var isTestFlightOrDebug: Bool {
        #if DEBUG
        return true
        #else
        return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
        #endif
    }

    static var isRunningUITests: Bool {
        #if DEBUG
        return UITestConfig.isActive
        #else
        return false
        #endif
    }

    static var showsQATools: Bool {
        isTestFlightOrDebug && !isRunningUITests
    }
}

final class AppModel: ObservableObject {
    static let defaultBaseURL = URL(string: "https://www.open-backstage.org") ?? URL(fileURLWithPath: "/")
    static let demoBaseURL = URL(string: "https://demo.open-backstage.org") ?? URL(fileURLWithPath: "/")

    @Published private(set) var session: StoredSession?
    @Published private(set) var didRestore = false
    @Published private(set) var activeProductionId: Int?
    @Published private(set) var availableProductions: [ScheduleProduction] = []

    private static let activeProductionKeyPrefix = "staged.activeProductionId."

    private var activeProductionStorageKey: String {
        Self.activeProductionKeyPrefix + currentTenant.lowercased()
    }

    @MainActor
    func setActiveProduction(id: Int?) {
        activeProductionId = id
        if let id, id > 0 {
            UserDefaults.standard.set(id, forKey: activeProductionStorageKey)
        } else {
            UserDefaults.standard.removeObject(forKey: activeProductionStorageKey)
        }
    }

    @MainActor
    func updateAvailableProductions(_ list: [ScheduleProduction]) {
        availableProductions = list
        if let activeProductionId, !list.isEmpty, !list.contains(where: { $0.id == activeProductionId }) {
            self.activeProductionId = nil
            UserDefaults.standard.removeObject(forKey: activeProductionStorageKey)
        }
    }

    @MainActor
    private func restoreActiveProductionForTenant() {
        let saved = UserDefaults.standard.integer(forKey: activeProductionStorageKey)
        activeProductionId = saved > 0 ? saved : nil
        availableProductions = []
    }

    var activeProductionTitle: String? {
        guard let activeProductionId else { return nil }
        return availableProductions.first(where: { $0.id == activeProductionId })?.title
    }

    private(set) var client: APIClient
    let tokens: KeychainTokenStore
    private let sessionStore: any TokenStoring
    let offlineStore: OfflineStore
    private(set) var offlineMonitor: OfflineMonitor

    var isStationRevokedPreview: Bool {
        #if DEBUG
        return UITestConfig.current?.mode == .stationRevoked
        #else
        return false
        #endif
    }

    var currentTenant: String {
        session?.tenant ?? "default"
    }

    var activeServerURL: URL {
        client.baseURL
    }

    var isDemoServer: Bool {
        let host = client.baseURL.host?.lowercased() ?? ""
        return host == "demo.open-backstage.org" || host.hasSuffix(".demo.open-backstage.org") || host == "demo.localhost"
    }

    var sessionIdentity: String {
        let server = session?.serverURL ?? client.baseURL.absoluteString
        let tenant = session?.tenant ?? ""
        let email = session?.email ?? ""
        return "\(server)|\(tenant)|\(email)"
    }

    init() {
        let tokens = KeychainTokenStore()
        self.tokens = tokens
        let baseURL = Self.defaultBaseURL
        #if DEBUG
        if let testConfig = UITestConfig.current {
            let memStore = MemoryTokenStore(session: testConfig.initialSession)
            self.sessionStore = memStore
            self.client = APIClient(
                baseURL: baseURL,
                tokenStore: memStore,
                transport: testConfig.makeTransport()
            )
        } else {
            self.sessionStore = tokens
            self.client = APIClient(baseURL: baseURL, tokenStore: tokens)
        }
        #else
        self.sessionStore = tokens
        self.client = APIClient(baseURL: baseURL, tokenStore: tokens)
        #endif
        let supportDir = FileManager.default
            .urls(for: .applicationSupportDirectory, in: .userDomainMask)
            .first ?? FileManager.default.temporaryDirectory
        let store = OfflineStore(directory: supportDir.appendingPathComponent("offline-store", isDirectory: true))
        self.offlineStore = store
        self.offlineMonitor = OfflineMonitor(store: store, sender: self.client)
    }

    @MainActor
    func setBaseURL(_ url: URL) {
        #if DEBUG
        if UITestConfig.isActive { return }
        #endif
        guard client.baseURL != url else { return }
        offlineMonitor.stop()
        client = APIClient(baseURL: url, tokenStore: sessionStore)
        offlineMonitor = OfflineMonitor(store: offlineStore, sender: client)
        offlineMonitor.start()
    }

    @MainActor
    func restore() async {
        guard !didRestore else { return }
        let loaded = await sessionStore.load()
        if let rawServer = loaded?.serverURL,
           let url = URL(string: rawServer),
           url.scheme == "https" || url.scheme == "http"
        {
            if url.host?.lowercased() == "open-backstage.org" {
                setBaseURL(Self.defaultBaseURL)
            } else {
                setBaseURL(url)
            }
        }
        session = loaded
        restoreActiveProductionForTenant()
        didRestore = true
    }

    @MainActor
    func adoptStoredSession() async {
        session = await sessionStore.load()
        restoreActiveProductionForTenant()
        didRestore = true
    }

    @MainActor
    func adoptAuthSession(_ auth: AuthSession, serverURL: URL) async {
        if let biometricToken = auth.biometricToken, !biometricToken.isEmpty {
            tokens.saveBiometricCredential(
                token: biometricToken,
                tenant: auth.tenant,
                serverURL: serverURL.absoluteString
            )
        }
        await adoptStoredSession()
    }

    @MainActor
    func signInQATester(email: String) async throws {
        setBaseURL(Self.defaultBaseURL)
        let auth = try await client.exchangeQATester(email: email, tenant: "qa")
        await adoptAuthSession(auth, serverURL: Self.defaultBaseURL)
    }

    @MainActor
    func listAuthorizedWorkspaces() async throws -> [AuthorizedWorkspaceDTO] {
        #if DEBUG
        if let testWorkspaces = UITestConfig.current?.authorizedWorkspaces {
            return testWorkspaces
        }
        #endif
        return try await authorized {
            try await self.client.listWorkspaces()
        }
    }

    @MainActor
    func switchWorkspace(to slug: String) async throws {
        let target = slug.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !target.isEmpty else { return }
        if target.caseInsensitiveCompare(currentTenant) == .orderedSame {
            return
        }
        let auth = try await authorized {
            try await self.client.switchWorkspace(tenant: target)
        }
        await adoptAuthSession(auth, serverURL: client.baseURL)
    }

    @MainActor
    func launchDemoJourney(journeyId: String, passcode: String) async throws {
        setBaseURL(Self.demoBaseURL)
        let auth = try await client.enterDemoJourney(journeyId: journeyId, passcode: passcode)
        tokens.saveDemoPasscode(passcode)
        await adoptAuthSession(auth, serverURL: Self.demoBaseURL)
    }

    @MainActor
    func launchDemoScenario(scenario: String, persona: String?, passcode: String) async throws {
        setBaseURL(Self.demoBaseURL)
        let auth = try await client.enterDemoScenario(
            scenario: scenario,
            persona: persona,
            passcode: passcode
        )
        tokens.saveDemoPasscode(passcode)
        await adoptAuthSession(auth, serverURL: Self.demoBaseURL)
    }

    @MainActor
    func switchActiveDemoPersona(_ persona: String) async throws {
        guard let tenant = session?.tenant, tenant.hasPrefix("scn-") else { return }
        setBaseURL(Self.demoBaseURL)
        let savedPasscode = tokens.loadDemoPasscode()
        let auth = try await client.switchDemoPersona(
            tenant: tenant,
            persona: persona,
            passcode: savedPasscode
        )
        await adoptAuthSession(auth, serverURL: Self.demoBaseURL)
    }

    /// Writes the live viewer role back into Keychain so the next launch can
    /// gate the Crew tab before Family Hub returns.
    @MainActor
    func persistViewerRole(_ role: String?, scope: String?) async {
        guard var stored = await sessionStore.load() else { return }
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
        await sessionStore.save(stored)
        session = stored
    }

    @MainActor
    func signOut() async {
        await NotificationRouter.shared.unregisterCurrentDevice(client: client)
        await sessionStore.clear()
        setBaseURL(Self.defaultBaseURL)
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
                session = await sessionStore.load()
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
