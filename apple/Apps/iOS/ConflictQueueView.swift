import OpenBackstageCore
import SwiftUI

/// Stage manager conflict review queue shell (TASK-122).
struct ConflictQueueView: View {
    let items: [ConflictQueueItemDTO]

    var body: some View {
        List {
            if items.isEmpty {
                Text("No pending conflicts to review.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(items) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(item.studentName)
                                .font(.headline)
                            Spacer()
                            Text(item.status.capitalized)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Text(item.conflictType)
                            .font(.subheadline)
                        if let notes = item.notes, !notes.isEmpty {
                            Text(notes)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 2)
                }
            }
        }
        .navigationTitle("Conflict Queue")
    }
}
