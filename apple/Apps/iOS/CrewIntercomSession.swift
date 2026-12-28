import AVFoundation
import Foundation
import LiveKit
import OpenBackstageCore
import SwiftUI

/// Shared LiveKit crew-intercom session for the mini bar, Crew dashboard, and PTT sheet.
@MainActor
final class CrewIntercomSession: ObservableObject {
    @Published private(set) var isConnected = false
    @Published private(set) var isConnecting = false
    @Published private(set) var isMuted = true
    @Published private(set) var isTransmitting = false
    @Published private(set) var activeSpeakerNames: [String] = []
    @Published private(set) var channel = "crew"
    @Published private(set) var statusText = "Disconnected"
    @Published var errorMessage: String?

    let room = Room()

    private var pollTask: Task<Void, Never>?
    private var connectedEventId: Int?
    private var connectedChannel: String?

    var activeSpeakerLabel: String? {
        activeSpeakerNames.first
    }

    func connect(
        model: AppModel,
        grant: ShiftGrantDTO,
        channel: String
    ) async {
        #if DEBUG
        if UITestConfig.isActive { return }
        #endif
        guard let eventId = grant.eventId else {
            errorMessage = "Shift grant has no event assigned."
            statusText = "Disconnected"
            return
        }
        let resolvedChannel = Self.normalizedChannel(channel)
        if isConnected, connectedEventId == eventId, connectedChannel == resolvedChannel {
            return
        }
        if isConnected || isConnecting {
            await disconnect()
        }

        isConnecting = true
        errorMessage = nil
        statusText = "Connecting…"
        self.channel = resolvedChannel
        defer { isConnecting = false }

        do {
            let client = model.client
            let tokenResponse = try await model.authorized {
                try await client.intercomMobileToken(eventId: eventId, channel: resolvedChannel)
            }
            try await room.connect(url: tokenResponse.url, token: tokenResponse.token)
            try await room.localParticipant.setMicrophone(enabled: false)
            isConnected = true
            isMuted = true
            isTransmitting = false
            connectedEventId = eventId
            connectedChannel = tokenResponse.channel
            self.channel = tokenResponse.channel
            statusText = "Connected · \(tokenResponse.channel)"
            startPolling()
        } catch {
            isConnected = false
            statusText = "Disconnected"
            errorMessage = model.message(for: error)
        }
    }

    func setMuted(_ muted: Bool) async {
        isMuted = muted
        if muted {
            isTransmitting = false
            try? await room.localParticipant.setMicrophone(enabled: false)
        }
    }

    func setTransmitting(_ enabled: Bool) async {
        guard isConnected else { return }
        if isMuted && enabled { return }
        isTransmitting = enabled
        do {
            try await room.localParticipant.setMicrophone(enabled: enabled)
        } catch {
            isTransmitting = false
            errorMessage = error.localizedDescription
        }
    }

    func disconnect() async {
        pollTask?.cancel()
        pollTask = nil
        isTransmitting = false
        try? await room.localParticipant.setMicrophone(enabled: false)
        await room.disconnect()
        isConnected = false
        isMuted = true
        activeSpeakerNames = []
        connectedEventId = nil
        connectedChannel = nil
        statusText = "Disconnected"
    }

    func isActiveSpeaker(_ tileChannel: String) -> Bool {
        guard isConnected else { return false }
        let mapped = Self.normalizedChannel(tileChannel)
        guard mapped == channel else { return false }
        return !activeSpeakerNames.isEmpty
    }

    static func normalizedChannel(_ channel: String) -> String {
        switch channel {
        case "lighting", "sound", "house", "booth":
            return "booth"
        case "stage_management":
            return "stage_management"
        default:
            return "crew"
        }
    }

    private func startPolling() {
        pollTask?.cancel()
        pollTask = Task { [weak self] in
            while let self, !Task.isCancelled {
                self.refreshSpeakers()
                try? await Task.sleep(nanoseconds: 400_000_000)
            }
        }
    }

    private func refreshSpeakers() {
        var names: [String] = []
        for participant in room.activeSpeakers {
            let name = (participant.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            names.append(name.isEmpty ? "Speaker" : name)
        }
        if names.isEmpty {
            for participant in room.remoteParticipants.values where participant.isSpeaking {
                let name = (participant.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                names.append(name.isEmpty ? "Speaker" : name)
            }
        }
        activeSpeakerNames = names
    }
}
