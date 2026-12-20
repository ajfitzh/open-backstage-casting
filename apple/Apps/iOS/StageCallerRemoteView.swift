import SwiftUI

/// Stage caller remote control shell (TASK-120).
struct StageCallerRemoteView: View {
    @State private var selectedState = "pre_show"
    @State private var activeScene = ""
    @State private var runnerNote = ""

    private let states = [
        ("pre_show", "Pre-Show"),
        ("places", "Places"),
        ("act_1", "Act 1"),
        ("intermission", "Intermission"),
        ("act_2", "Act 2"),
        ("curtain_call", "Curtain Call"),
        ("hold", "Hold"),
        ("all_clear", "All Clear"),
    ]

    var body: some View {
        Form {
            Section("Call State") {
                Picker("State", selection: $selectedState) {
                    ForEach(states, id: \.0) { value, label in
                        Text(label).tag(value)
                    }
                }
                .pickerStyle(.inline)
            }

            Section("Scene & Runner Note") {
                TextField("Active scene", text: $activeScene)
                TextField("Runner note", text: $runnerNote)
            }
        }
        .navigationTitle("Stage Caller")
    }
}
