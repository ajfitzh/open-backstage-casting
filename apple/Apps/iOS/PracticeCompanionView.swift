import AVFoundation
import OpenBackstageCore
import SwiftUI

struct PracticeCompanionView: View {
    let document: ScriptDocument
    @State var selectedCharacterId: String
    @State var hidePercent: Int

    @Environment(\.dismiss) private var dismiss
    @State private var peekedIds: Set<String> = []
    @State private var isPlaying = false
    @State private var currentIndex = 0
    @State private var queue: [PracticeCompanion.Cue] = []
    @State private var statusText = "Ready to run lines"
    @State private var synthesizer = AVSpeechSynthesizer()
    @State private var playbackTask: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            List {
                Section("Role & Hide") {
                    Picker("Character", selection: $selectedCharacterId) {
                        Text("None").tag("")
                        ForEach(document.characters, id: \.id) { character in
                            Text(character.scriptName).tag(character.id)
                        }
                    }
                    Picker("Hide Percent", selection: $hidePercent) {
                        ForEach(PracticeCompanion.hidePercents, id: \.self) { percent in
                            Text("\(percent)%").tag(percent)
                        }
                    }
                    .pickerStyle(.segmented)
                }

                Section("Cold Read") {
                    Text(statusText)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    HStack {
                        Button(isPlaying ? "Stop" : "Start") {
                            if isPlaying {
                                stopPlayback()
                            } else {
                                startPlayback()
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        if !queue.isEmpty {
                            Spacer()
                            Text("\(min(currentIndex + 1, queue.count)) / \(queue.count)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }

                Section("Lines (tap to peek)") {
                    ForEach(document.scenes, id: \.id) { scene in
                        ForEach(scene.elements, id: \.id) { element in
                            let displayed = PracticeCompanion.concealLine(
                                element,
                                selectedCharacterId: selectedCharacterId,
                                percent: hidePercent,
                                peekedElementIds: peekedIds
                            )
                            let isCurrent = isPlaying
                                && currentIndex < queue.count
                                && queue[currentIndex].elementId == element.id

                            VStack(alignment: .leading, spacing: 4) {
                                Text(displayed)
                                    .fontWeight(isCurrent ? .semibold : .regular)
                                Text(element.type)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .contentShape(Rectangle())
                            .onTapGesture {
                                if peekedIds.contains(element.id) {
                                    peekedIds.remove(element.id)
                                } else {
                                    peekedIds.insert(element.id)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Practice Companion")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(.hidden, for: .tabBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") {
                        stopPlayback()
                        dismiss()
                    }
                }
            }
            .onDisappear {
                stopPlayback()
            }
        }
    }

    private func startPlayback() {
        let built = PracticeCompanion.buildCueQueue(
            scenes: document.scenes,
            selectedCharacterId: selectedCharacterId
        )
        queue = built
        currentIndex = 0
        guard !built.isEmpty else {
            statusText = "No spoken lines in this script."
            return
        }
        isPlaying = true
        statusText = "Running cold read..."

        playbackTask?.cancel()
        playbackTask = Task { @MainActor in
            for idx in built.indices {
                guard !Task.isCancelled else { break }
                currentIndex = idx
                let cue = built[idx]
                if cue.role == .actor {
                    statusText = "Your line — pause \(cue.pauseMs) ms"
                    let ns = UInt64(max(0, cue.pauseMs)) * 1_000_000
                    try? await Task.sleep(nanoseconds: ns)
                } else {
                    statusText = "Cue: \(cue.speechText)"
                    let utterance = AVSpeechUtterance(string: cue.speechText)
                    synthesizer.speak(utterance)
                    while synthesizer.isSpeaking && !Task.isCancelled {
                        try? await Task.sleep(nanoseconds: 100_000_000)
                    }
                }
            }
            if !Task.isCancelled {
                isPlaying = false
                statusText = "Finished"
            }
        }
    }

    private func stopPlayback() {
        playbackTask?.cancel()
        playbackTask = nil
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        isPlaying = false
        statusText = "Stopped"
    }
}
