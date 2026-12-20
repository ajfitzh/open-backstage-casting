import OpenBackstageCore
import SwiftUI

struct ScheduleView: View {
    @ObservedObject var model: AppModel

    @State private var schedule: Schedule?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isOffline = false

    var body: some View {
        Group {
            if let schedule {
                List {
                    if isOffline {
                        Section {
                            Text("Offline — showing cached data.")
                                .foregroundStyle(.secondary)
                        }
                    }
                    if let productionId = schedule.productionId {
                        Section("Production") {
                            Text("Production \(productionId)")
                        }
                    }
                    Section("Apple Calendar") {
                        Text("Subscribe to keep rehearsals and calls synced in Apple Calendar.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Section("Call board") {
                        if schedule.items.isEmpty {
                            Text("No calls on the board.")
                        } else {
                            ForEach(schedule.items, id: \.eventId) { rehearsal in
                                RehearsalRow(rehearsal: rehearsal)
                            }
                        }
                    }
                }
            } else if isLoading {
                ProgressView("Loading schedule")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Text("No calls on the board.")
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .navigationTitle("Schedule / Call Board")
        .stagedSignOut(model: model)
        .refreshable { await reload() }
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        let showSpinner = schedule == nil
        if showSpinner { isLoading = true }
        defer { if showSpinner { isLoading = false } }
        let cacheKey = OfflineStore.CacheKey.schedule(tenant: model.currentTenant, productionId: nil)
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.schedule()
            }
            guard !Task.isCancelled else { return }
            schedule = loaded
            isOffline = false
            errorMessage = nil
            try? model.offlineStore.save(loaded, key: cacheKey)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: Schedule = try? model.offlineStore.load(cacheKey)
            {
                schedule = cached
                isOffline = true
                errorMessage = nil
            } else {
                errorMessage = model.message(for: error)
            }
        }
    }
}
