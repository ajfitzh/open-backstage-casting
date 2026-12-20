import OpenBackstageCore
import SwiftUI

/// Lists pending and signed household agreements (TASK-075).
struct AgreementsListView: View {
    @ObservedObject var model: AppModel

    @State private var items: [AgreementSummaryDTO] = []
    @State private var isLoading = false
    @State private var selectedAgreement: AgreementSummaryDTO?
    @State private var errorMessage: String?

    var body: some View {
        List {
            if isLoading && items.isEmpty {
                Section {
                    ProgressView("Loading agreements")
                }
            } else if let errorMessage, !errorMessage.isEmpty, items.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if items.isEmpty {
                Section {
                    Text("No agreements found.")
                        .foregroundStyle(.secondary)
                }
            } else {
                ForEach(items) { item in
                    Button {
                        selectedAgreement = item
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.docType)
                                    .font(.body.weight(.medium))
                                    .foregroundStyle(.primary)
                                if let signedAt = item.signedAt {
                                    Text("Signed \(signedAt)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Text(item.status == "signed" ? "Signed" : "Pending")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(item.status == "signed" ? .green : .orange)
                        }
                    }
                }
            }
        }
        .navigationTitle("Agreements")
        .refreshable { await reload() }
        .task { await reload() }
        .sheet(item: $selectedAgreement) { agreement in
            AgreementSignSheet(model: model, agreement: agreement) {
                Task { await reload() }
            }
        }
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.agreements()
            }
            items = loaded.items
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

/// Review and typed-signature confirmation sheet for an agreement (TASK-075).
struct AgreementSignSheet: View {
    @ObservedObject var model: AppModel
    let agreement: AgreementSummaryDTO
    var onSigned: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @State private var typedName = ""
    @State private var initials = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Document") {
                    LabeledContent("Type", value: agreement.docType)
                    LabeledContent("Status", value: agreement.status.capitalized)
                    if let signedAt = agreement.signedAt {
                        LabeledContent("Signed At", value: signedAt)
                    }
                }

                if agreement.status != "signed" {
                    Section("Signature") {
                        TextField("Full legal name", text: $typedName)
                        TextField("Initials (optional)", text: $initials)
                        Button(isSubmitting ? "Signing…" : "Sign Agreement") {
                            Task { await sign() }
                        }
                        .disabled(isSubmitting || typedName.trimmingCharacters(in: .whitespacesAndNewlines).count < 2)
                    }
                }

                if let errorMessage, !errorMessage.isEmpty {
                    Section {
                        Text(errorMessage)
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Agreement")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }

    @MainActor
    private func sign() async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.signAgreement(
                    id: agreement.id,
                    typedName: typedName.trimmingCharacters(in: .whitespacesAndNewlines),
                    initials: initials.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        ? nil
                        : initials.trimmingCharacters(in: .whitespacesAndNewlines)
                )
            }
            onSigned()
            dismiss()
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
