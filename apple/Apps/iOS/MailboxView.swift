import OpenBackstageCore
import SwiftUI
#if canImport(UserNotifications)
import UserNotifications
#endif

struct MailboxView<TopBar: View>: View {
    @ObservedObject var model: AppModel
    var targetThreadId: Int?
    var onConsumedTargetThread: () -> Void
    var usesInlineTitle: Bool
    private let topBar: TopBar

    @State private var mailbox: Mailbox?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isShowingCompose = false
    @State private var isOffline = false
    @State private var navigationPath: [Int] = []

    init(
        model: AppModel,
        targetThreadId: Int? = nil,
        onConsumedTargetThread: @escaping () -> Void = {},
        usesInlineTitle: Bool = false,
        @ViewBuilder topBar: () -> TopBar
    ) {
        self._model = ObservedObject(wrappedValue: model)
        self.targetThreadId = targetThreadId
        self.onConsumedTargetThread = onConsumedTargetThread
        self.usesInlineTitle = usesInlineTitle
        self.topBar = topBar()
    }

    var body: some View {
        NavigationStack(path: $navigationPath) {
            mailboxContent
                .navigationDestination(for: Int.self) { threadId in
                    MailboxThreadScreen(model: model, threadId: threadId)
                }
                .toolbar {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button {
                            isShowingCompose = true
                        } label: {
                            Image(systemName: "square.and.pencil")
                        }
                        .accessibilityLabel("Compose message")
                    }
                }
                .stagedProfileToolbar(model: model)
                .refreshable { await reload() }
                .task { await reload() }
        }
        .badge(mailbox?.unreadCount ?? 0)
        .sheet(isPresented: $isShowingCompose) {
            ComposeMailboxSheet(model: model) {
                Task { await reload() }
            }
        }
        .onAppear {
            openTargetThread(targetThreadId)
        }
        .onChange(of: targetThreadId) { _, newThreadId in
            openTargetThread(newThreadId)
        }
        .onChange(of: NotificationRouter.shared.mailboxRefreshID) { _, _ in
            Task { await reload() }
        }
    }

    @ViewBuilder
    private var mailboxContent: some View {
        if usesInlineTitle {
            mailboxList
                .navigationTitle("Mailbox")
                .navigationBarTitleDisplayMode(.inline)
                .safeAreaInset(edge: .top, spacing: 0) {
                    topBar
                }
        } else {
            mailboxList
                .navigationTitle("Mailbox")
        }
    }

    @ViewBuilder
    private var mailboxList: some View {
        Group {
            if let mailbox {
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
                    if let banner = pinnedBroadcast(in: mailbox) {
                        Section {
                            VStack(alignment: .leading, spacing: 4) {
                                StatusPill(text: broadcastLabel(banner.kind), color: .stagedAmber)
                                Text(banner.subject)
                                    .font(.headline)
                                    .fixedSize(horizontal: false, vertical: true)
                                Text(banner.lastMessagePreview)
                                    .font(.subheadline)
                                    .foregroundStyle(Color.stagedSecondaryText)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .padding(.vertical, 2)
                        }
                        .listRowBackground(Color.stagedCard)
                        .listRowSeparator(.hidden)
                    }
                    Section {
                        Text("\(mailbox.unreadCount) unread")
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    .listRowBackground(Color.stagedCard)
                    .listRowSeparator(.hidden)
                    Section {
                        if mailbox.threads.isEmpty {
                            Text("No messages yet.")
                                .font(.body)
                        } else {
                            ForEach(mailbox.threads, id: \.id) { thread in
                                NavigationLink(value: thread.id) {
                                    mailboxRow(thread)
                                }
                            }
                        }
                    } header: {
                        Text(mailbox.orgName)
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }
                .scrollContentBackground(.hidden)
                .stagedScreenBackground()
            } else if isLoading {
                ProgressView("Loading mailbox")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .stagedScreenBackground()
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .stagedScreenBackground()
            } else {
                Text("No messages yet.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .stagedScreenBackground()
            }
        }
    }

    private func mailboxRow(_ thread: MailboxThread) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Circle()
                .fill(thread.isUnread ? Color.stagedAmber : Color.clear)
                .frame(width: 8, height: 8)
                .padding(.top, 6)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                ViewThatFits(in: .horizontal) {
                    HStack {
                        Text(thread.subject)
                            .font(.body.weight(thread.isUnread ? .semibold : .regular))
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        if thread.kind != "direct" {
                            StatusPill(text: broadcastLabel(thread.kind), color: .stagedAmber)
                        }
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        Text(thread.subject)
                            .font(.body.weight(thread.isUnread ? .semibold : .regular))
                            .fixedSize(horizontal: false, vertical: true)
                        if thread.kind != "direct" {
                            StatusPill(text: broadcastLabel(thread.kind), color: .stagedAmber)
                        }
                    }
                }
                Text(thread.lastMessagePreview)
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .fixedSize(horizontal: false, vertical: true)
                Text("\(thread.createdByName) · \(thread.lastMessageAt)")
                    .font(.caption)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.vertical, 4)
        .padding(.horizontal, 4)
        .background(Color.stagedCard)
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(Color.stagedGlassStrokeTop, lineWidth: 1)
        }
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }

    private func pinnedBroadcast(in mailbox: Mailbox) -> MailboxThread? {
        mailbox.threads.first { thread in
            thread.kind.contains("announcement") || thread.kind == "signup_sheet"
        }
    }

    private func broadcastLabel(_ kind: String) -> String {
        switch kind {
        case "class_announcement":
            return "Class"
        case "production_announcement":
            return "Production"
        case "org_announcement":
            return "Broadcast"
        case "signup_sheet":
            return "Signup"
        default:
            return "Broadcast"
        }
    }

    /// Opens a push or `openbackstage-native://mailbox/<id>` target, then clears it
    /// so a back swipe returns to the inbox instead of pushing the same thread again.
    private func openTargetThread(_ threadId: Int?) {
        guard let threadId, threadId > 0 else { return }
        if navigationPath != [threadId] {
            navigationPath = [threadId]
        }
        guard targetThreadId == threadId else { return }
        onConsumedTargetThread()
    }

    @MainActor
    private func reload() async {
        let showSpinner = mailbox == nil
        if showSpinner { isLoading = true }
        defer { if showSpinner { isLoading = false } }
        let cacheKey = OfflineStore.CacheKey.mailbox(tenant: model.currentTenant)
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.mailbox()
            }
            guard !Task.isCancelled else { return }
            mailbox = loaded
            isOffline = false
            errorMessage = nil
            try? model.offlineStore.save(loaded, key: cacheKey)

            #if canImport(UserNotifications)
            try? await UNUserNotificationCenter.current().setBadgeCount(loaded.unreadCount)
            #endif
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: Mailbox = try? model.offlineStore.load(cacheKey)
            {
                mailbox = cached
                isOffline = true
                errorMessage = nil
            } else {
                errorMessage = model.message(for: error)
            }
        }
    }
}

