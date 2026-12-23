import OpenBackstageCore
import SwiftUI

struct CrewDashboardView: View {
    @ObservedObject var model: AppModel
    @Binding var intercomMuted: Bool
    @Binding var intercomChannel: String

    @State private var grants: [ShiftGrantDTO] = []
    @State private var dailyEvents: [DailyCallEventDTO] = []
    @State private var scheduleItems: [Rehearsal] = []
    @State private var errorMessage: String?
    @State private var isShowingIntercom = false
    @State private var isShowingDailyCall = false
    @State private var isShowingScanner = false
    @State private var isShowingStageCaller = false

    private let channelTiles: [(id: String, title: String, icon: String)] = [
        ("stage_management", "Stage Mgr", "person.wave.2"),
        ("lighting", "Lighting", "lightbulb"),
        ("sound", "Sound", "speaker.wave.2"),
        ("house", "House", "building.2"),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let errorMessage, !errorMessage.isEmpty {
                    Text(errorMessage)
                        .foregroundStyle(Color.stagedLiveRed)
                        .stagedCardStyle()
                }

                holdToTalkCard
                channelGrid
                liveFeedCard
                toolsCard
            }
            .padding(16)
        }
        .stagedScreenBackground()
        .navigationTitle("Crew")
        .stagedProfileToolbar(model: model)
        .refreshable { await reload() }
        .task { await reload() }
        .sheet(isPresented: $isShowingIntercom) {
            NavigationStack {
                if let grant = activeGrant {
                    IntercomPTTView(model: model, grant: grant, channel: intercomChannel)
                } else {
                    Text("Accept a shift grant to use crew intercom.")
                        .foregroundStyle(.secondary)
                        .padding()
                        .navigationTitle("Crew Intercom")
                }
            }
        }
        .sheet(isPresented: $isShowingDailyCall) {
            NavigationStack {
                StaffDailyCallView(events: dailyEvents)
            }
        }
        .sheet(isPresented: $isShowingScanner) {
            NavigationStack {
                if let eventId = scannerEventId {
                    TicketScannerView(apiClient: model.client, eventId: eventId)
                } else {
                    Text("No event is available to scan.")
                        .foregroundStyle(.secondary)
                        .padding()
                        .navigationTitle("Ticket Scanner")
                }
            }
        }
        .sheet(isPresented: $isShowingStageCaller) {
            NavigationStack {
                StageCallerRemoteView()
            }
        }
    }

    private var holdToTalkCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Hold-to-Talk")
                    .font(.headline)
                Spacer()
                StatusPill(
                    text: intercomMuted ? "Muted" : "Live",
                    color: intercomMuted ? .stagedLiveRed : .stagedEmerald
                )
            }
            Text(activeGrant == nil
                 ? "No active shift grant. Intercom stays in standby until a grant is assigned."
                 : "Open the crew intercom and hold to speak on \(channelTitle(intercomChannel)).")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button {
                isShowingIntercom = true
            } label: {
                Label("Open Intercom", systemImage: "mic.fill")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color.stagedAmber)
        }
        .stagedCardStyle()
    }

    private var channelGrid: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Channels")
                .font(.headline)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                ForEach(channelTiles, id: \.id) { tile in
                    Button {
                        intercomChannel = tile.id == "lighting" || tile.id == "sound" || tile.id == "house"
                            ? "booth"
                            : tile.id
                        isShowingIntercom = true
                    } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            Image(systemName: tile.icon)
                                .foregroundStyle(Color.stagedAmber)
                            Text(tile.title)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(.primary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(Color.stagedSurface)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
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
                StatusPill(text: "Standby", color: .stagedAmber)
            }
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(Color.stagedSurface)
                .frame(height: 140)
                .overlay {
                    VStack(spacing: 8) {
                        Image(systemName: "video.slash")
                            .font(.title2)
                            .foregroundStyle(.secondary)
                        Text("No live stream is broadcasting.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
        }
        .stagedCardStyle()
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
                Text(title)
                    .foregroundStyle(.primary)
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .padding(.vertical, 6)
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
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
