import AVFoundation
import LiveKit
import OpenBackstageCore
import SwiftUI

/// Push-to-talk mobile crew intercom view (TASK-065).
/// Microphone is enabled strictly while holding the Talk button and disabled
/// immediately on release, interruption, or disappear.
struct IntercomPTTView: View {
    @ObservedObject var model: AppModel
    let grant: ShiftGrantDTO
    @State var channel: String = "crew"

    @StateObject private var room = Room()
    @State private var isConnected = false
    @State private var isConnecting = false
    @State private var isTransmitting = false
    @State private var micDenied = false
    @State private var statusText = "Disconnected"
    @State private var errorMessage: String?

    private let channels = ["crew", "stage_management", "booth"]

    var body: some View {
        List {
            Section {
                DutyModeBanner(grant: grant)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }

            Section("Channel") {
                Picker("Channel", selection: $channel) {
                    Text("Crew").tag("crew")
                    Text("Stage Mgmt").tag("stage_management")
                    Text("Booth").tag("booth")
                }
                .pickerStyle(.segmented)
                .disabled(isConnected || isConnecting)

                HStack {
                    Text(statusText)
                        .font(.subheadline)
                        .foregroundStyle(isConnected ? .green : .secondary)
                    Spacer()
                    Button(isConnected ? "Disconnect" : "Connect") {
                        Task {
                            if isConnected {
                                await disconnect()
                            } else {
                                await connect()
                            }
                        }
                    }
                    .buttonStyle(.bordered)
                    .disabled(isConnecting || !channels.contains(channel))
                }
            }

            if micDenied {
                Section {
                    Text("Microphone access is denied. Enable it in Settings to use push-to-talk.")
                        .foregroundStyle(.red)
                }
            }

            if isConnected {
                Section("Push to Talk") {
                    Text(isTransmitting ? "Transmitting…" : "Hold to speak")
                        .font(.headline)
                        .foregroundStyle(isTransmitting ? .red : .primary)
                        .frame(maxWidth: .infinity, minHeight: 88)
                        .background(
                            RoundedRectangle(cornerRadius: 16)
                                .fill(isTransmitting ? Color.red.opacity(0.18) : Color.blue.opacity(0.12))
                        )
                        .gesture(
                            DragGesture(minimumDistance: 0)
                                .onChanged { _ in
                                    if !isTransmitting {
                                        Task { await setTransmitting(true) }
                                    }
                                }
                                .onEnded { _ in
                                    Task { await setTransmitting(false) }
                                }
                        )
                }
            }

            if let errorMessage, !errorMessage.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Crew Intercom")
        .onDisappear {
            Task { await disconnect() }
        }
    }

    @MainActor
    private func connect() async {
        guard let eventId = grant.eventId else {
            errorMessage = "Shift grant has no event assigned."
            return
        }
        isConnecting = true
        errorMessage = nil
        statusText = "Requesting microphone…"
        defer { isConnecting = false }

        let granted = await AVAudioApplication.requestRecordPermission()
        guard granted else {
            micDenied = true
            statusText = "Microphone denied"
            return
        }
        micDenied = false

        statusText = "Connecting…"
        do {
            let client = model.client
            let tokenResponse = try await model.authorized {
                try await client.intercomMobileToken(eventId: eventId, channel: channel)
            }
            try await room.connect(url: tokenResponse.url, token: tokenResponse.token)
            try await room.localParticipant.setMicrophone(enabled: false)
            isConnected = true
            statusText = "Connected · \(tokenResponse.channel)"
        } catch {
            isConnected = false
            statusText = "Disconnected"
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func setTransmitting(_ enabled: Bool) async {
        guard isConnected else { return }
        isTransmitting = enabled
        do {
            try await room.localParticipant.setMicrophone(enabled: enabled)
        } catch {
            isTransmitting = false
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func disconnect() async {
        isTransmitting = false
        try? await room.localParticipant.setMicrophone(enabled: false)
        await room.disconnect()
        isConnected = false
        statusText = "Disconnected"
    }
}
