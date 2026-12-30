import AVFoundation
import LiveKit
import OpenBackstageCore
import SwiftUI

/// Push-to-talk mobile crew intercom view (TASK-065).
/// Uses the shared `CrewIntercomSession` so mute and active-speaker state stay
/// in sync with the mini bar and Crew dashboard.
struct IntercomPTTView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var session: CrewIntercomSession
    let grant: ShiftGrantDTO
    @State var channel: String = "crew"

    @State private var micDenied = false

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
                .disabled(session.isConnecting)
                .onChange(of: channel) { _, newChannel in
                    Task { await session.connect(model: model, grant: grant, channel: newChannel) }
                }

                HStack {
                    Text(session.statusText)
                        .font(.subheadline)
                        .foregroundStyle(session.isConnected ? .green : .secondary)
                    Spacer()
                    Button(session.isConnected ? "Disconnect" : "Connect") {
                        Task {
                            if session.isConnected {
                                await session.disconnect()
                            } else {
                                await connect()
                            }
                        }
                    }
                    .buttonStyle(.bordered)
                    .disabled(session.isConnecting || !channels.contains(CrewIntercomSession.normalizedChannel(channel)))
                }
            }

            if micDenied {
                Section {
                    Text("Microphone access is denied. Enable it in Settings to use push-to-talk.")
                        .foregroundStyle(.red)
                }
            }

            if session.isConnected {
                Section("Push to Talk") {
                    Text(session.isTransmitting ? "Transmitting…" : (session.isMuted ? "Unmute to speak" : "Hold to speak"))
                        .font(.headline)
                        .foregroundStyle(session.isTransmitting ? .red : .primary)
                        .frame(maxWidth: .infinity, minHeight: 88)
                        .background(
                            RoundedRectangle(cornerRadius: 16)
                                .fill(session.isTransmitting ? Color.red.opacity(0.18) : Color.blue.opacity(0.12))
                        )
                        .gesture(
                            DragGesture(minimumDistance: 0)
                                .onChanged { _ in
                                    if !session.isTransmitting {
                                        Task { await session.setTransmitting(true) }
                                    }
                                }
                                .onEnded { _ in
                                    Task { await session.setTransmitting(false) }
                                }
                        )
                }

                if let speaker = session.activeSpeakerLabel {
                    Section("Active speaker") {
                        Text(speaker)
                    }
                }
            }

            if let errorMessage = session.errorMessage, !errorMessage.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Crew Intercom")
        .toolbar(.hidden, for: .tabBar)
        .task {
            channel = CrewIntercomSession.normalizedChannel(channel)
            await connect()
        }
        .onDisappear {
            Task { await session.setTransmitting(false) }
        }
    }

    @MainActor
    private func connect() async {
        session.errorMessage = nil
        let granted = await AVAudioApplication.requestRecordPermission()
        guard granted else {
            micDenied = true
            return
        }
        micDenied = false
        await session.connect(model: model, grant: grant, channel: channel)
        if !session.isMuted {
            await session.setMuted(true)
        }
    }
}
