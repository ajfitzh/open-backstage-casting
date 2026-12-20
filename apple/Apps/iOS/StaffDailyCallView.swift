import OpenBackstageCore
import SwiftUI

/// Staff daily call schedule overview shell (TASK-117).
struct StaffDailyCallView: View {
    let events: [DailyCallEventDTO]

    var body: some View {
        List {
            if events.isEmpty {
                Text("No upcoming events scheduled.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(events) { event in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(event.title)
                            .font(.headline)
                        HStack(spacing: 8) {
                            Text(event.eventDate)
                            if let startTime = event.startTime {
                                Text(startTime)
                            }
                            if let location = event.location, !location.isEmpty {
                                Text("• \(location)")
                            }
                        }
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 2)
                }
            }
        }
        .navigationTitle("Daily Call")
    }
}
