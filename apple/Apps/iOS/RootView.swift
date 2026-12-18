import SwiftUI

struct RootView: View {
    @ObservedObject var model: AppModel

    var body: some View {
        TabView {
            NavigationStack {
                FamilyHubView(model: model)
            }
            .tabItem {
                Label("Family Hub", systemImage: "person.3")
            }

            NavigationStack {
                ScheduleView(model: model)
            }
            .tabItem {
                Label("Schedule / Call Board", systemImage: "calendar")
            }

            NavigationStack {
                MailboxView(model: model)
            }
            .tabItem {
                Label("Mailbox", systemImage: "tray")
            }

            NavigationStack {
                ScriptViewerView(model: model)
            }
            .tabItem {
                Label("Script Viewer", systemImage: "text.book.closed")
            }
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
