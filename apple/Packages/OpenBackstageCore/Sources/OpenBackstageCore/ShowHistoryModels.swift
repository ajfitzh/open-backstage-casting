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

public struct ShowHistoryCastMemberDTO: Codable, Sendable, Equatable, Identifiable {
    public var name: String
    public var role: String
    public var id: String { "\(name)|\(role)" }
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
