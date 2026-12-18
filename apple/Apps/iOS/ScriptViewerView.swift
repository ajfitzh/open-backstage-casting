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

    var body: some View {
        List {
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
                                    ScriptElementRow(element: element, document: document)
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
    }

    @MainActor
    private func loadProductions() async {
        isLoadingSchedule = true
        defer { isLoadingSchedule = false }
        do {
            let client = model.client
            let schedule = try await model.authorized {
                try await client.schedule()
            }
            guard !Task.isCancelled else { return }
            var seen = Set<Int>()
            productions = schedule.items.compactMap { item in
                guard seen.insert(item.productionId).inserted else { return nil }
                let title = item.productionTitle.isEmpty ? "Production \(item.productionId)" : item.productionTitle
                return ScriptProduction(id: item.productionId, title: title)
            }
            scheduleMessage = nil
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            scheduleMessage = model.message(for: error)
        }
    }

    @MainActor
    private func openScript(productionId: Int) async {
        isLoadingScript = true
        defer { isLoadingScript = false }
        scriptMessage = nil
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.script(productionId: productionId)
            }
            guard !Task.isCancelled else { return }
            document = loaded
            productionIdText = String(productionId)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            document = nil
            scriptMessage = model.message(for: error)
        }
    }

    private func sceneHeader(_ scene: ScriptScene) -> String {
        "Act \(scene.act), Scene \(scene.sceneNumber): \(scene.title)"
    }
}

private struct ScriptElementRow: View {
    let element: ScriptElement
    let document: ScriptDocument

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("\(element.type): \(element.text)")
            if !characterNames.isEmpty {
                Text(characterNames)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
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
