import OpenBackstageCore
import SwiftUI

struct CrewDashboardView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var intercom: CrewIntercomSession
    @Binding var intercomChannel: String
    @Environment(\.colorScheme) private var colorScheme

    @State private var grants: [ShiftGrantDTO] = []
    @State private var dailyEvents: [DailyCallEventDTO] = []
    @State private var scheduleItems: [Rehearsal] = []
    @State private var errorMessage: String?
    @State private var isShowingIntercom = false
    @State private var isShowingDailyCall = false
    @State private var isShowingScanner = false
    @State private var isShowingStageCaller = false
    @State private var stageFeed: TvStageFeed?
    @State private var selectedFeedKey = "stage"
    @State private var stageFeedError: String?

    private let channelTiles: [(id: String, title: String, icon: String)] = [
        ("stage_management", "Stage Mgr", "person.wave.2"),
        ("lighting", "Lighting", "lightbulb"),
        ("sound", "Sound", "speaker.wave.2"),
        ("house", "House", "building.2"),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let errorMessage, !errorMessage.isEmpty {
                    Text(errorMessage)
                        .foregroundStyle(Color.stagedLiveRed)
                        .stagedCardStyle()
                }

                holdToTalkCard
                channelStrip
                liveFeedCard
                toolsCard
            }
            .padding(.horizontal, 12)
            .padding(.top, 12)
            .padding(.bottom, 24)
        }
        .stagedTabBarClearance()
        .stagedScreenBackground()
        .navigationTitle("Crew")
        .navigationBarTitleDisplayMode(.inline)
        .stagedProfileToolbar(model: model)
        .refreshable { await reload() }
        .task { await reload() }
        .navigationDestination(isPresented: $isShowingIntercom) {
            if let grant = activeGrant {
                IntercomPTTView(model: model, session: intercom, grant: grant, channel: intercomChannel)
                    .toolbar(.hidden, for: .tabBar)
            } else {
                Text("Accept a shift grant to use crew intercom.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .stagedScreenBackground()
                    .navigationTitle("Crew Intercom")
                    .toolbar(.hidden, for: .tabBar)
            }
        }
        .sheet(isPresented: $isShowingDailyCall) {
            NavigationStack {
                StaffDailyCallView(events: dailyEvents)
                    .toolbar(.hidden, for: .tabBar)
            }
        }
        .sheet(isPresented: $isShowingScanner) {
            NavigationStack {
                if let eventId = scannerEventId {
                    TicketScannerView(apiClient: model.client, eventId: eventId)
                        .toolbar(.hidden, for: .tabBar)
                } else {
                    Text("No event is available to scan.")
                        .font(.body)
                        .foregroundStyle(Color.stagedSecondaryText)
                        .padding()
                        .navigationTitle("Ticket Scanner")
                        .toolbar(.hidden, for: .tabBar)
                }
            }
        }
        .sheet(isPresented: $isShowingStageCaller) {
            NavigationStack {
                StageCallerRemoteView()
                    .toolbar(.hidden, for: .tabBar)
            }
        }
        .onChange(of: intercomChannel) { _, newChannel in
            Task { await connectIntercom(channel: newChannel) }
        }
    }

    private var holdToTalkCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Hold-to-Talk")
                    .font(.headline)
                Spacer()
                StatusPill(
                    text: intercom.isMuted ? "Muted" : "Live",
                    color: intercom.isMuted ? .stagedLiveRed : .stagedEmerald
                )
            }
            Text(holdToTalkDetail)
                .font(.subheadline)
                .foregroundStyle(Color.stagedSecondaryText)
            Button {
                isShowingIntercom = true
            } label: {
                Label("Open Intercom", systemImage: "mic.fill")
                    .font(.body.weight(.semibold))
            }
            .buttonStyle(StagedTintedPillButtonStyle(tone: .amber))
        }
        .stagedHeroCardStyle(accent: intercom.isMuted ? .stagedAmber : .stagedEmerald)
    }

    private var holdToTalkDetail: String {
        if activeGrant == nil {
            return "No active shift grant. Intercom stays in standby until a grant is assigned."
        }
        if let speaker = intercom.activeSpeakerLabel {
            return "\(speaker) is speaking on \(channelTitle(intercomChannel))."
        }
        return "Open the crew intercom and hold to speak on \(channelTitle(intercomChannel))."
    }

    private var channelStrip: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Channels")
                .font(.headline)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                ForEach(channelTiles, id: \.id) { tile in
                    let isActiveSpeaker = intercom.isActiveSpeaker(tile.id)
                    let isCurrentChannel = CrewIntercomSession.normalizedChannel(intercomChannel) == CrewIntercomSession.normalizedChannel(tile.id)
                    Button {
                        intercomChannel = tile.id == "lighting" || tile.id == "sound" || tile.id == "house"
                            ? "booth"
                            : tile.id
                        isShowingIntercom = true
                    } label: {
                        HStack(spacing: 8) {
                            Image(systemName: tile.icon)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(isActiveSpeaker ? Color.stagedEmerald : Color.stagedAmber)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(tile.title)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .fixedSize(horizontal: false, vertical: true)
                                if isActiveSpeaker {
                                    Text(intercom.activeSpeakerLabel ?? "Speaking")
                                        .font(.caption)
                                        .foregroundStyle(Color.stagedEmerald)
                                        .fixedSize(horizontal: false, vertical: true)
                                } else if isCurrentChannel, intercom.isConnected {
                                    Text(intercom.isMuted ? "Muted" : "Live")
                                        .font(.caption)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .background(Color.stagedCard, in: Capsule())
                        .overlay {
                            Capsule()
                                .strokeBorder(
                                    isActiveSpeaker ? Color.stagedEmerald : Color.stagedGlassStrokeTop,
                                    lineWidth: isActiveSpeaker ? 2 : 1
                                )
                        }
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .stagedCardStyle()
    }

    private var liveFeedCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Stage / Lobby Feed")
                    .font(.headline)
                Spacer()
                StatusPill(
                    text: liveFeedIsLive ? "LIVE" : "Standby",
                    color: liveFeedIsLive ? .stagedLiveRed : .stagedAmber
                )
            }

            if cameras.count > 1 {
                HStack(spacing: 8) {
                    ForEach(cameras) { camera in
                        let isSelected = selectedFeedKey == camera.key
                        Button {
                            selectedFeedKey = camera.key
                        } label: {
                            Text(camera.label)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(isSelected ? Color.white : (colorScheme == .dark ? Color.white : Color.black))
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(
                                    isSelected
                                        ? Color.stagedAccentFill
                                        : (colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
                                )
                                .overlay {
                                    Capsule()
                                        .strokeBorder(
                                            isSelected ? StagedPillTone.accent.border : Color.stagedGlassStrokeTop,
                                            lineWidth: 1
                                        )
                                }
                                .clipShape(Capsule())
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(isSelected ? .isSelected : [])
                    }
                }
            }

            liveFeedPreview
                .frame(maxWidth: .infinity, minHeight: 205)
                .background(Color.stagedSurface)
                .overlay {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(Color.stagedGlassStrokeTop, lineWidth: 1)
                }
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .stagedCardStyle()
        .onChange(of: selectedFeedKey) { _, _ in
            Task { await reloadStageFeed() }
        }
    }

    @ViewBuilder
    private var liveFeedPreview: some View {
        if let session = selectedCameraSession {
            StageFeedPreviewView(session: session)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        } else {
            VStack(spacing: 8) {
                Image(systemName: "video.slash")
                    .font(.title2)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .accessibilityHidden(true)
                Text(stageFeedError ?? "No live stream is broadcasting.")
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 12)
            }
            .padding(.vertical, 10)
        }
    }

    private var cameras: [TvStageFeedCamera] {
        stageFeed?.availableCameras ?? []
    }

    private var selectedCameraSession: LiveKitSession? {
        cameras.first(where: { $0.key == selectedFeedKey })?.liveKit ?? stageFeed?.liveKit
    }

    private var liveFeedIsLive: Bool {
        selectedCameraSession != nil && (stageFeed?.watchEnabled ?? false)
    }

    private var toolsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Crew Tools")
                .font(.headline)
            toolButton("Daily Call", icon: "list.bullet.rectangle") {
                isShowingDailyCall = true
            }
            toolButton("Ticket Scanner", icon: "qrcode.viewfinder") {
                isShowingScanner = true
            }
            toolButton("Stage Caller", icon: "megaphone") {
                isShowingStageCaller = true
            }
        }
        .stagedCardStyle()
    }

    private func toolButton(_ title: String, icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Image(systemName: icon)
                    .foregroundStyle(Color.stagedAmber)
                    .frame(width: 24)
                    .accessibilityHidden(true)
                Text(title)
                    .font(.body)
                    .foregroundStyle(.primary)
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .accessibilityHidden(true)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var activeGrant: ShiftGrantDTO? {
        grants.first { grant in
            grant.droppedAt == nil && (grant.status.lowercased() == "accepted" || grant.acceptedAt != nil)
        } ?? grants.first
    }

    private var scannerEventId: Int? {
        activeGrant?.eventId ?? scheduleItems.first?.eventId ?? dailyEvents.first?.id
    }

    private var stageFeedProductionId: Int? {
        activeGrant?.productionId ?? scheduleItems.first?.productionId
    }

    private func channelTitle(_ channel: String) -> String {
        switch channel {
        case "stage_management":
            return "Stage Mgmt"
        case "booth":
            return "Booth"
        default:
            return "Crew"
        }
    }

    @MainActor
    private func reload() async {
        errorMessage = nil
        do {
            let client = model.client
            async let shiftsTask = model.authorized { try await client.shifts() }
            async let scheduleTask = model.authorized { try await client.schedule() }
            async let dailyTask = model.authorized { try await client.staffDailyCall() }
            let shifts = try await shiftsTask
            let schedule = try await scheduleTask
            grants = shifts.items
            scheduleItems = schedule.items
            do {
                dailyEvents = try await dailyTask.events
            } catch {
                dailyEvents = schedule.items.map { rehearsal in
                    DailyCallEventDTO(
                        id: rehearsal.eventId,
                        title: rehearsal.productionTitle.isEmpty ? rehearsal.eventType : rehearsal.productionTitle,
                        eventDate: rehearsal.eventDate,
                        startTime: rehearsal.startTime,
                        endTime: rehearsal.endTime,
                        location: rehearsal.location,
                        productionId: rehearsal.productionId
                    )
                }
            }
            await connectIntercom(channel: intercomChannel)
            await reloadStageFeed()
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func connectIntercom(channel: String) async {
        guard let grant = activeGrant else { return }
        await intercom.connect(model: model, grant: grant, channel: channel)
    }

    @MainActor
    private func reloadStageFeed() async {
        guard let productionId = stageFeedProductionId else {
            stageFeed = nil
            stageFeedError = "No production is available for the stage feed."
            return
        }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.stageFeed(productionId: productionId, feed: selectedFeedKey)
            }
            stageFeed = loaded
            if cameras.contains(where: { $0.key == selectedFeedKey }) == false,
               let first = cameras.first
            {
                selectedFeedKey = first.key
            }
            if !loaded.watchEnabled || selectedCameraSession == nil {
                stageFeedError = "No live stream is broadcasting."
            } else {
                stageFeedError = nil
            }
        } catch {
            stageFeed = nil
            stageFeedError = model.message(for: error)
        }
    }
}
