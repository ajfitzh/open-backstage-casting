import OpenBackstageCore
import SwiftUI

/// Headshot capture/preview shell backed by short-lived presigned upload authorization (TASK-085).
struct HeadshotCaptureView: View {
    @ObservedObject var model: AppModel
    let personId: Int

    @State private var isAuthorizing = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        Form {
            Section("Headshot") {
                Text("Select or capture a headshot (JPEG, PNG, or WebP up to 10 MB).")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Button(isAuthorizing ? "Authorizing…" : "Request Upload Slot") {
                    Task { await requestUploadSlot() }
                }
                .disabled(isAuthorizing)
            }
            if let statusMessage, !statusMessage.isEmpty {
                Section {
                    Text(statusMessage)
                        .foregroundStyle(.green)
                }
            }
            if let errorMessage, !errorMessage.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Headshot")
    }

    @MainActor
    private func requestUploadSlot() async {
        isAuthorizing = true
        statusMessage = nil
        errorMessage = nil
        defer { isAuthorizing = false }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.presignMedia(
                    purpose: "headshot",
                    contentType: "image/jpeg",
                    sizeBytes: 1024,
                    personId: personId
                )
            }
            statusMessage = "Upload authorized (expires in \(response.expiresIn)s)."
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
