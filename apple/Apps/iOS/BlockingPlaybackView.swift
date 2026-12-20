import OpenBackstageCore
import SwiftUI

/// Read-only top-down blocking playback shell (TASK-129).
struct BlockingPlaybackView: View {
    let beats: [BlockingBeatDTO]

    var body: some View {
        List {
            if beats.isEmpty {
                Text("No blocking beats published yet.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(beats) { beat in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(beat.label)
                                .font(.headline)
                            Spacer()
                            Text(String(format: "%.0fs", beat.timestampSec))
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Text("\(beat.positions.count) actor positions")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Blocking Playback")
    }
}
