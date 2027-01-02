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
                let rehearsals = visibleRehearsals(hub)
                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        if isOffline {
                            Text("Offline — showing cached data.")
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedSecondaryText)
                                .stagedCardStyle()
                                .padding(.horizontal, 16)
                        }

                        if model.availableProductions.count > 1 {
                            ProductionSwitcherBar(model: model)
                                .padding(.horizontal, 16)
                        }

                        upcomingCallsCarousel(hub, rehearsals: rehearsals)

                        VStack(alignment: .leading, spacing: 10) {
                            if showsStaffCheckIn(hub) {
                                checkInCard(hub, rehearsals: rehearsals)
                            }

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
                                if rehearsals.isEmpty {
                                    Text("No rehearsals yet.")
                                        .font(.body)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                } else {
                                    ForEach(rehearsals, id: \.eventId) { rehearsal in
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

                        ShowHistoryCarouselView(model: model)
                    }
                    .padding(.top, 10)
                    .padding(.bottom, 22)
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
        .navigationDestination(isPresented: $isShowingCheckIn) {
            AttendanceSheetView(model: model, hub: hub, isPushed: true)
                .toolbar(.hidden, for: .tabBar)
        }
    }

    @ViewBuilder
    private func upcomingCallsCarousel(_ hub: FamilyHub, rehearsals: [Rehearsal]) -> some View {
        if rehearsals.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Next Call")
                        .font(.headline)
                    Spacer()
                    StatusPill(text: "Today", color: .stagedAmber)
                }
                Text(
                    model.activeProductionTitle.map { "No upcoming call for \($0)." }
                        ?? "No upcoming call on the board."
                )
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
            }
            .stagedHeroAccentBar()
            .stagedHeroCardStyle(accent: .stagedAmber)
            .padding(.horizontal, 16)
        } else {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 12) {
                    ForEach(Array(rehearsals.enumerated()), id: \.element.eventId) { index, rehearsal in
                        callCarouselCard(rehearsal, isPrimary: index == 0)
                            .containerRelativeFrame(.horizontal) { width, _ in
                                let factor: CGFloat = rehearsals.count > 1 ? 0.88 : 1.0
                                return max(240, width * factor)
                            }
                    }
                }
                .scrollTargetLayout()
                .padding(.vertical, 4)
            }
            .scrollTargetBehavior(.viewAligned)
            .contentMargins(.horizontal, 16, for: .scrollContent)
        }
    }

    @ViewBuilder
    private func callCarouselCard(_ rehearsal: Rehearsal, isPrimary: Bool) -> some View {
        let baseCard = VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(isPrimary ? "Next Call" : "Upcoming")
                    .font(.headline)
                Spacer()
                StatusPill(
                    text: isPrimary ? "Today" : rehearsal.eventType.capitalized,
                    color: isPrimary ? .stagedAmber : .stagedSecondaryText
                )
            }
            Text(rehearsal.productionTitle)
                .font(.title3.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
            Text("\(rehearsal.eventType) · \(rehearsal.eventDate)")
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
            Text("\(rehearsal.startTime)–\(rehearsal.endTime) · \(rehearsal.location)")
                .font(.subheadline)
                .foregroundStyle(Color.stagedSecondaryText)
                .fixedSize(horizontal: false, vertical: true)
            Text(calledSummary(rehearsal))
                .font(.caption)
                .foregroundStyle(Color.stagedSecondaryText)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(isPrimary ? "Next call: \(rehearsal.productionTitle)" : "Upcoming call: \(rehearsal.productionTitle)")

        if isPrimary {
            baseCard
                .stagedHeroAccentBar()
                .stagedHeroCardStyle(accent: .stagedAmber)
        } else {
            baseCard
                .stagedCardStyle()
        }
    }

    private func calledSummary(_ rehearsal: Rehearsal) -> String {
        let names = rehearsal.calledStudents.map { student in
            student.roleName.isEmpty ? student.studentName : "\(student.studentName) (\(student.roleName))"
        }
        if names.isEmpty { return "Called: no one" }
        return "Called: \(names.joined(separator: ", "))"
    }

    @ViewBuilder
    private func checkInCard(_ hub: FamilyHub, rehearsals: [Rehearsal]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Check-In")
                    .font(.headline)
                Spacer()
                StatusPill(text: checkInPillText(hub, rehearsals: rehearsals), color: .stagedEmerald)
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
            .accessibilityIdentifier("today-qr-check-in")
        }
        .stagedCardStyle()
        .accessibilityIdentifier("today-check-in")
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

    private func checkInPillText(_ hub: FamilyHub, rehearsals: [Rehearsal]) -> String {
        if rehearsals.isEmpty {
            return "No call"
        }
        if let checked = hub.nextCallCheckedInCount, let total = hub.nextCallTotalCastCount {
            return "\(checked)/\(total) Checked In"
        }
        return "Check-in"
    }

    private func showsStaffCheckIn(_ hub: FamilyHub) -> Bool {
        ViewerAccess.showsStaffCheckIn(role: hub.viewer.role, scope: hub.viewer.scope)
    }

    private func visibleRehearsals(_ hub: FamilyHub) -> [Rehearsal] {
        let scoped = ViewerAccess.visibleRehearsals(
            hub.rehearsals,
            members: hub.members,
            viewerName: hub.viewer.name,
            role: hub.viewer.role,
            scope: hub.viewer.scope
        )
        guard let activeId = model.activeProductionId else { return scoped }
        return scoped.filter { $0.productionId == activeId }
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
            if let schedule = try? await model.authorized({ try await client.schedule() }) {
                let resolved = Self.extractProductions(from: schedule)
                if !resolved.isEmpty {
                    model.updateAvailableProductions(resolved)
                }
            }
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
    private static func extractProductions(from schedule: Schedule) -> [ScheduleProduction] {
        if let listed = schedule.productions, !listed.isEmpty {
            return listed
        }
        var seen = Set<Int>()
        return schedule.items.compactMap { item in
            guard seen.insert(item.productionId).inserted else { return nil }
            let title = item.productionTitle.isEmpty ? "Production \(item.productionId)" : item.productionTitle
            return ScheduleProduction(id: item.productionId, title: title)
        }
    }
}

struct ProductionSwitcherBar: View {
    @ObservedObject var model: AppModel

    private var activeLabel: String {
        model.activeProductionTitle ?? "All Productions"
    }

    var body: some View {
        HStack {
            Menu {
                Button {
                    model.setActiveProduction(id: nil)
                } label: {
                    if model.activeProductionId == nil {
                        Label("All Productions", systemImage: "checkmark")
                    } else {
                        Text("All Productions")
                    }
                }
                Divider()
                ForEach(model.availableProductions) { production in
                    Button {
                        model.setActiveProduction(id: production.id)
                    } label: {
                        if model.activeProductionId == production.id {
                            Label(production.title, systemImage: "checkmark")
                        } else {
                            Text(production.title)
                        }
                    }
                }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "theatermasks")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.stagedAmber)
                        .accessibilityHidden(true)
                    Text(activeLabel)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Image(systemName: "chevron.down")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                        .accessibilityHidden(true)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Color.stagedCard, in: Capsule())
                .overlay(
                    Capsule()
                        .strokeBorder(Color.stagedGlassStrokeTop, lineWidth: 1)
                )
            }
            .accessibilityLabel("Active production: \(activeLabel). Switch production.")
            .accessibilityIdentifier("production.switcher.menu")

            Spacer()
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
