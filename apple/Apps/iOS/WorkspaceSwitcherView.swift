import OpenBackstageCore
import SwiftUI

/// Authorized workspace switcher and cache-isolation shell (TASK-141).
struct WorkspaceSwitcherView: View {
    let workspaces: [AuthorizedWorkspaceDTO]
    let activeSlug: String
    var isSwitching: Bool = false
    var errorMessage: String? = nil
    var onSelect: ((AuthorizedWorkspaceDTO) -> Void)? = nil

    var body: some View {
        List {
            if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.body)
                    .foregroundStyle(Color.stagedLiveRed)
                    .accessibilityIdentifier("workspace.switchError")
            }

            if workspaces.isEmpty {
                Text("No authorized workspaces found.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)
            } else {
                ForEach(workspaces) { workspace in
                    let selected = workspace.slug.caseInsensitiveCompare(activeSlug) == .orderedSame
                    Button {
                        guard !selected else { return }
                        onSelect?(workspace)
                    } label: {
                        HStack(alignment: .center, spacing: 12) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(workspace.name)
                                    .font(.body.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .multilineTextAlignment(.leading)
                                    .fixedSize(horizontal: false, vertical: true)
                                Text(workspace.role)
                                    .font(.subheadline)
                                    .foregroundStyle(Color.stagedSecondaryText)
                                    .multilineTextAlignment(.leading)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            Spacer(minLength: 8)
                            if selected {
                                Image(systemName: "checkmark")
                                    .font(.body.weight(.semibold))
                                    .foregroundStyle(Color.stagedAccent)
                                    .accessibilityHidden(true)
                            }
                        }
                        .padding(.vertical, 6)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(isSwitching)
                    .listRowBackground(workspaceRowBackground(selected: selected))
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(workspace.accessibilityLabel(selected: selected))
                    .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
                    .accessibilityIdentifier("workspace.row.\(workspace.slug)")
                }
            }
        }
        .scrollContentBackground(.hidden)
        .stagedScreenBackground()
        .navigationTitle("Workspaces")
        .navigationBarTitleDisplayMode(.inline)
        .overlay {
            if isSwitching {
                ProgressView("Switching workspace")
                    .padding(16)
                    .background(Color.stagedCard, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .accessibilityIdentifier("workspace.switching")
            }
        }
    }

    private func workspaceRowBackground(selected: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return shape
            .fill(Color.stagedCard)
            .overlay {
                shape.strokeBorder(
                    LinearGradient(
                        colors: selected
                            ? [Color.stagedAccent.opacity(0.55), Color.stagedGlassStrokeBottom]
                            : [Color.stagedGlassStrokeTop, Color.stagedGlassStrokeBottom],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    ),
                    lineWidth: 1
                )
            }
            .shadow(color: Color.stagedGlassShadow, radius: 4, x: 0, y: 1)
            .padding(.vertical, 2)
    }
}
