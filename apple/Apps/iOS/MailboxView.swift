import OpenBackstageCore
import SwiftUI
import UIKit
#if canImport(UserNotifications)
import UserNotifications
#endif

private enum MailboxFilter: String, CaseIterable, Identifiable {
    case all
    case unread

    var id: String { rawValue }
}

struct MailboxView<TopBar: View>: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme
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
    @State private var selectedFilter: MailboxFilter = .all

    private var paperBackground: Color {
        colorScheme == .dark ? Color(stagedHex: "0B0B0D") : Color(stagedHex: "FAF9F6")
    }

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
                .toolbarBackground(.ultraThinMaterial, for: .navigationBar)
                .toolbarBackground(.visible, for: .navigationBar)
                .toolbarBackground(Color.stagedCard, for: .tabBar)
                .toolbarBackground(.visible, for: .tabBar)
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
                .navigationBarTitleDisplayMode(.inline)
        }
    }

    @ViewBuilder
    private var mailboxList: some View {
        Group {
            if let mailbox {
                let threads = filteredThreads(in: mailbox)
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        // Subtle workspace eyebrow + compact segmented filter
                        VStack(alignment: .leading, spacing: 10) {
                            if !mailbox.orgName.isEmpty {
                                Text(mailbox.orgName.uppercased())
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(Color.stagedSecondaryText)
                                    .fixedSize(horizontal: false, vertical: true)
                            }

                            Picker("Filter messages", selection: $selectedFilter) {
                                Text("All").tag(MailboxFilter.all)
                                Text(mailbox.unreadCount > 0 ? "Unread (\(mailbox.unreadCount))" : "Unread")
                                    .tag(MailboxFilter.unread)
                            }
                            .pickerStyle(.segmented)
                            .accessibilityIdentifier("mailbox.filter.segmented")
                        }
                        .padding(.horizontal, 16)
                        .padding(.top, 8)
                        .padding(.bottom, 12)

                        if isOffline {
                            Text("Offline — showing cached messages.")
                                .font(.footnote.weight(.medium))
                                .foregroundStyle(Color.stagedSecondaryText)
                                .padding(.horizontal, 16)
                                .padding(.bottom, 10)
                        }

                        if let banner = pinnedBroadcast(in: mailbox) {
                            pinnedBroadcastBanner(banner)
                                .padding(.horizontal, 16)
                                .padding(.bottom, 12)
                        }

                        Divider()
                            .opacity(colorScheme == .dark ? 0.55 : 0.7)

                        if threads.isEmpty {
                            Text(selectedFilter == .unread ? "You're all caught up." : "No messages yet.")
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                                .frame(maxWidth: .infinity, alignment: .center)
                                .padding(.vertical, 48)
                                .padding(.horizontal, 24)
                        } else {
                            ForEach(threads, id: \.id) { thread in
                                NavigationLink(value: thread.id) {
                                    mailboxRow(thread)
                                }
                                .buttonStyle(.plain)

                                Divider()
                                    .padding(.leading, 68)
                                    .opacity(colorScheme == .dark ? 0.45 : 0.6)
                            }
                        }

                        Color.clear
                            .frame(height: 24)
                            .accessibilityHidden(true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .stagedTabBarClearance()
                .background(paperBackground.ignoresSafeArea())
            } else if isLoading {
                ProgressView("Loading mailbox")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(paperBackground.ignoresSafeArea())
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(paperBackground.ignoresSafeArea())
            } else {
                Text("No messages yet.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(paperBackground.ignoresSafeArea())
            }
        }
    }

    private func pinnedBroadcastBanner(_ banner: MailboxThread) -> some View {
        NavigationLink(value: banner.id) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "megaphone.fill")
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedAmber)
                    .padding(.top, 2)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(broadcastLabel(banner.kind).uppercased())
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.stagedAmber)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        Text(MailboxTimestampFormatter.format(banner.lastMessageAt))
                            .font(.caption)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    Text(banner.subject)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(banner.lastMessagePreview)
                        .font(.footnote)
                        .foregroundStyle(Color.stagedSecondaryText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.stagedAmber.opacity(colorScheme == .dark ? 0.14 : 0.09))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Color.stagedAmber.opacity(0.28), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func mailboxRow(_ thread: MailboxThread) -> some View {
        HStack(alignment: .top, spacing: 12) {
            // Leading circular initials avatar (40pt) with small amber unread dot
            ZStack(alignment: .topLeading) {
                MailboxAvatarView(name: thread.createdByName, kind: thread.kind)
                if thread.isUnread {
                    Circle()
                        .fill(Color.stagedAmber)
                        .frame(width: 9, height: 9)
                        .overlay(
                            Circle()
                                .stroke(paperBackground, lineWidth: 1.5)
                        )
                        .offset(x: -2, y: -1)
                        .accessibilityLabel("Unread")
                }
            }
            .padding(.top, 2)

            VStack(alignment: .leading, spacing: 3) {
                // Top row: Sender Name + formatted short timestamp
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(thread.createdByName.isEmpty ? "Staged Member" : thread.createdByName)
                            .font(.body.weight(thread.isUnread ? .semibold : .regular))
                            .foregroundStyle(.primary)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        Text(MailboxTimestampFormatter.format(thread.lastMessageAt))
                            .font(.caption)
                            .foregroundStyle(thread.isUnread ? Color.stagedAmber : Color.stagedSecondaryText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(thread.createdByName.isEmpty ? "Staged Member" : thread.createdByName)
                            .font(.body.weight(thread.isUnread ? .semibold : .regular))
                            .foregroundStyle(.primary)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(MailboxTimestampFormatter.format(thread.lastMessageAt))
                            .font(.caption)
                            .foregroundStyle(thread.isUnread ? Color.stagedAmber : Color.stagedSecondaryText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                // Middle row: Subject (+ subtle badge when announcement/signup)
                HStack(alignment: .center, spacing: 6) {
                    Text(thread.subject)
                        .font(.subheadline.weight(thread.isUnread ? .semibold : .medium))
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                    if thread.kind != "direct" {
                        Text(broadcastLabel(thread.kind))
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.stagedAmber)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.stagedAmber.opacity(colorScheme == .dark ? 0.20 : 0.12))
                            .clipShape(Capsule())
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                // Bottom row: Single-line message preview
                Text(thread.lastMessagePreview)
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }

    private func filteredThreads(in mailbox: Mailbox) -> [MailboxThread] {
        switch selectedFilter {
        case .all:
            return mailbox.threads
        case .unread:
            return mailbox.threads.filter(\.isUnread)
        }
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

// MARK: - Timestamp Formatter

enum MailboxTimestampFormatter {
    private static let isoWithFractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let isoBasic: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "h:mm a"
        return formatter
    }()

    private static let sameYearFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "MMM d"
        return formatter
    }()

    private static let otherYearFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "MMM d, yyyy"
        return formatter
    }()

    static func format(_ raw: String, now: Date = Date(), calendar: Calendar = .current) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        guard let date = parseISO8601(trimmed) else {
            // Never expose raw T...Z ISO strings
            if trimmed.contains("T") && trimmed.contains("Z") {
                return "Recently"
            }
            return trimmed
        }

        if calendar.isDate(date, inSameDayAs: now) {
            return timeFormatter.string(from: date)
        }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now),
           calendar.isDate(date, inSameDayAs: yesterday)
        {
            return "Yesterday"
        }
        if calendar.component(.year, from: date) == calendar.component(.year, from: now) {
            return sameYearFormatter.string(from: date)
        }
        return otherYearFormatter.string(from: date)
    }

    private static func parseISO8601(_ value: String) -> Date? {
        if let date = isoWithFractional.date(from: value) {
            return date
        }
        return isoBasic.date(from: value)
    }
}

