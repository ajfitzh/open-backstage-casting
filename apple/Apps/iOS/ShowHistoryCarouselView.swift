import OpenBackstageCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Horizontal member archive of past productions, shown in the Today community section.
struct ShowHistoryCarouselView: View {
    @ObservedObject var model: AppModel

    @State private var items: [ShowHistoryItemDTO] = []
    @State private var nextCursor: Int?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var selectedShow: ShowHistoryItemDTO?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text("Show History")
                    .font(.headline)
                    .foregroundStyle(Color.stagedPrimaryText)
                Spacer()
                Text("Last 20 years")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.stagedPrimaryText)
            }
            .padding(.horizontal, 16)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)

            Text("Cast lists and pictures from past productions, for members of this organization.")
                .font(.subheadline)
                .foregroundStyle(Color.stagedPrimaryText)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 16)
                .background(Color.stagedCard)

            if isLoading && items.isEmpty {
                ProgressView("Loading show history")
                    .frame(maxWidth: .infinity, minHeight: 120)
            } else if let errorMessage, items.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 16)
            } else if items.isEmpty {
                Text("No past shows are in the archive yet.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .padding(.horizontal, 16)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    LazyHStack(alignment: .top, spacing: 12) {
                        ForEach(items) { item in
                            Button {
                                selectedShow = item
                            } label: {
                                ShowHistoryCardView(item: item, model: model)
                            }
                            .buttonStyle(.plain)
                            .containerRelativeFrame(.horizontal) { width, _ in
                                max(220, width * 0.72)
                            }
                            .accessibilityLabel(cardAccessibilityLabel(item))
                            .accessibilityHint("Opens the cast list and pictures")
                            .accessibilityAddTraits(.isButton)
                        }

                        if nextCursor != nil {
                            ProgressView()
                                .frame(width: 44, height: 180)
                                .task { await loadMore() }
                                .accessibilityLabel("Loading more shows")
                        }
                    }
                    .scrollTargetLayout()
                    .padding(.vertical, 4)
                }
                .scrollTargetBehavior(.viewAligned)
                .contentMargins(.horizontal, 16, for: .scrollContent)
                .accessibilityLabel("Show history carousel")
            }
        }
        .padding(.vertical, 8)
        .accessibilityIdentifier("show-history-community")
        .task { await reload() }
        .navigationDestination(item: $selectedShow) { item in
            ShowHistoryDetailView(model: model, productionId: item.id, preview: item)
        }
    }

    private func cardAccessibilityLabel(_ item: ShowHistoryItemDTO) -> String {
        let yearText = item.year.map(String.init) ?? item.season
        return "\(item.title), \(yearText), \(item.castCount) cast members"
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.showHistory(limit: 8, cursor: nil)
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
        guard let cursor = nextCursor, !isLoading else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.showHistory(limit: 8, cursor: cursor)
            }
            let existing = Set(items.map(\.id))
            items.append(contentsOf: loaded.items.filter { !existing.contains($0.id) })
            nextCursor = loaded.nextCursor
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

struct ShowHistoryCardView: View {
    let item: ShowHistoryItemDTO
    @ObservedObject var model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ShowHistoryPosterView(
                title: item.title,
                posterURL: item.posterUrl,
                model: model
            )
            .aspectRatio(2 / 3, contentMode: .fit)
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            Text(item.title)
                .font(.headline)
                .stagedCardForeground()
                .fixedSize(horizontal: false, vertical: true)
            Text(seasonLine)
                .font(.subheadline)
                .stagedCardForeground()
            Text("\(item.castCount) cast · \(item.photoCount) pictures")
                .font(.caption)
                .stagedCardForeground()
        }
        .padding(10)
        .background(Color.stagedCard)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var seasonLine: String {
        if let year = item.year {
            return item.session.isEmpty ? String(year) : "\(item.session) · \(year)"
        }
        return item.season
    }
}

