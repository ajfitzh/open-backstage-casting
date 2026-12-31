import OpenBackstageCore
import SwiftUI

struct ActorHistoryView: View {
    @ObservedObject var model: AppModel
    let personId: Int
    let actorName: String

    @State private var items: [ActorHistoryItemDTO] = []
    @State private var nextCursor: Int?
    @State private var errorMessage: String?
    @State private var isLoading = false

    var body: some View {
        List {
            if isLoading && items.isEmpty {
                ProgressView("Loading actor history")
            } else if let errorMessage, items.isEmpty {
                Text(errorMessage)
                    .foregroundStyle(Color.stagedLiveRed)
            } else if items.isEmpty {
                Text("No past roles are stored for this actor.")
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                ForEach(items) { item in
                    NavigationLink {
                        ShowHistoryDetailView(
                            model: model,
                            productionId: item.productionId,
                            preview: preview(for: item)
                        )
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.title)
                                .font(.body.weight(.semibold))
                                .foregroundStyle(.primary)
                                .fixedSize(horizontal: false, vertical: true)
                            Text(seasonLine(season: item.season, year: item.year))
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedSecondaryText)
                            Text(item.role)
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedAccent)
                        }
                        .padding(.vertical, 4)
                    }
                    .accessibilityLabel("\(item.title), \(seasonLine(season: item.season, year: item.year)), \(item.role)")
                }
                if nextCursor != nil {
                    ProgressView()
                        .task { await loadMore() }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .stagedScreenBackground()
        .navigationTitle(actorName)
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
    }

    private func preview(for item: ActorHistoryItemDTO) -> ShowHistoryItemDTO {
        ShowHistoryItemDTO(
            id: item.productionId,
            title: item.title,
            season: item.season,
            year: item.year,
            session: "",
            status: "Archived",
            posterUrl: nil,
            photoCount: 0,
            castCount: 0
        )
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.actorHistory(personId: personId)
            }
            items = loaded.items
            nextCursor = loaded.nextCursor
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func loadMore() async {
        guard let cursor = nextCursor else { return }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.actorHistory(personId: personId, cursor: cursor)
            }
            let existing = Set(items.map(\.assignmentId))
            items.append(contentsOf: loaded.items.filter { !existing.contains($0.assignmentId) })
            nextCursor = loaded.nextCursor
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

struct RoleHistoryView: View {
    @ObservedObject var model: AppModel
    let showTitle: String
    let roleName: String

    @State private var items: [RoleHistoryItemDTO] = []
    @State private var nextCursor: Int?
    @State private var errorMessage: String?
    @State private var isLoading = false

    var body: some View {
        List {
            if isLoading && items.isEmpty {
                ProgressView("Loading role history")
            } else if let errorMessage, items.isEmpty {
                Text(errorMessage)
                    .foregroundStyle(Color.stagedLiveRed)
            } else if items.isEmpty {
                Text("No actors are stored for this role.")
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                ForEach(items) { item in
                    VStack(alignment: .leading, spacing: 6) {
                        NavigationLink {
                            ActorHistoryView(model: model, personId: item.personId, actorName: item.actorName)
                        } label: {
                            Text(item.actorName)
                                .font(.body.weight(.semibold))
                                .foregroundStyle(Color.stagedAccent)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityLabel("\(item.actorName), view role history")

                        NavigationLink {
                            ShowHistoryDetailView(
                                model: model,
                                productionId: item.productionId,
                                preview: ShowHistoryItemDTO(
                                    id: item.productionId,
                                    title: item.title,
                                    season: item.season,
                                    year: item.year,
                                    session: "",
                                    status: "Archived",
                                    posterUrl: nil,
                                    photoCount: 0,
                                    castCount: 0
                                )
                            )
                        } label: {
                            Text("\(item.title) · \(seasonLine(season: item.season, year: item.year))")
                                .font(.subheadline)
                                .foregroundStyle(.primary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityLabel("\(item.title), \(seasonLine(season: item.season, year: item.year))")
                    }
                    .padding(.vertical, 4)
                }
                if nextCursor != nil {
                    ProgressView()
                        .task { await loadMore() }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .stagedScreenBackground()
        .navigationTitle(roleName)
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.roleHistory(title: showTitle, role: roleName)
            }
            items = loaded.items
            nextCursor = loaded.nextCursor
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func loadMore() async {
        guard let cursor = nextCursor else { return }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.roleHistory(title: showTitle, role: roleName, cursor: cursor)
            }
            let existing = Set(items.map(\.assignmentId))
            items.append(contentsOf: loaded.items.filter { !existing.contains($0.assignmentId) })
            nextCursor = loaded.nextCursor
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

private func seasonLine(season: String, year: Int?) -> String {
    if let year {
        return season.isEmpty ? String(year) : "\(season) · \(year)"
    }
    return season
}
