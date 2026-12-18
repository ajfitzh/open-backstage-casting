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
        productionId: Int? = nil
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
    }

    public init(auth: AuthSession) {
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
            productionId: nil
        )
    }

    public init(pairing: PairingApproved) {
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
            productionId: pairing.productionId
        )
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
