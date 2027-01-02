import OpenBackstageCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct ScheduleView: View {
    @ObservedObject var model: AppModel

    @State private var schedule: Schedule?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var isOffline = false
    @State private var shareItem: CalendarShareItem?

    var body: some View {
        Group {
            if let schedule {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if isOffline {
                            Text("Offline — showing cached data.")
                                .font(.subheadline)
                                .foregroundStyle(Color.stagedSecondaryText)
                                .stagedCardStyle()
                        }

                        if model.availableProductions.count > 1 {
                            ProductionSwitcherBar(model: model)
                        }

                        if let productionId = schedule.productionId {
                            productionCard(productionId)
                        }

                        calendarSubscribeCard(schedule)

                        callBoard(schedule)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 16)
                    .padding(.bottom, 28)
                }
            } else if isLoading {
                ProgressView("Loading schedule")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .multilineTextAlignment(.center)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Text("No calls on the board.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .stagedScreenBackground()
        .navigationTitle("Schedule")
        .stagedProfileToolbar(model: model)
        .refreshable { await reload() }
        .task { await reload() }
        .sheet(item: $shareItem) { item in
            CalendarShareSheet(url: item.url)
        }
    }

    private func productionCard(_ productionId: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Production")
                    .font(.headline)
                Spacer()
                StatusPill(text: "Call Board", color: .stagedAmber)
            }
            Text("Production \(productionId)")
                .font(.subheadline)
                .foregroundStyle(Color.stagedSecondaryText)
        }
        .stagedCardStyle()
    }

    private func calendarSubscribeCard(_ schedule: Schedule) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "calendar.badge.plus")
                    .font(.title3)
                    .foregroundStyle(Color.stagedAmber)
                    .frame(width: 28)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Apple Calendar")
                        .font(.headline)
                    Text("Subscribe to keep rehearsals and calls synced in Apple Calendar.")
                        .font(.subheadline)
                        .foregroundStyle(Color.stagedSecondaryText)
                }
                Spacer(minLength: 0)
            }
            Button {
                shareCalendar(schedule)
            } label: {
                Label("Subscribe", systemImage: "square.and.arrow.up")
                    .font(.body.weight(.semibold))
            }
            .buttonStyle(StagedTintedPillButtonStyle(tone: .amber))
            .disabled(schedule.items.isEmpty)
        }
        .stagedCardStyle()
    }

    @ViewBuilder
    private func filteredItems(_ schedule: Schedule) -> [Rehearsal] {
        guard let activeId = model.activeProductionId else { return schedule.items }
        return schedule.items.filter { $0.productionId == activeId }
    }

    private func callBoard(_ schedule: Schedule) -> some View {
        let items = filteredItems(schedule)
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Call Board")
                    .font(.headline)
                Spacer()
                StatusPill(
                    text: items.isEmpty ? "Clear" : "\(items.count) calls",
                    color: items.isEmpty ? .stagedSecondaryText : .stagedAmber
                )
            }

            if items.isEmpty {
                Text(
                    model.activeProductionTitle.map { "No calls on the board for \($0)." }
                        ?? "No calls on the board."
                )
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                ForEach(groupedCalls(items), id: \.date) { group in
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text(formattedDate(group.date))
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            if group.date == todayStamp {
                                StatusPill(text: "Today", color: .stagedAmber)
                            }
                        }
                        ForEach(group.items, id: \.eventId) { rehearsal in
                            CallBoardRow(rehearsal: rehearsal, isToday: group.date == todayStamp)
                        }
                    }
                }
            }
        }
        .stagedCardStyle()
    }

    private func groupedCalls(_ items: [Rehearsal]) -> [CallBoardDateGroup] {
        let grouped = Dictionary(grouping: items, by: \.eventDate)
        return grouped.keys.sorted().map { date in
            CallBoardDateGroup(
                date: date,
                items: (grouped[date] ?? []).sorted { lhs, rhs in
                    if lhs.startTime == rhs.startTime {
                        return lhs.eventId < rhs.eventId
                    }
                    return lhs.startTime < rhs.startTime
                }
            )
        }
    }

    private var todayStamp: String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: Date())
    }

    private func formattedDate(_ raw: String) -> String {
        let parser = DateFormatter()
        parser.calendar = Calendar(identifier: .gregorian)
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(secondsFromGMT: 0)
        parser.dateFormat = "yyyy-MM-dd"
        guard let date = parser.date(from: raw) else { return raw }
        let display = DateFormatter()
        display.dateFormat = "EEEE, MMM d"
        return display.string(from: date)
    }

    private func shareCalendar(_ schedule: Schedule) {
        let ics = calendarICS(from: schedule)
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("staged-call-board.ics")
        do {
            try ics.write(to: url, atomically: true, encoding: .utf8)
            shareItem = CalendarShareItem(url: url)
        } catch {
            errorMessage = "Could not prepare the calendar file."
        }
    }

    private func calendarICS(from schedule: Schedule) -> String {
        var lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Staged//Call Board//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "X-WR-CALNAME:Staged Call Board",
        ]
        for item in schedule.items {
            let start = icsStamp(date: item.eventDate, time: item.startTime)
            let end = icsStamp(date: item.eventDate, time: item.endTime)
            let summary = escapeICS("\(item.productionTitle) · \(item.eventType)")
            let location = escapeICS(item.location)
            lines.append(contentsOf: [
                "BEGIN:VEVENT",
                "UID:event-\(item.eventId)@staged",
                "DTSTAMP:\(start)",
                "DTSTART:\(start)",
                "DTEND:\(end)",
                "SUMMARY:\(summary)",
                "LOCATION:\(location)",
                "END:VEVENT",
            ])
        }
        lines.append("END:VCALENDAR")
        return lines.joined(separator: "\r\n") + "\r\n"
    }

    private func icsStamp(date: String, time: String) -> String {
        let datePart = date.replacingOccurrences(of: "-", with: "")
        let digits = time.filter(\.isNumber)
        let timePart: String
        if digits.count >= 4 {
            timePart = String(digits.prefix(4))
        } else {
            timePart = String(repeating: "0", count: 4 - digits.count) + digits
        }
        return "\(datePart)T\(timePart)00"
    }

    private func escapeICS(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: ";", with: "\\;")
            .replacingOccurrences(of: ",", with: "\\,")
            .replacingOccurrences(of: "\n", with: "\\n")
    }

    @MainActor
    private func reload() async {
        let showSpinner = schedule == nil
        if showSpinner { isLoading = true }
        defer { if showSpinner { isLoading = false } }
        let cacheKey = OfflineStore.CacheKey.schedule(tenant: model.currentTenant, productionId: nil)
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.schedule()
            }
            guard !Task.isCancelled else { return }
            schedule = loaded
            isOffline = false
            errorMessage = nil
            try? model.offlineStore.save(loaded, key: cacheKey)
            let listed: [ScheduleProduction]
            if let fromApi = loaded.productions, !fromApi.isEmpty {
                listed = fromApi
            } else {
                var seen = Set<Int>()
                listed = loaded.items.compactMap { item in
                    guard seen.insert(item.productionId).inserted else { return nil }
                    let title = item.productionTitle.isEmpty ? "Production \(item.productionId)" : item.productionTitle
                    return ScheduleProduction(id: item.productionId, title: title)
                }
            }
            if !listed.isEmpty {
                model.updateAvailableProductions(listed)
            }
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if OfflineMonitor.isNetworkError(error),
               let cached: Schedule = try? model.offlineStore.load(cacheKey)
            {
                schedule = cached
                isOffline = true
                errorMessage = nil
            } else {
                errorMessage = model.message(for: error)
            }
        }
    }
}

