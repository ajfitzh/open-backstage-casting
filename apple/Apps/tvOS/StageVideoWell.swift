import LiveKit
import OpenBackstageCore
import SwiftUI

/// Subscribe-only LiveKit stage feed well for the tvOS Green Room.
/// Never publishes camera or microphone tracks.
struct StageVideoWell: View {
    let session: LiveKitSession

    @StateObject private var room = Room()
    @State private var remoteVideoTrack: VideoTrack?
    @State private var connectionError: String?

    var body: some View {
        ZStack {
            if let remoteVideoTrack {
                LiveKitVideoView(track: remoteVideoTrack)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let connectionError, !connectionError.isEmpty {
                VStack(spacing: 8) {
                    Text("Stage video unavailable")
                        .font(.title2)
                    Text(connectionError)
                        .font(.caption)
                        .foregroundStyle(Color.white.opacity(0.75))
                }
            } else {
                VStack(spacing: 8) {
                    ProgressView()
                    Text("Connecting to \(session.room)")
                        .font(.title3)
                        .foregroundStyle(Color.white.opacity(0.8))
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

    @MainActor
    private func connect() async {
        connectionError = nil
        remoteVideoTrack = nil
        do {
            try await room.connect(url: session.url, token: session.token)
            updateRemoteTrack()
            // Poll briefly for a published remote video track after initial connect.
            for _ in 0..<20 {
                if remoteVideoTrack != nil || Task.isCancelled { break }
                try? await Task.sleep(nanoseconds: 500_000_000)
                updateRemoteTrack()
            }
        } catch {
            if !Task.isCancelled {
                connectionError = error.localizedDescription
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

private struct LiveKitVideoView: UIViewRepresentable {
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
