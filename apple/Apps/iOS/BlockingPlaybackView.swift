import OpenBackstageCore
import SceneKit
import SwiftUI
import UIKit

private enum BlockingDimensionMode: String, CaseIterable, Identifiable {
    case twoD = "2D"
    case threeD = "3D"
    var id: String { rawValue }
}

private enum BlockingCameraPreset: String, CaseIterable, Identifiable {
    case house = "House"
    case stageLeft = "SL"
    case stageRight = "SR"
    case top = "Top"
    var id: String { rawValue }
}

/// Half-screen friendly top-down (2D) & preset-angle (3D) blocking playback viewer.
/// Includes cross-trail arrows from the previous beat, active-role highlighting,
/// a tactile beat scrubber, and an optional SceneKit 3D House View.
struct BlockingPlaybackView: View {
    let beats: [BlockingBeatDTO]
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

        return VStack(spacing: 4) {
            GeometryReader { geo in
                let size = geo.size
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
                            let x = size.width * fraction
                            path.move(to: CGPoint(x: x, y: 0))
                            path.addLine(to: CGPoint(x: x, y: size.height))
                            let y = size.height * fraction
                            path.move(to: CGPoint(x: 0, y: y))
                            path.addLine(to: CGPoint(x: size.width, y: y))
                        }
                    }
                    .stroke(Color.primary.opacity(0.08), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))

                    // Motion trails from previous beat to current beat
                    if showTrails, previous != nil {
                        Canvas { context, canvasSize in
                            for pos in beat.positions {
                                guard let prev = previousByName[pos.actorName.lowercased()] else { continue }
                                let start = normalizedPoint(for: prev, in: canvasSize)
                                let end = normalizedPoint(for: pos, in: canvasSize)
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
                        let point = normalizedPoint(for: pos, in: size)
                        let highlighted = isActorHighlighted(pos.actorName)
                        actorMarker(name: pos.actorName, highlighted: highlighted)
                            .opacity(hasActiveHighlight && !highlighted ? 0.32 : 1.0)
                            .zIndex(highlighted ? 2 : 1)
                            .position(point)
                            .animation(.easeInOut(duration: 0.55), value: clampedIndex)
                    }

                    if beat.positions.isEmpty {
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
        return VStack(spacing: 4) {
            BlockingStage3DView(
                beat: beat,
                stageWidthFt: stageWidthFt,
                stageDepthFt: stageDepthFt,
                cameraPreset: cameraPreset,
                highlightedCharacterName: highlightedCharacterName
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

    /// Maps normalized (0...1), foot-based (0...widthFt), or centered (-width/2...width/2) coords cleanly onto the stage.
    private func normalizedPoint(for pos: BlockingPositionDTO, in size: CGSize) -> CGPoint {
        let pad: CGFloat = 20
        let usableW = max(1, size.width - pad * 2)
        let usableH = max(1, size.height - pad * 2)

        let nx = normalizedCoord(pos.x, extent: stageWidthFt)
        let ny = normalizedCoord(pos.y, extent: stageDepthFt)
        return CGPoint(x: pad + CGFloat(nx) * usableW, y: pad + CGFloat(ny) * usableH)
    }

    private func normalizedCoord(_ value: Double, extent: Double) -> Double {
        let raw: Double
        if value >= 0 && value <= 1 {
            raw = value
        } else if value < 0 {
            raw = (value + extent / 2) / max(1, extent)
        } else {
            raw = value / max(1, extent)
        }
        return min(1, max(0, raw))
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

// MARK: - SceneKit 3D Stage View with Locked Presets

private struct BlockingStage3DView: UIViewRepresentable {
    let beat: BlockingBeatDTO
    let stageWidthFt: Double
    let stageDepthFt: Double
    let cameraPreset: BlockingCameraPreset
    let highlightedCharacterName: String?

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> SCNView {
        let scnView = SCNView()
        scnView.backgroundColor = UIColor.secondarySystemBackground
        scnView.antialiasingMode = .multisampling2X
        scnView.autoenablesDefaultLighting = false

        let scene = SCNScene()
        scnView.scene = scene

        // Ambient + key directional light
        let ambient = SCNLight()
        ambient.type = .ambient
        ambient.intensity = 550
        let ambientNode = SCNNode()
        ambientNode.light = ambient
        scene.rootNode.addChildNode(ambientNode)

        let keyLight = SCNLight()
        keyLight.type = .directional
        keyLight.intensity = 850
        let keyNode = SCNNode()
        keyNode.light = keyLight
        keyNode.eulerAngles = SCNVector3(-Float.pi / 3, Float.pi / 5, 0)
        scene.rootNode.addChildNode(keyNode)

        // Stage deck
        let w = CGFloat(max(8, stageWidthFt))
        let d = CGFloat(max(6, stageDepthFt))
        let deck = SCNBox(width: w, height: 0.4, length: d, chamferRadius: 0.15)
        let deckMat = SCNMaterial()
        deckMat.diffuse.contents = UIColor(red: 0.24, green: 0.22, blue: 0.20, alpha: 1.0)
        deck.materials = [deckMat]
        let deckNode = SCNNode(geometry: deck)
        deckNode.position = SCNVector3(0, -0.2, 0)
        scene.rootNode.addChildNode(deckNode)

        // Downstage apron indicator bar
        let apron = SCNBox(width: w, height: 0.12, length: 0.5, chamferRadius: 0.05)
        let apronMat = SCNMaterial()
        apronMat.diffuse.contents = UIColor.systemAmberCompat
        apron.materials = [apronMat]
        let apronNode = SCNNode(geometry: apron)
        apronNode.position = SCNVector3(0, 0.05, Float(d / 2))
        scene.rootNode.addChildNode(apronNode)

        // Camera pivot for locked horizontal orbiting
        let pivot = SCNNode()
        scene.rootNode.addChildNode(pivot)
        let camera = SCNCamera()
        camera.fieldOfView = 45
        let cameraNode = SCNNode()
        cameraNode.camera = camera
        pivot.addChildNode(cameraNode)

        let actorsRoot = SCNNode()
        scene.rootNode.addChildNode(actorsRoot)

        context.coordinator.pivotNode = pivot
        context.coordinator.cameraNode = cameraNode
        context.coordinator.actorsRoot = actorsRoot
        context.coordinator.applyPreset(cameraPreset, width: w, depth: d, animated: false)

        let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handlePan(_:)))
        scnView.addGestureRecognizer(pan)

        let doubleTap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleDoubleTap))
        doubleTap.numberOfTapsRequired = 2
        scnView.addGestureRecognizer(doubleTap)

        context.coordinator.updateActors(
            beat: beat,
            widthFt: stageWidthFt,
            depthFt: stageDepthFt,
            highlightedName: highlightedCharacterName
        )
        return scnView
    }

    func updateUIView(_ scnView: SCNView, context: Context) {
        let w = CGFloat(max(8, stageWidthFt))
        let d = CGFloat(max(6, stageDepthFt))
        if context.coordinator.lastPreset != cameraPreset {
            context.coordinator.applyPreset(cameraPreset, width: w, depth: d, animated: true)
        }
        context.coordinator.updateActors(
            beat: beat,
            widthFt: stageWidthFt,
            depthFt: stageDepthFt,
            highlightedName: highlightedCharacterName
        )
    }

    final class Coordinator: NSObject {
        var pivotNode: SCNNode?
        var cameraNode: SCNNode?
        var actorsRoot: SCNNode?
        var actorNodes: [String: SCNNode] = [:]
        var lastPreset: BlockingCameraPreset = .house
        private var currentYaw: Float = 0
        private var lastWidth: CGFloat = 36
        private var lastDepth: CGFloat = 24

        func applyPreset(_ preset: BlockingCameraPreset, width: CGFloat, depth: CGFloat, animated: Bool) {
            lastPreset = preset
            lastWidth = width
            lastDepth = depth
            guard let pivot = pivotNode, let cam = cameraNode else { return }

            let dist = Float(max(width, depth) * 1.15)
            let targetYaw: Float
            let targetPitch: Float
            let targetHeight: Float
            let targetZ: Float

            switch preset {
            case .house:
                targetYaw = 0
                targetPitch = -0.58
                targetHeight = dist * 0.62
                targetZ = dist * 0.85
            case .stageLeft:
                targetYaw = -0.82
                targetPitch = -0.52
                targetHeight = dist * 0.56
                targetZ = dist * 0.82
            case .stageRight:
                targetYaw = 0.82
                targetPitch = -0.52
                targetHeight = dist * 0.56
                targetZ = dist * 0.82
            case .top:
                targetYaw = 0
                targetPitch = -1.48
                targetHeight = dist * 1.15
                targetZ = 1.5
            }

            currentYaw = targetYaw
            let apply = {
                pivot.eulerAngles = SCNVector3(0, targetYaw, 0)
                cam.position = SCNVector3(0, targetHeight, targetZ)
                cam.eulerAngles = SCNVector3(targetPitch, 0, 0)
            }
            if animated {
                SCNTransaction.begin()
                SCNTransaction.animationDuration = 0.4
                apply()
                SCNTransaction.commit()
            } else {
                apply()
            }
        }

        @objc func handlePan(_ gesture: UIPanGestureRecognizer) {
            guard let pivot = pivotNode else { return }
            let dx = Float(gesture.translation(in: gesture.view).x)
            currentYaw = max(-1.35, min(1.35, currentYaw - dx * 0.008))
            pivot.eulerAngles = SCNVector3(0, currentYaw, 0)
            gesture.setTranslation(.zero, in: gesture.view)
        }

        @objc func handleDoubleTap() {
            applyPreset(.house, width: lastWidth, depth: lastDepth, animated: true)
        }

        func updateActors(
            beat: BlockingBeatDTO,
            widthFt: Double,
            depthFt: Double,
            highlightedName: String?
        ) {
            guard let root = actorsRoot else { return }
            let activeTarget = highlightedName?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
            var seen = Set<String>()

            for pos in beat.positions {
                let key = pos.actorName.lowercased()
                seen.insert(key)
                let isHighlighted = !activeTarget.isEmpty && key.contains(activeTarget)
                let isDimmed = !activeTarget.isEmpty && !isHighlighted

                let nx = normalize(pos.x, extent: widthFt)
                let nz = normalize(pos.y, extent: depthFt)
                let worldX = Float((nx - 0.5) * widthFt * 0.88)
                let worldZ = Float((nz - 0.5) * depthFt * 0.88)

                let node: SCNNode
                if let existing = actorNodes[key] {
                    node = existing
                } else {
                    node = makeActorNode(name: pos.actorName)
                    actorNodes[key] = node
                    root.addChildNode(node)
                }

                if let bodyMat = node.childNode(withName: "body", recursively: false)?.geometry?.firstMaterial {
                    bodyMat.diffuse.contents = isHighlighted
                        ? UIColor.systemAmberCompat
                        : uiColor(for: pos.actorName)
                }

                SCNTransaction.begin()
                SCNTransaction.animationDuration = 0.5
                node.position = SCNVector3(worldX, 0, worldZ)
                node.opacity = isDimmed ? 0.35 : 1.0
                SCNTransaction.commit()
            }

            for (key, node) in actorNodes where !seen.contains(key) {
                node.removeFromParentNode()
                actorNodes.removeValue(forKey: key)
            }
        }

        private func makeActorNode(name: String) -> SCNNode {
            let container = SCNNode()

            let cyl = SCNCylinder(radius: 0.75, height: 3.4)
            let bodyMat = SCNMaterial()
            bodyMat.diffuse.contents = uiColor(for: name)
            cyl.materials = [bodyMat]
            let bodyNode = SCNNode(geometry: cyl)
            bodyNode.name = "body"
            bodyNode.position = SCNVector3(0, 1.7, 0)
            container.addChildNode(bodyNode)

            let head = SCNSphere(radius: 0.6)
            let headMat = SCNMaterial()
            headMat.diffuse.contents = UIColor.white
            head.materials = [headMat]
            let headNode = SCNNode(geometry: head)
            headNode.position = SCNVector3(0, 4.0, 0)
            container.addChildNode(headNode)

            return container
        }

        private func normalize(_ value: Double, extent: Double) -> Double {
            let raw: Double
            if value >= 0 && value <= 1 {
                raw = value
            } else if value < 0 {
                raw = (value + extent / 2) / max(1, extent)
            } else {
                raw = value / max(1, extent)
            }
            return min(1, max(0, raw))
        }

        private func uiColor(for name: String) -> UIColor {
            let palette: [UIColor] = [
                .systemIndigo, .systemTeal, .systemOrange, .systemPink,
                .systemPurple, .systemBlue, .systemGreen, .systemBrown,
            ]
            let hash = name.unicodeScalars.reduce(0) { $0 + Int($1.value) }
            return palette[abs(hash) % palette.count]
        }
    }
}

private extension UIColor {
    static let systemAmberCompat = UIColor(red: 0.96, green: 0.62, blue: 0.04, alpha: 1.0)
}
