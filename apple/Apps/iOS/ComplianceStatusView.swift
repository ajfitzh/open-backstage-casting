import OpenBackstageCore
import SwiftUI

/// Displays compliance clearance summary states without exposing documents (TASK-077).
struct ComplianceStatusView: View {
    @ObservedObject var model: AppModel

    @State private var items: [ComplianceStatusItemDTO] = []
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        List {
            if isLoading && items.isEmpty {
                Section {
                    ProgressView("Loading compliance status")
                }
            } else if let errorMessage, !errorMessage.isEmpty, items.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if items.isEmpty {
                Section {
                    Text("No compliance records found.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("Clearance Status") {
                    ForEach(items) { item in
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Clearance")
                                    .font(.body.weight(.medium))
                                if let expiresAt = item.expiresAt {
                                    Text("Expires \(expiresAt)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                } else {
                                    Text("Expiration not on file")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            statusBadge(item.status)
                        }
                    }
                }
            }
        }
        .navigationTitle("Compliance")
        .refreshable { await reload() }
        .task { await reload() }
    }

    private func statusBadge(_ status: String) -> some View {
        let color: Color
        switch status {
        case "valid": color = .green
        case "expiring": color = .orange
        case "expired": color = .red
        default: color = .secondary
        }
        return Text(status.capitalized)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.complianceStatus()
            }
            items = loaded.items
            errorMessage = nil
        } catch {
            items = []
            errorMessage = model.message(for: error)
        }
    }
}
