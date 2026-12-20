import OpenBackstageCore
import SwiftUI

/// Step-by-step audition wizard backed by draft-save and conflict-lock APIs (TASK-072).
/// Draft saves are strictly separate from final submission.
struct AuditionWizardView: View {
    @ObservedObject var model: AppModel
    let productionId: Int
    let productionTitle: String

    @State private var step = 0
    @State private var song = ""
    @State private var monologue = ""
    @State private var vocalRange = ""
    @State private var voiceType = ""
    @State private var conflictLocks: [EventConflictLockDTO] = []
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        Form {
            Section {
                Picker("Step", selection: $step) {
                    Text("Material").tag(0)
                    Text("Voice").tag(1)
                    Text("Conflicts").tag(2)
                }
                .pickerStyle(.segmented)
            }

            if step == 0 {
                Section("Audition Material") {
                    TextField("Song selection", text: $song)
                    TextField("Monologue", text: $monologue, axis: .vertical)
                        .lineLimit(3...6)
                }
            } else if step == 1 {
                Section("Vocal Profile") {
                    TextField("Vocal range (e.g. G3–E5)", text: $vocalRange)
                    TextField("Voice type (e.g. Alto, Tenor)", text: $voiceType)
                }
            } else {
                Section("Conflict Rules") {
                    if conflictLocks.isEmpty {
                        Text("No event conflict rules loaded.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(conflictLocks) { lock in
                            HStack {
                                Text("Event #\(lock.eventId)")
                                Spacer()
                                if lock.isRequired || !lock.conflictAllowed {
                                    Text("Required (locked)")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.red)
                                } else {
                                    Text("Conflicts allowed")
                                        .font(.caption)
                                        .foregroundStyle(.green)
                                }
                            }
                        }
                    }
                }
            }

            Section {
                Button(isSaving ? "Saving…" : "Save Draft") {
                    Task { await saveDraft() }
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
        .navigationTitle(productionTitle)
        .task { await loadLocks() }
    }

    @MainActor
    private func loadLocks() async {
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.auditionConflictLocks(productionId: productionId)
            }
            conflictLocks = response.items
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func saveDraft() async {
        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.saveAuditionDraft(
                    productionId: productionId,
                    song: song.isEmpty ? nil : song,
                    monologue: monologue.isEmpty ? nil : monologue,
                    vocalRange: vocalRange.isEmpty ? nil : vocalRange,
                    voiceType: voiceType.isEmpty ? nil : voiceType
                )
            }
            statusMessage = "Draft saved (not yet submitted)."
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
