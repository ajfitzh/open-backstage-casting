import OpenBackstageCore
import SwiftUI

struct ProfileSheetView: View {
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @AppStorage("staged.colorScheme") private var themePreferenceRaw = AppThemeMode.system.rawValue

    var body: some View {
        NavigationStack {
            List {
                Section("Account") {
                    LabeledContent("Name", value: displayName)
                    LabeledContent("Email", value: displayEmail)
                    LabeledContent("Role", value: displayRole)
                    LabeledContent("Workspace", value: model.currentTenant)
                }

                Section("Workspace") {
                    NavigationLink("Switch workspace") {
                        WorkspaceSwitcherView(
                            workspaces: currentWorkspaces,
                            activeSlug: model.currentTenant
                        )
                    }
                }

                Section("Appearance") {
                    Picker("Theme", selection: $themePreferenceRaw) {
                        ForEach(AppThemeMode.allCases) { mode in
                            Text(mode.label).tag(mode.rawValue)
                        }
                    }
                    .pickerStyle(.segmented)
                }

                Section {
                    Button("Sign Out", role: .destructive) {
                        Task {
                            await model.signOut()
                            dismiss()
                        }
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
