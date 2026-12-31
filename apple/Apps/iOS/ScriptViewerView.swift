import AVFoundation
import OpenBackstageCore
import SwiftUI
import UIKit

struct ScriptViewerView: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme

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
    @State private var isShowingSceneJump = false
    @State private var isShowingOptions = false
    @State private var isShowingProductionInfo = false
    @State private var scrollAnchor: String?
    @State private var isChromeVisible = true
    @State private var lastScrollOffsetY: CGFloat = 0
    @StateObject private var speaker = ScriptSpeechSpeaker()
    @AppStorage("staged.scriptTextSizeStep") private var textSizeStep = 1

    private let hidePercents = [25, 50, 75, 100]
    private let textSizeStepCount = 4

    private var paperBackground: Color {
        colorScheme == .dark ? Color(stagedHex: "0B0B0D") : Color(stagedHex: "FAF9F6")
    }

    private var dialogueTextStyle: Font.TextStyle {
        switch min(max(textSizeStep, 0), textSizeStepCount - 1) {
        case 0: return .callout
        case 1: return .body
        case 2: return .title3
        default: return .title2
        }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ZStack(alignment: .bottom) {
                paperBackground
                    .ignoresSafeArea()

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if isOffline {
                            Text("Offline — showing cached script.")
                                .font(.footnote.weight(.medium))
                                .foregroundStyle(Color.stagedSecondaryText)
                                .padding(.horizontal, 24)
                                .padding(.bottom, 12)
                        }

                        if isLoadingScript && document == nil {
                            VStack(spacing: 12) {
                                ProgressView("Loading script")
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 48)
                            .padding(.horizontal, 24)
                        } else if let scriptMessage, !scriptMessage.isEmpty, document == nil {
                            Text(scriptMessage)
                                .font(.body)
                                .foregroundStyle(Color.stagedLiveRed)
                                .padding(.horizontal, 24)
                                .padding(.vertical, 24)
                        } else if let document {
                            if let scriptMessage, !scriptMessage.isEmpty {
                                Text(scriptMessage)
                                    .font(.footnote)
                                    .foregroundStyle(Color.stagedLiveRed)
                                    .padding(.horizontal, 24)
                                    .padding(.bottom, 16)
                            }

                            if document.scenes.isEmpty {
                                Text("This script has no scenes yet.")
                                    .font(.system(.body, design: .serif))
                                    .foregroundStyle(Color.stagedSecondaryText)
                                    .padding(.horizontal, 24)
                                    .padding(.vertical, 32)
                            } else {
                                ForEach(document.scenes, id: \.id) { scene in
                                    sceneSection(scene: scene, document: document)
                                        .id(scene.id)
                                }
                            }
                        } else if !isLoadingSchedule && productions.isEmpty {
                            Text(scheduleMessage ?? "No productions are on the schedule yet.")
                                .font(.body)
                                .foregroundStyle(
                                    (scheduleMessage?.isEmpty == false)
                                        ? Color.stagedLiveRed
                                        : Color.stagedSecondaryText
                                )
                                .padding(.horizontal, 24)
                                .padding(.vertical, 32)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                    .onTapGesture {
                        if !isChromeVisible {
                            withAnimation(.easeInOut(duration: 0.22)) {
                                isChromeVisible = true
                            }
                        }
                    }
                }
                .contentMargins(.top, 12, for: .scrollContent)
                .contentMargins(.bottom, 120, for: .scrollContent)
                .stagedTabBarClearance()
                .modifier(ScriptScrollChromeTracker(isChromeVisible: $isChromeVisible, lastOffsetY: $lastScrollOffsetY))

                if document != nil {
                    floatingQuickActionPill(proxy: proxy)
                        .padding(.bottom, 96)
                        .offset(y: isChromeVisible ? 0 : 72)
                        .opacity(isChromeVisible ? 1 : 0)
                        .allowsHitTesting(isChromeVisible)
                        .animation(.easeInOut(duration: 0.22), value: isChromeVisible)
                }
            }
            .navigationTitle(document?.showTitle ?? "Script Viewer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(isChromeVisible ? .visible : .hidden, for: .navigationBar)
            .toolbarBackground(.ultraThinMaterial, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarBackground(Color.stagedCard, for: .tabBar)
            .toolbarBackground(.visible, for: .tabBar)
            .stagedProfileToolbar(model: model)
            .refreshable { await loadProductions() }
            .task { await loadProductions() }
            .onDisappear { speaker.stop() }
            .sheet(isPresented: $isShowingPractice) {
                if let document {
                    PracticeCompanionView(
                        document: document,
                        selectedCharacterId: selectedCharacterId,
                        hidePercent: hidePercent
                    )
                }
            }
            .sheet(isPresented: $isShowingSceneJump) {
                if let document {
                    sceneJumpSheet(document: document, proxy: proxy)
                }
            }
            .sheet(isPresented: $isShowingOptions) {
                if let document {
                    scriptOptionsSheet(document: document)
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
                                        .foregroundStyle(Color.primary)
                                    Text("Production \(production.id)")
                                        .font(.caption)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                }
                                Spacer()
                                if production.id == selectedProductionId {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(Color.stagedAccent)
                                        .accessibilityHidden(true)
                                }
                            }
                            .frame(minHeight: 44)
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

    // MARK: - Navigation Title Menu & Production Info

    private var productionTitleMenu: some View {
        Menu {
            if !productions.isEmpty {
                Section("Switch Production") {
                    ForEach(productions) { production in
                        Button {
                            selectedProductionId = production.id
                            Task { await openScript(productionId: production.id) }
                        } label: {
                            if production.id == selectedProductionId {
                                Label(production.title, systemImage: "checkmark")
                            } else {
                                Text(production.title)
                            }
                        }
                    }
                }
            }
            if document != nil {
                Divider()
                Button {
                    isShowingProductionInfo = true
                } label: {
                    Label("Production Info", systemImage: "info.circle")
                }
            }
        } label: {
            HStack(spacing: 4) {
                Text(selectedProductionTitle)
                    .font(.headline)
                    .foregroundStyle(Color.primary)
                    .fixedSize(horizontal: false, vertical: true)
                Image(systemName: "chevron.down")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(Color.stagedSecondaryText)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityLabel("\(selectedProductionTitle). Switch production or view info.")
        .accessibilityIdentifier("script.nav.productionMenu")
    }

    private var productionInfoSheet: some View {
        NavigationStack {
            List {
                if let document {
                    LabeledContent("Show", value: document.showTitle)
                    LabeledContent(
                        "License",
                        value: document.licenseStatus.replacingOccurrences(of: "_", with: " ").capitalized
                    )
                    LabeledContent("Production ID", value: "\(document.productionId)")
                } else {
                    Text("No production loaded.")
                        .foregroundStyle(Color.stagedSecondaryText)
                }
            }
            .navigationTitle("Production Info")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { isShowingProductionInfo = false }
                }
            }
        }
        .presentationDetents([.medium])
    }

    // MARK: - Scene & Line Rendering

    private func sceneSection(scene: ScriptScene, document: ScriptDocument) -> some View {
        let header = ScriptTextFormatter.sceneEyebrowAndTitle(scene)
        return VStack(alignment: .leading, spacing: 0) {
            // Scene Header: Eyebrow + Title
            VStack(alignment: .leading, spacing: 4) {
                Text(header.eyebrow.uppercased())
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.stagedSecondaryText)
                    .fixedSize(horizontal: false, vertical: true)
                Text(header.title)
                    .font(.system(.title2, design: .serif, weight: .bold))
                    .foregroundStyle(Color.primary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 24)
            .padding(.top, 16)
            .padding(.bottom, 18)

            Divider()
                .padding(.horizontal, 24)
                .padding(.bottom, 22)

            if scene.elements.isEmpty {
                Text("This scene has no lines.")
                    .font(.system(.body, design: .serif))
                    .italic()
                    .foregroundStyle(Color.stagedSecondaryText)
                    .padding(.horizontal, 24)
                    .padding(.bottom, 24)
            } else {
                ForEach(scene.elements, id: \.id) { element in
                    ScriptLineRow(
                        element: element,
                        document: document,
                        selectedCharacterId: selectedCharacterId,
                        hidePercent: hidePercent,
                        isPeeked: peekedIds.contains(element.id),
                        isSpeaking: speaker.speakingElementId == element.id,
                        dialogueTextStyle: dialogueTextStyle,
                        onTapPeek: {
                            if peekedIds.contains(element.id) {
                                peekedIds.remove(element.id)
                            } else {
                                peekedIds.insert(element.id)
                            }
                        },
                        onSpeakToggle: { spokenText in
                            speaker.toggleSpeak(elementId: element.id, text: spokenText)
                        },
                        onToggleHighlightRole: { characterId in
                            if selectedCharacterId == characterId {
                                selectedCharacterId = ""
                            } else {
                                selectedCharacterId = characterId
                            }
                        }
                    )
                    .id(element.id)
                    .onAppear { scrollAnchor = element.id }
                    .padding(.bottom, 22)
                }
            }
        }
    }

    // MARK: - Floating Quick-Action Glass Pill

    private func floatingQuickActionPill(proxy: ScrollViewProxy) -> some View {
        HStack(spacing: 2) {
            Button {
                isShowingSceneJump = true
            } label: {
                Text("Scene Jump")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(colorScheme == .dark ? Color.black : Color.white)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("script.quickAction.sceneJump")

            Divider()
                .frame(height: 18)
                .overlay(colorScheme == .dark ? Color.black.opacity(0.35) : Color.white.opacity(0.45))

            Button {
                textSizeStep = (textSizeStep + 1) % textSizeStepCount
            } label: {
                Text("Text Size")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(colorScheme == .dark ? Color.black : Color.white)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cycle text size")
            .accessibilityValue("Size \(textSizeStep + 1) of \(textSizeStepCount)")
            .accessibilityIdentifier("script.quickAction.textSize")
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .background(colorScheme == .dark ? Color.white : Color.black, in: Capsule())
        .overlay(
            Capsule()
                .stroke(colorScheme == .dark ? Color.black.opacity(0.2) : Color.white.opacity(0.2), lineWidth: 1)
        )
        .shadow(color: .black.opacity(colorScheme == .dark ? 0.35 : 0.08), radius: 10, y: 4)
    }

    // MARK: - Sheets

    private func sceneJumpSheet(document: ScriptDocument, proxy: ScrollViewProxy) -> some View {
        NavigationStack {
            List(document.scenes, id: \.id) { scene in
                let header = ScriptTextFormatter.sceneEyebrowAndTitle(scene)
                Button {
                    isShowingSceneJump = false
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                        withAnimation(.easeInOut(duration: 0.25)) {
                            proxy.scrollTo(scene.id, anchor: .top)
                        }
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(header.eyebrow.uppercased())
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                        Text(header.title)
                            .font(.body.weight(.medium))
                            .foregroundStyle(Color.primary)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                }
            }
            .navigationTitle("Scene Jump")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { isShowingSceneJump = false }
                }
            }
        }
    }

    private func scriptOptionsSheet(document: ScriptDocument) -> some View {
        NavigationStack {
            List {
                Section("Highlight Role / Practice") {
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
                    Button("Practice Companion") {
                        isShowingOptions = false
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                            isShowingPractice = true
                        }
                    }
                    Button("Blocking") {
                        isShowingOptions = false
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                            isShowingBlocking = true
                        }
                    }
                }

                Section("About") {
                    LabeledContent("Show", value: document.showTitle)
                    LabeledContent("License", value: document.licenseStatus.replacingOccurrences(of: "_", with: " ").capitalized)
                }
            }
            .navigationTitle("Script Options")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { isShowingOptions = false }
                }
            }
        }
    }

    // MARK: - Helpers & Loading

    private var selectedProductionTitle: String {
        if let selectedProductionId,
           let production = productions.first(where: { $0.id == selectedProductionId })
        {
            return production.title
        }
        return document?.showTitle ?? "Choose a production"
    }

    private var activeCharacterShortLabel: String {
        if let document,
           let character = document.characters.first(where: { $0.id == selectedCharacterId })
        {
            return character.scriptName
        }
        return "Options"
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
}

