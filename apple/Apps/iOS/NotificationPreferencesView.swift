import OpenBackstageCore
import SwiftUI

/// Per-category push notification preferences screen (TASK-100).
struct NotificationPreferencesView: View {
    @ObservedObject var model: AppModel

    @State private var prefs = NotificationPreferencesDTO(
        mailbox: true,
        callBoard: true,
        conflicts: true,
        shifts: true
    )
    @State private var isLoading = false
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        Form {
            if isLoading {
                Section {
                    ProgressView("Loading preferences")
                }
            } else {
                Section("Categories") {
                    Toggle("Mailbox messages", isOn: $prefs.mailbox)
                    Toggle("Call board updates", isOn: $prefs.callBoard)
                    Toggle("Conflict status", isOn: $prefs.conflicts)
                    Toggle("Shifts & duty mode", isOn: $prefs.shifts)
                }

                Section {
                    Button(isSaving ? "Saving…" : "Save Preferences") {
                        Task { await save() }
                    }
                    .disabled(isSaving)

                    if let statusMessage, !statusMessage.isEmpty {
                        Text(statusMessage)
                            .font(.caption)
                            .foregroundStyle(.green)
                    }
                    if let errorMessage, !errorMessage.isEmpty {
                        Text(errorMessage)
                            .font(.caption)
                            .foregroundStyle(.red)
                    }
                }
            }
        }
        .navigationTitle("Notifications")
        .task { await load() }
    }

    @MainActor
    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.notificationPreferences()
            }
            prefs = loaded.preferences
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func save() async {
        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }
        do {
            let client = model.client
            let updated = try await model.authorized {
                try await client.updateNotificationPreferences(
                    mailbox: prefs.mailbox,
                    callBoard: prefs.callBoard,
                    conflicts: prefs.conflicts,
                    shifts: prefs.shifts
                )
            }
            prefs = updated.preferences
            statusMessage = "Preferences saved."
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
