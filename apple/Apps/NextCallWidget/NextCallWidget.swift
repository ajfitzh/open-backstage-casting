import OpenBackstageCore
import SwiftUI
import WidgetKit

/// Next Call Home Screen widget (TASK-101).
/// Reads `NextCallWidgetSnapshot` JSON from the shared App Group once enabled in Xcode signing.
struct NextCallEntry: TimelineEntry {
    let date: Date
    let snapshot: NextCallWidgetSnapshot
}

struct NextCallProvider: TimelineProvider {
    private static let placeholderSnapshot = NextCallWidgetSnapshot(
        title: "Full Cast Rehearsal",
        location: "Main Stage",
        startsAtISO8601: "2026-12-20T18:00:00Z"
    )

    func placeholder(in context: Context) -> NextCallEntry {
        NextCallEntry(date: .now, snapshot: Self.placeholderSnapshot)
    }

    func getSnapshot(in context: Context, completion: @escaping (NextCallEntry) -> Void) {
        completion(NextCallEntry(date: .now, snapshot: loadSnapshot() ?? Self.placeholderSnapshot))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NextCallEntry>) -> Void) {
        let entry = NextCallEntry(date: .now, snapshot: loadSnapshot() ?? Self.placeholderSnapshot)
        let nextRefresh = Calendar.current.date(byAdding: .minute, value: 30, to: .now) ?? .now.addingTimeInterval(1800)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }

    private func loadSnapshot() -> NextCallWidgetSnapshot? {
        guard
            let defaults = UserDefaults(suiteName: "group.org.openbackstage.ios"),
            let data = defaults.data(forKey: "nextCallWidgetSnapshot")
        else {
            return nil
        }
        return try? JSONDecoder().decode(NextCallWidgetSnapshot.self, from: data)
    }
}

struct NextCallWidgetEntryView: View {
    var entry: NextCallProvider.Entry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("NEXT CALL")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.secondary)
            Text(entry.snapshot.title)
                .font(.headline)
                .lineLimit(2)
            if let location = entry.snapshot.location, !location.isEmpty {
                Text(location)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding()
        .containerBackground(.fill.tertiary, for: .widget)
    }
}

@main
struct NextCallWidget: Widget {
    let kind = "NextCallWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: NextCallProvider()) { entry in
            NextCallWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Next Call")
        .description("Shows your next upcoming rehearsal or performance call.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
