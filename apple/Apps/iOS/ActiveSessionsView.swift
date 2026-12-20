import OpenBackstageCore
import SwiftUI

/// Active session list and remote sign-out shell (TASK-142).
struct ActiveSessionsView: View {
    let sessions: [ActiveSessionDTO]

    var body: some View {
        List {
            if sessions.isEmpty {
                Text("No active sessions.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(sessions) { session in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(session.deviceLabel)
                                .font(.headline)
                            Text(session.lastSeenAt)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        if session.isCurrent {
                            Text("This device")
                                .font(.caption)
                                .foregroundStyle(.green)
                        }
                    }
                }
            }
        }
        .navigationTitle("Active Sessions")
    }
}
