import OpenBackstageCore
import SwiftUI

/// Half-screen friendly top-down blocking playback viewer.
/// Supports live playback, beat stepping, cue-line readout, and smooth actor transitions
/// so directors and cast can scroll the script behind the sheet while reviewing blocking.
struct BlockingPlaybackView: View {
    let beats: [BlockingBeatDTO]
    var stageWidthFt: Double = 36
    var stageDepthFt: Double = 24
    var isLoading: Bool = false
    var errorMessage: String? = nil

    @State private var selectedSceneName: String = ""
    @State private var currentIndex: Int = 0
    @State private var isPlaying: Bool = false
    @State private var playbackTask: Task<Void, Never>?

    private var sceneNames: [String] {
        var seen = Set<String>()
        var names: [String] = []
        for beat in beats {
            let name = beat.sceneName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            guard !name.isEmpty, seen.insert(name).inserted else { continue }
            names.append(name)
        }
        return names
    }

    private var visibleBeats: [BlockingBeatDTO] {
        guard !selectedSceneName.isEmpty else { return beats }
        let filtered = beats.filter {
            ($0.sceneName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "") == selectedSceneName
        }
        return filtered.isEmpty ? beats : filtered
    }

    private var currentBeat: BlockingBeatDTO? {
        guard !visibleBeats.isEmpty else { return nil }
        let clamped = min(max(currentIndex, 0), visibleBeats.count - 1)
        return visibleBeats[clamped]
    }

    var body: some View {
        Group {
            if isLoading && beats.isEmpty {
                VStack(spacing: 12) {
                    ProgressView()
                    Text("Loading blocking cues…")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, beats.isEmpty {
                ContentUnavailableView(
                    "Couldn't load blocking",
                    systemImage: "exclamationmark.triangle",
                    description: Text(errorMessage)
                )
            } else if beats.isEmpty {
                ContentUnavailableView(
                    "No blocking cues for this scene yet",
                    systemImage: "square.grid.2x2",
                    description: Text("Blocking cues will appear here once published for this production.")
                )
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if sceneNames.count > 1 {
                            scenePickerBar
                        }

                        if let beat = currentBeat {
                            stageCanvas(for: beat)
                            transportBar(for: beat)

                            if let cue = beat.cueLine, !cue.isEmpty {
                                Text("\u{201C}\(cue)\u{201D}")
                                    .font(.system(.footnote, design: .serif))
                                    .italic()
                                    .foregroundStyle(.primary)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 8)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }

                            if let notes = beat.notes, !notes.isEmpty {
                                Text(notes)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }

                        beatList
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                }
            }
        }
        .navigationTitle("Blocking Playback")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: selectedSceneName) { _, _ in
            currentIndex = 0
            stopPlayback()
        }
        .onDisappear {
            stopPlayback()
        }
    }

    private var scenePickerBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                Button {
                    selectedSceneName = ""
                } label: {
                    Text("All Scenes")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(
                            selectedSceneName.isEmpty ? Color.accentColor : Color.secondary.opacity(0.12),
                            in: Capsule()
                        )
                        .foregroundStyle(selectedSceneName.isEmpty ? .white : .primary)
                }
                .buttonStyle(.plain)