// MARK: - Circular Initials Avatar

private struct MailboxAvatarView: View {
    let name: String
    let kind: String
    @Environment(\.colorScheme) private var colorScheme
    @ScaledMetric(relativeTo: .subheadline) private var avatarSize: CGFloat = 40

    private var initials: String {
        let parts = name
            .split(whereSeparator: { $0.isWhitespace })
            .prefix(2)
            .compactMap { $0.first }
        let value = String(parts).uppercased()
        return value.isEmpty ? "S" : value
    }

    private var tintColor: Color {
        if kind != "direct" {
            return .stagedAmber
        }
        let palette: [Color] = [.stagedAccent, .stagedEmerald, .stagedAmber, .indigo, .teal]
        let hash = abs(name.unicodeScalars.reduce(0) { $0 &+ Int($1.value) })
        return palette[hash % palette.count]
    }

    var body: some View {
        Text(initials)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(tintColor)
            .frame(width: avatarSize, height: avatarSize)
            .background(tintColor.opacity(colorScheme == .dark ? 0.22 : 0.14))
            .clipShape(Circle())
            .accessibilityHidden(true)
    }
}

// MARK: - Thread Detail View (iMessage-style Bubbles + Frosted Composer)

private struct MailboxThreadScreen: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme
    let threadId: Int

    @State private var detail: MailboxThreadDetail?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var replyText = ""
    @State private var isSending = false
    @State private var reactionsByMessageId: [Int: [String]] = [:]

    private let quickReactionEmojis = ["❤️", "👍", "👎", "😂", "‼️", "❓"]

    private var paperBackground: Color {
        colorScheme == .dark ? Color(stagedHex: "0B0B0D") : Color(stagedHex: "FAF9F6")
    }

    var body: some View {
        Group {
            if let detail {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        if let errorMessage, !errorMessage.isEmpty {
                            Text(errorMessage)
                                .font(.footnote)
                                .foregroundStyle(Color.stagedLiveRed)
                                .padding(.horizontal, 16)
                        }

                        if detail.messages.isEmpty {
                            Text("No messages in this thread.")
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 32)
                        } else {
                            ForEach(detail.messages, id: \.id) { message in
                                messageBubble(message)
                            }
                        }

                        if !detail.signupSheets.isEmpty {
                            VStack(alignment: .leading, spacing: 12) {
                                Text("SIGNUPS")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(Color.stagedSecondaryText)
                                    .fixedSize(horizontal: false, vertical: true)
                                ForEach(detail.signupSheets, id: \.id) { sheet in
                                    SignupSheetBlock(
                                        sheet: sheet,
                                        isBusy: isSending,
                                        onToggle: { slot in
                                            Task { await toggle(slot) }
                                        }
                                    )
                                    .padding(14)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(Color.stagedCard)
                                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                }
                            }
                            .padding(.top, 8)
                        }

                        Color.clear
                            .frame(height: 24)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 12)
                }
                .background(paperBackground.ignoresSafeArea())
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    composerBar(detail: detail)
                }
            } else if isLoading {
                ProgressView("Loading thread")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(paperBackground.ignoresSafeArea())
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(paperBackground.ignoresSafeArea())
            } else {
                Text("This thread is empty.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(paperBackground.ignoresSafeArea())
            }
        }
        .navigationTitle(detail?.thread.subject ?? "Thread")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .toolbarBackground(.ultraThinMaterial, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            loadReactions()
            await reload()
        }
    }

    private func isOutgoing(_ message: MailboxMessage) -> Bool {
        let sender = message.senderName.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let viewerName = model.session?.name?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        let viewerEmail = model.session?.email?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        return (!viewerName.isEmpty && sender == viewerName) || (!viewerEmail.isEmpty && sender == viewerEmail)
    }

    private func messageBubble(_ message: MailboxMessage) -> some View {
        let outgoing = isOutgoing(message)
        let reactions = reactionsByMessageId[message.id] ?? []
        return VStack(alignment: outgoing ? .trailing : .leading, spacing: 4) {
            if !outgoing {
                Text(message.senderName)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.stagedSecondaryText)
                    .padding(.leading, 4)
            }

            HStack {
                if outgoing { Spacer(minLength: 48) }

                Text(message.body)
                    .font(.body)
                    .foregroundStyle(outgoing ? Color.white : Color.primary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(
                        outgoing
                            ? Color.stagedAccentFill
                            : (colorScheme == .dark ? Color(stagedHex: "1C1C1E") : Color(stagedHex: "ECEBE6"))
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .contextMenu {
                        Section("React") {
                            ForEach(quickReactionEmojis, id: \.self) { emoji in
                                let isActive = reactions.contains(emoji)
                                Button {
                                    toggleReaction(emoji, for: message.id)
                                } label: {
                                    Label(isActive ? "\(emoji) Remove" : emoji, systemImage: isActive ? "checkmark" : "face.smiling")
                                }
                            }
                        }
                        Divider()
                        Button {
                            UIPasteboard.general.string = message.body
                        } label: {
                            Label("Copy", systemImage: "doc.on.doc")
                        }
                    }

                if !outgoing { Spacer(minLength: 48) }
            }

            if !reactions.isEmpty {
                HStack(spacing: 4) {
                    ForEach(reactions, id: \.self) { emoji in
                        Button {
                            toggleReaction(emoji, for: message.id)
                        } label: {
                            Text(emoji)
                                .font(.caption)
                                .padding(.horizontal, 7)
                                .padding(.vertical, 3)
                                .background(
                                    colorScheme == .dark ? Color(stagedHex: "2C2C2E") : Color.white,
                                    in: Capsule()
                                )
                                .overlay(
                                    Capsule()
                                        .stroke(Color.primary.opacity(0.1), lineWidth: 0.75)
                                )
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove \(emoji) reaction")
                    }
                }
                .padding(.horizontal, 4)
            }

            Text(MailboxTimestampFormatter.format(message.createdAt))
                .font(.caption2)
                .foregroundStyle(Color.stagedSecondaryText)
                .padding(.horizontal, 4)
        }
        .frame(maxWidth: .infinity, alignment: outgoing ? .trailing : .leading)
    }

    private var reactionsStorageKey: String {
        "staged.mailboxReactions.\(threadId)"
    }

    private func loadReactions() {
        guard let data = UserDefaults.standard.data(forKey: reactionsStorageKey),
              let decoded = try? JSONDecoder().decode([String: [String]].self, from: data)
        else { return }
        var loaded: [Int: [String]] = [:]
        for (key, value) in decoded {
            if let id = Int(key), !value.isEmpty {
                loaded[id] = value
            }
        }
        reactionsByMessageId = loaded
    }

    private func saveReactions() {
        let stringKeyed = Dictionary(uniqueKeysWithValues: reactionsByMessageId.map { (String($0.key), $0.value) })
        if let data = try? JSONEncoder().encode(stringKeyed) {
            UserDefaults.standard.set(data, forKey: reactionsStorageKey)
        }
    }

    private func toggleReaction(_ emoji: String, for messageId: Int) {
        var current = reactionsByMessageId[messageId] ?? []
        if let index = current.firstIndex(of: emoji) {
            current.remove(at: index)
        } else {
            current.append(emoji)
        }
        withAnimation(.easeInOut(duration: 0.16)) {
            if current.isEmpty {
                reactionsByMessageId.removeValue(forKey: messageId)
            } else {
                reactionsByMessageId[messageId] = current
            }
        }
        saveReactions()
    }

    @ViewBuilder
    private func composerBar(detail: MailboxThreadDetail) -> some View {
        if detail.canReply {
            HStack(alignment: .bottom, spacing: 10) {
                TextField(
                    "Write a reply",
                    text: $replyText,
                    prompt: Text("Write a reply").foregroundColor(Color.stagedSecondaryText),
                    axis: .vertical
                )
                .font(.body)
                .lineLimit(1...5)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(
                    colorScheme == .dark ? Color(stagedHex: "1C1C1E") : Color.white,
                    in: RoundedRectangle(cornerRadius: 20, style: .continuous)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 20, style: .continuous)
                        .stroke(Color.primary.opacity(0.12), lineWidth: 1)
                )

                Button {
                    Task { await sendReply() }
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.title)
                        .foregroundStyle(
                            replyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSending
                                ? Color.stagedSecondaryText.opacity(0.45)
                                : Color.stagedAccentFill
                        )
                        .frame(minWidth: 44, minHeight: 44)
                }
                .disabled(replyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSending)
                .accessibilityLabel("Send reply")
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(.ultraThinMaterial)
            .overlay(alignment: .top) {
                Divider().opacity(0.5)
            }
        } else {
            Text(detail.replyDisabledReason ?? "Replies are turned off for this thread.")
                .font(.footnote)
                .foregroundStyle(Color.stagedSecondaryText)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) {
                    Divider().opacity(0.5)
                }
        }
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
