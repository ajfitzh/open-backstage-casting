import OpenBackstageCore
import SceneKit
import SwiftUI
import UIKit

enum BlockingCameraPreset: String, CaseIterable, Identifiable {
    case house = "House"
    case stageLeft = "SL"
    case stageRight = "SR"
    case top = "Top"
    var id: String { rawValue }
}

/// SceneKit 3D Stage View with articulated mannequins, procedural ensemble
/// choreography (matching desktop CHOREO_MOVE_LIBRARY), set pieces, facing angles,
/// and locked camera presets (House / SL / SR / Top).
struct BlockingStage3DView: UIViewRepresentable {
    let beat: BlockingBeatDTO
    let setPieces: [BlockingSetPieceDTO]
    let stageWidthFt: Double
    let stageDepthFt: Double
    let cameraPreset: BlockingCameraPreset
    let highlightedCharacterName: String?
    let isPlaying: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> SCNView {
        let scnView = SCNView()
        scnView.backgroundColor = UIColor.secondarySystemBackground
        scnView.antialiasingMode = .multisampling2X
        scnView.autoenablesDefaultLighting = false
        scnView.rendersContinuously = true

        let scene = SCNScene()
        scnView.scene = scene
        scnView.delegate = context.coordinator

        // Warm key light + cool fill + ambient for readable articulated depth
        let ambient = SCNLight()
        ambient.type = .ambient
        ambient.intensity = 520
        let ambientNode = SCNNode()
        ambientNode.light = ambient
        scene.rootNode.addChildNode(ambientNode)

        let keyLight = SCNLight()
        keyLight.type = .directional
        keyLight.intensity = 900
        keyLight.color = UIColor(red: 1.0, green: 0.96, blue: 0.90, alpha: 1.0)
        let keyNode = SCNNode()
        keyNode.light = keyLight
        keyNode.eulerAngles = SCNVector3(-Float.pi / 3, Float.pi / 5, 0)
        scene.rootNode.addChildNode(keyNode)

        let rimLight = SCNLight()
        rimLight.type = .directional
        rimLight.intensity = 320
        rimLight.color = UIColor(red: 0.72, green: 0.84, blue: 1.0, alpha: 1.0)
        let rimNode = SCNNode()
        rimNode.light = rimLight
        rimNode.eulerAngles = SCNVector3(-Float.pi / 4, -Float.pi * 0.75, 0)
        scene.rootNode.addChildNode(rimNode)

        // Stage deck
        let w = CGFloat(max(8, stageWidthFt))
        let d = CGFloat(max(6, stageDepthFt))
        let deck = SCNBox(width: w, height: 0.4, length: d, chamferRadius: 0.15)
        let deckMat = SCNMaterial()
        deckMat.diffuse.contents = UIColor(red: 0.21, green: 0.20, blue: 0.19, alpha: 1.0)
        deckMat.roughness.contents = 0.85
        deck.materials = [deckMat]
        let deckNode = SCNNode(geometry: deck)
        deckNode.position = SCNVector3(0, -0.2, 0)
        scene.rootNode.addChildNode(deckNode)

        // Subtle downstage apron indicator bar
        let apron = SCNBox(width: w, height: 0.12, length: 0.45, chamferRadius: 0.05)
        let apronMat = SCNMaterial()
        apronMat.diffuse.contents = UIColor.stagedBlockingAmber
        apron.materials = [apronMat]
        let apronNode = SCNNode(geometry: apron)
        apronNode.position = SCNVector3(0, 0.04, Float(d / 2))
        scene.rootNode.addChildNode(apronNode)

        let pivot = SCNNode()
        scene.rootNode.addChildNode(pivot)
        let camera = SCNCamera()
        camera.fieldOfView = 44
        let cameraNode = SCNNode()
        cameraNode.camera = camera
        pivot.addChildNode(cameraNode)

        let setRoot = SCNNode()
        let actorsRoot = SCNNode()
        scene.rootNode.addChildNode(setRoot)
        scene.rootNode.addChildNode(actorsRoot)

        context.coordinator.pivotNode = pivot
        context.coordinator.cameraNode = cameraNode
        context.coordinator.setRoot = setRoot
        context.coordinator.actorsRoot = actorsRoot
        context.coordinator.applyPreset(cameraPreset, width: w, depth: d, animated: false)

        let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handlePan(_:)))
        scnView.addGestureRecognizer(pan)

        let doubleTap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleDoubleTap))
        doubleTap.numberOfTapsRequired = 2
        scnView.addGestureRecognizer(doubleTap)

        context.coordinator.syncSetPieces(setPieces, widthFt: stageWidthFt, depthFt: stageDepthFt)
        context.coordinator.syncActors(
            beat: beat,
            widthFt: stageWidthFt,
            depthFt: stageDepthFt,
            highlightedName: highlightedCharacterName,
            isPlaying: isPlaying
        )
        return scnView
    }

    func updateUIView(_ scnView: SCNView, context: Context) {
        let w = CGFloat(max(8, stageWidthFt))
        let d = CGFloat(max(6, stageDepthFt))
        if context.coordinator.lastPreset != cameraPreset {
            context.coordinator.applyPreset(cameraPreset, width: w, depth: d, animated: true)
        }
        context.coordinator.syncSetPieces(setPieces, widthFt: stageWidthFt, depthFt: stageDepthFt)
        context.coordinator.syncActors(
            beat: beat,
            widthFt: stageWidthFt,
            depthFt: stageDepthFt,
            highlightedName: highlightedCharacterName,
            isPlaying: isPlaying
        )
    }

    final class Coordinator: NSObject, SCNSceneRendererDelegate {
        var pivotNode: SCNNode?
        var cameraNode: SCNNode?
        var setRoot: SCNNode?
        var actorsRoot: SCNNode?
        var lastPreset: BlockingCameraPreset = .house

        private var actorRigs: [String: MannequinRig] = [:]
        private var lastSetSignature: String = ""
        private var currentYaw: Float = 0
        private var lastWidth: CGFloat = 36
        private var lastDepth: CGFloat = 24
        private var activeBpm: Double = 112
        private var animStartTime: TimeInterval = 0
        private var isBeatPlaying = false

        func applyPreset(_ preset: BlockingCameraPreset, width: CGFloat, depth: CGFloat, animated: Bool) {
            lastPreset = preset
            lastWidth = width
            lastDepth = depth
            guard let pivot = pivotNode, let cam = cameraNode else { return }

            let dist = Float(max(width, depth) * 1.12)
            let targetYaw: Float
            let targetPitch: Float
            let targetHeight: Float
            let targetZ: Float

            switch preset {
            case .house:
                targetYaw = 0
                targetPitch = -0.56
                targetHeight = dist * 0.58
                targetZ = dist * 0.85
            case .stageLeft:
                targetYaw = -0.82
                targetPitch = -0.50
                targetHeight = dist * 0.52
                targetZ = dist * 0.82
            case .stageRight:
                targetYaw = 0.82
                targetPitch = -0.50
                targetHeight = dist * 0.52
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
                SCNTransaction.animationDuration = 0.38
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

        func syncSetPieces(_ pieces: [BlockingSetPieceDTO], widthFt: Double, depthFt: Double) {
            guard let root = setRoot else { return }
            let signature = pieces.map {
                "\($0.id):\($0.shape):\($0.x):\($0.y):\($0.w):\($0.h):\($0.rotation):\($0.visibility ?? ""):\($0.widthFt ?? 0):\($0.depthFt ?? 0):\($0.heightFt ?? 0)"
            }.joined(separator: "|")
            guard signature != lastSetSignature else { return }
            lastSetSignature = signature

            for child in root.childNodes {
                child.removeFromParentNode()
            }

            for piece in pieces {
                let w = CGFloat(max(0.8, piece.widthFt ?? ((piece.w / 100.0) * widthFt)))
                let d = CGFloat(max(0.6, piece.depthFt ?? ((piece.h / 100.0) * depthFt)))
                let defaultHeight: CGFloat
                switch piece.shape {
                case "block": defaultHeight = 1.5
                case "circle": defaultHeight = 2.8
                case "stairs": defaultHeight = 5.0
                case "wedge": defaultHeight = 4.0
                default: defaultHeight = d < 1.8 ? 8.5 : 4.0
                }
                let height = CGFloat(max(0.5, piece.heightFt ?? Double(defaultHeight)))
                let baseColor = UIColor.fromStagedHex(piece.color) ?? UIColor(red: 0.45, green: 0.42, blue: 0.38, alpha: 0.92)
                let mat = SCNMaterial()
                mat.diffuse.contents = baseColor
                mat.roughness.contents = 0.78

                // Relax clamp to [-0.6, 1.6] so offstage wing wagons stage outside the deck cleanly.
                let nx = min(1.6, max(-0.6, piece.x / 100.0))
                let ny = min(1.6, max(-0.6, piece.y / 100.0))
                let worldX = Float((nx - 0.5) * widthFt)
                let worldZ = Float((ny - 0.5) * depthFt)

                let container = SCNNode()
                container.position = SCNVector3(worldX, 0, worldZ)
                container.eulerAngles = SCNVector3(0, -Float(piece.rotation * .pi / 180.0), 0)
                if piece.isOffstage {
                    container.opacity = 0.48
                }

                switch piece.shape {
                case "circle":
                    let geom = SCNCylinder(radius: w / 2, height: height)
                    geom.materials = [mat]
                    let mesh = SCNNode(geometry: geom)
                    mesh.position = SCNVector3(0, Float(height / 2), 0)
                    mesh.scale = SCNVector3(1, 1, Float(d / max(0.1, w)))
                    container.addChildNode(mesh)
                case "wedge":
                    let path = UIBezierPath()
                    path.move(to: CGPoint(x: -w / 2, y: -d / 2))
                    path.addLine(to: CGPoint(x: w / 2, y: -d / 2))
                    path.addQuadCurve(
                        to: CGPoint(x: -w / 2, y: d / 2),
                        controlPoint: CGPoint(x: w / 2, y: d / 2)
                    )
                    path.close()
                    let shape = SCNShape(path: path, extrusionDepth: height)
                    shape.materials = [mat]
                    let mesh = SCNNode(geometry: shape)
                    mesh.eulerAngles = SCNVector3(-Float.pi / 2, 0, 0)
                    mesh.position = SCNVector3(0, Float(height / 2), 0)
                    container.addChildNode(mesh)
                case "stairs":
                    let treadCount = 8
                    let stepDepth = d / CGFloat(treadCount)
                    let stepHeight = height / CGFloat(treadCount)
                    for i in 0..<treadCount {
                        let blockHeight = stepHeight * CGFloat(i + 1)
                        let box = SCNBox(width: w, height: blockHeight, length: stepDepth * 0.98, chamferRadius: 0.03)
                        box.materials = [mat]
                        let tread = SCNNode(geometry: box)
                        let zPos = -d / 2 + stepDepth * (CGFloat(i) + 0.5)
                        tread.position = SCNVector3(0, Float(blockHeight / 2), Float(zPos))
                        container.addChildNode(tread)
                    }
                default:
                    let geom = SCNBox(width: w, height: height, length: d, chamferRadius: 0.08)
                    geom.materials = [mat]
                    let mesh = SCNNode(geometry: geom)
                    mesh.position = SCNVector3(0, Float(height / 2), 0)
                    container.addChildNode(mesh)
                }

                root.addChildNode(container)
            }
        }

        func syncActors(
            beat: BlockingBeatDTO,
            widthFt: Double,
            depthFt: Double,
            highlightedName: String?,
            isPlaying: Bool
        ) {
            guard let root = actorsRoot else { return }
            activeBpm = max(60, min(180, beat.bpm ?? 112))
            isBeatPlaying = isPlaying

            let activeTarget = highlightedName?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
            var seen = Set<String>()

            for pos in beat.positions {
                let key = pos.actorName.lowercased()
                seen.insert(key)
                let isHighlighted = !activeTarget.isEmpty && key.contains(activeTarget)
                let isDimmed = !activeTarget.isEmpty && !isHighlighted

                let worldX = Float((normalizePercent(pos.x) - 0.5) * widthFt)
                let worldZ = Float((normalizePercent(pos.y) - 0.5) * depthFt)
                let baseYaw = -Float((pos.facingDeg ?? 0) * .pi / 180.0)

                let rig: MannequinRig
                if let existing = actorRigs[key] {
                    rig = existing
                } else {
                    rig = MannequinRig(color: uiColor(for: pos.actorName))
                    actorRigs[key] = rig
                    root.addChildNode(rig.root)
                }

                rig.moveId = pos.choreoMove ?? "idle"
                rig.direction = pos.choreoDirection == "left" ? -1 : 1
                rig.rippleOffset = Float(pos.choreoRippleOffset ?? 0)
                rig.baseYaw = baseYaw
                rig.baseX = worldX
                rig.baseZ = worldZ
                rig.setTint(isHighlighted ? UIColor.stagedBlockingAmber : uiColor(for: pos.actorName))

                SCNTransaction.begin()
                SCNTransaction.animationDuration = 0.5
                rig.root.position = SCNVector3(worldX, 0, worldZ)
                rig.root.opacity = isDimmed ? 0.30 : 1.0
                SCNTransaction.commit()
            }

            for (key, rig) in actorRigs where !seen.contains(key) {
                rig.root.removeFromParentNode()
                actorRigs.removeValue(forKey: key)
            }
        }

        // MARK: - Frame-accurate Choreo & Walk Animation Loop

        func renderer(_ renderer: SCNSceneRenderer, updateAtTime time: TimeInterval) {
            if animStartTime == 0 { animStartTime = time }
            let elapsed = time - animStartTime
            let beatsPerSec = activeBpm / 60.0
            let rawBeat = elapsed * beatsPerSec

            for rig in actorRigs.values {
                let phase = Float((rawBeat + Double(rig.rippleOffset)).truncatingRemainder(dividingBy: 4.0))
                let move = isBeatPlaying && rig.moveId == "idle" ? "idle" : rig.moveId
                rig.applyPose(move: move, beatPhase: phase, time: Float(elapsed))
            }
        }

        private func normalizePercent(_ value: Double) -> Double {
            min(1, max(0, value / 100.0))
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

// MARK: - Articulated 3D Mannequin Rig

private final class MannequinRig {
    let root = SCNNode()
    private let bodyOffset = SCNNode()
    private let hips = SCNNode()
    private let torso = SCNNode()
    private let head = SCNNode()
    private let leftArmPivot = SCNNode()
    private let rightArmPivot = SCNNode()
    private let leftLegPivot = SCNNode()
    private let rightLegPivot = SCNNode()
    private let bodyMaterial = SCNMaterial()
    private let limbMaterial = SCNMaterial()

    var moveId: String = "idle"
    var direction: Float = 1
    var rippleOffset: Float = 0
    var baseYaw: Float = 0
    var baseX: Float = 0
    var baseZ: Float = 0

    init(color: UIColor) {
        bodyMaterial.diffuse.contents = color
        bodyMaterial.roughness.contents = 0.55
        limbMaterial.diffuse.contents = color.withAlphaComponent(0.9)
        limbMaterial.roughness.contents = 0.6

        root.addChildNode(bodyOffset)
        bodyOffset.addChildNode(hips)
        hips.position = SCNVector3(0, 2.75, 0)

        // Pelvis
        let pelvisGeom = SCNBox(width: 1.05, height: 0.5, length: 0.58, chamferRadius: 0.14)
        pelvisGeom.materials = [bodyMaterial]
        hips.addChildNode(SCNNode(geometry: pelvisGeom))

        // Torso
        let torsoGeom = SCNBox(width: 1.25, height: 1.65, length: 0.68, chamferRadius: 0.2)
        torsoGeom.materials = [bodyMaterial]
        torso.geometry = torsoGeom
        torso.position = SCNVector3(0, 1.05, 0)
        hips.addChildNode(torso)

        // Head + subtle facing visor so front direction is unmistakable
        let headGeom = SCNSphere(radius: 0.48)
        let headMat = SCNMaterial()
        headMat.diffuse.contents = UIColor.white
        headMat.roughness.contents = 0.45
        headGeom.materials = [headMat]
        head.geometry = headGeom
        head.position = SCNVector3(0, 1.32, 0)
        torso.addChildNode(head)

        let visorGeom = SCNBox(width: 0.52, height: 0.14, length: 0.18, chamferRadius: 0.04)
        let visorMat = SCNMaterial()
        visorMat.diffuse.contents = UIColor.darkGray
        visorGeom.materials = [visorMat]
        let visor = SCNNode(geometry: visorGeom)
        visor.position = SCNVector3(0, 0.04, 0.42)
        head.addChildNode(visor)

        // Arms
        buildArm(pivot: leftArmPivot, xOffset: -0.84)
        buildArm(pivot: rightArmPivot, xOffset: 0.84)

        // Legs
        buildLeg(pivot: leftLegPivot, xOffset: -0.34)
        buildLeg(pivot: rightLegPivot, xOffset: 0.34)
    }

    private func buildArm(pivot: SCNNode, xOffset: Float) {
        pivot.position = SCNVector3(xOffset, 0.65, 0)
        let armGeom = SCNCapsule(capRadius: 0.18, height: 2.05)
        armGeom.materials = [limbMaterial]
        let armNode = SCNNode(geometry: armGeom)
        armNode.position = SCNVector3(0, -0.88, 0)
        pivot.addChildNode(armNode)
        torso.addChildNode(pivot)
    }

    private func buildLeg(pivot: SCNNode, xOffset: Float) {
        pivot.position = SCNVector3(xOffset, -0.15, 0)
        let legGeom = SCNCapsule(capRadius: 0.21, height: 2.55)
        legGeom.materials = [limbMaterial]
        let legNode = SCNNode(geometry: legGeom)
        legNode.position = SCNVector3(0, -1.25, 0)
        pivot.addChildNode(legNode)
        hips.addChildNode(pivot)
    }

    func setTint(_ color: UIColor) {
        bodyMaterial.diffuse.contents = color
        limbMaterial.diffuse.contents = color.withAlphaComponent(0.9)
    }

    /// Evaluates lightweight articulated poses matching desktop CHOREO_MOVE_LIBRARY.
    func applyPose(move: String, beatPhase: Float, time: Float) {
        let theta = beatPhase * (.pi / 2) // 4 counts = 2π
        let dir = direction
        var offsetX: Float = 0
        var offsetY: Float = 0
        var offsetZ: Float = 0
        var yaw = baseYaw
        var torsoTilt: Float = 0
        var lArmX: Float = 0, rArmX: Float = 0, lArmZ: Float = 0.12, rArmZ: Float = -0.12
        var lLegX: Float = 0, rLegX: Float = 0

        switch move {
        case "step_touch":
            offsetX = sin(theta) * 0.9 * dir
            offsetY = abs(sin(theta * 2)) * 0.18
            lArmX = sin(theta) * 0.45
            rArmX = -sin(theta) * 0.45
            lLegX = sin(theta) * 0.35
            rLegX = -sin(theta) * 0.35
        case "jazz_square":
            let step = Int(beatPhase) % 4
            let local = beatPhase - Float(step)
            switch step {
            case 0: offsetZ = local * 0.55; offsetX = local * 0.35 * dir
            case 1: offsetZ = 0.55; offsetX = (0.35 - local * 0.7) * dir
            case 2: offsetZ = 0.55 - local * 0.55; offsetX = -0.35 * dir
            default: offsetZ = 0; offsetX = (-0.35 + local * 0.35) * dir
            }
            offsetY = abs(sin(local * .pi)) * 0.14
            lArmZ = 0.85; rArmZ = -0.85
            lArmX = -0.45; rArmX = -0.45
            lLegX = sin(theta * 2) * 0.3
            rLegX = -sin(theta * 2) * 0.3
        case "jump":
            let hop = max(0, sin(theta * 2))
            offsetY = hop * 1.15
            lArmX = -2.4 * hop; rArmX = -2.4 * hop
            lArmZ = 0.35; rArmZ = -0.35
            lLegX = 0.35 * hop; rLegX = 0.35 * hop
        case "grapevine":
            offsetX = sin(theta) * 1.6 * dir
            offsetZ = sin(theta * 2) * 0.35
            offsetY = abs(sin(theta * 2)) * 0.15
            lLegX = sin(theta * 2) * 0.42
            rLegX = -sin(theta * 2) * 0.42
            lArmZ = 0.55; rArmZ = -0.55
        case "sway_clap":
            torsoTilt = sin(theta) * 0.14 * dir
            offsetX = sin(theta) * 0.45 * dir
            let clap = pow(max(0, -cos(theta * 2)), 4)
            lArmX = -1.1 - clap * 0.35; rArmX = -1.1 - clap * 0.35
            lArmZ = -0.35 * clap + 0.15; rArmZ = 0.35 * clap - 0.15
        case "pivot_turn":
            yaw = baseYaw + theta * dir
            offsetY = abs(sin(theta * 2)) * 0.12
            lArmX = sin(theta * 2) * 0.65
            rArmX = -sin(theta * 2) * 0.65
            lLegX = sin(theta * 2) * 0.35
            rLegX = -sin(theta * 2) * 0.35
        default: // idle subtle breathing
            let breathe = sin(time * 2.1 + rippleOffset)
            offsetY = breathe * 0.04
            torsoTilt = breathe * 0.02
            lArmZ = 0.12 + breathe * 0.02
            rArmZ = -0.12 - breathe * 0.02
        }

        bodyOffset.position = SCNVector3(offsetX, offsetY, offsetZ)
        bodyOffset.eulerAngles = SCNVector3(0, yaw, 0)
        torso.eulerAngles = SCNVector3(0, 0, torsoTilt)
        leftArmPivot.eulerAngles = SCNVector3(lArmX, 0, lArmZ)
        rightArmPivot.eulerAngles = SCNVector3(rArmX, 0, rArmZ)
        leftLegPivot.eulerAngles = SCNVector3(lLegX, 0, 0)
        rightLegPivot.eulerAngles = SCNVector3(rLegX, 0, 0)
    }
}

private extension UIColor {
    static let stagedBlockingAmber = UIColor(red: 0.96, green: 0.62, blue: 0.04, alpha: 1.0)

    static func fromStagedHex(_ raw: String?) -> UIColor? {
        guard var hex = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !hex.isEmpty else {
            return nil
        }
        if hex.hasPrefix("#") { hex.removeFirst() }
        guard hex.count == 6, let value = UInt32(hex, radix: 16) else { return nil }
        return UIColor(
            red: CGFloat((value >> 16) & 0xFF) / 255.0,
            green: CGFloat((value >> 8) & 0xFF) / 255.0,
            blue: CGFloat(value & 0xFF) / 255.0,
            alpha: 0.94
        )
    }
}
