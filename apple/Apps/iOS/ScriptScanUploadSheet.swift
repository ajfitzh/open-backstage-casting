import SwiftUI
import VisionKit

struct ScriptScanUploadSheet: View {
    let baseURL: URL
    let tenantSlug: String
    let bearerToken: String? // Optional if using session cookies

    @Environment(\.dismiss) private var dismiss
    @State private var showTitle = ""
    @State private var permissionsConfirmed = false
    @State private var showScanner = false
    @State private var isUploading = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Script Details") {
                    TextField("Show Title (e.g. Madagascar Kids)", text: $showTitle)
                    Toggle(
                        "I confirm I have permission / a license to scan and process this script.",
                        isOn: $permissionsConfirmed
                    )
                }

                Section {
                    Button {
                        errorMessage = nil
                        statusMessage = nil
                        guard VNDocumentCameraViewController.isSupported else {
                            errorMessage = "Document camera scanning requires a physical iPhone or iPad with a camera."
                            return
                        }
                        showScanner = true
                    } label: {
                        Label("Start Camera Scan", systemImage: "doc.viewfinder")
                            .frame(maxWidth: .infinity)
                    }
                    .disabled(showTitle.trimmingCharacters(in: .whitespaces).isEmpty || !permissionsConfirmed || isUploading)
                } footer: {
                    Text("Hold the camera over each page—iOS will auto-crop and let you keep flipping pages until you tap Save.")
                }

                if isUploading {
                    Section {
                        HStack(spacing: 12) {
                            ProgressView()
                            Text("Uploading PDF to M4 scan queue…")
                        }
                    }
                }

                if let statusMessage {
                    Section {
                        Label(statusMessage, systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                    }
                }

                if let errorMessage {
                    Section {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Scan Script (Beta)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .fullScreenCover(isPresented: $showScanner) {
                ScriptDocumentScannerView(
                    onComplete: { pdfData, pageCount in
                        showScanner = false
                        Task { await uploadPDF(pdfData, pageCount: pageCount) }
                    },
                    onCancel: {
                        showScanner = false
                    },
                    onError: { error in
                        showScanner = false
                        errorMessage = error.localizedDescription
                    }
                )
                .ignoresSafeArea()
            }
        }
    }

    @MainActor
    private func uploadPDF(_ pdfData: Data, pageCount: Int) async {
        isUploading = true
        defer { isUploading = false }

        do {
            let trimmedTitle = showTitle.trimmingCharacters(in: .whitespacesAndNewlines)
            let endpoint = baseURL
                .appendingPathComponent("api/scripts/scan-queue")
                .appending(queryItems: [URLQueryItem(name: "tenant", value: tenantSlug)])

            let boundary = "Boundary-\(UUID().uuidString)"
            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
            if let bearerToken, !bearerToken.isEmpty {
                request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
            }

            var body = Data()
            func appendField(_ name: String, value: String) {
                body.append("--\(boundary)\r\n".data(using: .utf8)!)
                body.append("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".data(using: .utf8)!)
                body.append("\(value)\r\n".data(using: .utf8)!)
            }

            appendField("tenant", value: tenantSlug)
            appendField("showTitle", value: trimmedTitle)
            appendField("permissionsConfirmed", value: "true")
            appendField("sourceType", value: "pdf")
            appendField("pageCount", value: "\(pageCount)")

            let slug = trimmedTitle
                .lowercased()
                .replacingOccurrences(of: " ", with: "-")
                .filter { $0.isLetter || $0.isNumber || $0 == "-" }
            let filename = "\(slug.isEmpty ? "script" : slug).pdf"
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"file\"; filename=\"\(filename)\"\r\n".data(using: .utf8)!)
            body.append("Content-Type: application/pdf\r\n\r\n".data(using: .utf8)!)
            body.append(pdfData)
            body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)

            request.httpBody = body

            let (_, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                let code = (response as? HTTPURLResponse)?.statusCode ?? -1
                errorMessage = "Upload failed (HTTP \(code))."
                return
            }

            statusMessage = "Queued \(pageCount) page(s) for \"\(trimmedTitle)\"."
            showTitle = ""
            permissionsConfirmed = false
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
