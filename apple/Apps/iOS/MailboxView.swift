import OpenBackstageCore
import SwiftUI
#if canImport(UserNotifications)
import UserNotifications
#endif

struct MailboxView: View {
    @ObservedObject var model: AppModel
    var targetThreadId: Int?
    var onConsumedTargetThread: () -> Void = {}

    @State private var mailbox: Mailbox?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isShowingCompose = false
    @State private var isOffline = false
    @State private var navigationPath: [Int] = []

    var body: some View {
        NavigationStack(path: $navigationPath) {
            mailboxList
                .navigationTitle("Mailbox")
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
    private var mailboxList: some View {
        Group {
            if let mailbox {
                List {
                    if isOffline {
                        Section {
                            Text("Offline — showing cached data.")
                                .foregroundStyle(.secondary)
                        }
                    }
                    if let banner = pinnedBroadcast(in: mailbox) {
                        Section {
                            VStack(alignment: .leading, spacing: 6) {
                                StatusPill(text: broadcastLabel(banner.kind), color: .stagedAmber)
                                Text(banner.subject)
                                    .font(.headline)
                                Text(banner.lastMessagePreview)
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(2)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                    Section {
                        Text("\(mailbox.unreadCount) unread")
                            .foregroundStyle(.secondary)
                    }
                    Section(mailbox.orgName) {
                        if mailbox.threads.isEmpty {
                            Text("No messages yet.")
                        } else {
                            ForEach(mailbox.threads, id: \.id) { thread in
                                NavigationLink(value: thread.id) {
                                    mailboxRow(thread)
                                }
                            }
                        }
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
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .stagedScreenBackground()
            } else {
                Text("No messages yet.")
                    .foregroundStyle(.secondary)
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
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(thread.subject)
                        .fontWeight(thread.isUnread ? .semibold : .regular)
                    Spacer()
                    if thread.kind != "direct" {
                        StatusPill(text: broadcastLabel(thread.kind), color: .stagedAmber)
                    }
                }
                Text(thread.lastMessagePreview)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                Text("\(thread.createdByName) · \(thread.lastMessageAt)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 6)
        .padding(.horizontal, 4)
        .background(Color.stagedCard)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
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
                    Section(detail.thread.subject) {
                        if detail.messages.isEmpty {
                            Text("No messages in this thread.")
                        } else {
                            ForEach(detail.messages, id: \.id) { message in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(message.senderName)
                                        .font(.subheadline.weight(.semibold))
                                    Text(message.body)
                                    Text(message.createdAt)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    if !detail.signupSheets.isEmpty {
                        Section("Signups") {
                            ForEach(detail.signupSheets, id: \.id) { sheet in
                                SignupSheetBlock(
                                    sheet: sheet,
                                    isBusy: isSending,
                                    onToggle: { slot in
                                        Task { await toggle(slot) }
                                    }
                                )
                            }
                        }
                    }
                    Section("Reply") {
                        if detail.canReply {
                            TextField("Write a reply", text: $replyText, axis: .vertical)
                                .lineLimit(3...6)
                            Button("Send reply") {
                                Task { await sendReply() }
                            }
                            .disabled(isSending || replyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        } else {
                            Text(detail.replyDisabledReason ?? "Replies are turned off for this thread.")
                                .foregroundStyle(.secondary)
                        }
                    }
                    if let errorMessage, !errorMessage.isEmpty {
                        Section {
                            Text(errorMessage)
                                .foregroundStyle(.red)
                        }
                    }
                }
            } else if isLoading {
                ProgressView("Loading thread")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Text("This thread is empty.")
                    .foregroundStyle(.secondary)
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
                    .foregroundStyle(.secondary)
            } else {
                ForEach(sheet.slots, id: \.id) { slot in
                    Button(slot.filled ? "Unclaim \(slot.label)" : "Claim \(slot.label)") {
                        onToggle(slot)
                    }
                    .disabled(isBusy)
                }
            }
        }
    }
}
