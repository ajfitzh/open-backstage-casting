import AuthenticationServices
import LocalAuthentication
import OpenBackstageCore
import SwiftUI

struct SignInView: View {
    @ObservedObject var model: AppModel
    @Environment(\.colorScheme) private var colorScheme

    @State private var tenantDraft = ""
    @State private var statusMessage: String?
    @State private var isWorking = false
    @State private var workspaces: [WorkspaceChoice] = []
    @State private var pendingIdentityToken: String?
    @State private var pendingFullName: String?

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

                Button {
                    Task { await unlockWithFaceID() }
                } label: {
                    Label("Unlock with Face ID", systemImage: "faceid")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(
                            Color.adaptive(
                                dark: Color(stagedHex: "BFDBFE"),
                                light: Color.white
                            )
                        )
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(
                            Color.adaptive(
                                dark: Color(stagedHex: "152542"),
                                light: Color.stagedAccentFill
                            ),
                            in: Capsule()
                        )
                        .overlay {
                            Capsule()
                                .strokeBorder(
                                    Color.adaptive(
                                        dark: Color(stagedHex: "93C5FD").opacity(0.48),
                                        light: Color.stagedAccentFill
                                    ),
                                    lineWidth: 1
                                )
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .disabled(isWorking)

                if isWorking {
                    ProgressView("Signing in")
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
