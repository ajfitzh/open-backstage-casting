import OpenBackstageCore
import SwiftUI

struct ComposeMailboxSheet: View {
    @ObservedObject var model: AppModel
    var onSent: (() -> Void)?

    @Environment(\.dismiss) private var dismiss

    @State private var recipients: [MailboxRecipient] = []
    @State private var canCompose = true
    @State private var composeBlockedReason: String?
    @State private var selectedRecipientId: Int?
    @State private var subject = ""
    @State private var body = ""

    @State private var isLoading = true
    @State private var isSending = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                if isLoading {
                    HStack {
                        Spacer()
                        ProgressView("Loading recipients...")
                        Spacer()
                    }
                } else if !canCompose {
                    Section {
                        Text(composeBlockedReason ?? "You do not have permission to compose new messages.")
                            .foregroundStyle(.red)
                    }
                } else {
                    Section("Recipient") {
                        if recipients.isEmpty {
                            Text("No recipients available.")
                                .foregroundStyle(.secondary)
                        } else {
                            Picker("To", selection: Binding(
                                get: { selectedRecipientId ?? recipients.first?.id ?? 0 },
                                set: { selectedRecipientId = $0 }
                            )) {
                                ForEach(recipients) { recipient in
                                    Text("\(recipient.name) (\(recipient.role))")
                                        .tag(recipient.id)
                                }
                            }
                        }
                    }

                    Section("Subject") {
                        TextField("Subject", text: $subject)
                    }

                    Section("Message") {
                        TextEditor(text: $body)
                            .frame(minHeight: 140)
                    }

                    if let errorMessage, !errorMessage.isEmpty {
                        Section {
                            Text(errorMessage)
                                .foregroundStyle(.red)
                        }
                    }
                }
            }
            .navigationTitle("New Message")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send") {
                        Task { await send() }
                    }
                    .disabled(
                        !canCompose ||
                        isSending ||
                        isLoading ||
                        selectedRecipientId == nil ||
                        subject.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                        body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    )
                }
            }
            .task {
                await loadRecipients()
            }
        }
    }

    @MainActor
    private func loadRecipients() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.mailboxRecipients()
            }
            guard !Task.isCancelled else { return }
            canCompose = response.canCompose
            composeBlockedReason = response.composeBlockedReason
            recipients = response.recipients
            if selectedRecipientId == nil {
                selectedRecipientId = response.recipients.first?.id
            }
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func send() async {
        guard canCompose, let recipientId = selectedRecipientId else { return }
        let cleanSubject = subject.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanBody = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanSubject.isEmpty, !cleanBody.isEmpty else { return }

        isSending = true
        defer { isSending = false }
        do {
            let client = model.client
            let request = CreateThreadRequest(
                recipientUserId: recipientId,
                subject: cleanSubject,
                body: cleanBody
            )
            _ = try await model.authorized {
                try await client.createThread(request: request)
            }
            onSent?()
            dismiss()
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
