import OpenBackstageCore
import SwiftUI

struct IntercomMiniBar: View {
    @ObservedObject var model: AppModel
    var grant: ShiftGrantDTO?
    @Binding var isMuted: Bool
    var channel: String
    var onOpenIntercom: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: onOpenIntercom) {
                HStack(spacing: 8) {
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .foregroundStyle(Color.stagedAmber)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(channelLabel)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                        Text(grant == nil ? "No active shift" : "Crew intercom")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .buttonStyle(.plain)

            Spacer()

            Button {
                isMuted.toggle()
            } label: {
                Image(systemName: isMuted ? "mic.slash.fill" : "mic.fill")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(isMuted ? Color.stagedLiveRed : Color.stagedEmerald)
                    .frame(width: 36, height: 36)
                    .background((isMuted ? Color.stagedLiveRed : Color.stagedEmerald).opacity(0.16))
                    .clipShape(Circle())
            }
            .accessibilityLabel(isMuted ? "Unmute intercom" : "Mute intercom")

            Button(action: onOpenIntercom) {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Color.stagedAmber)
            }
            .accessibilityLabel("Open crew intercom")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Color.stagedCard)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .padding(.horizontal, 12)
        .padding(.bottom, 6)
        .shadow(color: Color.black.opacity(0.18), radius: 10, y: 4)
    }

    private var channelLabel: String {
        switch channel {
        case "stage_management":
            return "Stage Mgmt"
        case "booth":
            return "Booth"
        case "lighting":
            return "Lighting"
        case "sound":
            return "Sound"
        case "house":
            return "House"
        default:
            return "Crew"
        }
    }
}
