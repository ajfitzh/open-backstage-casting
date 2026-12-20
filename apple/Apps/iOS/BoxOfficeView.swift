import OpenBackstageCore
import SwiftUI

/// Lists box office shows for the current tenant (TASK-105).
struct BoxOfficeView: View {
    @ObservedObject var model: AppModel

    @State private var shows: [BoxOfficeShowDTO] = []
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        List {
            if isLoading && shows.isEmpty {
                Section {
                    ProgressView("Loading shows")
                }
            } else if let errorMessage, !errorMessage.isEmpty, shows.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if shows.isEmpty {
                Section {
                    Text("No shows available right now.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("Shows") {
                    ForEach(shows) { show in
                        Text(show.title)
                            .font(.body.weight(.medium))
                    }
                }
            }
        }
        .navigationTitle("Box Office")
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
                try await client.ticketShows()
            }
            shows = loaded.shows
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
