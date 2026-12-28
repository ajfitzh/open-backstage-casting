import OpenBackstageCore
import SwiftUI

struct ProfileSheetView: View {
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @AppStorage("staged.colorScheme") private var themePreferenceRaw = AppThemeMode.system.rawValue

    var body: some View {
        NavigationStack {
            List {
                Section {
                    LabeledContent {
                        Text(displayName)
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    } label: {
                        Text("Name")
                            .font(.body)
                    }
                    LabeledContent {
                        Text(displayEmail)
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    } label: {
                        Text("Email")
                            .font(.body)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Account email address")
                    .accessibilityValue(displayEmail)
                    LabeledContent {
                        Text(displayRole)
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    } label: {
                        Text("Role")
                            .font(.body)
                    }
                    LabeledContent {
                        Text(model.currentTenant)
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    } label: {
                        Text("Workspace")
                            .font(.body)
                    }
                    .accessibilityIdentifier("profile.workspace")
                } header: {
                    Text("Account")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                }

                Section {
                    NavigationLink {
                        WorkspaceSwitcherView(
                            workspaces: currentWorkspaces,
                            activeSlug: model.currentTenant
                        )
                    } label: {
                        Text("Switch workspace")
                            .font(.body)
                    }
                } header: {
                    Text("Workspace")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                }

                Section {
                    NavigationLink {
                        List {
                            ForEach(AppThemeMode.allCases) { mode in
                                Button {
                                    themePreferenceRaw = mode.rawValue
                                } label: {
                                    HStack {
                                        Text(mode.label)
                                            .font(.body)
                                            .foregroundStyle(.primary)
                                        Spacer()
                                        if themePreferenceRaw == mode.rawValue {
                                            Image(systemName: "checkmark")
                                                .foregroundStyle(Color.stagedAccent)
                                                .accessibilityHidden(true)
                                        }
                                    }
                                    .frame(minHeight: 44)
                                }
                                .accessibilityAddTraits(themePreferenceRaw == mode.rawValue ? .isSelected : [])
                            }
                        }
                        .navigationTitle("Theme")
                    } label: {
                        HStack {
                            Text("Theme")
                                .font(.body)
                            Spacer()
                            Text(themePreferenceLabel)
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                        }
                    }
                } header: {
                    Text("Appearance")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                }

                Section {
                    Button(role: .destructive) {
                        Task {
                            await model.signOut()
                            dismiss()
                        }
                    } label: {
                        Text("Sign Out")
                            .font(.body.weight(.semibold))
                            .foregroundStyle(Color.stagedLiveRed)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .stagedScreenBackground()
            .navigationTitle("Profile")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }

    private var themePreferenceLabel: String {
        (AppThemeMode(rawValue: themePreferenceRaw) ?? .system).label
    }

    private var displayName: String {
        let name = model.session?.name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return name.isEmpty ? "Signed in" : name
    }

    private var displayEmail: String {
        let email = model.session?.email?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return email.isEmpty ? "—" : email
    }

    private var displayRole: String {
        if let role = model.session?.role?.trimmingCharacters(in: .whitespacesAndNewlines), !role.isEmpty {
            return role
        }
        let scope = model.session?.scope.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return scope.isEmpty ? "—" : scope.capitalized
    }

    private var currentWorkspaces: [AuthorizedWorkspaceDTO] {
        #if DEBUG
        if let testWorkspaces = UITestConfig.current?.authorizedWorkspaces {
            return testWorkspaces
        }
        #endif
        return [
            AuthorizedWorkspaceDTO(
                slug: model.currentTenant,
                name: model.currentTenant,
                role: displayRole
            ),
        ]
    }
}

struct StagedProfileToolbar: ViewModifier {
    @ObservedObject var model: AppModel
    @State private var isShowingProfile = false

    func body(content: Content) -> some View {
        content
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        isShowingProfile = true
                    } label: {
                        Image(systemName: "person.circle")
                    }
                    .accessibilityLabel("Profile")
                }
            }
            .sheet(isPresented: $isShowingProfile) {
                ProfileSheetView(model: model)
            }
    }
}

extension View {
    func stagedProfileToolbar(model: AppModel) -> some View {
        modifier(StagedProfileToolbar(model: model))
    }
}
