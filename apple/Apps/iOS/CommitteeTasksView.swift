import OpenBackstageCore
import SwiftUI

/// Committee task and budget view shell (TASK-127).
struct CommitteeTasksView: View {
    let tasks: [CommitteeTaskDTO]

    var body: some View {
        List {
            if tasks.isEmpty {
                Text("No committee tasks assigned.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(tasks) { task in
                    HStack(spacing: 12) {
                        Image(systemName: task.isComplete ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(task.isComplete ? .green : .secondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(task.title)
                                .font(.headline)
                            HStack(spacing: 6) {
                                Text(task.committeeName)
                                if let dueDate = task.dueDate {
                                    Text("• Due \(dueDate)")
                                }
                            }
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 2)
                }
            }
        }
        .navigationTitle("Committee Tasks")
    }
}
