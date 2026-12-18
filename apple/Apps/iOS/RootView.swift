import OpenBackstageCore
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

            NavigationStack {
                MailboxView(model: model, targetThreadId: router.targetThreadId)
            }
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

    // Handles openbackstage-native deep links and remote push notification types
    func routeNotificationPayload(type: String, threadId: Int? = nil) {
        switch type {
        case "mailbox_reply":
            router.selectedTab = .mailbox
            router.targetThreadId = threadId
        case "call_board":
            router.selectedTab = .schedule
        case "conflict_status":
            router.selectedTab = .family
        default:
            break
        }
    }
}

extension View {
    func stagedSignOut(model: AppModel) -> some View {
        toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button("Sign Out") {
                    Task {
                        await NotificationRouter.shared.unregisterCurrentDevice(client: model.client)
                        await model.signOut()
                    }
                }
            }
        }
    }
}