private struct MailboxThreadScreen: View {
    @ObservedObject var model: AppModel
    let threadId: Int

    @State private var detail: MailboxThreadDetail?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var replyText = ""
    @State private var isSending = false

    var body: some View {
        Group {
            if let detail {
                List {
                    Section {
                        if detail.messages.isEmpty {
                            Text("No messages in this thread.")
                                .font(.body)
                        } else {
                            ForEach(detail.messages, id: \.id) { message in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(message.senderName)
                                        .font(.subheadline.weight(.semibold))
                                    Text(message.body)
                                        .font(.body)
                                    Text(message.createdAt)
                                        .font(.caption)
                                        .foregroundStyle(Color.stagedSecondaryText)
                                }
                            }
                        }
                    } header: {
                        Text(detail.thread.subject)
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    if !detail.signupSheets.isEmpty {
                        Section {
                            ForEach(detail.signupSheets, id: \.id) { sheet in
                                SignupSheetBlock(
                                    sheet: sheet,
                                    isBusy: isSending,
                                    onToggle: { slot in
                                        Task { await toggle(slot) }
                                    }
                                )
                            }
                        } header: {
                            Text("Signups")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(Color.stagedSecondaryText)
                        }
                    }
                    Section {
                        if detail.canReply {
                            TextField(
                                "Write a reply",
                                text: $replyText,
                                prompt: Text("Write a reply").foregroundColor(Color.stagedSecondaryText),
                                axis: .vertical
                            )
                            .font(.body)
                            .lineLimit(3...6)
                            Button {
                                Task { await sendReply() }
                            } label: {
                                Text("Send reply")
                                    .font(.body.weight(.semibold))
                                    .frame(minHeight: 44, alignment: .leading)
                            }
                            .disabled(isSending)
                        } else {
                            Text(detail.replyDisabledReason ?? "Replies are turned off for this thread.")
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                        }
                    } header: {
                        Text("Reply")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    if let errorMessage, !errorMessage.isEmpty {
                        Section {
                            Text(errorMessage)
                                .font(.body)
                                .foregroundStyle(Color.stagedLiveRed)
                        }
                    }
                }
            } else if isLoading {
                ProgressView("Loading thread")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Text("This thread is empty.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .navigationTitle("Thread")
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        let showSpinner = detail == nil
        if showSpinner { isLoading = true }
        defer { if showSpinner { isLoading = false } }
        let cacheKey = OfflineStore.CacheKey.thread(tenant: model.currentTenant, threadId: threadId)
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.thread(id: threadId)
            }
            guard !Task.isCancelled else { return }
            detail = loaded
            errorMessage = nil
            try? model.offlineStore.save(loaded, key: cacheKey)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: MailboxThreadDetail = try? model.offlineStore.load(cacheKey)
            {
                detail = cached
                errorMessage = "Offline — showing cached thread."
            } else {
                errorMessage = model.message(for: error)
            }
        }
    }

    @MainActor
    private func sendReply() async {
        let text = replyText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        isSending = true
        defer { isSending = false }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.reply(threadId: threadId, body: text)
            }
            replyText = ""
            await reload()
        } catch is CancellationError {
            return
        } catch {
            if OfflineMonitor.isNetworkError(error) {
                try? model.offlineStore.enqueue(.reply(threadId: threadId, body: text))
                replyText = ""
                errorMessage = "Offline — reply queued to send when online."
            } else {
                errorMessage = model.message(for: error)
            }
        }
    }

