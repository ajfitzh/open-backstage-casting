import SwiftUI

struct RootView: View {
    @ObservedObject var model: AppModel
    @ObservedObject private var router = NotificationRouter.shared

    var body: some View {
        TabView(selection: $router.selectedTab) {
            NavigationStack {
                FamilyHubView(model: model)
            }
            .tabItem {
                Label("Family Hub", systemImage: "person.3")
            }
            .tag(iOSAppTab.family)

            NavigationStack {
                ScheduleView(model: model)
            }
            .tabItem {
                Label("Schedule / Call Board", systemImage: "calendar")
            }
            .tag(iOSAppTab.schedule)

            MailboxView(
                model: model,
                targetThreadId: router.targetThreadId,
                onConsumedTargetThread: { router.targetThreadId = nil }
            )
            .tabItem {
                Label("Mailbox", systemImage: "tray")
            }
            .tag(iOSAppTab.mailbox)

            NavigationStack {
                ScriptViewerView(model: model)
            }
            .tabItem {
                Label("Script Viewer", systemImage: "text.book.closed")
            }
            .tag(iOSAppTab.script)
        }
        .onOpenURL { url in
            if url.scheme == "openbackstage-native" {
                router.handleURL(url)
            }
        }
        .task {
            await router.requestAuthorizationAndRegister()
        }
    }
}

extension NotificationRouter {
    /// Routes `mailbox_reply`, `call_board`, and `conflict_status` onto the tabs.
    /// `MailboxView` consumes `targetThreadId` after it pushes the thread.
    @discardableResult
    func routeNotificationPayload(type: String, threadId: Int? = nil) -> Bool {
        switch type {
        case "mailbox_reply":
            selectedTab = .mailbox
            if let threadId {
                targetThreadId = threadId
            }
            return true
        case "call_board":
            targetThreadId = nil
            selectedTab = .schedule
            return true
        case "conflict_status":
            targetThreadId = nil
            selectedTab = .family
            return true
        default:
            return false
        }
    }
}

extension View {
    func stagedSignOut(model: AppModel) -> some View {
        toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button("Sign Out") {
                    Task { await model.signOut() }
                }
            }
        }
    }
}
