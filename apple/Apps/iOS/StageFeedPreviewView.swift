import LiveKit
import OpenBackstageCore
import SwiftUI

/// Subscribe-only LiveKit preview for the Crew dashboard stage/lobby card.
struct StageFeedPreviewView: View {
    let session: LiveKitSession

    @StateObject private var room = Room()
    @State private var remoteVideoTrack: VideoTrack?
    @State private var connectionError: String?
    @State private var didFinishInitialPoll = false

    var body: some View {
        ZStack {
            if let remoteVideoTrack {
                StageFeedVideoView(track: remoteVideoTrack)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let connectionError, !connectionError.isEmpty {
                standby(title: "Stage video unavailable", detail: connectionError)
            } else if didFinishInitialPoll {
                standby(title: "No live stream is broadcasting.", detail: session.room)
            } else {
                VStack(spacing: 8) {
                    ProgressView()
                    Text("Connecting to \(session.room)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .task(id: session.token) {
            await connect()
        }
        .onDisappear {
            Task { await room.disconnect() }
        }
    }

    private func standby(title: String, detail: String) -> some View {
        VStack(spacing: 8) {
            Image(systemName: "video.slash")
                .font(.title2)
                .foregroundStyle(.secondary)
            Text(title)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Text(detail)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    @MainActor
    private func connect() async {
        connectionError = nil
        remoteVideoTrack = nil
        didFinishInitialPoll = false
        do {
            try await room.connect(url: session.url, token: session.token)
            updateRemoteTrack()
            for _ in 0..<20 {
                if remoteVideoTrack != nil || Task.isCancelled { break }
                try? await Task.sleep(nanoseconds: 500_000_000)
                updateRemoteTrack()
            }
            didFinishInitialPoll = true
        } catch {
            if !Task.isCancelled {
                connectionError = error.localizedDescription
                didFinishInitialPoll = true
            }
        }
    }

    @MainActor
    private func updateRemoteTrack() {
        for participant in room.remoteParticipants.values {
            for publication in participant.videoTracks {
                if let track = publication.track as? VideoTrack {
                    remoteVideoTrack = track
                    return
                }
            }
        }
    }
}

private struct StageFeedVideoView: UIViewRepresentable {
    let track: VideoTrack

    func makeUIView(context: Context) -> VideoView {
        let view = VideoView()
        view.track = track
        return view
    }

    func updateUIView(_ uiView: VideoView, context: Context) {
        if uiView.track !== track {
            uiView.track = track
        }
    }
}
