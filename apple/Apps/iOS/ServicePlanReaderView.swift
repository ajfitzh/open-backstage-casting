import OpenBackstageCore
import SwiftUI

/// Read-only worship service plan reader shell (TASK-137).
struct ServicePlanReaderView: View {
    let items: [ServicePlanItemDTO]

    var body: some View {
        List {
            if items.isEmpty {
                Text("No service plan items available.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(items) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(item.title)
                                .font(.headline)
                            Spacer()
                            Text("\(item.durationMinutes) min")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        if let notes = item.notes, !notes.isEmpty {
                            Text(notes)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle("Service Plan")
    }
}
