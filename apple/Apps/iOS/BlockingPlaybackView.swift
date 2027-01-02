import OpenBackstageCore
import SwiftUI
import UIKit

private enum BlockingDimensionMode: String, CaseIterable, Identifiable {
    case twoD = "2D"
    case threeD = "3D"
    var id: String { rawValue }
}

/// Half-screen friendly top-down (2D) & preset-angle (3D) blocking playback viewer.
/// Includes cross-trail arrows from the previous beat, active-role highlighting,
/// a tactile beat scrubber, and an optional SceneKit 3D House View with articulated mannequins.
struct BlockingPlaybackView: View {
    let beats: [BlockingBeatDTO]
    var setPieces: [BlockingSetPieceDTO] = []
    var stageWidthFt: Double = 36
    var stageDepthFt: Double = 24
    var highlightedCharacterName: String? = nil
    var isLoading: Bool = false
    var errorMessage: String? = nil

    @State private var dimensionMode: BlockingDimensionMode = .twoD
    @State private var cameraPreset: BlockingCameraPreset = .house
    @State private var showTrails: Bool = true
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

    private var clampedIndex: Int {
        guard !visibleBeats.isEmpty else { return 0 }
        return min(max(currentIndex, 0), visibleBeats.count - 1)
    }

    private var currentBeat: BlockingBeatDTO? {
        guard !visibleBeats.isEmpty else { return nil }
        return visibleBeats[clampedIndex]
    }

    private var previousBeat: BlockingBeatDTO? {
        guard clampedIndex > 0, !visibleBeats.isEmpty else { return nil }
        return visibleBeats[clampedIndex - 1]
    }

