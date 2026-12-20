import OpenBackstageCore
import SwiftUI

/// Current-user ticket wallet displaying eligible orders (TASK-107).
struct TicketWalletView: View {
    @ObservedObject var model: AppModel

    @State private var orders: [TicketOrderSummaryDTO] = []
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        List {
            if isLoading && orders.isEmpty {
                Section {
                    ProgressView("Loading tickets")
                }
            } else if let errorMessage, !errorMessage.isEmpty, orders.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if orders.isEmpty {
                Section {
                    Text("You have no ticket orders yet.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("My Orders") {
                    ForEach(orders) { order in
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Order #\(order.id)")
                                    .font(.body.weight(.medium))
                                Text(order.createdAt)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text(order.status.capitalized)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(order.status.lowercased() == "revoked" ? .red : .green)
                        }
                    }
                }
            }
        }
        .navigationTitle("Ticket Wallet")
        .refreshable { await reload() }
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.myTicketOrders()
            }
            orders = loaded.orders
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
