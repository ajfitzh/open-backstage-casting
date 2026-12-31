import OpenBackstageCore
import SwiftUI

struct FamilyHubView: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme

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
                    VStack(alignment: .leading, spacing: 6) {
                        if isOffline {
                            Text("Offline — showing cached data.")
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedSecondaryText)
                                .stagedCardStyle()
                                .padding(.horizontal, 16)
                        }

                        upcomingCallsCarousel(hub, rehearsals: rehearsals)

                        VStack(alignment: .leading, spacing: 6) {
                            if showsStaffCheckIn(hub) {
                                checkInCard(hub, rehearsals: rehearsals)
                            }

                            sectionCard(title: hub.orgName) {
                                Text(hub.viewer.name)
                                    .font(.body)
                                    .foregroundStyle(Color.stagedPrimaryText)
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
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(member.name)
                                                .font(.body)
                                                .stagedCardForeground()
                                            Text(member.roles.joined(separator: ", "))
                                                .font(.subheadline)
                                                .stagedCardForeground()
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
                    .padding(.top, 6)
                    .padding(.bottom, 16)
                }
                .modifier(StagedHardTopScrollEdgeModifier())
                .stagedTabBarClearance()
                .background(colorScheme == .dark ? Color.black : Color.white)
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
        .background((colorScheme == .dark ? Color.black : Color.white).ignoresSafeArea())
        .navigationTitle("Today")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(colorScheme == .dark ? Color.black : Color.white, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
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
                Text("No upcoming call on the board.")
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
        let baseCard = VStack(alignment: .leading, spacing: 4) {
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
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Check-In")
                    .font(.headline)
                Spacer()
                StatusPill(text: checkInPillText(hub, rehearsals: rehearsals), color: .stagedEmerald)
            }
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
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .top) {
                Text(conflict.studentName)
                    .font(.subheadline.weight(.semibold))
                    .stagedCardForeground()
                Spacer()
                Text("Pending")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(colorScheme == .dark ? Color.white : Color.black)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
                    .overlay {
                        Capsule()
                            .strokeBorder(Color.stagedAmber.opacity(0.55), lineWidth: 0.75)
                    }
                    .clipShape(Capsule())
                    .accessibilityLabel("Pending")
            }
            Text("\(conflictTypeLabel(conflict.conflictType)) · \(conflict.productionTitle)")
                .font(.caption)
                .stagedCardForeground()
            if !conflict.notes.isEmpty {
                Text(conflict.notes)
                    .font(.subheadline)
                    .stagedCardForeground()
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let eventDate = conflict.eventDate, !eventDate.isEmpty {
                Text(eventDate)
                    .font(.caption)
                    .stagedCardForeground()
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
        ViewerAccess.visibleRehearsals(
            hub.rehearsals,
            members: hub.members,
            viewerName: hub.viewer.name,
            role: hub.viewer.role,
            scope: hub.viewer.scope
        )
    }

    @ViewBuilder
    private func sectionCard<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.headline)
                .stagedCardForeground()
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
        VStack(alignment: .leading, spacing: 2) {
            Text(rehearsal.productionTitle)
                .font(.body)
                .stagedCardForeground()
            Text("\(rehearsal.eventType) · \(rehearsal.eventDate) · \(rehearsal.startTime)–\(rehearsal.endTime) · \(rehearsal.location)")
                .font(.subheadline)
                .stagedCardForeground()
                .fixedSize(horizontal: false, vertical: true)
                .background(Color.stagedCard)
            Text(calledLine)
                .font(.caption)
                .stagedCardForeground()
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
