import OpenBackstageCore
import SwiftUI

/// Stage manager conflict review queue shell (TASK-122).
struct ConflictQueueView: View {
    let items: [ConflictQueueItemDTO]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                headerCard

                if items.isEmpty {
                    Text("No pending conflicts to review.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .stagedCardStyle()
                } else {
                    ForEach(items) { item in
                        conflictCard(item)
                    }
                }
            }
            .padding(16)
        }
        .stagedScreenBackground()
        .navigationTitle("Conflict Queue")
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Review Queue")
                    .font(.headline)
                Spacer()
                StatusPill(
                    text: items.isEmpty ? "Clear" : "\(pendingCount) pending",
                    color: pendingCount == 0 ? .stagedEmerald : .stagedAmber
                )
            }
            Text("Family conflict submissions and late-arrival notes.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .stagedCardStyle()
    }

    private func conflictCard(_ item: ConflictQueueItemDTO) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Text(item.studentName)
                    .font(.headline)
                Spacer()
                StatusPill(text: statusLabel(item.status), color: statusColor(item.status))
            }
            HStack(spacing: 8) {
                StatusPill(text: typeLabel(item.conflictType), color: typeColor(item.conflictType))
            }
            if let notes = item.notes, !notes.isEmpty {
                Text(notes)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .stagedCardStyle()
    }

    private var pendingCount: Int {
        items.filter { statusLabel($0.status) == "Pending" }.count
    }

    private func statusLabel(_ status: String) -> String {
        switch status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "approved", "accepted":
            return "Approved"
        case "late arrival", "late_arrival", "late":
            return "Late Arrival"
        default:
            return "Pending"
        }
    }

    private func statusColor(_ status: String) -> Color {
        switch statusLabel(status) {
        case "Approved":
            return .stagedEmerald
        case "Late Arrival":
            return .stagedAmber
        default:
            return .stagedAmber
        }
    }

    private func typeLabel(_ conflictType: String) -> String {
        let trimmed = conflictType.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.lowercased() == "late arrival" || trimmed.lowercased() == "late_arrival" {
            return "Late Arrival"
        }
        return trimmed.isEmpty ? "Conflict" : trimmed
    }

    private func typeColor(_ conflictType: String) -> Color {
        typeLabel(conflictType) == "Late Arrival" ? .stagedAmber : .secondary
    }
}
