import OpenBackstageCore
import SwiftUI

struct FamilyHubView: View {
    @ObservedObject var model: AppModel

    @State private var hub: FamilyHub?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isOffline = false

    var body: some View {
        Group {
            if let hub {
                List {
                    if isOffline {
                        Section {
                            Text("Offline — showing cached data.")
                                .foregroundStyle(.secondary)
                        }
                    }
                    Section(hub.orgName) {
                        Text(hub.viewer.name)
                        Text("\(hub.viewer.role) · \(hub.viewer.scope)")
                            .foregroundStyle(.secondary)
                    }
                    Section("Household") {
                        if hub.members.isEmpty {
                            Text("No household members yet.")
                        } else {
                            ForEach(hub.members, id: \.id) { member in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(member.name)
                                    Text(member.roles.joined(separator: ", "))
                                        .font(.subheadline)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    Section("Rehearsals") {
                        if hub.rehearsals.isEmpty {
                            Text("No rehearsals yet.")
                        } else {
                            ForEach(hub.rehearsals, id: \.eventId) { rehearsal in
                                RehearsalRow(rehearsal: rehearsal)
                            }
                        }
                    }
                    Section("Conflicts") {
                        if hub.conflicts.isEmpty {
                            Text("No conflicts yet.")
                        } else {
                            ForEach(hub.conflicts, id: \.id) { conflict in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(conflict.studentName)
                                    Text("\(conflict.conflictType) · \(conflict.productionTitle)")
                                        .font(.subheadline)
                                    if !conflict.notes.isEmpty {
                                        Text(conflict.notes)
                                            .font(.subheadline)
                                            .foregroundStyle(.secondary)
                                    }
                                    if let eventDate = conflict.eventDate, !eventDate.isEmpty {
                                        Text(eventDate)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }
                    }
                }
            } else if isLoading {
                ProgressView("Loading family hub")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Text("No family hub items yet.")
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .navigationTitle("Family Hub")
        .stagedSignOut(model: model)
        .refreshable { await reload() }
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        let showSpinner = hub == nil
        if showSpinner { isLoading = true }
        defer { if showSpinner { isLoading = false } }
        let cacheKey = OfflineStore.CacheKey.familyHub(tenant: model.currentTenant)
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.familyHub()
            }
            guard !Task.isCancelled else { return }
            hub = loaded
            isOffline = false
            errorMessage = nil
            try? model.offlineStore.save(loaded, key: cacheKey)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: FamilyHub = try? model.offlineStore.load(cacheKey)
            {
                hub = cached
                isOffline = true
                errorMessage = nil
            } else {
                errorMessage = model.message(for: error)
            }
        }
    }
}

struct RehearsalRow: View {
    let rehearsal: Rehearsal

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(rehearsal.productionTitle)
            Text("\(rehearsal.eventType) · \(rehearsal.eventDate)")
                .font(.subheadline)
            Text("\(rehearsal.startTime)–\(rehearsal.endTime) · \(rehearsal.location)")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Text(calledLine)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private var calledLine: String {
        let names = rehearsal.calledStudents.map { student in
            student.roleName.isEmpty ? student.studentName : "\(student.studentName) (\(student.roleName))"
        }
        if names.isEmpty { return "Called: no one" }
        return "Called: \(names.joined(separator: ", "))"
    }
}
