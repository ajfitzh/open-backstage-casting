import OpenBackstageCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
#if canImport(UserNotifications)
import UserNotifications
#endif

struct RootView: View {
    @ObservedObject var model: AppModel
    @ObservedObject private var router = NotificationRouter.shared
    @State private var viewerRole: String?
    @State private var viewerScope: String?
    @StateObject private var intercom = CrewIntercomSession()
    @State private var intercomChannel = "crew"
    @State private var intercomGrant: ShiftGrantDTO?
    @State private var isShowingIntercom = false

    var body: some View {
        TabView(selection: $router.selectedTab) {
            staffTabContainer {
                NavigationStack {
                    applyStaffIntercomBar(FamilyHubView(model: model))
                }
            }
            .tabItem {
                Label("Today", systemImage: "sun.max")
            }
            .tag(iOSAppTab.family)

            if isCrewOrStaff {
                staffTabContainer {
                    NavigationStack {
                        applyStaffIntercomBar(ScriptViewerView(model: model))
                    }
                }
                .tabItem {
                    Label("Script", systemImage: "text.book.closed")
                }
                .tag(iOSAppTab.script)

                staffTabContainer {
                    MailboxView(
                        model: model,
                        targetThreadId: router.targetThreadId,
                        onConsumedTargetThread: { router.targetThreadId = nil },
                        usesInlineTitle: true,
                        topBar: { staffTopIntercomBar }
                    )
                }
                .tabItem {
                    Label("Mailbox", systemImage: "tray")
                }
                .tag(iOSAppTab.mailbox)

                staffTabContainer {
                    NavigationStack {
                        applyStaffIntercomBar(
                            CrewDashboardView(
                                model: model,
                                intercom: intercom,
                                intercomChannel: $intercomChannel
                            )
                        )
                    }
                }
                .tabItem {
                    Label("Crew", systemImage: "person.3.sequence")
                }
                .tag(iOSAppTab.crew)
            } else {
                NavigationStack {
                    ScheduleView(model: model)
                }
                .clipped()
                .toolbarBackground(Color.stagedSurface, for: .tabBar)
                .toolbarBackground(.visible, for: .tabBar)
                .liquidGlassTabBarChrome()
                .tabItem {
                    Label("Schedule", systemImage: "calendar")
                }
                .tag(iOSAppTab.schedule)

                MailboxView(
                    model: model,
                    targetThreadId: router.targetThreadId,
                    onConsumedTargetThread: { router.targetThreadId = nil }
                )
                .clipped()
                .toolbarBackground(Color.stagedSurface, for: .tabBar)
                .toolbarBackground(.visible, for: .tabBar)
                .liquidGlassTabBarChrome()
                .tabItem {
                    Label("Mailbox", systemImage: "tray")
                }
                .tag(iOSAppTab.mailbox)

                staffTabContainer {
                    NavigationStack {
                        ScriptViewerView(model: model)
                            .safeAreaInset(edge: .top, spacing: 0) {
                                Color.stagedSurface
                                    .frame(height: 20)
                                    .accessibilityHidden(true)
                            }
                    }
                }
                .tabItem {
                    Label("Script", systemImage: "text.book.closed")
                }
                .tag(iOSAppTab.script)
            }
        }
        .sheet(isPresented: $isShowingIntercom) {
            NavigationStack {
                if let grant = intercomGrant {
                    IntercomPTTView(model: model, session: intercom, grant: grant, channel: intercomChannel)
                } else {
                    Text("Accept a shift grant to use crew intercom.")
                        .foregroundStyle(Color.stagedSecondaryText)
                        .padding()
                        .navigationTitle("Crew Intercom")
                }
            }
        }
        .onOpenURL { url in
            if url.scheme == "openbackstage-native" {
                router.handleURL(url)
            }
        }
        .onChange(of: router.selectedTab) { _, tab in
            coerceTab(tab)
        }
        .onChange(of: isCrewOrStaff) { _, _ in
            coerceTab(router.selectedTab)
        }
        .task {
            await router.requestAuthorizationAndRegister()
            await refreshRoleGate()
            await refreshIntercomGrant()
        }
        .onChange(of: router.mailboxRefreshID) { _, _ in
            Task { await refreshMailboxBadge() }
        }
        .onDisappear {
            Task { await intercom.disconnect() }
        }
    }