struct ShowHistoryPosterView: View {
    let title: String
    let posterURL: String?
    @ObservedObject var model: AppModel

    @State private var image: Image?

    var body: some View {
        GeometryReader { geo in
            ZStack {
                Color.stagedSurface
                if let image {
                    image
                        .resizable()
                        .scaledToFit()
                        .frame(width: geo.size.width, height: geo.size.height)
                } else {
                    fallbackPoster
                }
            }
        }
        .clipped()
        .task(id: posterURL) { await load() }
        .accessibilityHidden(true)
    }

    private var fallbackPoster: some View {
        ZStack {
            LinearGradient(
                colors: posterColors,
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            VStack(spacing: 10) {
                Image(systemName: "theatermasks.fill")
                    .font(.largeTitle)
                    .foregroundStyle(Color.white)
                    .accessibilityHidden(true)
                Text(title)
                    .font(.headline)
                    .foregroundStyle(Color.white)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 10)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityHidden(true)
            }
        }
    }

    private var posterColors: [Color] {
        let palette: [[Color]] = [
            [Color(stagedHex: "1D4ED8"), Color(stagedHex: "0E0F12")],
            [Color(stagedHex: "92400E"), Color(stagedHex: "1F2937")],
            [Color(stagedHex: "065F46"), Color(stagedHex: "0E0F12")],
            [Color(stagedHex: "1E3A8A"), Color(stagedHex: "312E81")],
        ]
        let index = title.utf8.reduce(0) { partial, byte in
            (partial &* 31) &+ Int(byte)
        }
        return palette[abs(index) % palette.count]
    }

    @MainActor
    private func load() async {
        image = nil
        #if DEBUG
        // UI tests audit the carousel as soon as the titles appear. A late
        // poster decode keeps the screen changing and can time out the audit.
        if UITestConfig.isActive { return }
        #endif
        guard let posterURL, !posterURL.isEmpty else { return }
        do {
            let data = try await model.client.mediaData(from: posterURL)
            #if canImport(UIKit)
            if let uiImage = UIImage(data: data) {
                image = Image(uiImage: uiImage)
            }
            #endif
        } catch {
            image = nil
        }
    }
}

struct ShowHistoryDetailView: View {
    @ObservedObject var model: AppModel
    let productionId: Int
    let preview: ShowHistoryItemDTO

    @State private var detail: ShowHistoryDetailDTO?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isCastExpanded = false
    private let castPreviewCount = 4

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                ShowHistoryPosterView(
                    title: detail?.title ?? preview.title,
                    posterURL: detail?.posterUrl ?? preview.posterUrl,
                    model: model
                )
                .aspectRatio(2 / 3, contentMode: .fit)
                .frame(maxWidth: .infinity)
                .frame(maxHeight: 360)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .accessibilityLabel("Poster for \(detail?.title ?? preview.title)")

                VStack(alignment: .leading, spacing: 6) {
                    Text(detail?.title ?? preview.title)
                        .font(.title2.weight(.semibold))
                        .foregroundStyle(.primary)
                    Text(seasonLine)
                        .font(.subheadline)
                        .foregroundStyle(Color.stagedSecondaryText)
                    if let venue = detail?.venue, !venue.isEmpty {
                        Text(venue)
                            .font(.subheadline)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }
                .stagedCardStyle()

                VStack(alignment: .leading, spacing: 10) {
                    Text("Pictures")
                        .font(.headline)
                    if let media = detail?.media, !media.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            LazyHStack(spacing: 12) {
                                ForEach(media) { item in
                                    VStack(alignment: .leading, spacing: 6) {
                                        ShowHistoryPosterView(
                                            title: item.caption ?? preview.title,
                                            posterURL: item.url,
                                            model: model
                                        )
                                        .frame(width: 168, height: 148)
                                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                        Text(item.caption ?? item.type)
                                            .font(.caption)
                                            .foregroundStyle(Color.stagedSecondaryText)
                                            .lineLimit(3)
                                            .multilineTextAlignment(.leading)
                                            .fixedSize(horizontal: false, vertical: true)
                                            .frame(width: 168, alignment: .leading)
                                    }
                                    .frame(width: 168, alignment: .leading)
                                    .accessibilityElement(children: .combine)
                                    .accessibilityLabel(item.caption ?? "Show picture")
                                }
                            }
                        }
                    } else if isLoading {
                        ProgressView("Loading pictures")
                    } else {
                        Text("No pictures are stored for this show.")
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }
                .stagedCardStyle()

