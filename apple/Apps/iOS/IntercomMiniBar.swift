import OpenBackstageCore
import SwiftUI

struct IntercomMiniBar: View {
    @ObservedObject var model: AppModel
    @ObservedObject var session: CrewIntercomSession
    var grant: ShiftGrantDTO?
    var channel: String
    var onOpenIntercom: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: onOpenIntercom) {
                HStack(spacing: 8) {
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .foregroundStyle(session.activeSpeakerLabel == nil ? Color.stagedAmber : Color.stagedEmerald)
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
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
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
                    .foregroundStyle(session.isMuted ? Color.stagedLiveRed : Color.stagedEmerald)
                    .frame(width: 40, height: 40)
                    .background((session.isMuted ? Color.stagedLiveRed : Color.stagedEmerald).opacity(0.12))
                    .clipShape(Circle())
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(session.isMuted ? "Unmute intercom" : "Mute intercom")

            Button(action: onOpenIntercom) {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Color.stagedAmber)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Open crew intercom")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Color.stagedCard)
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(Color.stagedSecondaryText.opacity(0.25), lineWidth: 1)
        }
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .padding(.horizontal, 12)
        .padding(.top, 6)
        .padding(.bottom, 6)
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
