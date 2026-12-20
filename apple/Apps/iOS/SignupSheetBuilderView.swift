import SwiftUI

/// Staff signup sheet builder shell (TASK-097).
struct SignupSheetBuilderView: View {
    @State private var title = ""
    @State private var description = ""
    @State private var slotLabel = ""
    @State private var slotCapacity = 2
    @State private var slots: [(label: String, capacity: Int)] = []

    var body: some View {
        Form {
            Section("Sheet Details") {
                TextField("Title", text: $title)
                TextField("Description", text: $description)
            }

            Section("Add Slot") {
                TextField("Slot label (e.g. Saturday AM)", text: $slotLabel)
                Stepper("Capacity: \(slotCapacity)", value: $slotCapacity, in: 1...50)
                Button("Add Slot") {
                    let trimmed = slotLabel.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !trimmed.isEmpty else { return }
                    slots.append((label: trimmed, capacity: slotCapacity))
                    slotLabel = ""
                }
                .disabled(slotLabel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }

            if !slots.isEmpty {
                Section("Slots") {
                    ForEach(Array(slots.enumerated()), id: \.offset) { _, slot in
                        HStack {
                            Text(slot.label)
                            Spacer()
                            Text("\(slot.capacity)")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle("New Signup Sheet")
    }
}
