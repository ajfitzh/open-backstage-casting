import OpenBackstageCore
import SwiftUI

struct ScriptViewerView: View {
    @ObservedObject var model: AppModel

    @State private var productions: [ScriptProduction] = []
    @State private var productionIdText = ""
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

    private let hidePercents = [25, 50, 75, 100]

    var body: some View {
        List {
            if isOffline {
                Section {
                    Text("Offline — showing cached data.")
                        .foregroundStyle(.secondary)
                }
            }
            Section("Production") {
                if isLoadingSchedule && productions.isEmpty {
                    ProgressView("Loading productions")
                } else if productions.isEmpty {
                    if let scheduleMessage, !scheduleMessage.isEmpty {
                        Text(scheduleMessage)
                            .foregroundStyle(.red)
                    } else {
                        Text("No productions are on the schedule yet.")
                            .foregroundStyle(.secondary)
                    }
                } else {
                    ForEach(productions) { production in
                        Button {
                            Task { await openScript(productionId: production.id) }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(production.title)
                                Text("Production \(production.id)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                TextField("Production id", text: $productionIdText)
                    .keyboardType(.numberPad)
                Button("Open script") {
                    guard let productionId = Int(productionIdText.trimmingCharacters(in: .whitespacesAndNewlines)),
                          productionId > 0
                    else {
                        scriptMessage = "Enter a production id."
                        document = nil
                        return
                    }
                    Task { await openScript(productionId: productionId) }
                }
                .disabled(isLoadingScript)
            }

            if isLoadingScript && document == nil {
                Section {
                    ProgressView("Loading script")
                }
            } else if let scriptMessage, !scriptMessage.isEmpty, document == nil {
                Section {
                    Text(scriptMessage)
                        .foregroundStyle(.red)
                }
            }

            if let document {
                Section(document.showTitle) {
                    Text("License: \(document.licenseStatus)")
                    Text("Production \(document.productionId)")
                        .foregroundStyle(.secondary)
                    if let scriptMessage, !scriptMessage.isEmpty {
                        Text(scriptMessage)
                            .foregroundStyle(.red)
                    }
                }
                Section("Practice") {
                    Picker("Character", selection: $selectedCharacterId) {
                        Text("None (show all)").tag("")
                        ForEach(document.characters, id: \.id) { character in
                            Text(character.scriptName).tag(character.id)
                        }
                    }
                    Picker("Hide Percent", selection: $hidePercent) {
                        ForEach(hidePercents, id: \.self) { percent in
                            Text("\(percent)%").tag(percent)
                        }
                    }
                    .pickerStyle(.segmented)
                    Button("Practice Companion") {
                        isShowingPractice = true
                    }
                }
                Section("Characters") {
                    if document.characters.isEmpty {
                        Text("No characters.")
                    } else {
                        ForEach(document.characters, id: \.id) { character in
                            Text(character.scriptName)
                        }
                    }
                }
                if document.scenes.isEmpty {
                    Section("Scenes") {
                        Text("This script has no scenes.")
                    }
                } else {
                    ForEach(document.scenes, id: \.id) { scene in
                        Section(sceneHeader(scene)) {
                            if scene.elements.isEmpty {
                                Text("This scene has no lines.")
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
                                }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Script Viewer")
        .stagedSignOut(model: model)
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
            isOffline = false
            productionIdText = String(productionId)
            try? model.offlineStore.save(loaded, key: cacheKey)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: ScriptDocument = try? model.offlineStore.load(cacheKey)
            {
                document = cached
                isOffline = true
                productionIdText = String(productionId)
            } else {
                document = nil
                scriptMessage = model.message(for: error)
            }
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
        VStack(alignment: .leading, spacing: 4) {
            Text("\(element.type): \(displayText)")
            if !characterNames.isEmpty {
                Text(characterNames)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            onTapPeek()
        }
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
