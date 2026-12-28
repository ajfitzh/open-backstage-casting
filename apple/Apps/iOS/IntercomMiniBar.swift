import OpenBackstageCore
import SwiftUI

struct IntercomMiniBar: View {
    @ObservedObject var model: AppModel
    @ObservedObject var session: CrewIntercomSession
    var grant: ShiftGrantDTO?
    var channel: String
    var onOpenIntercom: () -> Void
    @Environment(\.colorScheme) private var colorScheme

    private var statusColor: Color {
        session.activeSpeakerLabel == nil ? Color.stagedAmber : Color.stagedEmerald
    }

    private var muteColor: Color {
        session.isMuted ? Color.stagedLiveRed : Color.stagedEmerald
    }

    var body: some View {
        HStack(spacing: 10) {
            Button(action: onOpenIntercom) {
                HStack(spacing: 8) {
                    ZStack {
                        Circle()
                            .fill(statusColor.opacity(colorScheme == .dark ? 0.28 : 0.20))
                            .frame(width: 14, height: 14)
                        Circle()
                            .fill(statusColor)
                            .frame(width: 7, height: 7)
                    }
                    .accessibilityHidden(true)
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .foregroundStyle(statusColor)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(channelLabel)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                        Text(statusLine)
                            .font(.caption)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .overlay {
                if session.activeSpeakerLabel != nil {
                    Capsule()
                        .stroke(Color.stagedEmerald, lineWidth: 2)
                        .padding(-4)
                }
            }

            Spacer()

            Button {
                Task { await session.setMuted(!session.isMuted) }
            } label: {
                Image(systemName: session.isMuted ? "mic.slash.fill" : "mic.fill")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(muteColor)
                    .frame(width: 38, height: 38)
                    .background(muteColor.opacity(colorScheme == .dark ? 0.18 : 0.12))
                    .overlay {
                        Circle()
                            .strokeBorder(muteColor.opacity(0.38), lineWidth: 1)
                    }
                    .clipShape(Circle())
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(session.isMuted ? "Unmute intercom" : "Mute intercom")

            Button(action: onOpenIntercom) {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Color.stagedAmber)
                    .frame(width: 36, height: 36)
                    .background(Color.stagedAmber.opacity(colorScheme == .dark ? 0.14 : 0.10))
                    .overlay {
                        Circle()
                            .strokeBorder(Color.stagedAmber.opacity(0.32), lineWidth: 1)
                    }
                    .clipShape(Circle())
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Open crew intercom")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background {
            ZStack {
                Color.stagedCard
                LinearGradient(
                    colors: [Color.stagedGlassSheen, .clear],
                    startPoint: .top,
                    endPoint: .bottom
                )
            }
        }
        .clipShape(Capsule())
        .overlay {
            Capsule()
                .strokeBorder(
                    LinearGradient(
                        colors: [Color.stagedGlassStrokeTop, Color.stagedGlassStrokeBottom],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    ),
                    lineWidth: 1
                )
        }
        .shadow(color: Color.stagedGlassShadow, radius: 10, x: 0, y: 4)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .task(id: connectKey) {
            await connectIfNeeded()
        }
    }

    private var connectKey: String {
        "\(grant?.id ?? 0)-\(channel)"
    }

    private var statusLine: String {
        if grant == nil { return "No active shift" }
        if let speaker = session.activeSpeakerLabel {
            return "\(speaker) speaking"
        }
        if session.isConnected {
            return session.isMuted ? "Muted" : "Live"
        }
        return session.statusText
    }

    private var channelLabel: String {
        switch CrewIntercomSession.normalizedChannel(channel) {
        case "stage_management":
            return "Stage Mgmt"
        case "booth":
            return channel == "lighting" ? "Lighting" : channel == "sound" ? "Sound" : channel == "house" ? "House" : "Booth"
        default:
            return "Crew"
        }
    }

    @MainActor
    private func connectIfNeeded() async {
        #if DEBUG
        if UITestConfig.isActive { return }
        #endif
        guard let grant else {
            await session.disconnect()
            return
        }
        await session.connect(model: model, grant: grant, channel: channel)
    }
}
