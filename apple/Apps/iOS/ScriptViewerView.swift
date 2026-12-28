import OpenBackstageCore
import SwiftUI

struct ScriptViewerView: View {
    @ObservedObject var model: AppModel

    @State private var productions: [ScriptProduction] = []
    @State private var selectedProductionId: Int?
    @State private var document: ScriptDocument?
    @State private var scheduleMessage: String?
    @State private var scriptMessage: String?
    @State private var isLoadingSchedule = false
    @State private var isLoadingScript = false
    @State private var isOffline = false
    @State private var selectedCharacterId = ""
    @State private var hidePercent = 25
    @State private var peekedIds: Set<String> = []
    @State private var isShowingPractice = false
    @State private var isShowingProductionPicker = false
    @State private var isShowingBlocking = false
    @State private var scrollAnchor: String?

    private let hidePercents = [25, 50, 75, 100]

    var body: some View {
        ScrollViewReader { proxy in
            List {
                if isOffline {
                    Section {
                        Text("Offline — showing cached data.")
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                }

                Section {
                    if isLoadingSchedule && productions.isEmpty {
                        ProgressView("Loading productions")
                    } else if productions.isEmpty {
                        if let scheduleMessage, !scheduleMessage.isEmpty {
                            Text(scheduleMessage)
                                .font(.body)
                                .foregroundStyle(Color.stagedLiveRed)
                        } else {
                            Text("No productions are on the schedule yet.")
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                        }
                    } else {
                        Button {
                            isShowingProductionPicker = true
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(selectedProductionTitle)
                                        .font(.body)
                                    Text("Tap to switch productions")
                                        .font(.caption)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                }
                                Spacer()
                                Image(systemName: "chevron.up.chevron.down")
                                    .foregroundStyle(Color.stagedAmber)
                                    .accessibilityHidden(true)
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                    }
                } header: {
                    Text("Production")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                }
                .listRowBackground(Color.stagedCard)
                .listRowSeparator(.hidden)

                if isLoadingScript && document == nil {
                    Section {
                        ProgressView("Loading script")
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                } else if let scriptMessage, !scriptMessage.isEmpty, document == nil {
                    Section {
                        Text(scriptMessage)
                            .font(.body)
                            .foregroundStyle(Color.stagedLiveRed)
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                }

                if let document {
                    Section {
                        Text("License: \(document.licenseStatus)")
                            .font(.body)
                        Text("Production \(document.productionId)")
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                        if let scriptMessage, !scriptMessage.isEmpty {
                            Text(scriptMessage)
                                .font(.body)
                                .foregroundStyle(Color.stagedLiveRed)
                        }
                    } header: {
                        Text(document.showTitle)
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                    Section {
                        let characterLabel = document.characters
                            .first(where: { $0.id == selectedCharacterId })?.scriptName ?? "None (show all)"
                        NavigationLink {
                            List {
                                Button {
                                    selectedCharacterId = ""
                                } label: {
                                    HStack {
                                        Text("None (show all)")
                                            .font(.body)
                                            .foregroundStyle(.primary)
                                        Spacer()
                                        if selectedCharacterId.isEmpty {
                                            Image(systemName: "checkmark")
                                                .foregroundStyle(Color.stagedAccent)
                                                .accessibilityHidden(true)
                                        }
                                    }
                                    .frame(minHeight: 44)
                                }
                                .accessibilityAddTraits(selectedCharacterId.isEmpty ? .isSelected : [])
                                ForEach(document.characters, id: \.id) { character in
                                    Button {
                                        selectedCharacterId = character.id
                                    } label: {
                                        HStack {
                                            Text(character.scriptName)
                                                .font(.body)
                                                .foregroundStyle(.primary)
                                            Spacer()
                                            if selectedCharacterId == character.id {
                                                Image(systemName: "checkmark")
                                                    .foregroundStyle(Color.stagedAccent)
                                                    .accessibilityHidden(true)
                                            }
                                        }
                                        .frame(minHeight: 44)
                                    }
                                    .accessibilityAddTraits(selectedCharacterId == character.id ? .isSelected : [])
                                }
                            }
                            .navigationTitle("Character")
                            .toolbar(.hidden, for: .tabBar)
                        } label: {
                            HStack {
                                Text("Character")
                                    .font(.body)
                                Spacer()
                                Text(characterLabel)
                                    .font(.body)
                                    .foregroundStyle(Color.stagedSecondaryText)
                            }
                        }
                        NavigationLink {
                            List {
                                ForEach(hidePercents, id: \.self) { percent in
                                    Button {
                                        hidePercent = percent
                                    } label: {
                                        HStack {
                                            Text("\(percent)%")
                                                .font(.body)
                                                .foregroundStyle(.primary)
                                            Spacer()
                                            if hidePercent == percent {
                                                Image(systemName: "checkmark")
                                                    .foregroundStyle(Color.stagedAccent)
                                                    .accessibilityHidden(true)
                                            }
                                        }
                                        .frame(minHeight: 44)
                                    }
                                    .accessibilityAddTraits(hidePercent == percent ? .isSelected : [])
                                }
                            }
                            .navigationTitle("Hide Percent")
                            .toolbar(.hidden, for: .tabBar)
                        } label: {
                            HStack {
                                Text("Hide Percent")
                                    .font(.body)
                                Spacer()
                                Text("\(hidePercent)%")
                                    .font(.body)
                                    .foregroundStyle(Color.stagedSecondaryText)
                            }
                        }
                        Button {
                            isShowingPractice = true
                        } label: {
                            Text("Practice Companion")
                                .font(.body)
                        }
                        Button {
                            isShowingBlocking = true
                        } label: {
                            Text("Blocking")
                                .font(.body)
                        }
                    } header: {
                        Text("Practice")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                    Section {
                        if document.characters.isEmpty {
                            Text("No characters.")
                                .font(.body)
                                .foregroundStyle(.primary)
                        } else {
                            ForEach(document.characters, id: \.id) { character in
                                HStack(spacing: 10) {
                                    Image(systemName: "person.fill")
                                        .foregroundStyle(Color.stagedAmber)
                                        .accessibilityHidden(true)
                                    Text(character.scriptName)
                                        .font(.body.weight(.semibold))
                                        .foregroundStyle(.primary)
                                }
                            }
                        }
                    } header: {
                        Text("Characters")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    } footer: {
                        Color.clear
                            .frame(height: 56)
                            .accessibilityHidden(true)
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                    if document.scenes.isEmpty {
                        Section {
                            Text("This script has no scenes.")
                                .font(.body)
                        } header: {
                            Text("Scenes")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(Color.stagedSecondaryText)
                        }
                        .listRowBackground(Color.stagedCard)
                        .listRowSeparator(.hidden)
                    } else {
                        ForEach(document.scenes, id: \.id) { scene in
                            Section {
                                if !scene.elements.isEmpty {
                                    NavigationLink {
                                        ScriptSceneReaderView(
                                            scene: scene,
                                            title: sceneHeader(scene),
                                            document: document,
                                            selectedCharacterId: selectedCharacterId,
                                            hidePercent: hidePercent,
                                            peekedIds: $peekedIds
                                        )
                                        .toolbar(.hidden, for: .tabBar)
                                    } label: {
                                        Label("Focus Reading Mode", systemImage: "book.pages")
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(Color.stagedAccent)
                                            .frame(minHeight: 44)
                                    }
                                }
                                if scene.elements.isEmpty {
                                    Text("This scene has no lines.")
                                        .font(.body)
                                } else {
                                    ForEach(scene.elements, id: \.id) { element in
                                        ScriptElementRow(
                                            element: element,
                                            document: document,
                                            selectedCharacterId: selectedCharacterId,
                                            hidePercent: hidePercent,
                                            isPeeked: peekedIds.contains(element.id),
                                            onTapPeek: {
                                                if peekedIds.contains(element.id) {
                                                    peekedIds.remove(element.id)
                                                } else {
                                                    peekedIds.insert(element.id)
                                                }
                                            }
                                        )
                                        .id(element.id)
                                        .onAppear { scrollAnchor = element.id }
                                    }
                                }
                            } header: {
                                Text(sceneHeader(scene))
                                    .font(.footnote.weight(.semibold))
                                    .foregroundStyle(Color.stagedSecondaryText)
                            }
                            .listRowBackground(Color.stagedCard)
                            .listRowSeparator(.hidden)
                            .id(scene.id)
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .stagedScreenBackground()
            .navigationTitle("Script Viewer")
            .stagedProfileToolbar(model: model)
            .refreshable { await loadProductions() }
            .task { await loadProductions() }
            .sheet(isPresented: $isShowingPractice) {
                if let document {
                    PracticeCompanionView(
                        document: document,
                        selectedCharacterId: selectedCharacterId,
                        hidePercent: hidePercent
                    )
                }
            }
            .sheet(isPresented: $isShowingProductionPicker) {
                NavigationStack {
                    List(productions) { production in
                        Button {
                            selectedProductionId = production.id
                            isShowingProductionPicker = false
                            Task { await openScript(productionId: production.id) }
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(production.title)
                                        .font(.body)
                                    Text("Production \(production.id)")
                                        .font(.caption)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                }
                                Spacer()
                                if production.id == selectedProductionId {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(Color.stagedAmber)
                                        .accessibilityHidden(true)
                                }
                            }
                        }
                    }
                    .navigationTitle("Productions")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Done") { isShowingProductionPicker = false }
                        }
                    }
                }
            }
            .sheet(isPresented: $isShowingBlocking, onDismiss: {
                restoreScriptPosition(proxy: proxy)
            }) {
                NavigationStack {
                    BlockingPlaybackView(beats: [])
                        .toolbar {
                            ToolbarItem(placement: .principal) {
                                StatusPill(text: "View Only", color: .stagedAmber)
                            }
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Done") { isShowingBlocking = false }
                            }
                        }
                }
            }
        }
    }

    private var selectedProductionTitle: String {
        if let selectedProductionId,
           let production = productions.first(where: { $0.id == selectedProductionId })
        {
            return production.title
        }
        return document?.showTitle ?? "Choose a production"
    }

    @MainActor
    private func loadProductions() async {
        isLoadingSchedule = true
        defer { isLoadingSchedule = false }
        let cacheKey = OfflineStore.CacheKey.schedule(tenant: model.currentTenant, productionId: nil)
        do {
            let client = model.client
            let schedule = try await model.authorized {
                try await client.schedule()
            }
            guard !Task.isCancelled else { return }
            applySchedule(schedule)
            isOffline = false
            scheduleMessage = nil
            try? model.offlineStore.save(schedule, key: cacheKey)
            await openDefaultProductionIfNeeded()
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: Schedule = try? model.offlineStore.load(cacheKey)
            {
                applySchedule(cached)
                isOffline = true
                scheduleMessage = nil
                await openDefaultProductionIfNeeded()
            } else {
                scheduleMessage = model.message(for: error)
            }
        }
    }

    private func applySchedule(_ schedule: Schedule) {
        var seen = Set<Int>()
        productions = schedule.items.compactMap { item in
            guard seen.insert(item.productionId).inserted else { return nil }
            let title = item.productionTitle.isEmpty ? "Production \(item.productionId)" : item.productionTitle
            return ScriptProduction(id: item.productionId, title: title)
        }
    }

    @MainActor
    private func openDefaultProductionIfNeeded() async {
        if let selectedProductionId,
           productions.contains(where: { $0.id == selectedProductionId }),
           document?.productionId == selectedProductionId
        {
            return
        }
        if let first = productions.first {
            selectedProductionId = first.id
            await openScript(productionId: first.id)
        }
    }

    @MainActor
    private func openScript(productionId: Int) async {
        isLoadingScript = true
        defer { isLoadingScript = false }
        scriptMessage = nil
        let cacheKey = OfflineStore.CacheKey.script(tenant: model.currentTenant, productionId: productionId)
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.script(productionId: productionId)
            }
            guard !Task.isCancelled else { return }
            document = loaded
            selectedProductionId = productionId
            isOffline = false
            try? model.offlineStore.save(loaded, key: cacheKey)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: ScriptDocument = try? model.offlineStore.load(cacheKey)
            {
                document = cached
                selectedProductionId = productionId
                isOffline = true
            } else {
                document = nil
                scriptMessage = model.message(for: error)
            }
        }
    }

    private func restoreScriptPosition(proxy: ScrollViewProxy) {
        if let scrollAnchor {
            proxy.scrollTo(scrollAnchor, anchor: .center)
        }
    }

    private func sceneHeader(_ scene: ScriptScene) -> String {
        "Act \(scene.act), Scene \(scene.sceneNumber): \(scene.title)"
    }
}

private struct ScriptElementRow: View {
    let element: ScriptElement
    let document: ScriptDocument
    let selectedCharacterId: String
    let hidePercent: Int
    let isPeeked: Bool
    let onTapPeek: () -> Void

    var body: some View {
        let displayText = PracticeCompanion.concealLine(
            element,
            selectedCharacterId: selectedCharacterId,
            percent: hidePercent,
            peekedElementIds: isPeeked ? [element.id] : []
        )
        Button(action: onTapPeek) {
            VStack(alignment: .leading, spacing: 4) {
                Text("\(element.type): \(displayText)")
                    .font(.body)
                    .foregroundStyle(.primary)
                if !characterNames.isEmpty {
                    Text(characterNames)
                        .font(.caption)
                        .foregroundStyle(Color.stagedSecondaryText)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var characterNames: String {
        element.characterIds.compactMap { id in
            document.characters.first { $0.id == id }?.scriptName
        }.joined(separator: ", ")
    }
}

private struct ScriptProduction: Identifiable, Hashable {
    let id: Int
    let title: String
}

private struct ScriptSceneReaderView: View {
    let scene: ScriptScene
    let title: String
    let document: ScriptDocument
    let selectedCharacterId: String
    let hidePercent: Int
    @Binding var peekedIds: Set<String>

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(scene.elements, id: \.id) { element in
                    ScriptElementRow(
                        element: element,
                        document: document,
                        selectedCharacterId: selectedCharacterId,
                        hidePercent: hidePercent,
                        isPeeked: peekedIds.contains(element.id),
                        onTapPeek: {
                            if peekedIds.contains(element.id) {
                                peekedIds.remove(element.id)
                            } else {
                                peekedIds.insert(element.id)
                            }
                        }
                    )
                    .stagedCardStyle()
                }
            }
            .padding(16)
        }
        .stagedScreenBackground()
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
    }
}