// MARK: - Formatting Helpers

enum ScriptTextFormatter {
    private static let rawPrefixPatterns = [
        #"^\s*(?:stage_direction|stage direction|stage|dialogue|lyric|lyrics|cue|action)\s*:\s*"#,
    ]

    static func stripRawPrefixes(_ raw: String) -> String {
        var result = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        for pattern in rawPrefixPatterns {
            if let range = result.range(of: pattern, options: [.regularExpression, .caseInsensitive]) {
                result.removeSubrange(range)
                result = result.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }
        return result
    }

    static func sceneEyebrowAndTitle(_ scene: ScriptScene) -> (eyebrow: String, title: String) {
        let eyebrow = "Act \(romanNumeral(for: scene.act)), Scene \(scene.sceneNumber)"
        var cleanTitle = scene.title.trimmingCharacters(in: .whitespacesAndNewlines)

        // Remove any duplicated "Act I, Scene 1:" / "Act 1, Scene 1:" prefix from scene.title
        let duplicatePrefix = #"^\s*Act\s+[0-9IVXivx]+\s*[,:\-–]?\s*Scene\s+[0-9IVXivx]+\s*[:\-–]?\s*"#
        if let range = cleanTitle.range(of: duplicatePrefix, options: [.regularExpression, .caseInsensitive]) {
            let remainder = cleanTitle[range.upperBound...].trimmingCharacters(in: .whitespacesAndNewlines)
            if !remainder.isEmpty {
                cleanTitle = remainder
            }
        }

        if cleanTitle.isEmpty {
            cleanTitle = "Scene \(scene.sceneNumber)"
        }
        return (eyebrow, cleanTitle)
    }

    private static func romanNumeral(for number: Int) -> String {
        let map: [(Int, String)] = [
            (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I"),
        ]
        guard number > 0 else { return "\(number)" }
        var remaining = number
        var output = ""
        for (value, symbol) in map {
            while remaining >= value {
                output += symbol
                remaining -= value
            }
        }
        return output
    }
}

// MARK: - Script Line Row

private struct ScriptLineRow: View {
    let element: ScriptElement
    let document: ScriptDocument
    let selectedCharacterId: String
    let hidePercent: Int
    let isPeeked: Bool
    let isSpeaking: Bool
    let dialogueTextStyle: Font.TextStyle
    let onTapPeek: () -> Void
    let onSpeakToggle: (String) -> Void
    let onToggleHighlightRole: (String) -> Void

    private var isStageDirection: Bool {
        let normalized = element.type.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return normalized == "stage_direction" || normalized == "stage" || normalized == "direction" || normalized == "action"
    }

    private var isHighlightedRole: Bool {
        guard !selectedCharacterId.isEmpty else { return false }
        return element.characterIds.contains(selectedCharacterId)
    }

    private var characterNames: String {
        element.characterIds.compactMap { id in
            document.characters.first { $0.id == id }?.scriptName
        }.joined(separator: ", ")
    }

    var body: some View {
        let rawDisplay = PracticeCompanion.concealLine(
            element,
            selectedCharacterId: selectedCharacterId,
            percent: hidePercent,
            peekedElementIds: isPeeked ? [element.id] : []
        )
        let cleanText = ScriptTextFormatter.stripRawPrefixes(rawDisplay)

        Button(action: onTapPeek) {
            if isStageDirection {
                stageDirectionRow(cleanText)
            } else {
                dialogueRow(cleanText)
            }
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button {
                onSpeakToggle(cleanText)
            } label: {
                Label(
                    isSpeaking ? "Stop Speaking" : "Speak Line",
                    systemImage: isSpeaking ? "stop.circle" : "speaker.wave.2"
                )
            }

            Button {
                let copyText = characterNames.isEmpty
                    ? cleanText
                    : "\(characterNames.uppercased()): \(cleanText)"
                UIPasteboard.general.string = copyText
            } label: {
                Label("Copy Line", systemImage: "doc.on.doc")
            }

            if !isStageDirection, let primaryCharacterId = element.characterIds.first {
                let isSelected = selectedCharacterId == primaryCharacterId
                Button {
                    onToggleHighlightRole(primaryCharacterId)
                } label: {
                    Label(
                        isSelected ? "Clear Highlight" : "Highlight Role",
                        systemImage: "highlighter"
                    )
                }
            }
        }
    }

    private func stageDirectionRow(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            RoundedRectangle(cornerRadius: 1)
                .fill(Color.stagedAccent.opacity(0.32))
                .frame(width: 2)
                .accessibilityHidden(true)

            Text(text)
                .font(.system(.callout, design: .serif))
                .italic()
                .foregroundStyle(Color.stagedSecondaryText)
                .lineSpacing(5)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 40) // 24pt base margin + 16pt stage-direction indent
        .padding(.trailing, 24)
        .contentShape(Rectangle())
    }

    private func dialogueRow(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 0) {
            if isHighlightedRole {
                RoundedRectangle(cornerRadius: 1.5)
                    .fill(Color.stagedAccent)
                    .frame(width: 3)
                    .padding(.vertical, 2)
                    .padding(.trailing, 11)
                    .accessibilityHidden(true)
            }

            VStack(alignment: .leading, spacing: 6) {
                if !characterNames.isEmpty {
                    Text(characterNames.uppercased())
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(isHighlightedRole ? Color.stagedAccent : Color.stagedSecondaryText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Text(text)
                    .font(.system(dialogueTextStyle, design: .serif))
                    .foregroundStyle(Color.stagedPrimaryText)
                    .lineSpacing(6)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, isHighlightedRole ? 6 : 0)
        .padding(.leading, isHighlightedRole ? 24 : 24)
        .padding(.trailing, 24)
        .background(isHighlightedRole ? Color.stagedAccent.opacity(0.07) : Color.clear)
        .contentShape(Rectangle())
    }
}

private struct ScriptProduction: Identifiable, Hashable {
    let id: Int
    let title: String
}

private struct ScriptScrollChromeTracker: ViewModifier {
    @Binding var isChromeVisible: Bool
    @Binding var lastOffsetY: CGFloat

    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.onScrollGeometryChange(for: CGFloat.self) { geometry in
                geometry.contentOffset.y
            } action: { _, newOffsetY in
                DispatchQueue.main.async {
                    if newOffsetY <= 12 {
                        if !isChromeVisible {
                            withAnimation(.easeInOut(duration: 0.22)) {
                                isChromeVisible = true
                            }
                        }
                        lastOffsetY = max(0, newOffsetY)
                        return
                    }

                    let delta = newOffsetY - lastOffsetY
                    if delta > 20 {
                        if isChromeVisible {
                            withAnimation(.easeInOut(duration: 0.22)) {
                                isChromeVisible = false
                            }
                        }
                        lastOffsetY = newOffsetY
                    } else if delta < -20 {
                        if !isChromeVisible {
                            withAnimation(.easeInOut(duration: 0.22)) {
                                isChromeVisible = true
                            }
                        }
                        lastOffsetY = newOffsetY
                    }
                }
            }
        } else {
            content
        }
    }
}

@MainActor
private final class ScriptSpeechSpeaker: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published private(set) var speakingElementId: String?
    private let synthesizer = AVSpeechSynthesizer()

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    func toggleSpeak(elementId: String, text: String) {
        if speakingElementId == elementId {
            stop()
            return
        }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        speakingElementId = elementId

        let utterance = AVSpeechUtterance(string: trimmed)
        utterance.voice = AVSpeechSynthesisVoice(language: Locale.current.identifier)
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate
        synthesizer.speak(utterance)
    }

    func stop() {
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        speakingElementId = nil
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.speakingElementId = nil
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.speakingElementId = nil
        }
    }
}

