import OpenBackstageCore
import SwiftUI

/// Server-confirmed ticket scan shell for usher / box office shift staff (TASK-109).
struct TicketScannerView: View {
    let apiClient: APIClient
    let eventId: Int

    @State private var qrInput = ""
    @State private var lastOutcome: String?
    @State private var errorMessage: String?
    @State private var isSubmitting = false

    var body: some View {
        Form {
            Section("Scan Ticket") {
                TextField("Ticket QR code", text: $qrInput)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                Button {
                    Task { await submitScan() }
                } label: {
                    if isSubmitting {
                        ProgressView()
                    } else {
                        Text("Verify Ticket")
                    }
                }
                .disabled(isSubmitting || qrInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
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
        .navigationTitle("Ticket Scanner")
    }

    private func submitScan() async {
        let code = qrInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !code.isEmpty else { return }
        isSubmitting = true
        errorMessage = nil
        do {
            let response = try await apiClient.scanTicket(eventId: eventId, qrCode: code)
            lastOutcome = response.outcome
            qrInput = ""
        } catch {
            errorMessage = error.localizedDescription
        }
        isSubmitting = false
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