    private var hasActiveHighlight: Bool {
        guard let name = highlightedCharacterName?.trimmingCharacters(in: .whitespacesAndNewlines) else {
            return false
        }
        return !name.isEmpty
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
                        modeAndSceneHeader

                        if let beat = currentBeat {
                            if dimensionMode == .twoD {
                                stageCanvas2D(for: beat, previous: previousBeat)
                            } else {
                                stageView3D(for: beat)
                            }

                            if visibleBeats.count > 1 {
                                beatScrubber
                            }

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

                            if let countNotes = beat.countNotes, !countNotes.isEmpty {
                                HStack(spacing: 6) {
                                    Image(systemName: "music.note.list")
                                        .font(.caption2)
                                        .foregroundStyle(Color.stagedAmber)
                                    Text(countNotes)
                                        .font(.caption)
                                        .foregroundStyle(.primary)
                                    if let bpm = beat.bpm, bpm > 0 {
                                        Spacer()
                                        Text("\(Int(bpm)) BPM")
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(.secondary)
                                    }
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(Color.stagedAmber.opacity(0.10), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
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

    // MARK: - Top Controls

    private var modeAndSceneHeader: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Picker("View mode", selection: $dimensionMode) {
                    ForEach(BlockingDimensionMode.allCases) { mode in
                        Text(mode.rawValue).tag(mode)
                    }
                }
                .pickerStyle(.segmented)
                .frame(width: 112)

                if dimensionMode == .twoD {
                    Button {
                        withAnimation(.easeInOut(duration: 0.2)) {
                            showTrails.toggle()
                        }
                    } label: {
                        Label("Trails", systemImage: showTrails ? "arrow.triangle.turn.up.right.diamond.fill" : "arrow.triangle.turn.up.right.diamond")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(
                                showTrails ? Color.accentColor.opacity(0.14) : Color.secondary.opacity(0.1),
                                in: Capsule()
                            )
                            .foregroundStyle(showTrails ? Color.accentColor : Color.secondary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(showTrails ? "Hide cross trails" : "Show cross trails")
                }

                Spacer()

                if hasActiveHighlight, let name = highlightedCharacterName {
                    Label(firstWord(of: name), systemImage: "highlighter")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(Color.stagedAmber)
                        .lineLimit(1)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(Color.stagedAmber.opacity(0.15), in: Capsule())
                }
            }

            if dimensionMode == .threeD {
                HStack(spacing: 6) {
                    ForEach(BlockingCameraPreset.allCases) { preset in
                        let active = cameraPreset == preset
                        Button {
                            triggerLightHaptic()
                            cameraPreset = preset
                        } label: {
                            Text(preset.rawValue)
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(
                                    active ? Color.accentColor : Color.secondary.opacity(0.12),
                                    in: Capsule()
                                )
                                .foregroundStyle(active ? .white : .primary)
                        }
                        .buttonStyle(.plain)
                    }
                    Spacer()
                    Text("Drag to orbit · 2× tap reset")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if sceneNames.count > 1 {
                scenePickerBar
            }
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

    // MARK: - 2D Stage Canvas with Cross Trails

    private func stageCanvas2D(for beat: BlockingBeatDTO, previous: BlockingBeatDTO?) -> some View {
        let aspect = max(1.15, min(2.0, stageWidthFt / max(1, stageDepthFt)))
        let previousByName = Dictionary(
            uniqueKeysWithValues: (previous?.positions ?? []).map { ($0.actorName.lowercased(), $0) }
        )
        let activeScenePieces = BlockingSetPieceDTO.resolveForBeat(
            beat,
            from: setPieces,
            fallbackSceneName: selectedSceneName
        )
        let hasOffstagePieces = activeScenePieces.contains(where: \.isOffstage)

        return VStack(spacing: 4) {
            GeometryReader { geo in
                let size = geo.size
                let deck = stageDeckRect(in: size, includeWingPockets: hasOffstagePieces)
                ZStack {
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(Color(.secondarySystemBackground))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
                        )

                    if hasOffstagePieces {
                        // Subtle proscenium deck outline separating wings from onstage area
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .fill(Color.primary.opacity(0.03))
                            .frame(width: deck.width, height: deck.height)
                            .position(x: deck.midX, y: deck.midY)
                            .overlay(
                                RoundedRectangle(cornerRadius: 6, style: .continuous)
                                    .strokeBorder(Color.primary.opacity(0.18), style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
                                    .frame(width: deck.width, height: deck.height)
                                    .position(x: deck.midX, y: deck.midY)
                            )
                    }

                    // Subtle stage grid (thirds: L/C/R, US/CS/DS)
                    Path { path in
                        for fraction in [1.0 / 3.0, 2.0 / 3.0] {
                            let x = deck.minX + deck.width * fraction
                            path.move(to: CGPoint(x: x, y: deck.minY))
                            path.addLine(to: CGPoint(x: x, y: deck.maxY))
                            let y = deck.minY + deck.height * fraction
                            path.move(to: CGPoint(x: deck.minX, y: y))
                            path.addLine(to: CGPoint(x: deck.maxX, y: y))
                        }
                    }
                    .stroke(Color.primary.opacity(0.08), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))

                    // Set pieces / wagons (onstage & offstage wings)
                    ForEach(activeScenePieces) { piece in
                        let point = CGPoint(
                            x: deck.minX + CGFloat(piece.x / 100.0) * deck.width,
                            y: deck.minY + CGFloat(piece.y / 100.0) * deck.height
                        )
                        let pw = max(14, CGFloat(piece.w / 100.0) * deck.width)
                        let ph = max(12, CGFloat(piece.h / 100.0) * deck.height)
                        setPieceMarker2D(piece, width: pw, height: ph)
                            .position(point)
                            .animation(.easeInOut(duration: 0.55), value: clampedIndex)
                    }

                    // Motion trails from previous beat to current beat
                    if showTrails, previous != nil {
                        Canvas { context, _ in
                            for pos in beat.positions {
                                guard let prev = previousByName[pos.actorName.lowercased()] else { continue }
                                let start = normalizedPoint(for: prev, in: deck)
                                let end = normalizedPoint(for: pos, in: deck)
                                let dist = hypot(end.x - start.x, end.y - start.y)
                                guard dist > 8 else { continue }

                                let highlighted = isActorHighlighted(pos.actorName)
                                let opacity: Double = hasActiveHighlight ? (highlighted ? 0.85 : 0.16) : 0.55
                                let baseColor = highlighted ? Color.stagedAmber : actorColor(for: pos.actorName)

                                var line = Path()
                                line.move(to: start)
                                line.addLine(to: end)
                                context.stroke(
                                    line,
                                    with: .color(baseColor.opacity(opacity)),
                                    style: StrokeStyle(lineWidth: highlighted ? 2.5 : 1.75, lineCap: .round, dash: [5, 4])
                                )

                                // Ghost dot at previous position
                                let ghostRect = CGRect(x: start.x - 4, y: start.y - 4, width: 8, height: 8)
                                context.fill(Path(ellipseIn: ghostRect), with: .color(baseColor.opacity(opacity * 0.6)))

                                // Arrowhead pointing into current position
                                let angle = atan2(end.y - start.y, end.x - start.x)
                                let pullBack: CGFloat = 15
                                let tip = CGPoint(
                                    x: end.x - cos(angle) * pullBack,
                                    y: end.y - sin(angle) * pullBack
                                )
                                let wing: CGFloat = 6
                                var arrow = Path()
                                arrow.move(to: tip)
                                arrow.addLine(to: CGPoint(
                                    x: tip.x - cos(angle - 0.5) * wing,
                                    y: tip.y - sin(angle - 0.5) * wing
                                ))
                                arrow.move(to: tip)
                                arrow.addLine(to: CGPoint(
                                    x: tip.x - cos(angle + 0.5) * wing,
                                    y: tip.y - sin(angle + 0.5) * wing
                                ))
                                context.stroke(
                                    arrow,
                                    with: .color(baseColor.opacity(opacity)),
                                    style: StrokeStyle(lineWidth: highlighted ? 2.2 : 1.6, lineCap: .round)
                                )
                            }
                        }
                        .allowsHitTesting(false)
                    }

                    ForEach(beat.positions) { pos in
                        let point = normalizedPoint(for: pos, in: deck)
                        let highlighted = isActorHighlighted(pos.actorName)
                        actorMarker(name: pos.actorName, highlighted: highlighted)
                            .opacity(hasActiveHighlight && !highlighted ? 0.32 : 1.0)
                            .zIndex(highlighted ? 2 : 1)
                            .position(point)
                            .animation(.easeInOut(duration: 0.55), value: clampedIndex)
                    }

                    if beat.positions.isEmpty && activeScenePieces.isEmpty {
                        Text("No actor marks on this beat")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .aspectRatio(aspect, contentMode: .fit)
            .frame(maxHeight: 225)

            Text("DOWNSTAGE / AUDIENCE")
                .font(.system(size: 9, weight: .bold))
                .tracking(1.4)
                .foregroundStyle(.secondary)
        }
    }

    // MARK: - 3D SceneKit House View

    private func stageView3D(for beat: BlockingBeatDTO) -> some View {
        let aspect = max(1.15, min(2.0, stageWidthFt / max(1, stageDepthFt)))
        let activeScenePieces = BlockingSetPieceDTO.resolveForBeat(
            beat,
            from: setPieces,
            fallbackSceneName: selectedSceneName
        )
        return VStack(spacing: 4) {
            BlockingStage3DView(
                beat: beat,
                setPieces: activeScenePieces,
                stageWidthFt: stageWidthFt,
                stageDepthFt: stageDepthFt,
                cameraPreset: cameraPreset,
                highlightedCharacterName: highlightedCharacterName,
                isPlaying: isPlaying
            )
            .aspectRatio(aspect, contentMode: .fit)
            .frame(maxHeight: 245)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
            )

            Text("3D \(cameraPreset.rawValue.uppercased()) VIEW · APRON AT FRONT")
                .font(.system(size: 9, weight: .bold))
                .tracking(1.4)
                .foregroundStyle(.secondary)
        }
    }

    private func actorMarker(name: String, highlighted: Bool) -> some View {
        let short = initials(from: name)
        let color = highlighted ? Color.stagedAmber : actorColor(for: name)
        return VStack(spacing: 2) {
            Text(short)
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: highlighted ? 30 : 26, height: highlighted ? 30 : 26)
                .background(color, in: Circle())
                .overlay(
                    Circle().stroke(
                        highlighted ? Color.yellow : Color.white,
                        lineWidth: highlighted ? 2.5 : 1.5
                    )
                )
                .shadow(color: (highlighted ? Color.stagedAmber : .black).opacity(highlighted ? 0.55 : 0.18), radius: highlighted ? 5 : 2, y: 1)

            Text(firstWord(of: name))
                .font(.system(size: 9, weight: highlighted ? .bold : .semibold))
                .foregroundStyle(.primary)
                .lineLimit(1)
                .padding(.horizontal, 4)
                .background(.ultraThinMaterial, in: Capsule())
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
    }

    // MARK: - Scrubber & Transport

    private var beatScrubber: some View {
        let maxIdx = Double(max(1, visibleBeats.count - 1))
        return Slider(
            value: Binding(
                get: { Double(clampedIndex) },
                set: { newVal in
                    let next = Int(newVal.rounded())
                    if next != clampedIndex {
                        stopPlayback()
                        triggerLightHaptic()
                        withAnimation(.easeInOut(duration: 0.35)) {
                            currentIndex = next
                        }
                    }
                }
            ),
            in: 0...maxIdx,
            step: 1
        )
        .tint(Color.accentColor)
        .accessibilityLabel("Beat scrubber")
        .accessibilityValue("Beat \(clampedIndex + 1) of \(visibleBeats.count)")
    }

    private func transportBar(for beat: BlockingBeatDTO) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(beat.label)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text("Beat \(clampedIndex + 1) of \(visibleBeats.count) · \(beat.positions.count) actors")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Spacer()

            Button {
                stopPlayback()
                triggerLightHaptic()
                currentIndex = max(0, clampedIndex - 1)
            } label: {
                Image(systemName: "backward.fill")
                    .frame(width: 34, height: 34)
            }
            .buttonStyle(.bordered)
            .disabled(clampedIndex <= 0)
            .accessibilityLabel("Previous beat")

            Button {
                triggerLightHaptic()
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
                triggerLightHaptic()
                currentIndex = min(visibleBeats.count - 1, clampedIndex + 1)
            } label: {
                Image(systemName: "forward.fill")
                    .frame(width: 34, height: 34)
            }
            .buttonStyle(.bordered)
            .disabled(clampedIndex >= visibleBeats.count - 1)
            .accessibilityLabel("Next beat")
        }
    }

    private var beatList: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(visibleBeats.enumerated()), id: \.element.id) { index, beat in
                let active = index == clampedIndex
                Button {
                    stopPlayback()
                    triggerLightHaptic()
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

    // MARK: - Playback & Helpers

    private func togglePlayback() {
        if isPlaying {
            stopPlayback()
            return
        }
        guard visibleBeats.count > 1 else { return }
        if clampedIndex >= visibleBeats.count - 1 {
            currentIndex = 0
        }
        isPlaying = true
        playbackTask = Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_200_000_000)
                if Task.isCancelled { break }
                await MainActor.run {
                    if clampedIndex < visibleBeats.count - 1 {
                        withAnimation(.easeInOut(duration: 0.55)) {
                            currentIndex = clampedIndex + 1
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

    private func triggerLightHaptic() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    private func isActorHighlighted(_ actorName: String) -> Bool {
        guard let target = highlightedCharacterName?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              !target.isEmpty
        else { return false }
        return actorName.lowercased().contains(target)
    }

    private func stageDeckRect(in size: CGSize, includeWingPockets: Bool) -> CGRect {
        let padX: CGFloat = includeWingPockets ? max(28, size.width * 0.14) : 20
        let padY: CGFloat = 18
        return CGRect(
            x: padX,
            y: padY,
            width: max(1, size.width - padX * 2),
            height: max(1, size.height - padY * 2)
        )
    }

    @ViewBuilder
    private func setPieceMarker2D(_ piece: BlockingSetPieceDTO, width: CGFloat, height: CGFloat) -> some View {
        let fillHex = piece.color?.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        let baseColor = (fillHex?.count == 6 ? Color(stagedHex: fillHex!) : Color(stagedHex: "475569"))
        let offstage = piece.isOffstage
        let strokeStyle = offstage
            ? StrokeStyle(lineWidth: 1.25, dash: [4, 3])
            : StrokeStyle(lineWidth: 1.25)

        ZStack {
            Group {
                switch piece.shape {
                case "circle":
                    Ellipse()
                        .fill(baseColor.opacity(offstage ? 0.35 : 0.72))
                        .overlay(Ellipse().stroke(Color.white.opacity(0.65), style: strokeStyle))
                case "wedge":
                    SetPieceWedgeShape()
                        .fill(baseColor.opacity(offstage ? 0.35 : 0.78))
                        .overlay(SetPieceWedgeShape().stroke(Color.white.opacity(0.65), style: strokeStyle))
                case "stairs":
                    ZStack {
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(baseColor.opacity(offstage ? 0.35 : 0.80))
                        SetPieceStairsTreadsShape(treadCount: 6)
                            .stroke(Color.white.opacity(0.45), lineWidth: 1)
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .stroke(Color.white.opacity(0.7), style: strokeStyle)
                    }
                default:
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(baseColor.opacity(offstage ? 0.35 : 0.75))
                        .overlay(
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .stroke(Color.white.opacity(0.65), style: strokeStyle)
                        )
                }
            }
            .frame(width: width, height: height)

            Text(piece.label)
                .font(.system(size: 8.5, weight: .bold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.65)
                .padding(.horizontal, 3)
                .shadow(color: .black.opacity(0.55), radius: 1, y: 0.5)
        }
        .rotationEffect(.degrees(piece.rotation))
        .opacity(offstage ? 0.68 : 1.0)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(piece.label), \(offstage ? "offstage" : "onstage")")
    }

    /// Maps web blocking board coordinates (0...100 normalized stage percentages, where
    /// x: 0 = stage left, 100 = stage right; y: 0 = upstage, 100 = downstage) onto the deck rect.
    private func normalizedPoint(for pos: BlockingPositionDTO, in deck: CGRect) -> CGPoint {
        let nx = normalizedPercentCoord(pos.x)
        let ny = normalizedPercentCoord(pos.y)
        return CGPoint(x: deck.minX + CGFloat(nx) * deck.width, y: deck.minY + CGFloat(ny) * deck.height)
    }

    private func normalizedPercentCoord(_ value: Double) -> Double {
        min(1, max(0, value / 100.0))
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

private struct SetPieceWedgeShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let origin = CGPoint(x: rect.minX, y: rect.maxY)
        path.move(to: origin)
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        path.addQuadCurve(
            to: CGPoint(x: rect.minX, y: rect.minY),
            control: CGPoint(x: rect.maxX, y: rect.minY)
        )
        path.closeSubpath()
        return path
    }
}

private struct SetPieceStairsTreadsShape: Shape {
    let treadCount: Int

    func path(in rect: CGRect) -> Path {
        var path = Path()
        let steps = max(2, treadCount)
        for i in 1..<steps {
            let y = rect.minY + (rect.height * CGFloat(i)) / CGFloat(steps)
            path.move(to: CGPoint(x: rect.minX + 1, y: y))
            path.addLine(to: CGPoint(x: rect.maxX - 1, y: y))
        }
        return path
    }
}
