import OpenBackstageCore
import SwiftUI

/// Dedicated station mode shell (TASK-063).
/// Sends a 60-second heartbeat while active in the foreground and surfaces
/// revoked state immediately on HTTP 401.
/// The 4-digit PIN override prompt is intentionally disabled until a
/// server-verified PIN endpoint contract exists.
struct StationModeView: View {
    @ObservedObject var model: AppModel
    var roomLabel: String = "Station"

    @Environment(\.scenePhase) private var scenePhase
    @State private var heartbeatStatus = "offline"
    @State private var lastHeartbeatAt: String?
    @State private var isRevoked = false
    @State private var statusMessage: String?
    @State private var isShowingPinPrompt = false
    @State private var pinInput = ""
    @State private var heartbeatTask: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    LabeledContent {
                        Text(roomLabel)
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    } label: {
                        Text("Room")
                            .font(.body)
                    }
                    LabeledContent {
                        Text(isRevoked ? "revoked" : heartbeatStatus)
                            .font(.body)
                            .foregroundStyle(isRevoked ? Color.stagedLiveRed : Color.stagedSecondaryText)
                    } label: {
                        Text("Status")
                            .font(.body)
                    }
                    if let lastHeartbeatAt {
                        LabeledContent {
                            Text(lastHeartbeatAt)
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                        } label: {
                            Text("Last Heartbeat")
                                .font(.body)
                        }
                    }
                } header: {
                    Text("Station")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                }

                if isRevoked {
                    Section {
                        Text("This station device has been revoked by staff.")
                            .font(.body)
                            .foregroundStyle(Color.stagedLiveRed)
                        Button(role: .destructive) {
                            Task { await model.signOut() }
                        } label: {
                            Text("Sign Out")
                                .font(.body.weight(.semibold))
                                .foregroundStyle(Color.stagedLiveRed)
                                .frame(minHeight: 44, alignment: .leading)
                        }
                    }
                } else {
                    Section {
                        Button {
                            Task { await sendHeartbeat() }
                        } label: {
                            Text("Send Heartbeat Now")
                                .font(.body)
                        }
                        Button {
                            isShowingPinPrompt = true
                        } label: {
                            Text("Override PIN (Unavailable)")
                                .font(.body)
                        }
                        .disabled(true)
                        Text("PIN override requires server verification (endpoint pending).")
                            .font(.caption)
                            .foregroundStyle(Color.stagedSecondaryText)
                    } header: {
                        Text("Controls")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }

                if let statusMessage, !statusMessage.isEmpty {
                    Section {
                        Text(statusMessage)
                            .font(.caption)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }
            }
            .navigationTitle("Station Mode")
            .onAppear { startHeartbeatLoop() }
            .onDisappear { stopHeartbeatLoop() }
            .onChange(of: scenePhase) { _, newPhase in
                if newPhase == .active && !isRevoked {
                    startHeartbeatLoop()
                } else {
                    stopHeartbeatLoop()
                }
            }
            .alert("PIN Override", isPresented: $isShowingPinPrompt) {
                TextField("4-digit PIN", text: $pinInput)
                Button("Cancel", role: .cancel) { pinInput = "" }
            } message: {
                Text("PIN verification endpoint is not yet configured on the server.")
            }
        }
    }

    private func startHeartbeatLoop() {
        stopHeartbeatLoop()
        guard !isRevoked else { return }
        heartbeatTask = Task { @MainActor in
            while !Task.isCancelled && !isRevoked {
                await sendHeartbeat()
                try? await Task.sleep(nanoseconds: 60_000_000_000)
            }
        }
    }

    private func stopHeartbeatLoop() {
        heartbeatTask?.cancel()
        heartbeatTask = nil
    }

    @MainActor
    private func sendHeartbeat() async {
        guard !isRevoked else { return }
        do {
            let response = try await model.client.stationHeartbeat(status: "online")
            heartbeatStatus = response.station.heartbeatStatus
            lastHeartbeatAt = response.station.lastHeartbeatAt
            statusMessage = nil
        } catch let error as APIError where error.statusCode == 401 {
            isRevoked = true
            heartbeatStatus = "revoked"
            statusMessage = "Unauthorized — station revoked."
            stopHeartbeatLoop()
        } catch {
            heartbeatStatus = "degraded"
            statusMessage = model.message(for: error)
        }
    }
}
