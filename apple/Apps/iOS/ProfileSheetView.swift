import OpenBackstageCore
import SwiftUI

struct ProfileSheetView: View {
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @AppStorage("staged.colorScheme") private var themePreferenceRaw = AppThemeMode.system.rawValue
    @State private var isSwitchingRole = false
    @State private var switchError: String?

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
                    HStack {
                        Text("Workspace")
                            .font(.body)
                        Spacer()
                        Text(model.currentTenant)
                            .font(.body)
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("profile.workspace")
                    .accessibilityLabel("Workspace")
                    .accessibilityValue(model.currentTenant)
                    if model.isDemoServer {
                        LabeledContent {
                            Text(model.session?.scenarioName ?? "Practice Theater")
                                .font(.body)
                                .foregroundStyle(Color.stagedSecondaryText)
                        } label: {
                            Text("Demo World")
                                .font(.body)
                        }
                    }
                } header: {
                    Text("Account")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.stagedSecondaryText)
                }

                if AppEnvironment.showsQATools, model.currentTenant.lowercased() == "qa", !model.isDemoServer {
                    Section {
                        if let switchError {
                            Text(switchError)
                                .font(.caption)
                                .foregroundStyle(Color.stagedLiveRed)
                        }
                        ForEach(Self.qaRoleChoices, id: \.email) { choice in
                            Button {
                                Task { await switchToQA(choice.email) }
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(choice.role)
                                            .font(.body)
                                            .foregroundStyle(.primary)
                                        Text(choice.label)
                                            .font(.caption)
                                            .foregroundStyle(Color.stagedSecondaryText)
                                    }
                                    Spacer()
                                    if displayEmail.lowercased() == choice.email {
                                        Image(systemName: "checkmark")
                                            .foregroundStyle(Color.stagedAccent)
                                            .accessibilityHidden(true)
                                    }
                                }
                                .frame(minHeight: 44)
                            }
                            .disabled(isSwitchingRole)
                        }
                    } header: {
                        Text("Switch QA Role")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                } else if AppEnvironment.showsQATools, model.isDemoServer, model.currentTenant.hasPrefix("scn-") {
                    Section {
                        if let switchError {
                            Text(switchError)
                                .font(.caption)
                                .foregroundStyle(Color.stagedLiveRed)
                        }
                        ForEach(Self.demoRoleChoices, id: \.key) { choice in
                            Button {
                                Task { await switchToDemoPersona(choice.key) }
                            } label: {
                                HStack {
                                    Text(choice.label)
                                        .font(.body)
                                        .foregroundStyle(.primary)
                                    Spacer()
                                    if model.session?.persona == choice.key {
                                        Image(systemName: "checkmark")
                                            .foregroundStyle(Color.stagedAccent)
                                            .accessibilityHidden(true)
                                    }
                                }
                                .frame(minHeight: 44)
                            }
                            .disabled(isSwitchingRole)
                        }
                    } header: {
                        Text("Switch Practice Theater Role")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.stagedSecondaryText)
                    }
                }

                Section {
                    NavigationLink {
                        WorkspaceSwitcherScreen(model: model)
                    } label: {
                        Text("Switch workspace")
                            .font(.body)
                    }
                    .accessibilityIdentifier("profile.switchWorkspace")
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
            .toolbar(.hidden, for: .navigationBar)
            .safeAreaInset(edge: .top, spacing: 0) {
                HStack {
                    Button("Done") { dismiss() }
                        .font(.body.weight(.semibold))
                        .foregroundStyle(Color.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color(stagedHex: "1D4ED8"), in: Capsule())
                    Spacer()
                    Text("Profile")
                        .font(.headline)
                        .foregroundStyle(Color.stagedPrimaryText)
                    Spacer()
                    Color.clear.frame(width: 64, height: 1)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(Color.stagedCard)
            }
        }
    }

    @MainActor
    private func switchToQA(_ email: String) async {
        isSwitchingRole = true
        defer { isSwitchingRole = false }
        switchError = nil
        do {
            try await model.signInQATester(email: email)
            dismiss()
        } catch {
            switchError = model.message(for: error)
        }
    }

    @MainActor
    private func switchToDemoPersona(_ persona: String) async {
        isSwitchingRole = true
        defer { isSwitchingRole = false }
        switchError = nil
        do {
            try await model.switchActiveDemoPersona(persona)
            dismiss()
        } catch {
            switchError = model.message(for: error)
        }
    }

    private static let qaRoleChoices: [QATesterAccount] = [
        QATesterAccount(label: "Dana Director", role: "Director", email: "director@qa.test"),
        QATesterAccount(label: "QA Admin", role: "Admin", email: "admin@qa.test"),
        QATesterAccount(label: "Miles Music", role: "Staff (Music Director)", email: "music@qa.test"),
        QATesterAccount(label: "Casey Checkin", role: "Check In Team", email: "checkin@qa.test"),
        QATesterAccount(label: "Pat Parent", role: "Parent/Guardian", email: "parent@qa.test"),
    ]

    private static let demoRoleChoices: [DemoPersonaOption] = [
        DemoPersonaOption(key: "director", label: "Director"),
        DemoPersonaOption(key: "artistic", label: "Artistic Team"),
        DemoPersonaOption(key: "volunteerCoordinator", label: "Volunteer Coordinator"),
        DemoPersonaOption(key: "checkin", label: "Check-In Volunteer"),
        DemoPersonaOption(key: "parent", label: "Parent / Family"),
        DemoPersonaOption(key: "customer", label: "Ticket Customer"),
    ]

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

}

private struct WorkspaceSwitcherScreen: View {
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var workspaces: [AuthorizedWorkspaceDTO] = []
    @State private var isLoading = true
    @State private var isSwitching = false
    @State private var errorMessage: String?

    var body: some View {
        Group {
            if isLoading && workspaces.isEmpty {
                ProgressView("Loading workspaces")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .stagedScreenBackground()
            } else {
                WorkspaceSwitcherView(
                    workspaces: workspaces,
                    activeSlug: model.currentTenant,
                    isSwitching: isSwitching,
                    errorMessage: errorMessage,
                    onSelect: { workspace in
                        Task { await switchTo(workspace) }
                    }
                )
            }
        }
        .task {
            await loadWorkspaces()
        }
    }

    @MainActor
    private func loadWorkspaces() async {
        isLoading = true
        defer { isLoading = false }
        do {
            workspaces = try await model.listAuthorizedWorkspaces()
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
            if workspaces.isEmpty {
                workspaces = [
                    AuthorizedWorkspaceDTO(
                        slug: model.currentTenant,
                        name: model.currentTenant,
                        role: model.session?.role ?? "Member"
                    ),
                ]
            }
        }
    }

    @MainActor
    private func switchTo(_ workspace: AuthorizedWorkspaceDTO) async {
        isSwitching = true
        defer { isSwitching = false }
        errorMessage = nil
        do {
            try await model.switchWorkspace(to: workspace.slug)
            dismiss()
        } catch {
            errorMessage = model.message(for: error)
        }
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
