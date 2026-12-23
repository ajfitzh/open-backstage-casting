import OpenBackstageCore
import SwiftUI

struct FamilyHubView: View {
    @ObservedObject var model: AppModel

    @State private var hub: FamilyHub?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isOffline = false
    @State private var isShowingCheckIn = false

    var body: some View {
        Group {
            if let hub {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if isOffline {
                            Text("Offline — showing cached data.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .stagedCardStyle()
                        }

                        nextCallCard(hub)
                        checkInCard(hub)

                        sectionCard(title: hub.orgName) {
                            Text(hub.viewer.name)
                            Text("\(hub.viewer.role) · \(hub.viewer.scope)")
                                .foregroundStyle(.secondary)
                        }

                        sectionCard(title: "Household") {
                            if hub.members.isEmpty {
                                Text("No household members yet.")
                                    .foregroundStyle(.secondary)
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

                        sectionCard(title: "Rehearsals") {
                            if hub.rehearsals.isEmpty {
                                Text("No rehearsals yet.")
                                    .foregroundStyle(.secondary)
                            } else {
                                ForEach(hub.rehearsals, id: \.eventId) { rehearsal in
                                    RehearsalRow(rehearsal: rehearsal)
                                }
                            }
                        }

                        sectionCard(title: "Conflicts") {
                            if hub.conflicts.isEmpty {
                                Text("No conflicts yet.")
                                    .foregroundStyle(.secondary)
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
                    .padding(16)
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
        .stagedScreenBackground()
        .navigationTitle("Today")
        .stagedProfileToolbar(model: model)
        .refreshable { await reload() }
        .task { await reload() }
        .sheet(isPresented: $isShowingCheckIn) {
            NavigationStack {
                checkInSheet
            }
        }
    }

    @ViewBuilder
    private func nextCallCard(_ hub: FamilyHub) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Next Call")
                    .font(.headline)
                Spacer()
                StatusPill(text: "Today", color: .stagedAmber)
            }
            if let rehearsal = hub.rehearsals.first {
                Text(rehearsal.productionTitle)
                    .font(.title3.weight(.semibold))
                Text("\(rehearsal.eventType) · \(rehearsal.eventDate)")
                    .font(.subheadline)
                Text("\(rehearsal.startTime)–\(rehearsal.endTime) · \(rehearsal.location)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                RehearsalRow(rehearsal: rehearsal)
            } else {
                Text("No upcoming call on the board.")
                    .foregroundStyle(.secondary)
            }
        }
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2)
                .fill(Color.stagedAmber)
                .frame(width: 4)
                .padding(.vertical, 12)
        }
        .stagedCardStyle()
    }

    @ViewBuilder
    private func checkInCard(_ hub: FamilyHub) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Check-In")
                    .font(.headline)
                Spacer()
                StatusPill(text: checkInPillText(hub), color: .stagedEmerald)
            }
            Text("Scan a badge or open check-in for the next call.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button {
                isShowingCheckIn = true
            } label: {
                Label("QR Check-In", systemImage: "qrcode.viewfinder")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color.stagedEmerald)
        }
        .stagedCardStyle()
    }

    private var checkInSheet: some View {
        VStack(alignment: .leading, spacing: 16) {
            StatusPill(text: hub.map(checkInPillText) ?? "Check-in", color: .stagedEmerald)
            Text("QR check-in is ready. Cast counts appear here once the hub returns live totals.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            if let eventId = hub?.rehearsals.first?.eventId {
                TicketScannerView(apiClient: model.client, eventId: eventId)
            } else {
                Text("No rehearsal is available for check-in yet.")
                    .foregroundStyle(.secondary)
                    .padding()
            }
            Spacer()
        }
        .padding()
        .navigationTitle("Check-In")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Done") { isShowingCheckIn = false }
            }
        }
    }

    /// Numeric `checked/total` stays hidden until IOS-13 adds those hub fields.
    private func checkInPillText(_ hub: FamilyHub) -> String {
        if hub.rehearsals.isEmpty {
            return "No call"
        }
        return "Check-in"
    }

    @ViewBuilder
    private func sectionCard<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title)
                .font(.headline)
            content()
        }
        .stagedCardStyle()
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
