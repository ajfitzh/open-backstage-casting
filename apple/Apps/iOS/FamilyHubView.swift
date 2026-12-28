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
                VStack(spacing: 0) {
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 10) {
                        if isOffline {
                            Text("Offline — showing cached data.")
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedSecondaryText)
                                .stagedCardStyle()
                        }

                        nextCallCard(hub)
                        checkInCard(hub)

                        sectionCard(title: hub.orgName) {
                            Text(hub.viewer.name)
                                .font(.body)
                                .foregroundStyle(.primary)
                            Text("\(hub.viewer.role) · \(hub.viewer.scope)")
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedSecondaryText)
                        }

                        sectionCard(title: "Household") {
                            if hub.members.isEmpty {
                                Text("No household members yet.")
                                    .font(.body)
                                    .foregroundStyle(Color.stagedSecondaryText)
                            } else {
                                ForEach(hub.members, id: \.id) { member in
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(member.name)
                                            .font(.body)
                                            .foregroundStyle(.primary)
                                        Text(member.roles.joined(separator: ", "))
                                            .font(.subheadline.weight(.medium))
                                            .foregroundStyle(Color.stagedSecondaryText)
                                    }
                                }
                            }
                        }

                        sectionCard(title: "Rehearsals") {
                            if hub.rehearsals.isEmpty {
                                Text("No rehearsals yet.")
                                    .font(.body)
                                    .foregroundStyle(Color.stagedSecondaryText)
                            } else {
                                ForEach(hub.rehearsals, id: \.eventId) { rehearsal in
                                    RehearsalRow(rehearsal: rehearsal)
                                }
                            }
                        }

                        sectionCard(title: "Conflicts") {
                            if hub.conflicts.isEmpty {
                                Text("No conflicts yet.")
                                    .font(.body)
                                    .foregroundStyle(Color.stagedSecondaryText)
                            } else {
                                ForEach(hub.conflicts, id: \.id) { conflict in
                                    conflictRow(conflict)
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 10)
                    .padding(.bottom, 22)
                    }
                    .clipped()
                    Color.stagedSurface
                        .frame(height: 1)
                        .accessibilityHidden(true)
                }
            } else if isLoading {
                ProgressView("Loading family hub")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Text("No family hub items yet.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .stagedScreenBackground()
        .navigationTitle("Today")
        .stagedProfileToolbar(model: model)
        .refreshable { await reload() }
        .task { await reload() }
        .sheet(isPresented: $isShowingCheckIn) {
            AttendanceSheetView(model: model, hub: hub)
        }
    }

    @ViewBuilder
    private func nextCallCard(_ hub: FamilyHub) -> some View {
        VStack(alignment: .leading, spacing: 8) {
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
                    .foregroundStyle(Color.stagedSecondaryText)
                Text(calledSummary(rehearsal))
                    .font(.caption)
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                Text("No upcoming call on the board.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
            }
        }
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2)
                .fill(Color.stagedAmber)
                .frame(width: 4)
                .padding(.vertical, 12)
                .accessibilityHidden(true)
        }
        .stagedHeroCardStyle(accent: .stagedAmber)
    }

    private func calledSummary(_ rehearsal: Rehearsal) -> String {
        let names = rehearsal.calledStudents.map { student in
            student.roleName.isEmpty ? student.studentName : "\(student.studentName) (\(student.roleName))"
        }
        if names.isEmpty { return "Called: no one" }
        return "Called: \(names.joined(separator: ", "))"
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
                .foregroundStyle(Color.stagedSecondaryText)
            Button {
                isShowingCheckIn = true
            } label: {
                Label("QR Check-In", systemImage: "qrcode.viewfinder")
                    .font(.body.weight(.semibold))
            }
            .buttonStyle(StagedTintedPillButtonStyle(tone: .emerald))
        }
        .stagedCardStyle()
    }

    @ViewBuilder
    private func conflictRow(_ conflict: FamilyConflict) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                Text(conflict.studentName)
                    .font(.subheadline.weight(.semibold))
                Spacer()
                StatusPill(text: "Pending", color: .stagedAmber)
            }
            HStack(spacing: 8) {
                StatusPill(
                    text: conflictTypeLabel(conflict.conflictType),
                    color: conflictTypeLabel(conflict.conflictType) == "Late Arrival" ? .stagedAmber : .stagedSecondaryText
                )
                Text(conflict.productionTitle)
                    .font(.caption)
                    .foregroundStyle(Color.stagedSecondaryText)
            }
            if !conflict.notes.isEmpty {
                Text(conflict.notes)
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)
            }
            if let eventDate = conflict.eventDate, !eventDate.isEmpty {
                Text(eventDate)
                    .font(.caption)
                    .foregroundStyle(Color.stagedSecondaryText)
            }
        }
    }

    private func conflictTypeLabel(_ conflictType: String) -> String {
        let trimmed = conflictType.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.lowercased() == "late arrival" || trimmed.lowercased() == "late_arrival" {
            return "Late Arrival"
        }
        return trimmed.isEmpty ? "Conflict" : trimmed
    }

    private func checkInPillText(_ hub: FamilyHub) -> String {
        if hub.rehearsals.isEmpty {
            return "No call"
        }
        if let checked = hub.nextCallCheckedInCount, let total = hub.nextCallTotalCastCount {
            return "\(checked)/\(total) Checked In"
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
                .font(.body)
                .foregroundStyle(.primary)
            Text("\(rehearsal.eventType) · \(rehearsal.eventDate)")
                .font(.subheadline)
            Text("\(rehearsal.startTime)–\(rehearsal.endTime) · \(rehearsal.location)")
                .font(.subheadline)
                .foregroundStyle(Color.stagedSecondaryText)
            Text(calledLine)
                .font(.caption)
                .foregroundStyle(Color.stagedSecondaryText)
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