    @MainActor
    private func toggle(_ slot: SignupSlot) async {
        isSending = true
        defer { isSending = false }
        do {
            let client = model.client
            let slotId = slot.id
            if slot.filled {
                _ = try await model.authorized {
                    try await client.unclaimSlot(slotId: slotId)
                }
            } else {
                _ = try await model.authorized {
                    try await client.claimSlot(slotId: slotId)
                }
            }
            await reload()
        } catch is CancellationError {
            return
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

private struct SignupSheetBlock: View {
    let sheet: SignupSheet
    let isBusy: Bool
    let onToggle: (SignupSlot) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(sheet.title)
                .font(.headline)
            if sheet.slots.isEmpty {
                Text("No signup slots.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                ForEach(sheet.slots, id: \.id) { slot in
                    Button {
                        onToggle(slot)
                    } label: {
                        Text(slot.filled ? "Unclaim \(slot.label)" : "Claim \(slot.label)")
                            .font(.body)
                            .frame(minHeight: 44, alignment: .leading)
                    }
                    .disabled(isBusy)
                }
            }
        }
    }
}

extension MailboxView where TopBar == EmptyView {
    init(
        model: AppModel,
        targetThreadId: Int? = nil,
        onConsumedTargetThread: @escaping () -> Void = {}
    ) {
        self.init(
            model: model,
            targetThreadId: targetThreadId,
            onConsumedTargetThread: onConsumedTargetThread,
            usesInlineTitle: false,
            topBar: { EmptyView() }
        )
    }
}
