import OpenBackstageCore
import SwiftUI

struct ComposeMailboxSheet: View {
    @ObservedObject var model: AppModel
    var onSent: (() -> Void)?

    @Environment(\.dismiss) private var dismiss

    @State private var recipients: [MailboxComposeRecipient] = []
    @State private var canCompose = true
    @State private var composeBlockedReason: String?
    @State private var selectedRecipientId: Int?
    @State private var subject = ""
    @State private var messageBody = ""
    @State private var didLoadRecipients = false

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
                } else if !didLoadRecipients {
                    Section {
                        Text(errorMessage ?? "Could not load recipients.")
                            .font(.body)
                            .foregroundStyle(Color.stagedLiveRed)
                    }
                } else if !canCompose {
                    Section {
                        Text(composeBlockedReason ?? "You do not have permission to compose new messages.")
                            .font(.body)
                            .foregroundStyle(.primary)
                    }
                } else {
                    Section {
                        if recipients.isEmpty {
                            Text("No recipients available.")
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                        } else {
                            let selectedLabel = recipients
                                .first(where: { $0.id == selectedRecipientId })
                                .map { recipientLabel($0) } ?? "Choose"
                            NavigationLink {
                                List {
                                    ForEach(recipients, id: \.id) { recipient in
                                        Button {
                                            selectedRecipientId = recipient.id
                                        } label: {
                                            HStack {
                                                Text(recipientLabel(recipient))
                                                    .font(.body)
                                                    .foregroundStyle(.primary)
                                                Spacer()
                                                if selectedRecipientId == recipient.id {
                                                    Image(systemName: "checkmark")
                                                        .foregroundStyle(Color.stagedAccent)
                                                        .accessibilityHidden(true)
                                                }
                                            }
                                            .frame(minHeight: 44)
                                        }
                                        .accessibilityAddTraits(selectedRecipientId == recipient.id ? .isSelected : [])
                                    }
                                }
                                .navigationTitle("Recipient")
                            } label: {
                                HStack {
                                    Text("To")
                                        .font(.body)
                                    Spacer()
                                    Text(selectedLabel)
                                        .font(.body)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                }
                            }
                        }
                    } header: {
                        Text("Recipient")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }

                    Section {
                        TextField(
                            "Subject",
                            text: $subject,
                            prompt: Text("Subject").foregroundColor(Color.stagedSecondaryText)
                        )
                        .font(.body)
                    } header: {
                        Text("Subject")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }

                    Section {
                        TextEditor(text: $messageBody)
                            .font(.body)
                            .frame(minHeight: 140)
                            .accessibilityLabel("Message body")
                    } header: {
                        Text("Message")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }

                    if let errorMessage, !errorMessage.isEmpty {
                        Section {
                            Text(errorMessage)
                                .font(.body)
                                .foregroundStyle(Color.stagedLiveRed)
                        }
                    }
                }
            }
            .navigationTitle("New Message")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Color.stagedCard, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .font(.body.weight(.semibold))
                    .buttonStyle(.borderedProminent)
                    .tint(Color(stagedHex: "1D4ED8"))
                    .disabled(isSending)
                }
                if canCompose && didLoadRecipients {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Send") {
                            Task { await send() }
                        }
                        .font(.body.weight(.semibold))
                        .buttonStyle(.borderedProminent)
                        .tint(Color(stagedHex: "1D4ED8"))
                        .disabled(!canCompose || isSending || isLoading)
                    }
                }
            }
            .task {
                await loadRecipients()
            }
        }
    }

    private func recipientLabel(_ recipient: MailboxComposeRecipient) -> String {
        let name = recipient.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let title = recipient.title.trimmingCharacters(in: .whitespacesAndNewlines)
        if !name.isEmpty && !title.isEmpty {
            return "\(name) · \(title)"
        }
        if !name.isEmpty {
            return name
        }
        if !title.isEmpty {
            return title
        }
        return recipient.persona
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
            if !response.recipients.contains(where: { $0.id == selectedRecipientId }) {
                selectedRecipientId = response.recipients.first?.id
            }
            didLoadRecipients = true
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            didLoadRecipients = false
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func send() async {
        guard canCompose, let recipientId = selectedRecipientId else { return }
        let cleanSubject = subject.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanBody = messageBody.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanSubject.isEmpty, !cleanBody.isEmpty else { return }

        isSending = true
        defer { isSending = false }
        do {
            let client = model.client
            let recipientPersonIds = [recipientId]
            _ = try await model.authorized {
                try await client.createThread(
                    kind: "direct",
                    subject: cleanSubject,
                    body: cleanBody,
                    recipientPersonIds: recipientPersonIds
                )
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
