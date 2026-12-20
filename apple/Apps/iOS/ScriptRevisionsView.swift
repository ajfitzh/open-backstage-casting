import OpenBackstageCore
import SwiftUI

/// Script revision history and practice audio shell (TASK-125).
struct ScriptRevisionsView: View {
    let revisions: [ScriptRevisionDTO]

    var body: some View {
        List {
            if revisions.isEmpty {
                Text("No script revisions published yet.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(revisions) { rev in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(rev.versionLabel)
                                .font(.headline)
                            Spacer()
                            Text(rev.publishedAt)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        if let summary = rev.summary, !summary.isEmpty {
                            Text(summary)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 2)
                }
            }
        }
        .navigationTitle("Script Revisions")
    }
}
