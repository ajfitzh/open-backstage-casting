import OpenBackstageCore
import SwiftUI

/// Rental pickup and return checklist shell (TASK-139).
struct RentalChecklistView: View {
    let items: [RentalChecklistItemDTO]

    var body: some View {
        List {
            if items.isEmpty {
                Text("No rental items assigned.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(items) { item in
                    HStack {
                        Text(item.label)
                        Spacer()
                        Text(statusLabel(item))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Rentals")
    }

    private func statusLabel(_ item: RentalChecklistItemDTO) -> String {
        if item.returned { return "Returned" }
        if item.pickedUp { return "Picked Up" }
        return "Pending"
    }
}
