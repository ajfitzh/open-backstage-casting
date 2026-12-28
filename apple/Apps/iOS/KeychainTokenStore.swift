import Foundation
import OpenBackstageCore
import Security

/// Keychain store for the bearer session (`TokenStoring`) and the Face ID
/// biometric credential. Security is imported only in this file.
final class KeychainTokenStore: TokenStoring, Sendable {
    private let service = "org.openbackstage.ios"
    private let sessionAccount = "session"
    private let biometricAccount = "biometric"
    private let demoPasscodeAccount = "demo-passcode"

    func load() async -> StoredSession? {
        guard let data = copy(account: sessionAccount) else { return nil }
        do {
            return try JSONDecoder().decode(StoredSession.self, from: data)
        } catch {
            remove(account: sessionAccount)
            return nil
        }
    }

    func save(_ session: StoredSession) async {
        guard let data = try? JSONEncoder().encode(session) else { return }
        write(account: sessionAccount, data: data)
    }

    func clear() async {
        remove(account: sessionAccount)
    }

    func loadBiometricCredential() -> (token: String, tenant: String, serverURL: String?)? {
        guard let data = copy(account: biometricAccount),
              let credential = try? JSONDecoder().decode(BiometricCredential.self, from: data),
              !credential.token.isEmpty,
              !credential.tenant.isEmpty
        else { return nil }
        return (credential.token, credential.tenant, credential.serverURL)
    }

    func saveBiometricCredential(token: String, tenant: String, serverURL: String? = nil) {
        let trimmedToken = token.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedTenant = tenant.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedServer = serverURL?.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedToken.isEmpty, !trimmedTenant.isEmpty else { return }
        let credential = BiometricCredential(
            token: trimmedToken,
            tenant: trimmedTenant,
            serverURL: (trimmedServer?.isEmpty == false) ? trimmedServer : nil
        )
        guard let data = try? JSONEncoder().encode(credential) else { return }
        write(account: biometricAccount, data: data)
    }

    func clearBiometricCredential() {
        remove(account: biometricAccount)
    }

    func loadDemoPasscode() -> String? {
        guard let data = copy(account: demoPasscodeAccount),
              let value = String(data: data, encoding: .utf8)?
                .trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty
        else { return nil }
        return value
    }

    func saveDemoPasscode(_ passcode: String) {
        let digits = passcode.filter(\.isNumber)
        guard digits.count == 4, let data = digits.data(using: .utf8) else { return }
        write(account: demoPasscodeAccount, data: data)
    }

    func clearDemoPasscode() {
        remove(account: demoPasscodeAccount)
    }

    private func query(account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    private func copy(account: String) -> Data? {
        var query = query(account: account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess else { return nil }
        return item as? Data
    }

    private func write(account: String, data: Data) {
        let base = query(account: account)
        SecItemDelete(base as CFDictionary)
        var insert = base
        insert[kSecValueData as String] = data
        insert[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(insert as CFDictionary, nil)
    }

    private func remove(account: String) {
        SecItemDelete(query(account: account) as CFDictionary)
    }
}

private struct BiometricCredential: Codable, Sendable, Equatable {
    var token: String
    var tenant: String
    var serverURL: String?
}
