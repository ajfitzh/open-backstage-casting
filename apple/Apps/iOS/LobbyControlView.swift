import OpenBackstageCore
import SwiftUI

/// Staff-only lobby announcement editor (TASK-113).
struct LobbyControlView: View {
    let apiClient: APIClient

    @State private var message = ""
    @State private var published = false
    @State private var isLoading = false
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        Form {
            Section("Lobby Announcement") {
                TextEditor(text: $message)
                    .frame(minHeight: 120)
                Toggle("Published to Lobby Displays", isOn: $published)
            }

            Section {
                Button {
                    Task { await saveAnnouncement() }
                } label: {
                    if isSaving {
                        ProgressView()
                    } else {
                        Text("Save Announcement")
                    }
                }
                .disabled(isSaving || isLoading)
            }

            if let statusMessage {
                Section {
                    Text(statusMessage)
                        .foregroundStyle(.green)
                }
            }

            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Lobby Control")
        .task {
            await loadAnnouncement()
        }
    }

    private func loadAnnouncement() async {
        isLoading = true
        errorMessage = nil
        do {
            let response = try await apiClient.lobbyAnnouncements()
            message = response.announcement.message
            published = response.announcement.published
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func saveAnnouncement() async {
        isSaving = true
        statusMessage = nil
        errorMessage = nil
        do {
            let response = try await apiClient.updateLobbyAnnouncements(
                message: message,
                published: published
            )
            message = response.announcement.message
            published = response.announcement.published
            statusMessage = "Announcement updated."
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}
