import AuthenticationServices
import LocalAuthentication
import OpenBackstageCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct SignInView: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme

    @State private var tenantDraft = ""
    @State private var statusMessage: String?
    @State private var isWorking = false
    @State private var workingLabel = "Signing in"
    @State private var workspaces: [WorkspaceChoice] = []
    @State private var pendingIdentityToken: String?
    @State private var pendingFullName: String?

    @State private var qaAccounts: [QATesterAccount] = Self.fallbackQAAccounts
    @State private var demoPasscode = ""
    @State private var demoJourneys: [DemoJourneyOption] = Self.fallbackDemoJourneys
    @State private var demoScenarios: [DemoScenarioOption] = Self.fallbackDemoScenarios
    @State private var demoPersonas: [DemoPersonaOption] = Self.fallbackDemoPersonas
    @State private var selectedScenarioName = "casting-night"
    @State private var selectedScenarioPersona = "director"
    @State private var isShowingAllScenarios = false
    @State private var didLoadQuickAuthCatalog = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("Staged")
                    .font(.largeTitle.bold())
                Text("Sign in to your theater workspace.")
                    .font(.body)
                    .foregroundStyle(Color.stagedSecondaryText)

                TextField(
                    "Workspace slug (optional)",
                    text: $tenantDraft,
                    prompt: Text("Workspace slug (optional)").foregroundColor(Color.stagedSecondaryText),
                    axis: .vertical
                )
                .font(.body)
                .lineLimit(1...2)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(minHeight: 44)
                .background(Color.stagedCard)
                .overlay(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .stroke(Color.stagedSecondaryText.opacity(0.45), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .accessibilityLabel("Workspace slug (optional)")
                .accessibilityIdentifier("signin.workspaceSlug")
                .disabled(isWorking)

                SignInWithAppleButton(.signIn) { request in
                    request.requestedScopes = [.fullName, .email]
                } onCompletion: { result in
                    let outcome = AppleSignInOutcome(result)
                    Task { @MainActor in
                        await handle(outcome)
                    }
                }
                .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 48)
                .disabled(isWorking)

                FaceIDUnlockButton(isEnabled: !isWorking) {
                    Task { await unlockWithFaceID() }
                }
                .frame(maxWidth: .infinity, minHeight: 50)

                if isWorking {
                    ProgressView(workingLabel)
                }

                if let statusMessage, !statusMessage.isEmpty {
                    Text(statusMessage)
                        .font(.body)
                        .foregroundStyle(Color.stagedLiveRed)
                        .multilineTextAlignment(.leading)
                }

                if !workspaces.isEmpty {
                    Text("Choose a workspace")
                        .font(.headline)
                    ForEach(workspaces, id: \.slug) { workspace in
                        Button {
                            Task { await exchange(tenant: workspace.slug) }
                        } label: {
                            Text(workspace.name)
                                .font(.body.weight(.semibold))
                                .frame(minHeight: 44)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color.stagedAccentFill)
                        .disabled(isWorking)
                    }
                }

                if AppEnvironment.showsQATools {
                    qaAndDemoQuickLoginSection
                }
            }
            .padding()
        }
        .stagedScreenBackground()
        .onAppear {
            #if DEBUG
            if UITestConfig.current?.mode == .signInWorkspaces, workspaces.isEmpty {
                workspaces = UITestConfig.signInWorkspaceChoices
                pendingIdentityToken = "uitest-apple-identity-token"
                statusMessage = "Multiple workspaces match your account. Choose one to continue."
            }
            if !UITestConfig.isActive, !didLoadQuickAuthCatalog {
                didLoadQuickAuthCatalog = true
                if demoPasscode.isEmpty, let saved = model.tokens.loadDemoPasscode() {
                    demoPasscode = saved
                }
                Task { await loadQuickAuthCatalog() }
            }
            #endif
        }
    }

    @MainActor
    private func handle(_ outcome: AppleSignInOutcome) async {
        if let failure = outcome.failureMessage {
            statusMessage = failure
            return
        }
        guard let token = outcome.identityToken else { return }
        pendingIdentityToken = token
        pendingFullName = outcome.fullName
        let trimmed = tenantDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        await exchange(tenant: trimmed.isEmpty ? nil : trimmed)
    }

    @MainActor
    private func exchange(tenant: String?) async {
        guard let identityToken = pendingIdentityToken else {
            statusMessage = "Sign in with Apple again to choose a workspace."
            return
        }
        workingLabel = "Signing in"
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            model.setBaseURL(AppModel.defaultBaseURL)
            let auth = try await model.client.exchangeApple(
                identityToken: identityToken,
                fullName: pendingFullName,
                tenant: tenant
            )
            workspaces = []
            pendingIdentityToken = nil
            pendingFullName = nil
            await model.adoptAuthSession(auth, serverURL: AppModel.defaultBaseURL)
            if model.session == nil {
                statusMessage = "Signed in, but the session could not be stored."
            }
        } catch let error as APIError where error.statusCode == 409 && !error.workspaces.isEmpty {
            workspaces = error.workspaces
            statusMessage = error.message
        } catch {
            statusMessage = model.message(for: error)
        }
    }

    @MainActor
    private func unlockWithFaceID() async {
        let context = LAContext()
        var evaluationError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &evaluationError) else {
            statusMessage = evaluationError?.localizedDescription ?? "Face ID is not available on this device."
            return
        }

        workingLabel = "Signing in"
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            let accepted = try await context.evaluatePolicy(
                .deviceOwnerAuthenticationWithBiometrics,
                localizedReason: "Staged uses Face ID to unlock your theater workspace."
            )
            guard accepted else { return }
            guard let credential = model.tokens.loadBiometricCredential() else {
                if AppEnvironment.showsQATools {
                    workingLabel = "Signing into QA"
                    try await model.signInQATester(email: "director@qa.test")
                    if model.session == nil {
                        statusMessage = "QA sign-in succeeded, but the session could not be stored."
                    }
                    return
                }
                statusMessage = "No Face ID credential is saved on this device. Sign in with Apple."
                return
            }
            let targetURL = credential.serverURL.flatMap { URL(string: $0) } ?? AppModel.defaultBaseURL
            model.setBaseURL(targetURL)
            let auth = try await model.client.exchangeBiometric(
                biometricToken: credential.token,
                tenant: credential.tenant
            )
            await model.adoptAuthSession(auth, serverURL: targetURL)
            if model.session == nil {
                statusMessage = "Face ID succeeded, but the session could not be stored."
            }
        } catch let error as LAError where Self.isCancellation(error) {
            return
        } catch {
            statusMessage = model.message(for: error)
        }
    }

    private static func isCancellation(_ error: LAError) -> Bool {
        switch error.code {
        case .userCancel, .appCancel, .systemCancel:
            return true
        default:
            return false
        }
    }

    private var qaAndDemoQuickLoginSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Divider()
                .padding(.vertical, 4)

            VStack(alignment: .leading, spacing: 10) {
                Text("QA Quick Login")
                    .font(.headline)
                Text("Sign directly into the live QA theater (qa.open-backstage.org) and enroll Face ID.")
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)

                ForEach(qaAccounts) { account in
                    Button {
                        Task { await signInQA(account) }
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: Self.iconForRole(account.role))
                                .foregroundStyle(Color.stagedAccent)
                                .frame(width: 22)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(account.role)
                                    .font(.body.weight(.semibold))
                                    .foregroundStyle(Color.stagedPrimaryText)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .background(Color.stagedCard)
                                Text("\(account.label) · \(account.email)")
                                    .font(.footnote)
                                    .foregroundStyle(Color.stagedPrimaryText)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .padding(.vertical, 1)
                                    .background(Color.stagedCard)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Color.stagedSecondaryText)
                                .accessibilityHidden(true)
                        }
                        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Color.stagedCard)
                        .overlay(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .stroke(Color.stagedSecondaryText.opacity(0.35), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(isWorking)
                    .accessibilityIdentifier("signin.qa.\(account.email)")
                }
            }

            Divider()
                .padding(.vertical, 4)

            VStack(alignment: .leading, spacing: 10) {
                Text("Quick-Create Testing Worlds")
                    .font(.headline)
                Text("Spin up a fresh temporary theater on demo.open-backstage.org for casting, auditions, check-in, or family testing.")
                    .font(.subheadline)
                    .foregroundStyle(Color.stagedSecondaryText)

                TextField(
                    "4-digit demo passcode",
                    text: $demoPasscode,
                    prompt: Text("4-digit demo passcode").foregroundColor(Color.stagedSecondaryText),
                    axis: .vertical
                )
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .font(.body)
                .lineLimit(1...2)
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(minHeight: 44)
                .background(Color.stagedCard)
                .overlay(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .stroke(Color.stagedSecondaryText.opacity(0.45), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .accessibilityLabel("4-digit demo passcode")
                .accessibilityIdentifier("signin.demo.passcode")
                .disabled(isWorking)

                if isWorking {
                    ProgressView(workingLabel)
                } else if let statusMessage, !statusMessage.isEmpty {
                    Text(statusMessage)
                        .font(.body)
                        .foregroundStyle(Color.stagedLiveRed)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }

                ForEach(demoJourneys) { journey in
                    Button {
                        Task { await launchJourney(journey) }
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: Self.iconForJourney(journey.id))
                                .foregroundStyle(Color.stagedAccent)
                                .frame(width: 22)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(journey.title)
                                    .font(.body.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .fixedSize(horizontal: false, vertical: true)
                                Text(journey.summary)
                                    .font(.footnote)
                                    .foregroundStyle(Color.stagedSecondaryText)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            Spacer()
                            Image(systemName: "plus.circle")
                                .foregroundStyle(Color.stagedAccent)
                                .accessibilityHidden(true)
                        }
                        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        .background(Color.stagedCard)
                        .overlay(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .stroke(Color.stagedSecondaryText.opacity(0.35), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(isWorking)
                    .accessibilityIdentifier("signin.demo.journey.\(journey.id)")
                }

                VStack(alignment: .leading, spacing: 12) {
                    Button {
                        isShowingAllScenarios.toggle()
                    } label: {
                        HStack {
                            Text("All lifecycle scenarios")
                                .font(.body.weight(.semibold))
                                .foregroundStyle(.primary)
                            Spacer()
                            Image(systemName: isShowingAllScenarios ? "chevron.up" : "chevron.down")
                                .foregroundStyle(Color.stagedSecondaryText)
                                .accessibilityHidden(true)
                        }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(isWorking)
                    .accessibilityIdentifier("signin.demo.toggleAllScenarios")

                    if isShowingAllScenarios {
                        Picker("Scenario", selection: $selectedScenarioName) {
                            ForEach(demoScenarios) { scenario in
                                Text(scenario.title).tag(scenario.name)
                            }
                        }
                        .pickerStyle(.menu)
                        .frame(minHeight: 44)
                        .disabled(isWorking)
                        .onChange(of: selectedScenarioName) { _, newValue in
                            if let scenario = demoScenarios.first(where: { $0.name == newValue }),
                               !scenario.personas.contains(selectedScenarioPersona),
                               let firstPersona = scenario.personas.first
                            {
                                selectedScenarioPersona = firstPersona
                            }
                        }

                        Picker("Role", selection: $selectedScenarioPersona) {
                            ForEach(availablePersonasForSelectedScenario) { persona in
                                Text(persona.label).tag(persona.key)
                            }
                        }
                        .pickerStyle(.menu)
                        .frame(minHeight: 44)
                        .disabled(isWorking)

                        Button {
                            Task { await launchSelectedScenario() }
                        } label: {
                            Label("Create & Enter Practice Theater", systemImage: "sparkles")
                                .font(.body.weight(.semibold))
                                .frame(maxWidth: .infinity, minHeight: 44)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color.stagedAccentFill)
                        .disabled(isWorking)
                        .accessibilityIdentifier("signin.demo.createScenario")
                    }
                }
                .padding(12)
                .background(Color.stagedCard)
                .overlay(
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                        .stroke(Color.stagedSecondaryText.opacity(0.35), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("signin.qa.section")
    }

    private var availablePersonasForSelectedScenario: [DemoPersonaOption] {
        guard let scenario = demoScenarios.first(where: { $0.name == selectedScenarioName }) else {
            return demoPersonas
        }
        let filtered = demoPersonas.filter { scenario.personas.contains($0.key) }
        return filtered.isEmpty ? demoPersonas : filtered
    }

    @MainActor
    private func loadQuickAuthCatalog() async {
        let qaClient = APIClient(baseURL: AppModel.defaultBaseURL, tokenStore: MemoryTokenStore())
        if let response = try? await qaClient.qaAccounts(), response.enabled, !response.accounts.isEmpty {
            qaAccounts = response.accounts
        }

        let demoClient = APIClient(baseURL: AppModel.demoBaseURL, tokenStore: MemoryTokenStore())
        if let catalog = try? await demoClient.demoScenarioCatalog(), catalog.ok {
            if !catalog.journeys.isEmpty {
                demoJourneys = catalog.journeys
            }
            if !catalog.scenarios.isEmpty {
                demoScenarios = catalog.scenarios
            }
            if !catalog.personas.isEmpty {
                demoPersonas = catalog.personas
            }
        }
    }

    @MainActor
    private func signInQA(_ account: QATesterAccount) async {
        workingLabel = "Signing into QA as \(account.label)"
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            try await model.signInQATester(email: account.email)
            if model.session == nil {
                statusMessage = "QA sign-in succeeded, but the session could not be stored."
            }
        } catch {
            statusMessage = model.message(for: error)
        }
    }

    @MainActor
    private func launchJourney(_ journey: DemoJourneyOption) async {
        let digits = demoPasscode.filter(\.isNumber)
        guard digits.count == 4 else {
            statusMessage = "Enter the 4-digit demo passcode first."
            return
        }
        workingLabel = "Building practice theater…"
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            try await model.launchDemoJourney(journeyId: journey.id, passcode: digits)
            if model.session == nil {
                statusMessage = "Practice theater created, but the session could not be stored."
            }
        } catch {
            statusMessage = model.message(for: error)
        }
    }

    @MainActor
    private func launchSelectedScenario() async {
        let digits = demoPasscode.filter(\.isNumber)
        guard digits.count == 4 else {
            statusMessage = "Enter the 4-digit demo passcode first."
            return
        }
        workingLabel = "Building practice theater…"
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            try await model.launchDemoScenario(
                scenario: selectedScenarioName,
                persona: selectedScenarioPersona,
                passcode: digits
            )
            if model.session == nil {
                statusMessage = "Practice theater created, but the session could not be stored."
            }
        } catch {
            statusMessage = model.message(for: error)
        }
    }

    private static func iconForRole(_ role: String) -> String {
        let lower = role.lowercased()
        if lower.contains("admin") { return "shield.lefthalf.filled" }
        if lower.contains("director") { return "theatermasks" }
        if lower.contains("music") { return "music.note" }
        if lower.contains("check") { return "checkmark.circle" }
        return "figure.2.and.child.holdinghands"
    }

    private static func iconForJourney(_ id: String) -> String {
        switch id {
        case "check-in": return "qrcode.viewfinder"
        case "auditions": return "mic"
        case "casting-night": return "list.bullet.rectangle"
        case "family": return "figure.2.and.child.holdinghands"
        case "tickets": return "ticket"
        default: return "sparkles"
        }
    }

    private static let fallbackQAAccounts: [QATesterAccount] = [
        QATesterAccount(label: "Dana Director", role: "Director", email: "director@qa.test"),
        QATesterAccount(label: "QA Admin", role: "Admin", email: "admin@qa.test"),
        QATesterAccount(label: "Miles Music", role: "Staff (Music Director)", email: "music@qa.test"),
        QATesterAccount(label: "Casey Checkin", role: "Check In Team", email: "checkin@qa.test"),
        QATesterAccount(label: "Pat Parent", role: "Parent/Guardian", email: "parent@qa.test"),
    ]

    private static let fallbackDemoJourneys: [DemoJourneyOption] = [
        DemoJourneyOption(
            id: "check-in",
            title: "Try check-in in a fresh theater",
            summary: "You are a volunteer on opening day. Tap kids in as they arrive.",
            scenario: "volunteer-check-in",
            persona: "checkin"
        ),
        DemoJourneyOption(
            id: "auditions",
            title: "Try being the director at auditions",
            summary: "Auditions are open. Score a singer and look around the audition deck.",
            scenario: "auditions-open",
            persona: "director"
        ),
        DemoJourneyOption(
            id: "casting-night",
            title: "Try casting night with the artistic team",
            summary: "Roles are drafted. Review the cast list before it is published.",
            scenario: "casting-night",
            persona: "artistic"
        ),
        DemoJourneyOption(
            id: "family",
            title: "Try the parent and family view",
            summary: "See the week from a family's side: schedule, call times, and check-in.",
            scenario: "rehearsals-week-1",
            persona: "parent"
        ),
        DemoJourneyOption(
            id: "tickets",
            title: "Try buying a ticket",
            summary: "You are a customer. Performances are on sale in this practice theater.",
            scenario: "tickets-on-sale",
            persona: "customer"
        ),
    ]

    private static let fallbackDemoScenarios: [DemoScenarioOption] = [
        DemoScenarioOption(name: "auditions-open", title: "Auditions open", summary: "Registration open, empty cast.", clockNow: "2027-02-01T18:00:00.000Z", personas: ["director", "artistic", "parent"]),
        DemoScenarioOption(name: "callbacks", title: "Callbacks", summary: "Callback list ready.", clockNow: "2027-02-08T18:00:00.000Z", personas: ["director", "artistic", "parent"]),
        DemoScenarioOption(name: "casting-night", title: "Casting night", summary: "Draft cast list ready for review.", clockNow: "2027-02-15T19:00:00.000Z", personas: ["director", "artistic", "parent"]),
        DemoScenarioOption(name: "rehearsals-week-1", title: "Rehearsal week 1", summary: "Published cast, week 1 calls.", clockNow: "2027-02-22T18:00:00.000Z", personas: ["director", "artistic", "parent", "checkin"]),
        DemoScenarioOption(name: "rehearsals-week-5", title: "Rehearsal week 5", summary: "Mid-process rehearsals.", clockNow: "2027-03-22T18:00:00.000Z", personas: ["director", "artistic", "parent", "checkin"]),
        DemoScenarioOption(name: "tech-week", title: "Tech week", summary: "Three days before opening.", clockNow: "2027-05-12T18:00:00.000Z", personas: ["director", "artistic", "parent", "checkin", "volunteerCoordinator"]),
        DemoScenarioOption(name: "volunteer-check-in", title: "Volunteer check-in", summary: "Opening-day check-in kiosk.", clockNow: "2027-05-15T16:00:00.000Z", personas: ["checkin", "volunteerCoordinator", "director", "parent"]),
        DemoScenarioOption(name: "tickets-on-sale", title: "Tickets on sale", summary: "Performances on sale.", clockNow: "2027-04-20T15:00:00.000Z", personas: ["customer", "director", "parent"]),
        DemoScenarioOption(name: "ticket-purchased", title: "Ticket purchased", summary: "Paid general-admission order.", clockNow: "2027-04-21T15:00:00.000Z", personas: ["customer", "director"]),
    ]

    private static let fallbackDemoPersonas: [DemoPersonaOption] = [
        DemoPersonaOption(key: "director", label: "Director"),
        DemoPersonaOption(key: "artistic", label: "Artistic Team"),
        DemoPersonaOption(key: "volunteerCoordinator", label: "Volunteer Coordinator"),
        DemoPersonaOption(key: "checkin", label: "Check-In Volunteer"),
        DemoPersonaOption(key: "parent", label: "Parent / Family"),
        DemoPersonaOption(key: "customer", label: "Ticket Customer"),
    ]
}

private struct AppleSignInOutcome: Sendable {
    var identityToken: String?
    var fullName: String?
    var failureMessage: String?

    init(identityToken: String? = nil, fullName: String? = nil, failureMessage: String? = nil) {
        self.identityToken = identityToken
        self.fullName = fullName
        self.failureMessage = failureMessage
    }

    init(_ result: Result<ASAuthorization, Error>) {
        switch result {
        case .failure(let error):
            if let auth = error as? ASAuthorizationError, auth.code == .canceled {
                self.init()
                return
            }
            self.init(failureMessage: error.localizedDescription)
        case .success(let authorization):
            guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                  let tokenData = credential.identityToken,
                  let token = String(data: tokenData, encoding: .utf8),
                  !token.isEmpty
            else {
                self.init(failureMessage: "Apple did not return an identity token.")
                return
            }
            self.init(identityToken: token, fullName: Self.formattedName(credential.fullName))
        }
    }

    private static func formattedName(_ components: PersonNameComponents?) -> String? {
        guard let components else { return nil }
        let formatted = PersonNameComponentsFormatter().string(from: components)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return formatted.isEmpty ? nil : formatted
    }
}

/// UIKit button so the contrast audit samples opaque white-on-navy pixels.
private struct FaceIDUnlockButton: UIViewRepresentable {
    var isEnabled: Bool
    var action: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(action: action) }

    func makeUIView(context: Context) -> UIButton {
        let button = UIButton(type: .system)
        button.setTitle("Unlock with Face ID", for: .normal)
        button.setTitleColor(.white, for: .normal)
        button.setTitleColor(UIColor.white.withAlphaComponent(0.7), for: .disabled)
        button.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        button.titleLabel?.adjustsFontForContentSizeCategory = true
        button.titleLabel?.numberOfLines = 0
        button.titleLabel?.lineBreakMode = .byWordWrapping
        button.titleLabel?.textAlignment = .center
        button.backgroundColor = UIColor(red: 30 / 255, green: 58 / 255, blue: 138 / 255, alpha: 1)
        button.layer.cornerRadius = 12
        button.clipsToBounds = true
        button.accessibilityLabel = "Unlock with Face ID"
        button.addTarget(context.coordinator, action: #selector(Coordinator.tap), for: .touchUpInside)
        return button
    }

    func updateUIView(_ button: UIButton, context: Context) {
        context.coordinator.action = action
        button.isEnabled = isEnabled
        button.backgroundColor = UIColor(red: 30 / 255, green: 58 / 255, blue: 138 / 255, alpha: 1)
        button.setTitleColor(.white, for: .normal)
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UIButton, context: Context) -> CGSize? {
        CGSize(width: proposal.width ?? 320, height: max(50, proposal.height ?? 50))
    }

    final class Coordinator: NSObject {
        var action: () -> Void
        init(action: @escaping () -> Void) { self.action = action }
        @objc func tap() { action() }
    }
}
