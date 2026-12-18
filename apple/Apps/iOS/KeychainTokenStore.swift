import Foundation
import OpenBackstageCore
import Security

/// Keychain store for the bearer session (`TokenStoring`) and the Face ID
/// biometric credential. Security is imported only in this file.
final class KeychainTokenStore: TokenStoring, Sendable {
    private let service = "org.openbackstage.ios"
    private let sessionAccount = "session"
    private let biometricAccount = "biometric"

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

    func loadBiometricCredential() -> (token: String, tenant: String)? {
        guard let data = copy(account: biometricAccount),
              let credential = try? JSONDecoder().decode(BiometricCredential.self, from: data),
              !credential.token.isEmpty,
              !credential.tenant.isEmpty
        else { return nil }
        return (credential.token, credential.tenant)
    }

    func saveBiometricCredential(token: String, tenant: String) {
        let trimmedToken = token.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedTenant = tenant.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedToken.isEmpty, !trimmedTenant.isEmpty else { return }
        let credential = BiometricCredential(token: trimmedToken, tenant: trimmedTenant)
        guard let data = try? JSONEncoder().encode(credential) else { return }
        write(account: biometricAccount, data: data)
    }

    func clearBiometricCredential() {
        remove(account: biometricAccount)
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
}
