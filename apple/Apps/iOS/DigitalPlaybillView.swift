import OpenBackstageCore
import SwiftUI

/// Read-only digital playbill and approved cast bios view (TASK-111).
struct DigitalPlaybillView: View {
    let apiClient: APIClient
    let productionId: Int

    @State private var playbill: PlaybillDTO?
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        List {
            if let playbill {
                Section {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(playbill.title)
                            .font(.title2.bold())
                        Text(playbill.orgName)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        if let synopsis = playbill.synopsis, !synopsis.isEmpty {
                            Text(synopsis)
                                .font(.body)
                                .padding(.top, 4)
                        }
                    }
                    .padding(.vertical, 4)
                }

                Section("Cast & Crew Bios") {
                    if playbill.castBios.isEmpty {
                        Text("No approved bios published yet.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(playbill.castBios) { member in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(member.name)
                                    .font(.headline)
                                Text(member.bio)
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(.vertical, 2)
                        }
                    }
                }
            } else if isLoading {
                ProgressView("Loading playbill…")
            } else if let errorMessage {
                Text(errorMessage)
                    .foregroundStyle(.red)
            }
        }
        .navigationTitle("Playbill")
        .task {
            await loadPlaybill()
        }
    }

    private func loadPlaybill() async {
        isLoading = true
        errorMessage = nil
        do {
            let response = try await apiClient.playbill(productionId: productionId)
            playbill = response.playbill
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
