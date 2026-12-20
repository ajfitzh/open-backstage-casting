import OpenBackstageCore
import SwiftUI

/// Offline sync conflict recovery shell (TASK-143).
struct SyncConflictRecoveryView: View {
    let conflicts: [SyncConflictItemDTO]

    var body: some View {
        List {
            if conflicts.isEmpty {
                Text("All changes are synced.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(conflicts) { conflict in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(conflict.entityLabel)
                            .font(.headline)
                        Text(conflict.summary)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Text("Resolution: \(conflict.resolution)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Sync Conflicts")
    }
}