private struct CallBoardDateGroup {
    let date: String
    let items: [Rehearsal]
}

private struct CallBoardRow: View {
    let rehearsal: Rehearsal
    let isToday: Bool
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(rehearsal.productionTitle)
                        .font(.headline)
                    Text(rehearsal.eventType)
                        .font(.subheadline)
                        .foregroundStyle(Color.stagedSecondaryText)
                }
                Spacer()
                if isToday {
                    StatusPill(text: "Today", color: .stagedAmber)
                }
            }
            HStack(spacing: 8) {
                badge(timeLabel, icon: "clock")
                if !rehearsal.location.isEmpty {
                    badge(rehearsal.location, icon: "mappin.and.ellipse")
                }
            }
            Text(calledLine)
                .font(.caption)
                .foregroundStyle(Color.stagedSecondaryText)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.stagedSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(Color.stagedGlassStrokeTop, lineWidth: 1)
        }
        .overlay(alignment: .leading) {
            if isToday {
                RoundedRectangle(cornerRadius: 2)
                    .fill(Color.stagedAmber)
                    .frame(width: 4)
                    .padding(.vertical, 10)
                    .accessibilityHidden(true)
            }
        }
    }

    private var timeLabel: String {
        "\(rehearsal.startTime)–\(rehearsal.endTime)"
    }

    private var calledLine: String {
        let names = rehearsal.calledStudents.map { student in
            student.roleName.isEmpty ? student.studentName : "\(student.studentName) (\(student.roleName))"
        }
        if names.isEmpty { return "Called: no one" }
        return "Called: \(names.joined(separator: ", "))"
    }

    private func badge(_ text: String, icon: String) -> some View {
        Label(text, systemImage: icon)
            .font(.caption.weight(.semibold))
            .foregroundStyle(StagedPillTone.amber.foreground)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(StagedPillTone.amber.background, in: Capsule())
            .overlay {
                Capsule()
                    .strokeBorder(StagedPillTone.amber.border, lineWidth: 0.75)
            }
    }
}

private struct CalendarShareItem: Identifiable {
    let id = UUID()
    let url: URL
}

private struct CalendarShareSheet: View {
    let url: URL

    var body: some View {
        #if canImport(UIKit)
        CalendarActivityView(items: [url])
        #else
        Text("Calendar sharing is available on iPhone.")
            .padding()
        #endif
    }
}

#if canImport(UIKit)
private struct CalendarActivityView: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
#endif
