import AuthenticationServices
import LocalAuthentication
import OpenBackstageCore
import SwiftUI

struct SignInView: View {
    @ObservedObject var model: AppModel

    @State private var tenantDraft = ""
    @State private var statusMessage: String?
    @State private var isWorking = false
    @State private var workspaces: [WorkspaceChoice] = []
    @State private var pendingIdentityToken: String?
    @State private var pendingFullName: String?
    @State private var showTesterSheet = false

    private static let testPersonas: [TestPersona] = [
        TestPersona(name: "QA Tester", email: "tester@qa.test", role: "Parent/Guardian, Staff", tenant: "qa"),
        TestPersona(name: "QA Admin", email: "admin@qa.test", role: "Admin", tenant: "qa"),
        TestPersona(name: "Pat Parent", email: "parent@qa.test", role: "Parent/Guardian", tenant: "qa"),
        TestPersona(name: "Dana Director", email: "director@qa.test", role: "Director", tenant: "qa"),
        TestPersona(name: "Miles Music", email: "music@qa.test", role: "Music Director", tenant: "qa"),
        TestPersona(name: "Casey Checkin", email: "checkin@qa.test", role: "Check In Team", tenant: "qa"),
        TestPersona(name: "CYT Fredericksburg Test", email: "tester@cytfred.org", role: "Member", tenant: "cytfred"),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("Staged")
                    .font(.largeTitle.bold())
                Text("Sign in to your theater workspace.")
                    .foregroundStyle(.secondary)

                TextField("Workspace slug (optional)", text: $tenantDraft)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textFieldStyle(.roundedBorder)
                    .disabled(isWorking)

                SignInWithAppleButton(.signIn) { request in
                    request.requestedScopes = [.fullName, .email]
                } onCompletion: { result in
                    let outcome = AppleSignInOutcome(result)
                    Task { @MainActor in
                        await handle(outcome)
                    }
                }
                .signInWithAppleButtonStyle(.black)
                .frame(maxWidth: .infinity)
                .frame(height: 48)
                .disabled(isWorking)

                Button {
                    Task { await unlockWithFaceID() }
                } label: {
                    Label("Unlock with Face ID", systemImage: "faceid")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .disabled(isWorking)

                Button {
                    showTesterSheet = true
                } label: {
                    Label("Tester Login", systemImage: "testtube.2")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(.purple)
                .disabled(isWorking)

                if isWorking {
                    ProgressView("Signing in")
                }

                if let statusMessage, !statusMessage.isEmpty {
                    Text(statusMessage)
                        .foregroundStyle(.red)
                        .multilineTextAlignment(.leading)
                }

                if !workspaces.isEmpty {
                    Text("Choose a workspace")
                        .font(.headline)
                    ForEach(workspaces, id: \.slug) { workspace in
                        Button(workspace.name) {
                            Task { await exchange(tenant: workspace.slug) }
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(isWorking)
                    }
                }
            }
            .padding()
        }
        .sheet(isPresented: $showTesterSheet) {
            NavigationStack {
                List {
                    Section {
                        Text("Select a persona below to sign in instantly with mock credentials during MVP development.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }

                    Section("Available Test Personas") {
                        ForEach(Self.testPersonas) { persona in
                            Button {
                                showTesterSheet = false
                                Task { await loginAsTester(persona) }
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        Text(persona.name)
                                            .font(.headline)
                                            .foregroundStyle(.primary)
                                        Spacer()
                                        Text(persona.tenant)
                                            .font(.caption.bold())
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(Color.purple.opacity(0.15))
                                            .foregroundStyle(.purple)
                                            .clipShape(Capsule())
                                    }
                                    Text("\(persona.email) • \(persona.role)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(.vertical, 4)
                            }
                            .disabled(isWorking)
                        }
                    }
                }
                .navigationTitle("Tester Login")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancel") {
                            showTesterSheet = false
                        }
                    }
                }
            }
        }
    }

    @MainActor
    private func loginAsTester(_ persona: TestPersona) async {
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            _ = try await model.client.exchangeTester(
                email: persona.email,
                fullName: persona.name,
                tenant: persona.tenant
            )
            workspaces = []
            pendingIdentityToken = nil
            pendingFullName = nil
            await model.adoptStoredSession()
            if model.session == nil {
                statusMessage = "Signed in as tester, but the session could not be stored."
            }
        } catch {
            statusMessage = model.message(for: error)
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
        isWorking = true
        defer { isWorking = false }
        statusMessage = nil
        do {
            _ = try await model.client.exchangeApple(
                identityToken: identityToken,
                fullName: pendingFullName,
                tenant: tenant
            )
            workspaces = []
            pendingIdentityToken = nil
            pendingFullName = nil
            await model.adoptStoredSession()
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
                statusMessage = "No Face ID credential is saved on this device. Sign in with Apple."
                return
            }
            _ = try await model.client.exchangeBiometric(
                biometricToken: credential.token,
                tenant: credential.tenant
            )
            await model.adoptStoredSession()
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

private struct TestPersona: Identifiable, Sendable {
    var id: String { email }
    var name: String
    var email: String
    var role: String
    var tenant: String
}
