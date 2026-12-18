import Foundation
import OpenBackstageCore
import SwiftUI

@main
struct OpenBackstageApp: App {
    @StateObject private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            Group {
                if !model.didRestore {
                    ProgressView("Opening Staged")
                } else if model.session == nil {
                    SignInView(model: model)
                } else {
                    RootView(model: model)
                }
            }
            .task {
                await model.restore()
            }
        }
    }
}

final class AppModel: ObservableObject {
    @Published private(set) var session: StoredSession?
    @Published private(set) var didRestore = false

    let client: APIClient
    let tokens: KeychainTokenStore

    init() {
        let tokens = KeychainTokenStore()
        self.tokens = tokens
        let baseURL = URL(string: "https://open-backstage.org") ?? URL(fileURLWithPath: "/")
        self.client = APIClient(baseURL: baseURL, tokenStore: tokens)
    }

    @MainActor
    func restore() async {
        guard !didRestore else { return }
        session = await tokens.load()
        didRestore = true
    }

    @MainActor
    func adoptStoredSession() async {
        session = await tokens.load()
        didRestore = true
    }

    @MainActor
    func signOut() async {
        await tokens.clear()
        session = nil
    }

    /// Runs an authenticated call. A 401 refreshes the bearer session once.
    @MainActor
    func authorized<T>(_ operation: @escaping () async throws -> T) async throws -> T {
        do {
            return try await operation()
        } catch let error as APIError where error.statusCode == 401 {
            do {
                _ = try await client.refresh()
                session = await tokens.load()
            } catch {
                await signOut()
                throw error
            }
            do {
                return try await operation()
            } catch {
                if let api = error as? APIError, api.statusCode == 401 {
                    await signOut()
                }
                throw error
            }
        }
    }

    func message(for error: Error) -> String {
        if error is CancellationError { return "" }
        if let api = error as? APIError {
            return api.message.isEmpty ? "The request failed." : api.message
        }
        let text = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? "The request failed." : text
    }
}
