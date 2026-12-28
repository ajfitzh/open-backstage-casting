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

    private static let liquidGlassCapsuleTag = 0x57A6ED01

    @MainActor
    static func makeLiquidGlassTabBarAppearance() -> UITabBarAppearance {
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(Color.stagedSurface)
        appearance.shadowColor = .clear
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

        return appearance
    }

    @MainActor
    private static func configureLiquidGlassTabBar() {
        let appearance = makeLiquidGlassTabBarAppearance()
        let tabBar = UITabBar.appearance()
        tabBar.standardAppearance = appearance
        tabBar.scrollEdgeAppearance = appearance
        tabBar.isTranslucent = false
    }

    @MainActor
    static func applyLiquidGlassChrome(to tabBar: UITabBar) {
        let appearance = makeLiquidGlassTabBarAppearance()
        tabBar.standardAppearance = appearance
        tabBar.scrollEdgeAppearance = appearance
        tabBar.isTranslucent = false

        let capsule: TabBarFloatingCapsuleView
        if let existing = tabBar.viewWithTag(liquidGlassCapsuleTag) as? TabBarFloatingCapsuleView {
            capsule = existing
        } else {
            let created = TabBarFloatingCapsuleView(frame: .zero)
            created.tag = liquidGlassCapsuleTag
            capsule = created
        }

        if tabBar.bounds.width > 24 {
            let safeBottom = tabBar.safeAreaInsets.bottom
            let barContentHeight = max(49, tabBar.bounds.height - safeBottom)
            let pillHeight = min(52, barContentHeight + 2)
            let pillY = max(0, (barContentHeight - pillHeight) / 2)
            let pillWidth = max(0, tabBar.bounds.width - 24)
            capsule.frame = CGRect(x: 12, y: pillY, width: pillWidth, height: pillHeight)
        }

        if let firstButton = tabBar.subviews.first(where: { $0 is UIControl }) {
            tabBar.insertSubview(capsule, belowSubview: firstButton)
        } else if capsule.superview == nil {
            tabBar.insertSubview(capsule, at: min(1, tabBar.subviews.count))
        }

        capsule.applyThemeColors()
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

private final class TabBarFloatingCapsuleView: UIView {
    private let fillView = UIView()

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        isAccessibilityElement = false
        accessibilityElementsHidden = true
        backgroundColor = .clear

        fillView.isUserInteractionEnabled = false
        fillView.isAccessibilityElement = false
        fillView.accessibilityElementsHidden = true
        fillView.clipsToBounds = true
        fillView.layer.cornerCurve = .continuous
        fillView.layer.borderWidth = 1
        fillView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        fillView.frame = bounds
        addSubview(fillView)

        layer.shadowOffset = CGSize(width: 0, height: 3)
        layer.shadowRadius = 8

        registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (view: TabBarFloatingCapsuleView, _) in
            view.applyThemeColors()
        }

        applyThemeColors()
    }

    required init?(coder: NSCoder) {
        nil
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let radius = bounds.height / 2
        fillView.frame = bounds
        fillView.layer.cornerRadius = radius
        layer.shadowPath = UIBezierPath(roundedRect: bounds, cornerRadius: radius).cgPath
        applyThemeColors()
    }

    func applyThemeColors() {
        let isDark = traitCollection.userInterfaceStyle == .dark
        fillView.backgroundColor = UIColor(Color.stagedCard).resolvedColor(with: traitCollection)
        fillView.layer.borderColor = (isDark
            ? UIColor.white.withAlphaComponent(0.18)
            : UIColor.black.withAlphaComponent(0.08)).cgColor
        layer.shadowColor = UIColor.black.cgColor
        layer.shadowOpacity = isDark ? 0.36 : 0.09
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
