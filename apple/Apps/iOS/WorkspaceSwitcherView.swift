import OpenBackstageCore
import SwiftUI

/// Authorized workspace switcher and cache-isolation shell (TASK-141).
struct WorkspaceSwitcherView: View {
    let workspaces: [AuthorizedWorkspaceDTO]
    let activeSlug: String

    var body: some View {
        List {
            if workspaces.isEmpty {
                Text("No authorized workspaces found.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                ForEach(workspaces) { workspace in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(workspace.name)
                                .font(.headline)
                            Text(workspace.role.capitalized)
                                .font(.caption)
                                .foregroundStyle(Color.stagedSecondaryText)
                        }
                        Spacer()
                        if workspace.slug == activeSlug {
                            Image(systemName: "checkmark")
                                .foregroundStyle(.tint)
                                .accessibilityHidden(true)
                        }
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityValue(workspace.slug == activeSlug ? "Selected" : "")
                }
            }
        }
        .navigationTitle("Workspaces")
    }
}
