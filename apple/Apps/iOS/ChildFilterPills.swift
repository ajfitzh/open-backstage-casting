import SwiftUI

/// Reusable multi-child filter pills for FamilyHubView, ScheduleView, and ConflictsView (TASK-090).
struct ChildFilterPills: View {
    let children: [ChildFilterOption]
    @Binding var selectedChildIds: Set<Int>

    var body: some View {
        if !children.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    pill(label: "All", isSelected: selectedChildIds.isEmpty) {
                        selectedChildIds.removeAll()
                    }
                    ForEach(children) { child in
                        let selected = selectedChildIds.contains(child.id)
                        pill(label: child.name, isSelected: selected) {
                            if selected {
                                selectedChildIds.remove(child.id)
                            } else {
                                selectedChildIds.insert(child.id)
                            }
                        }
                    }
                }
                .padding(.vertical, 4)
            }
        }
    }

    private func pill(label: String, isSelected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(isSelected ? Color.blue : Color.secondary.opacity(0.15))
                .foregroundStyle(isSelected ? .white : .primary)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct ChildFilterOption: Identifiable, Hashable {
    let id: Int
    let name: String
}
