import Foundation

public struct StoredSession: Codable, Sendable, Equatable {
    public var accessToken: String
    public var refreshToken: String?
    public var expiresIn: Int
    public var tokenType: String
    public var tenant: String
    public var email: String?
    public var name: String?
    public var role: String?
    public var scope: String
    public var productionId: Int?
    public var serverURL: String?
    public var scenarioName: String?
    public var persona: String?

    public init(
        accessToken: String,
        refreshToken: String? = nil,
        expiresIn: Int,
        tokenType: String,
        tenant: String,
        email: String? = nil,
        name: String? = nil,
        role: String? = nil,
        scope: String,
        productionId: Int? = nil,
        serverURL: String? = nil,
        scenarioName: String? = nil,
        persona: String? = nil
    ) {
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.expiresIn = expiresIn
        self.tokenType = tokenType
        self.tenant = tenant
        self.email = email
        self.name = name
        self.role = role
        self.scope = scope
        self.productionId = productionId
        self.serverURL = serverURL
        self.scenarioName = scenarioName
        self.persona = persona
    }

    public init(auth: AuthSession, serverURL: String? = nil) {
        self.init(
            accessToken: auth.accessToken,
            refreshToken: auth.refreshToken,
            expiresIn: auth.expiresIn,
            tokenType: auth.tokenType,
            tenant: auth.tenant,
            email: auth.email,
            name: auth.name,
            role: auth.role,
            scope: auth.scope,
            productionId: nil,
            serverURL: serverURL,
            scenarioName: auth.scenarioName,
            persona: auth.persona
        )
    }

    public init(pairing: PairingApproved, serverURL: String? = nil) {
        self.init(
            accessToken: pairing.accessToken,
            refreshToken: nil,
            expiresIn: pairing.expiresIn,
            tokenType: pairing.tokenType,
            tenant: pairing.tenant,
            email: nil,
            name: nil,
            role: nil,
            scope: pairing.scope,
            productionId: pairing.productionId,
            serverURL: serverURL
        )
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        accessToken = try container.decode(String.self, forKey: .accessToken)
        refreshToken = try container.decodeIfPresent(String.self, forKey: .refreshToken)
        expiresIn = try container.decode(Int.self, forKey: .expiresIn)
        tokenType = try container.decode(String.self, forKey: .tokenType)
        tenant = try container.decode(String.self, forKey: .tenant)
        email = try container.decodeIfPresent(String.self, forKey: .email)
        name = try container.decodeIfPresent(String.self, forKey: .name)
        role = try container.decodeIfPresent(String.self, forKey: .role)
        scope = try container.decode(String.self, forKey: .scope)
        productionId = try container.decodeIfPresent(Int.self, forKey: .productionId)
        serverURL = try container.decodeIfPresent(String.self, forKey: .serverURL)
        scenarioName = try container.decodeIfPresent(String.self, forKey: .scenarioName)
        persona = try container.decodeIfPresent(String.self, forKey: .persona)
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(accessToken, forKey: .accessToken)
        try container.encodeIfPresent(refreshToken, forKey: .refreshToken)
        try container.encode(expiresIn, forKey: .expiresIn)
        try container.encode(tokenType, forKey: .tokenType)
        try container.encode(tenant, forKey: .tenant)
        try container.encodeIfPresent(email, forKey: .email)
        try container.encodeIfPresent(name, forKey: .name)
        try container.encodeIfPresent(role, forKey: .role)
        try container.encode(scope, forKey: .scope)
        try container.encodeIfPresent(productionId, forKey: .productionId)
        try container.encodeIfPresent(serverURL, forKey: .serverURL)
        try container.encodeIfPresent(scenarioName, forKey: .scenarioName)
        try container.encodeIfPresent(persona, forKey: .persona)
    }

    private enum CodingKeys: String, CodingKey {
        case accessToken
        case refreshToken
        case expiresIn
        case tokenType
        case tenant
        case email
        case name
        case role
        case scope
        case productionId
        case serverURL
        case scenarioName
        case persona
    }
}

public protocol TokenStoring: Sendable {
    func load() async -> StoredSession?
    func save(_ session: StoredSession) async
    func clear() async
}

public actor MemoryTokenStore: TokenStoring {
    private var session: StoredSession?

    public init(session: StoredSession? = nil) {
        self.session = session
    }

    public func load() async -> StoredSession? {
        session
    }

    public func save(_ session: StoredSession) async {
        self.session = session
    }

    public func clear() async {
        session = nil
    }
}
