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
                Section("Station") {
                    LabeledContent("Room", value: roomLabel)
                    LabeledContent("Status", value: isRevoked ? "revoked" : heartbeatStatus)
                    if let lastHeartbeatAt {
                        LabeledContent("Last Heartbeat", value: lastHeartbeatAt)
                    }
                }

                if isRevoked {
                    Section {
                        Text("This station device has been revoked by staff.")
                            .foregroundStyle(.red)
                        Button("Sign Out", role: .destructive) {
                            Task { await model.signOut() }
                        }
                    }
                } else {
                    Section("Controls") {
                        Button("Send Heartbeat Now") {
                            Task { await sendHeartbeat() }
                        }
                        Button("Override PIN (Unavailable)") {
                            isShowingPinPrompt = true
                        }
                        .disabled(true)
                        Text("PIN override requires server verification (endpoint pending).")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }

                if let statusMessage, !statusMessage.isEmpty {
                    Section {
                        Text(statusMessage)
                            .font(.caption)
                            .foregroundStyle(.secondary)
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
