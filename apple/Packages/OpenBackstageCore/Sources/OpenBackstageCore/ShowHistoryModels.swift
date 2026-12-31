import Foundation

public struct ShowHistoryItemDTO: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var id: Int
    public var title: String
    public var season: String
    public var year: Int?
    public var session: String
    public var status: String
    public var posterUrl: String?
    public var photoCount: Int
    public var castCount: Int

    public init(
        id: Int,
        title: String,
        season: String,
        year: Int?,
        session: String,
        status: String,
        posterUrl: String?,
        photoCount: Int,
        castCount: Int
    ) {
        self.id = id
        self.title = title
        self.season = season
        self.year = year
        self.session = session
        self.status = status
        self.posterUrl = posterUrl
        self.photoCount = photoCount
        self.castCount = castCount
    }
}

public struct ShowHistoryListResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var orgName: String
    public var items: [ShowHistoryItemDTO]
    public var nextCursor: Int?
}

public struct ShowHistoryCastMemberDTO: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var personId: Int?
    public var name: String
    public var role: String
    public var roleHistoryAvailable: Bool
    public var id: String { "\(personId ?? 0)|\(name)|\(role)" }
}

public struct ActorHistoryItemDTO: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var assignmentId: Int
    public var productionId: Int
    public var title: String
    public var season: String
    public var year: Int?
    public var role: String
    public var id: Int { assignmentId }
}

public struct ActorHistoryResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var personId: Int
    public var name: String
    public var items: [ActorHistoryItemDTO]
    public var nextCursor: Int?
}

public struct RoleHistoryItemDTO: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var assignmentId: Int
    public var personId: Int
    public var actorName: String
    public var productionId: Int
    public var title: String
    public var season: String
    public var year: Int?
    public var id: Int { assignmentId }
}

public struct RoleHistoryResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var title: String
    public var role: String
    public var items: [RoleHistoryItemDTO]
    public var nextCursor: Int?
}

public struct ShowHistoryMediaDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var caption: String?
    public var url: String
    public var type: String
}

public struct ShowHistoryDetailDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
    public var season: String
    public var year: Int?
    public var session: String
    public var status: String
    public var posterUrl: String?
    public var photoCount: Int
    public var castCount: Int
    public var openingNight: String?
    public var closingNight: String?
    public var venue: String
    public var cast: [ShowHistoryCastMemberDTO]
    public var media: [ShowHistoryMediaDTO]
}

public struct ShowHistoryDetailResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var production: ShowHistoryDetailDTO
}
