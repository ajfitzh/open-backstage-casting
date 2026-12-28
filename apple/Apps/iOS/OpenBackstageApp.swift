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
        appearance.configureWithTransparentBackground()
        appearance.backgroundColor = UIColor(Color.stagedSurface)
        appearance.shadowColor = .clear
        appearance.shadowImage = UIImage()
        appearance.backgroundImage = makeFloatingCapsuleTabBarImage()
        appearance.selectionIndicatorImage = makeActiveTabPillImage()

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

    @MainActor
    private static func makeFloatingCapsuleTabBarImage() -> UIImage {
        let size = CGSize(width: 120, height: 83)
        let capInsets = UIEdgeInsets(top: 54, left: 48, bottom: 2, right: 48)

        func render(isDark: Bool) -> UIImage {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 3
            format.opaque = true
            let renderer = UIGraphicsImageRenderer(size: size, format: format)
            let image = renderer.image { context in
                let cg = context.cgContext

                let surface = isDark
                    ? UIColor(red: 14 / 255, green: 15 / 255, blue: 18 / 255, alpha: 1)
                    : UIColor(red: 242 / 255, green: 242 / 255, blue: 247 / 255, alpha: 1)
                surface.setFill()
                cg.fill(CGRect(origin: .zero, size: size))

                let pillRect = CGRect(x: 12, y: 1, width: 96, height: 50)
                let pillPath = UIBezierPath(roundedRect: pillRect, cornerRadius: 25)

                // Soft ambient drop shadow beneath the floating capsule
                cg.saveGState()
                let shadowColor = isDark
                    ? UIColor.black.withAlphaComponent(0.42).cgColor
                    : UIColor.black.withAlphaComponent(0.10).cgColor
                cg.setShadow(offset: CGSize(width: 0, height: 4), blur: 10, color: shadowColor)
                (isDark
                    ? UIColor(red: 24 / 255, green: 26 / 255, blue: 32 / 255, alpha: 1)
                    : UIColor.white).setFill()
                pillPath.fill()
                cg.restoreGState()

                // Frosted vertical glass gradient inside the capsule
                cg.saveGState()
                pillPath.addClip()
                let topColor = isDark
                    ? UIColor(red: 35 / 255, green: 39 / 255, blue: 52 / 255, alpha: 1).cgColor
                    : UIColor.white.cgColor
                let bottomColor = isDark
                    ? UIColor(red: 24 / 255, green: 26 / 255, blue: 32 / 255, alpha: 1).cgColor
                    : UIColor(red: 245 / 255, green: 246 / 255, blue: 250 / 255, alpha: 1).cgColor
                let colorSpace = CGColorSpaceCreateDeviceRGB()
                if let gradient = CGGradient(
                    colorsSpace: colorSpace,
                    colors: [topColor, bottomColor] as CFArray,
                    locations: [0, 1]
                ) {
                    cg.drawLinearGradient(
                        gradient,
                        start: CGPoint(x: pillRect.midX, y: pillRect.minY),
                        end: CGPoint(x: pillRect.midX, y: pillRect.maxY),
                        options: []
                    )
                }

                // Subtle top specular inner sheen
                let sheenColor = isDark
                    ? UIColor.white.withAlphaComponent(0.12)
                    : UIColor.white.withAlphaComponent(0.90)
                let sheenPath = UIBezierPath(
                    roundedRect: pillRect.insetBy(dx: 1, dy: 1),
                    cornerRadius: 24
                )
                sheenColor.setStroke()
                sheenPath.lineWidth = 0.75
                sheenPath.stroke()
                cg.restoreGState()

                // Crisp 1pt specular outer rim
                let strokeColor = isDark
                    ? UIColor.white.withAlphaComponent(0.20)
                    : UIColor.black.withAlphaComponent(0.08)
                strokeColor.setStroke()
                pillPath.lineWidth = 1
                pillPath.stroke()
            }
            return image.resizableImage(withCapInsets: capInsets, resizingMode: .stretch)
        }

        let asset = UIImageAsset()
        asset.register(render(isDark: false), with: UITraitCollection(userInterfaceStyle: .light))
        asset.register(render(isDark: true), with: UITraitCollection(userInterfaceStyle: .dark))
        return asset.image(with: UITraitCollection(userInterfaceStyle: .light))
    }

    @MainActor
    private static func makeActiveTabPillImage() -> UIImage {
        let size = CGSize(width: 76, height: 44)
        let capInsets = UIEdgeInsets(top: 21, left: 22, bottom: 21, right: 22)

        func render(isDark: Bool) -> UIImage {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 3
            format.opaque = false
            let renderer = UIGraphicsImageRenderer(size: size, format: format)
            let image = renderer.image { _ in
                let rect = CGRect(x: 2, y: 2, width: 72, height: 40)
                let path = UIBezierPath(roundedRect: rect, cornerRadius: 20)

                let fillColor = isDark
                    ? UIColor(red: 147 / 255, green: 197 / 255, blue: 253 / 255, alpha: 0.18)
                    : UIColor(red: 29 / 255, green: 78 / 255, blue: 216 / 255, alpha: 0.11)
                fillColor.setFill()
                path.fill()

                let strokeColor = isDark
                    ? UIColor(red: 147 / 255, green: 197 / 255, blue: 253 / 255, alpha: 0.32)
                    : UIColor(red: 29 / 255, green: 78 / 255, blue: 216 / 255, alpha: 0.22)
                strokeColor.setStroke()
                path.lineWidth = 1
                path.stroke()
            }
            return image
                .resizableImage(withCapInsets: capInsets, resizingMode: .stretch)
                .withRenderingMode(.alwaysOriginal)
        }

        let asset = UIImageAsset()
        asset.register(render(isDark: false), with: UITraitCollection(userInterfaceStyle: .light))
        asset.register(render(isDark: true), with: UITraitCollection(userInterfaceStyle: .dark))
        return asset.image(with: UITraitCollection(userInterfaceStyle: .light))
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

final class AppModel: ObservableObject {
    @Published private(set) var session: StoredSession?
    @Published private(set) var didRestore = false

    let client: APIClient
    let tokens: KeychainTokenStore
    private let sessionStore: any TokenStoring
    let offlineStore: OfflineStore
    let offlineMonitor: OfflineMonitor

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

    init() {
        let tokens = KeychainTokenStore()
        self.tokens = tokens
        let baseURL = URL(string: "https://open-backstage.org") ?? URL(fileURLWithPath: "/")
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
    func restore() async {
        guard !didRestore else { return }
        session = await sessionStore.load()
        didRestore = true
    }

    @MainActor
    func adoptStoredSession() async {
        session = await sessionStore.load()
        didRestore = true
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
