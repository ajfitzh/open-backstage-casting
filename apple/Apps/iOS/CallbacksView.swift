import OpenBackstageCore
import SwiftUI

/// Lists recipient-scoped callback notices with idempotent acknowledgement (TASK-079).
struct CallbacksView: View {
    @ObservedObject var model: AppModel

    @State private var items: [CallbackNoticeDTO] = []
    @State private var isLoading = false
    @State private var busyId: Int?
    @State private var errorMessage: String?

    var body: some View {
        List {
            if isLoading && items.isEmpty {
                Section {
                    ProgressView("Loading callbacks")
                }
            } else if let errorMessage, !errorMessage.isEmpty, items.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if items.isEmpty {
                Section {
                    Text("No callback invitations.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("Callback Invitations") {
                    ForEach(items) { item in
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Callback #\(item.id)")
                                    .font(.body.weight(.medium))
                                if let notifiedAt = item.notifiedAt {
                                    Text("Notified \(notifiedAt)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            if item.acknowledged {
                                Text("Acknowledged")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.green)
                            } else {
                                Button("Acknowledge") {
                                    Task { await acknowledge(item.id) }
                                }
                                .buttonStyle(.borderedProminent)
                                .disabled(busyId == item.id)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Callbacks")
        .refreshable { await reload() }
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.callbacks()
            }
            items = loaded.items
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func acknowledge(_ id: Int) async {
        busyId = id
        defer { busyId = nil }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.acknowledgeCallback(id: id)
            }
            await reload()
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