    @ViewBuilder
    private func staffTabContainer<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .clipped()
            .toolbarBackground(Color.stagedSurface, for: .tabBar)
            .toolbarBackground(.visible, for: .tabBar)
            .liquidGlassTabBarChrome()
    }

    @ViewBuilder
    private func applyStaffIntercomBar<Content: View>(_ content: Content) -> some View {
        if isCrewOrStaff {
            content
                .navigationBarTitleDisplayMode(.inline)
                .safeAreaInset(edge: .top, spacing: 0) {
                    staffTopIntercomBar
                }
        } else {
            content
        }
    }

    private var staffTopIntercomBar: some View {
        staffIntercomInset
            .background(Color.stagedSurface)
            .clipped()
    }

    @ViewBuilder
    private var staffIntercomInset: some View {
        IntercomMiniBar(
            model: model,
            session: intercom,
            grant: intercomGrant,
            channel: intercomChannel,
            onOpenIntercom: { isShowingIntercom = true }
        )
    }

    private var isCrewOrStaff: Bool {
        RoleGate.isCrewOrStaff(
            role: viewerRole ?? model.session?.role,
            scope: viewerScope ?? model.session?.scope
        )
    }

    private func coerceTab(_ tab: iOSAppTab) {
        if isCrewOrStaff, tab == .schedule {
            router.selectedTab = .family
        } else if !isCrewOrStaff, tab == .crew {
            router.selectedTab = .family
        }
    }

    @MainActor
    private func refreshRoleGate() async {
        do {
            let client = model.client
            let hub = try await model.authorized {
                try await client.familyHub()
            }
            viewerRole = hub.viewer.role
            viewerScope = hub.viewer.scope
            await model.persistViewerRole(hub.viewer.role, scope: hub.viewer.scope)
        } catch {
            viewerRole = model.session?.role
            viewerScope = model.session?.scope
        }
    }

    @MainActor
    private func refreshIntercomGrant() async {
        guard isCrewOrStaff else {
            intercomGrant = nil
            return
        }
        do {
            let client = model.client
            let shifts = try await model.authorized {
                try await client.shifts()
            }
            intercomGrant = shifts.items.first { grant in
                grant.droppedAt == nil && (grant.status.lowercased() == "accepted" || grant.acceptedAt != nil)
            } ?? shifts.items.first
        } catch {
            intercomGrant = nil
        }
    }

    @MainActor
    private func refreshMailboxBadge() async {
        do {
            let client = model.client
            let mailbox = try await model.authorized {
                try await client.mailbox()
            }
            #if canImport(UserNotifications)
            try? await UNUserNotificationCenter.current().setBadgeCount(mailbox.unreadCount)
            #endif
        } catch {
            // Badge refresh is best-effort after a push.
        }
    }
}

extension NotificationRouter {
    /// Routes mailbox, call-time, check-in, conflict, and crew broadcasts onto the tabs.
    /// `MailboxView` consumes `targetThreadId` after it pushes the thread.
    @discardableResult
    func routeNotificationPayload(type: String, threadId: Int? = nil) -> Bool {
        guard let route = NotificationRouting.route(kind: type, threadId: threadId) else {
            return false
        }
        targetThreadId = route.tab == .mailbox ? route.threadId : nil
        selectedTab = tab(for: route.tab)
        return true
    }

    private func tab(for destination: NotificationTab) -> iOSAppTab {
        switch destination {
        case .family:
            return .family
        case .schedule:
            return .schedule
        case .mailbox:
            return .mailbox
        case .script:
            return .script
        case .crew:
            return .crew
        }
    }
}

private extension View {
    @ViewBuilder
    func liquidGlassTabBarChrome() -> some View {
        #if canImport(UIKit) && canImport(UserNotifications)
        background {
            TabBarLiquidGlassBridge()
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        #else
        self
        #endif
    }
}

#if canImport(UIKit) && canImport(UserNotifications)
private struct TabBarLiquidGlassBridge: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> TabBarLiquidGlassController {
        TabBarLiquidGlassController()
    }

    func updateUIViewController(_ uiViewController: TabBarLiquidGlassController, context: Context) {
        uiViewController.applyIfReady()
    }
}

private final class TabBarLiquidGlassController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isUserInteractionEnabled = false
        view.isAccessibilityElement = false
        view.accessibilityElementsHidden = true
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        applyIfReady()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        applyIfReady()
    }

    func applyIfReady() {
        guard let tabBar = tabBarController?.tabBar else { return }
        OpenBackstageAppDelegate.applyLiquidGlassChrome(to: tabBar)
    }
}
#endif
