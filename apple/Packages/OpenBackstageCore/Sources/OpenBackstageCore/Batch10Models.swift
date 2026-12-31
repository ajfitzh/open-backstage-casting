import Foundation

// MARK: - Batch 10 Platform, Security, Testing & Release Hardening (TASK-140..143)

public struct AuthorizedWorkspaceDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String { slug }
    public var slug: String
    public var name: String
    public var role: String

    public init(slug: String, name: String, role: String) {
        self.slug = slug
        self.name = name
        self.role = role
    }

    public func accessibilityLabel(selected: Bool) -> String {
        let selection = selected ? "selected" : "not selected"
        return "\(name), \(role), \(selection)"
    }
}

public struct AuthorizedWorkspacesResponse: Codable, Sendable, Equatable {
    public var workspaces: [AuthorizedWorkspaceDTO]
}

public struct ActiveSessionDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var deviceLabel: String
    public var lastSeenAt: String
    public var isCurrent: Bool
}

public struct SyncConflictItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var entityLabel: String
    public var summary: String
    public var resolution: String
}