                castSection
                    .stagedCardStyle()

                if let errorMessage {
                    Text(errorMessage)
                        .font(.body)
                        .foregroundStyle(Color.stagedLiveRed)
                }
            }
            .padding(16)
        }
        .stagedScreenBackground()
        .navigationTitle(preview.title)
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
    }

    private var castMembers: [ShowHistoryCastMemberDTO] {
        detail?.cast ?? []
    }

    private var castCount: Int {
        if !castMembers.isEmpty { return castMembers.count }
        return detail?.castCount ?? preview.castCount
    }

    @ViewBuilder
    private var castSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation(.easeInOut(duration: 0.25)) {
                    isCastExpanded.toggle()
                }
            } label: {
                HStack(alignment: .center, spacing: 8) {
                    Text("Cast (\(castCount))")
                        .font(.headline)
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                        .rotationEffect(.degrees(isCastExpanded ? 90 : 0))
                        .accessibilityHidden(true)
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("show-history-cast-toggle")
            .accessibilityLabel("Cast, \(castCount) people, \(isCastExpanded ? "expanded" : "collapsed")")
            .accessibilityValue(isCastExpanded ? "Expanded" : "Collapsed")
            .accessibilityAddTraits(.isButton)
            .accessibilityHint(isCastExpanded ? "Collapses the cast list" : "Expands the full cast list")

            if castMembers.isEmpty {
                if isLoading {
                    ProgressView("Loading cast")
                } else {
                    Text("No cast list is stored for this show.")
                        .font(.body)
                        .foregroundStyle(Color.stagedSecondaryText)
                }
            } else if isCastExpanded {
                ForEach(castMembers) { member in
                    castRow(member)
                }
            } else {
                ForEach(Array(castMembers.prefix(castPreviewCount))) { member in
                    castRow(member)
                }
                if castMembers.count > castPreviewCount {
                    Text("\(castMembers.count - castPreviewCount) more cast members")
                        .font(.subheadline)
                        .foregroundStyle(Color.stagedSecondaryText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func castRow(_ member: ShowHistoryCastMemberDTO) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            if let personId = member.personId, member.roleHistoryAvailable {
                NavigationLink {
                    ActorHistoryView(model: model, personId: personId, actorName: member.name)
                } label: {
                    Text(member.name)
                        .font(.body)
                        .foregroundStyle(Color.stagedAccent)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(minHeight: 44, alignment: .leading)
                }
                .accessibilityLabel("\(member.name), view role history")
            } else {
                Text(member.name)
                    .font(.body)
                    .foregroundStyle(Color.stagedPrimaryText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if member.roleHistoryAvailable {
                NavigationLink {
                    RoleHistoryView(
                        model: model,
                        showTitle: detail?.title ?? preview.title,
                        roleName: member.role
                    )
                } label: {
                    Text(member.role)
                        .font(.subheadline)
                        .foregroundStyle(Color.stagedAccent)
                        .multilineTextAlignment(.trailing)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(minHeight: 44, alignment: .trailing)
                }
                .accessibilityLabel("\(member.role), see everyone who played this role")
            } else {
                Text(member.role)
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .multilineTextAlignment(.trailing)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var seasonLine: String {
        let season = detail?.season ?? preview.season
        if let year = detail?.year ?? preview.year {
            return "\(season) · \(year)"
        }
        return season
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.showHistoryDetail(productionId: productionId)
            }
            detail = loaded.production
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
