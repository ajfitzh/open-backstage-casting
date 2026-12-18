import Foundation
import OpenBackstageCore
import SwiftUI

@main
struct OpenBackstageTVApp: App {
    @StateObject private var model = TVAppModel()

    var body: some Scene {
        WindowGroup {
            Group {
                if !model.didRestore {
                    ProgressView("Opening Staged TV")
                        .tint(Color.white)
                        .foregroundStyle(Color.white)
                } else if let productionId = model.pairedProductionId {
                    GreenRoomView(model: model, productionId: productionId)
                } else {
                    PairingView(model: model)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black.ignoresSafeArea())
            .preferredColorScheme(.dark)
            .task {
                await model.restore()
            }
        }
    }
}

final class TVAppModel: ObservableObject {
    @Published private(set) var session: StoredSession?
    @Published private(set) var didRestore = false
    @Published private(set) var notice: String?

    let client: APIClient
    private let tokens: DisplayTokenStore

    /// A saved display session is the only ticket into the Green Room.
    var pairedProductionId: Int? {
        guard let productionId = session?.productionId, productionId > 0 else { return nil }
        return productionId
    }

    init() {
        let tokens = DisplayTokenStore()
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
        notice = nil
    }

    @MainActor
    func clearNotice() {
        notice = nil
    }

    @MainActor
    func signOut(notice: String? = nil) async {
        await tokens.clear()
        session = nil
        self.notice = notice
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

/// Persists the tv-display bearer across relaunches. The TV pairs once, then
/// opens the Green Room until the token is rejected.
actor DisplayTokenStore: TokenStoring {
    private let key = "org.openbackstage.tvos.display-session"

    func load() async -> StoredSession? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        do {
            return try JSONDecoder().decode(StoredSession.self, from: data)
        } catch {
            UserDefaults.standard.removeObject(forKey: key)
            return nil
        }
    }

    func save(_ session: StoredSession) async {
        guard let data = try? JSONEncoder().encode(session) else { return }
        UserDefaults.standard.set(data, forKey: key)
    }

    func clear() async {
        UserDefaults.standard.removeObject(forKey: key)
    }
}
