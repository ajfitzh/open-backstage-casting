import UIKit
import Capacitor
import LocalAuthentication
import Security

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ThespisBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// MARK: - Custom Capacitor Bridge with Native ThespisAuth Plugin

class ThespisBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ThespisAuthPlugin())
    }
}

// MARK: - Native Face ID + iOS Keychain Plugin

@objc(ThespisAuthPlugin)
public class ThespisAuthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ThespisAuthPlugin"
    public let jsName = "ThespisAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkBiometrics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticateWithBiometrics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise)
    ]

    private let keychainService = "org.openbackstage.app.thespis-auth"
    private let keychainAccount = "biometric-device-token"
    private let defaultsTenantKey = "thespis_saved_tenant"
    private let defaultsOrgNameKey = "thespis_saved_org_name"
    private let defaultsEmailKey = "thespis_saved_email"

    @objc public func checkBiometrics(_ call: CAPPluginCall) {
        let context = LAContext()
        var authError: NSError?
        let biometricsAvailable = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &authError)
        let passcodeAvailable = context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)

        var biometryType = "none"
        if biometricsAvailable {
            switch context.biometryType {
            case .faceID:
                biometryType = "faceId"
            case .touchID:
                biometryType = "touchId"
            default:
                if #available(iOS 17.0, *), context.biometryType == .opticID {
                    biometryType = "opticId"
                } else {
                    biometryType = "biometrics"
                }
            }
        }

        let savedTenant = UserDefaults.standard.string(forKey: defaultsTenantKey) ?? ""
        let savedOrgName = UserDefaults.standard.string(forKey: defaultsOrgNameKey) ?? ""
        let savedEmail = UserDefaults.standard.string(forKey: defaultsEmailKey) ?? ""
        let hasToken = !savedTenant.isEmpty && readKeychainToken() != nil

        call.resolve([
            "available": biometricsAvailable || passcodeAvailable,
            "biometryType": biometryType,
            "hasSavedSession": hasToken,
            "savedTenant": savedTenant,
            "savedOrgName": savedOrgName,
            "savedEmail": savedEmail
        ])
    }

    @objc public func saveSession(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), !token.isEmpty,
              let tenant = call.getString("tenant"), !tenant.isEmpty else {
            call.reject("Missing token or tenant")
            return
        }

        let orgName = call.getString("orgName") ?? tenant
        let email = call.getString("email") ?? ""

        let saved = writeKeychainToken(token)
        if !saved {
            call.reject("Failed to store session in iOS Keychain")
            return
        }

        UserDefaults.standard.set(tenant, forKey: defaultsTenantKey)
        UserDefaults.standard.set(orgName, forKey: defaultsOrgNameKey)
        UserDefaults.standard.set(email, forKey: defaultsEmailKey)

        call.resolve(["saved": true])
    }

    @objc public func authenticateWithBiometrics(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Unlock your Thespis workspace"
        let savedTenant = UserDefaults.standard.string(forKey: defaultsTenantKey) ?? ""
        let savedOrgName = UserDefaults.standard.string(forKey: defaultsOrgNameKey) ?? ""
        let savedEmail = UserDefaults.standard.string(forKey: defaultsEmailKey) ?? ""

        guard !savedTenant.isEmpty, let token = readKeychainToken() else {
            call.resolve([
                "success": false,
                "cancelled": false,
                "error": "No saved workspace session found."
            ])
            return
        }

        let context = LAContext()
        context.localizedFallbackTitle = "Use Passcode"
        var authError: NSError?

        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &authError) else {
            call.resolve([
                "success": false,
                "cancelled": false,
                "error": authError?.localizedDescription ?? "Device authentication is unavailable."
            ])
            return
        }

        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, evalError in
            DispatchQueue.main.async {
                if success {
                    call.resolve([
                        "success": true,
                        "token": token,
                        "tenant": savedTenant,
                        "orgName": savedOrgName,
                        "email": savedEmail
                    ])
                } else {
                    let nsError = evalError as NSError?
                    let code = nsError?.code ?? -1
                    let cancelled = code == LAError.userCancel.rawValue ||
                        code == LAError.appCancel.rawValue ||
                        code == LAError.systemCancel.rawValue
                    call.resolve([
                        "success": false,
                        "cancelled": cancelled,
                        "error": nsError?.localizedDescription ?? "Authentication failed."
                    ])
                }
            }
        }
    }

    @objc public func clearSession(_ call: CAPPluginCall) {
        deleteKeychainToken()
        UserDefaults.standard.removeObject(forKey: defaultsTenantKey)
        UserDefaults.standard.removeObject(forKey: defaultsOrgNameKey)
        UserDefaults.standard.removeObject(forKey: defaultsEmailKey)
        call.resolve(["cleared": true])
    }

    // MARK: - Keychain Helpers

    private func writeKeychainToken(_ token: String) -> Bool {
        guard let data = token.data(using: .utf8) else { return false }
        deleteKeychainToken()

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]

        let status = SecItemAdd(query as CFDictionary, nil)
        return status == errSecSuccess
    }

    private func readKeychainToken() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    private func deleteKeychainToken() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount
        ]
        SecItemDelete(query as CFDictionary)
    }
}