                ForEach(sceneNames, id: \.self) { name in
                    let active = selectedSceneName == name
                    Button {
                        selectedSceneName = name
                    } label: {
                        Text(name)
                            .font(.caption.weight(.semibold))
                            .lineLimit(1)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(
                                active ? Color.accentColor : Color.secondary.opacity(0.12),
                                in: Capsule()
                            )
                            .foregroundStyle(active ? .white : .primary)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func stageCanvas(for beat: BlockingBeatDTO) -> some View {
        let aspect = max(1.15, min(2.0, stageWidthFt / max(1, stageDepthFt)))
        return VStack(spacing: 4) {
            GeometryReader { geo in
                let width = geo.size.width
                let height = geo.size.height
                ZStack {
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(Color(.secondarySystemBackground))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
                        )

                    // Subtle stage grid (thirds: L/C/R, US/CS/DS)
                    Path { path in
                        for fraction in [1.0 / 3.0, 2.0 / 3.0] {
                            let x = width * fraction
                            path.move(to: CGPoint(x: x, y: 0))
                            path.addLine(to: CGPoint(x: x, y: height))
                            let y = height * fraction
                            path.move(to: CGPoint(x: 0, y: y))
                            path.addLine(to: CGPoint(x: width, y: y))
                        }
                    }
                    .stroke(Color.primary.opacity(0.08), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))

                    ForEach(beat.positions) { pos in
                        let point = normalizedPoint(for: pos, in: CGSize(width: width, height: height))
                        actorMarker(name: pos.actorName)
                            .position(point)
                            .animation(.easeInOut(duration: 0.55), value: currentIndex)
                    }

                    if beat.positions.isEmpty {
                        Text("No actor marks on this beat")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .aspectRatio(aspect, contentMode: .fit)
            .frame(maxHeight: 220)

            Text("DOWNSTAGE / AUDIENCE")
                .font(.system(size: 9, weight: .bold))
                .tracking(1.4)
                .foregroundStyle(.secondary)
        }
    }

    private func actorMarker(name: String) -> some View {
        let short = initials(from: name)
        let color = actorColor(for: name)
        return VStack(spacing: 2) {
            Text(short)
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 26, height: 26)
                .background(color, in: Circle())
                .overlay(Circle().stroke(Color.white, lineWidth: 1.5))
                .shadow(color: .black.opacity(0.18), radius: 2, y: 1)

            Text(firstWord(of: name))
                .font(.system(size: 9, weight: .semibold))
                .foregroundStyle(.primary)
                .lineLimit(1)
                .padding(.horizontal, 4)
                .background(.ultraThinMaterial, in: Capsule())
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
    }

    private func transportBar(for beat: BlockingBeatDTO) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(beat.label)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text("Beat \(currentIndex + 1) of \(visibleBeats.count) · \(beat.positions.count) actors")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Spacer()

            Button {
                stopPlayback()
                currentIndex = max(0, currentIndex - 1)
            } label: {
                Image(systemName: "backward.fill")
                    .frame(width: 34, height: 34)
            }
            .buttonStyle(.bordered)
            .disabled(currentIndex <= 0)
            .accessibilityLabel("Previous beat")

            Button {
                togglePlayback()
            } label: {
                Image(systemName: isPlaying ? "pause.fill" : "play.fill")
                    .frame(width: 36, height: 34)
            }
            .buttonStyle(.borderedProminent)
            .disabled(visibleBeats.count <= 1)
            .accessibilityLabel(isPlaying ? "Pause blocking" : "Play blocking")

            Button {
                stopPlayback()
                currentIndex = min(visibleBeats.count - 1, currentIndex + 1)
            } label: {
                Image(systemName: "forward.fill")
                    .frame(width: 34, height: 34)
            }
            .buttonStyle(.bordered)
            .disabled(currentIndex >= visibleBeats.count - 1)
            .accessibilityLabel("Next beat")
        }
    }

    private var beatList: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(visibleBeats.enumerated()), id: \.element.id) { index, beat in
                let active = index == currentIndex
                Button {
                    stopPlayback()
                    withAnimation(.easeInOut(duration: 0.4)) {
                        currentIndex = index
                    }
                } label: {
                    HStack(spacing: 10) {
                        Text("\(index + 1)")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(active ? .white : .secondary)
                            .frame(width: 22, height: 22)
                            .background(active ? Color.accentColor : Color.secondary.opacity(0.14), in: Circle())

                        VStack(alignment: .leading, spacing: 1) {
                            Text(beat.label)
                                .font(.caption.weight(active ? .semibold : .regular))
                                .foregroundStyle(.primary)
                                .lineLimit(1)
                            if let scene = beat.sceneName, !scene.isEmpty, selectedSceneName.isEmpty {
                                Text(scene)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                        }
                        Spacer()
                        Text("\(beat.positions.count)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 7)
                    .background(
                        active ? Color.accentColor.opacity(0.12) : Color.clear,
                        in: RoundedRectangle(cornerRadius: 8, style: .continuous)
                    )
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func togglePlayback() {
        if isPlaying {
            stopPlayback()
            return
        }
        guard visibleBeats.count > 1 else { return }
        if currentIndex >= visibleBeats.count - 1 {
            currentIndex = 0
        }
        isPlaying = true
        playbackTask = Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_200_000_000)
                if Task.isCancelled { break }
                await MainActor.run {
                    if currentIndex < visibleBeats.count - 1 {
                        withAnimation(.easeInOut(duration: 0.55)) {
                            currentIndex += 1
                        }
                    } else {
                        stopPlayback()
                    }
                }
            }
        }
    }

    private func stopPlayback() {
        playbackTask?.cancel()
        playbackTask = nil
        isPlaying = false
    }

    /// Maps normalized (0...1), foot-based (0...widthFt), or centered (-width/2...width/2) coords cleanly onto the stage.
    private func normalizedPoint(for pos: BlockingPositionDTO, in size: CGSize) -> CGPoint {
        let pad: CGFloat = 20
        let usableW = max(1, size.width - pad * 2)
        let usableH = max(1, size.height - pad * 2)

        let nx: Double
        if pos.x >= 0 && pos.x <= 1 {
            nx = pos.x
        } else if pos.x < 0 {
            nx = (pos.x + stageWidthFt / 2) / max(1, stageWidthFt)
        } else {
            nx = pos.x / max(1, stageWidthFt)
        }

        let ny: Double
        if pos.y >= 0 && pos.y <= 1 {
            ny = pos.y
        } else if pos.y < 0 {
            ny = (pos.y + stageDepthFt / 2) / max(1, stageDepthFt)
        } else {
            ny = pos.y / max(1, stageDepthFt)
        }

        let cx = min(1, max(0, nx))
        let cy = min(1, max(0, ny))
        return CGPoint(x: pad + CGFloat(cx) * usableW, y: pad + CGFloat(cy) * usableH)
    }

    private func initials(from name: String) -> String {
        let parts = name
            .replacingOccurrences(of: "(", with: " ")
            .replacingOccurrences(of: ")", with: " ")
            .split(separator: " ")
        let letters = parts.prefix(2).compactMap { $0.first }
        return letters.isEmpty ? "?" : String(letters).uppercased()
    }

    private func firstWord(of name: String) -> String {
        let base = name.split(separator: "(").first.map(String.init) ?? name
        return base.trimmingCharacters(in: .whitespaces).split(separator: " ").first.map(String.init) ?? name
    }

    private func actorColor(for name: String) -> Color {
        let palette: [Color] = [.indigo, .teal, .orange, .pink, .purple, .blue, .green, .brown]
        let hash = name.unicodeScalars.reduce(0) { $0 + Int($1.value) }
        return palette[abs(hash) % palette.count]
    }
}
