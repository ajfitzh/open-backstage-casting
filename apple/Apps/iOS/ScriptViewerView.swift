import AVFoundation
import OpenBackstageCore
import PDFKit
import SwiftUI
import UIKit

struct ScriptViewerView: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme
    @ScaledMetric(relativeTo: .body) private var scaledDialogueSize: CGFloat = 18

    @State private var productions: [ScriptProduction] = []
    @State private var libraryItems: [ScriptLibraryItem] = []
    @State private var selectedProductionId: Int?
    @State private var selectedLibraryItemId: Int?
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
    @State private var isShowingBackupPdf = false
    @State private var isShowingScanSheet = false
    @State private var blockingBeats: [BlockingBeatDTO] = []
    @State private var blockingSetPieces: [BlockingSetPieceDTO] = []
    @State private var blockingStageWidthFt: Double = 36
    @State private var blockingStageDepthFt: Double = 24
    @State private var isLoadingBlocking = false
    @State private var blockingError: String?
    @State private var scrollAnchor: String?
    @State private var isChromeVisible = true
    @State private var lastScrollOffsetY: CGFloat = 0
    @StateObject private var speaker = ScriptSpeechSpeaker()
    @AppStorage("staged.scriptTextSizeStep") private var textSizeStep = 1

    private let hidePercents = [25, 50, 75, 100]
    private let textSizeMultipliers: [CGFloat] = [0.92, 1.0, 1.12, 1.24]

    private var paperBackground: Color {
        colorScheme == .dark ? Color(stagedHex: "0B0B0D") : Color(stagedHex: "FAF9F6")
    }

    private var activeDialogueSize: CGFloat {
        let clamped = min(max(textSizeStep, 0), textSizeMultipliers.count - 1)
        return scaledDialogueSize * textSizeMultipliers[clamped]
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
                                VStack(alignment: .leading, spacing: 14) {
                                    Text(
                                        (document.backupPdfUrl?.isEmpty == false)
                                            ? "The interactive script is still being formatted. You can read the backup PDF right now."
                                            : "This script has no scenes yet."
                                    )
                                    .font(.system(size: activeDialogueSize, design: .serif))
                                    .foregroundStyle(Color.stagedSecondaryText)

                                    if let pdfUrl = document.backupPdfUrl, !pdfUrl.isEmpty {
                                        Button {
                                            isShowingBackupPdf = true
                                        } label: {
                                            Label(
                                                document.backupPdfFileName ?? "Open Script PDF",
                                                systemImage: "doc.richtext"
                                            )
                                            .font(.subheadline.weight(.semibold))
                                        }
                                        .buttonStyle(.borderedProminent)
                                    }
                                }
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
                .contentMargins(.bottom, 84, for: .scrollContent)
                .modifier(ScriptScrollChromeTracker(isChromeVisible: $isChromeVisible, lastOffsetY: $lastScrollOffsetY))

                if document != nil {
                    floatingQuickActionPill(proxy: proxy)
                        .padding(.bottom, 8)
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
            .toolbarBackground(.ultraThinMaterial, for: .tabBar)
            .toolbarBackground(.visible, for: .tabBar)
            .stagedProfileToolbar(model: model)
            .refreshable { await loadProductions() }
            .task { await loadProductions() }
            .onChange(of: model.activeProductionId) { _, newId in
                guard let newId, newId != selectedProductionId else { return }
                selectedProductionId = newId
                Task { await openScript(productionId: newId) }
            }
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
            .sheet(isPresented: $isShowingScanSheet) {
                ScriptScanUploadSheet(
                    baseURL: model.client.baseURL,
                    tenantSlug: model.currentTenant,
                    bearerToken: model.session?.accessToken
                )
            }
            .sheet(isPresented: $isShowingBackupPdf) {
                if let document, let rawUrl = document.backupPdfUrl, !rawUrl.isEmpty {
                    ScriptBackupPdfSheet(
                        title: document.backupPdfFileName ?? "\(document.showTitle) (PDF)",
                        rawUrl: rawUrl,
                        model: model
                    )
                }
            }
            .sheet(isPresented: $isShowingProductionPicker) {
                NavigationStack {
                    List(productions) { production in
                        Button {
                            selectedProductionId = production.id
                            model.setActiveProduction(id: production.id)
                            isShowingProductionPicker = false
                            Task { await openScript(productionId: production.id) }
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(production.title)
                                        .font(.body)
                                        .foregroundStyle(.primary)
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
                    BlockingPlaybackView(
                        beats: blockingBeats,
                        setPieces: blockingSetPieces,
                        stageWidthFt: blockingStageWidthFt,
                        stageDepthFt: blockingStageDepthFt,
                        highlightedCharacterName: document?.characters.first(where: { $0.id == selectedCharacterId })?.scriptName,
                        isLoading: isLoadingBlocking,
                        errorMessage: blockingError
                    )
                    .toolbar {
                        ToolbarItem(placement: .principal) {
                            StatusPill(text: "View Only", color: .stagedAmber)
                        }
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Done") { isShowingBlocking = false }
                        }
                    }
                    .task { await loadBlocking() }
                }
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackgroundInteraction(.enabled(upThrough: .medium))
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
                            model.setActiveProduction(id: production.id)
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
                    .foregroundStyle(.primary)
                    .lineLimit(1)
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
                    .font(.system(size: 12, weight: .semibold))
                    .tracking(1.1)
                    .foregroundStyle(Color.stagedSecondaryText)
                Text(header.title)
                    .font(.system(.title2, design: .serif, weight: .bold))
                    .foregroundStyle(.primary)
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
                    .font(.system(size: activeDialogueSize, design: .serif))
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
                        dialogueFontSize: activeDialogueSize,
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
                Label("Scene Jump", systemImage: "list.bullet")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.primary)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 40)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("script.quickAction.sceneJump")

            Divider()
                .frame(height: 18)
                .opacity(0.4)

            Button {
                textSizeStep = (textSizeStep + 1) % textSizeMultipliers.count
            } label: {
                Label("Text Size", systemImage: "textformat.size")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.primary)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 40)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cycle text size")
            .accessibilityValue("Size \(textSizeStep + 1) of \(textSizeMultipliers.count)")
            .accessibilityIdentifier("script.quickAction.textSize")

            Divider()
                .frame(height: 18)
                .opacity(0.4)

            Button {
                isShowingOptions = true
            } label: {
                Image(systemName: "ellipsis")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.primary)
                    .frame(width: 40, height: 40)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Script options")
            .accessibilityIdentifier("script.quickAction.options")
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(
            Capsule()
                .stroke(Color.primary.opacity(colorScheme == .dark ? 0.16 : 0.08), lineWidth: 1)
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
                            .foregroundStyle(.primary)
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
                    Button {
                        isShowingOptions = false
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                            isShowingScanSheet = true
                        }
                    } label: {
                        Label("Scan Script (Beta)", systemImage: "doc.viewfinder")
                    }
                    if let pdfUrl = document.backupPdfUrl, !pdfUrl.isEmpty {
                        Button {
                            isShowingOptions = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                                isShowingBackupPdf = true
                            }
                        } label: {
                            Label(
                                document.backupPdfFileName ?? "Open Backup PDF",
                                systemImage: "doc.richtext"
                            )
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
            await loadLibraryIfStaff()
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

    @MainActor
    private func loadLibraryIfStaff() async {
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.scriptLibrary()
            }
            guard !Task.isCancelled else { return }
            libraryItems = response.items
        } catch {
            // Non-staff accounts receive 403; keep library hidden without noisy errors.
            if !Task.isCancelled {
                libraryItems = []
            }
        }
    }

    @MainActor
    private func openLibraryScript(item: ScriptLibraryItem) async {
        guard item.hasScript else { return }
        isLoadingScript = true
        defer { isLoadingScript = false }
        scriptMessage = nil
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.scriptLibraryItem(id: item.id)
            }
            guard !Task.isCancelled else { return }
            document = loaded
            selectedLibraryItemId = item.id
            selectedProductionId = nil
            isOffline = false
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            scriptMessage = model.message(for: error)
        }
    }

    @MainActor
    private func loadBlocking() async {
        guard let productionId = selectedProductionId ?? document?.productionId, productionId > 0 else {
            blockingBeats = []
            blockingSetPieces = []
            blockingError = nil
            return
        }
        isLoadingBlocking = true
        blockingError = nil
        defer { isLoadingBlocking = false }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.blocking(productionId: productionId)
            }
            guard !Task.isCancelled else { return }
            blockingBeats = response.beats
            blockingSetPieces = response.setPieces ?? []
            blockingStageWidthFt = max(1, response.stageWidthFt)
            blockingStageDepthFt = max(1, response.stageDepthFt)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            blockingError = model.message(for: error)
        }
    }

    private func applySchedule(_ schedule: Schedule) {
        let resolved: [ScriptProduction]
        if let listed = schedule.productions, !listed.isEmpty {
            resolved = listed.map { ScriptProduction(id: $0.id, title: $0.title) }
        } else {
            var seen = Set<Int>()
            resolved = schedule.items.compactMap { item in
                guard seen.insert(item.productionId).inserted else { return nil }
                let title = item.productionTitle.isEmpty ? "Production \(item.productionId)" : item.productionTitle
                return ScriptProduction(id: item.productionId, title: title)
            }
        }
        productions = resolved
        if !resolved.isEmpty {
            model.updateAvailableProductions(resolved.map { ScheduleProduction(id: $0.id, title: $0.title) })
        }
    }

    @MainActor
    private func openDefaultProductionIfNeeded() async {
        if let persisted = model.activeProductionId,
           productions.contains(where: { $0.id == persisted })
        {
            if document?.productionId != persisted || selectedProductionId != persisted {
                selectedProductionId = persisted
                await openScript(productionId: persisted)
            }
            return
        }
        if let selectedProductionId,
           productions.contains(where: { $0.id == selectedProductionId }),
           document?.productionId == selectedProductionId
        {
            return
        }
        if let first = productions.first {
            selectedProductionId = first.id
            model.setActiveProduction(id: first.id)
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
            selectedLibraryItemId = nil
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
    let dialogueFontSize: CGFloat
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

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let cleanText = ScriptTextFormatter.stripRawPrefixes(element.text)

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
                .font(.system(size: max(15, dialogueFontSize - 2), design: .serif))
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
                    .fill(Color.stagedAmber)
                    .frame(width: 3)
                    .padding(.vertical, 2)
                    .padding(.trailing, 11)
                    .accessibilityHidden(true)
            }

            VStack(alignment: .leading, spacing: 6) {
                if !characterNames.isEmpty {
                    Text(characterNames.uppercased())
                        .font(.system(size: 12, weight: .semibold))
                        .tracking(1.2)
                        .foregroundStyle(isHighlightedRole ? Color.stagedAmber : Color.stagedSecondaryText)
                }

                Text(text)
                    .font(.system(size: dialogueFontSize, design: .serif))
                    .foregroundStyle(.primary)
                    .lineSpacing(6)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, isHighlightedRole ? 6 : 0)
        .padding(.leading, 24)
        .padding(.trailing, 24)
        .background(
            isHighlightedRole
                ? Color.yellow.opacity(colorScheme == .dark ? 0.18 : 0.25)
                : Color.clear
        )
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

private struct ScriptBackupPdfSheet: View {
    let title: String
    let rawUrl: String
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss

    @State private var pdfDocument: PDFDocument?
    @State private var errorMessage: String?
    @State private var isLoading = true

    private var baseURLString: String {
        model.client.baseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    private var resolvedUrl: URL? {
        if let absolute = URL(string: rawUrl), absolute.scheme != nil {
            return absolute
        }
        if rawUrl.hasPrefix("/") {
            return URL(string: "\(baseURLString)\(rawUrl)")
        }
        return URL(string: rawUrl)
    }

    var body: some View {
        NavigationStack {
            Group {
                if let pdfDocument {
                    PDFKitDocumentView(document: pdfDocument)
                        .ignoresSafeArea(edges: .bottom)
                } else if isLoading {
                    ProgressView("Loading script PDF…")
                } else {
                    ContentUnavailableView {
                        Label("Unable to preview PDF inline", systemImage: "doc.richtext")
                    } description: {
                        Text(errorMessage ?? "Open this script PDF in your browser instead.")
                    } actions: {
                        if let resolvedUrl {
                            Link("Open in Browser", destination: resolvedUrl)
                                .buttonStyle(.borderedProminent)
                        }
                    }
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
                if let resolvedUrl {
                    ToolbarItem(placement: .primaryAction) {
                        Link(destination: resolvedUrl) {
                            Image(systemName: "safari")
                        }
                        .accessibilityLabel("Open PDF in browser")
                    }
                }
            }
            .task { await loadPdf() }
        }
    }

    private func loadPdf() async {
        defer { isLoading = false }
        guard let url = resolvedUrl else {
            errorMessage = "Invalid PDF URL."
            return
        }
        do {
            var request = URLRequest(url: url)
            if url.absoluteString.hasPrefix(baseURLString),
               let token = model.session?.accessToken,
               !token.isEmpty
            {
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
            let (data, response) = try await URLSession.shared.data(for: request)
            if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                errorMessage = "Server returned HTTP \(http.statusCode)."
                return
            }
            if let doc = PDFDocument(data: data) {
                pdfDocument = doc
            } else {
                errorMessage = "This link may point to a web page (like Google Drive). Tap Open in Browser to view it."
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct PDFKitDocumentView: UIViewRepresentable {
    let document: PDFDocument

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.document = document
        return view
    }

    func updateUIView(_ uiView: PDFView, context: Context) {
        if uiView.document !== document {
            uiView.document = document
        }
    }
}


