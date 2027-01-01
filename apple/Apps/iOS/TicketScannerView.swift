import AVFoundation
import OpenBackstageCore
import SwiftUI
import UIKit

/// Live QR + 1D barcode scanner (supports school IDs: Code 39, Code 128, EAN, UPC, PDF417, Aztec)
/// with manual entry fallback. When `eventId` is nil, runs in QA dry-run preview mode.
struct TicketScannerView: View {
    let apiClient: APIClient
    let eventId: Int?

    @State private var qrInput = ""
    @State private var lastScannedCode: String?
    @State private var lastScannedType: String?
    @State private var lastOutcome: String?
    @State private var errorMessage: String?
    @State private var isSubmitting = false
    @State private var cameraStatus: CameraPermissionStatus = .unknown

    private var isDryRun: Bool { eventId == nil }

    var body: some View {
        Form {
            if isDryRun {
                Section {
                    Label(
                        "Test mode — no rehearsal is scheduled today. Scans will preview here without checking anyone in.",
                        systemImage: "wrench.and.screwdriver"
                    )
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                }
            }

            Section("Camera Scanner") {
                cameraSectionContent
                    .frame(height: 240)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))

                Text("Supports QR codes and school ID barcodes (Code 128, Code 39, EAN, UPC, PDF417, Aztec).")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Section("Manual Entry") {
                TextField("Ticket QR or barcode value", text: $qrInput)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                Button {
                    Task { await submitScan(code: qrInput, symbology: "manual") }
                } label: {
                    if isSubmitting {
                        ProgressView()
                    } else {
                        Text(isDryRun ? "Test Code" : "Verify Ticket")
                    }
                }
                .disabled(isSubmitting || qrInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }

            if let lastScannedCode {
                Section("Last Scan") {
                    LabeledContent("Code", value: lastScannedCode)
                    if let lastScannedType {
                        LabeledContent("Format", value: lastScannedType)
                    }
                    if isDryRun {
                        Label("Scanned (dry run)", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                    }
                }
            }

            if let lastOutcome {
                Section("Result") {
                    Label(outcomeLabel(lastOutcome), systemImage: outcomeSymbol(lastOutcome))
                        .foregroundStyle(lastOutcome == "valid" ? .green : .orange)
                }
            }

            if let errorMessage {
                Section("Error") {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle(isDryRun ? "Test Scanner" : "Scan Badge")
        .task { await checkCameraPermission() }
    }

    @ViewBuilder
    private var cameraSectionContent: some View {
        switch cameraStatus {
        case .authorized:
            BadgeBarcodeCameraView { code, symbology in
                Task { await submitScan(code: code, symbology: symbology) }
            }
        case .unavailable:
            VStack(spacing: 8) {
                Image(systemName: "camera.fill")
                    .font(.title2)
                    .foregroundStyle(.secondary)
                Text("No camera available on this device.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Text("Use Manual Entry below to test.")
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.secondarySystemBackground))
        case .denied:
            VStack(spacing: 8) {
                Image(systemName: "camera.badge.ellipsis")
                    .font(.title2)
                    .foregroundStyle(.secondary)
                Text("Camera access is turned off.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Button("Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
                .font(.footnote.weight(.semibold))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.secondarySystemBackground))
        case .unknown:
            ProgressView("Starting camera…")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(.secondarySystemBackground))
        }
    }

    private func checkCameraPermission() async {
        guard AVCaptureDevice.default(for: .video) != nil else {
            cameraStatus = .unavailable
            return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            cameraStatus = .authorized
        case .notDetermined:
            let granted = await AVCaptureDevice.requestAccess(for: .video)
            cameraStatus = granted ? .authorized : .denied
        default:
            cameraStatus = .denied
        }
    }

    private func submitScan(code raw: String, symbology: String) async {
        let code = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !code.isEmpty else { return }

        lastScannedCode = code
        lastScannedType = symbology
        errorMessage = nil

        guard let eventId else {
            qrInput = ""
            return
        }

        isSubmitting = true
        defer { isSubmitting = false }
        do {
            let response = try await apiClient.scanTicket(eventId: eventId, qrCode: code)
            lastOutcome = response.outcome
            qrInput = ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func outcomeLabel(_ outcome: String) -> String {
        switch outcome {
        case "valid": return "Valid Ticket — Admit"
        case "already_used": return "Already Used"
        case "wrong_show": return "Wrong Show"
        default: return "Ticket Not Found"
        }
    }

    private func outcomeSymbol(_ outcome: String) -> String {
        outcome == "valid" ? "checkmark.circle.fill" : "exclamationmark.triangle.fill"
    }
}

private enum CameraPermissionStatus {
    case unknown
    case authorized
    case denied
    case unavailable
}

private struct BadgeBarcodeCameraView: UIViewControllerRepresentable {
    let onDetect: (String, String) -> Void

    func makeUIViewController(context: Context) -> BadgeBarcodeScannerController {
        let controller = BadgeBarcodeScannerController()
        controller.onDetect = onDetect
        return controller
    }

    func updateUIViewController(_ uiViewController: BadgeBarcodeScannerController, context: Context) {
        uiViewController.onDetect = onDetect
    }
}

private final class BadgeBarcodeScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onDetect: ((String, String) -> Void)?

    private let captureSession = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private let sessionQueue = DispatchQueue(label: "org.openbackstage.scanner.session")
    private var lastValue: String?
    private var lastDetectedAt = Date.distantPast

    static let supportedTypes: [AVMetadataObject.ObjectType] = [
        .qr,
        .code128,
        .code39,
        .code39Mod43,
        .ean13,
        .ean8,
        .upce,
        .pdf417,
        .aztec,
        .interleaved2of5,
        .itf14,
    ]

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        configureSession()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        sessionQueue.async { [weak self] in
            guard let self, !self.captureSession.isRunning else { return }
            self.captureSession.startRunning()
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        sessionQueue.async { [weak self] in
            guard let self, self.captureSession.isRunning else { return }
            self.captureSession.stopRunning()
        }
    }

    private func configureSession() {
        guard let videoDevice = AVCaptureDevice.default(for: .video),
              let videoInput = try? AVCaptureDeviceInput(device: videoDevice),
              captureSession.canAddInput(videoInput)
        else { return }

        captureSession.addInput(videoInput)

        let metadataOutput = AVCaptureMetadataOutput()
        guard captureSession.canAddOutput(metadataOutput) else { return }
        captureSession.addOutput(metadataOutput)
        metadataOutput.setMetadataObjectsDelegate(self, queue: .main)
        metadataOutput.metadataObjectTypes = Self.supportedTypes.filter {
            metadataOutput.availableMetadataObjectTypes.contains($0)
        }

        let preview = AVCaptureVideoPreviewLayer(session: captureSession)
        preview.videoGravity = .resizeAspectFill
        preview.frame = view.bounds
        view.layer.addSublayer(preview)
        previewLayer = preview
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard let object = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let value = object.stringValue?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty
        else { return }

        let now = Date()
        if lastValue == value, now.timeIntervalSince(lastDetectedAt) < 2.0 {
            return
        }
        lastValue = value
        lastDetectedAt = now

        let label = object.type.rawValue
            .replacingOccurrences(of: "org.iso.", with: "")
            .replacingOccurrences(of: "org.gs1.", with: "")
            .replacingOccurrences(of: "com.intermec.", with: "")
        onDetect?(value, label)
    }
}
