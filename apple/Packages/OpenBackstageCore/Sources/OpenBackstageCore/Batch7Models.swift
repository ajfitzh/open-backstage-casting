import Foundation

// MARK: - Box Office & Ticket Wallet (TASK-102, TASK-104, TASK-106)

public struct BoxOfficeShowDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var title: String
}

public struct BoxOfficeShowsResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var shows: [BoxOfficeShowDTO]
}

public struct SeatAvailabilityDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var label: String
    public var section: String?
    public var status: String
}

public struct PerformanceSeatsResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var performanceId: Int
    public var seats: [SeatAvailabilityDTO]
}

public struct TicketOrderSummaryDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var status: String
    public var createdAt: String
}

public struct MyTicketOrdersResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var orders: [TicketOrderSummaryDTO]
}

// MARK: - Ticket Scan, Digital Playbill & Lobby Announcements (TASK-108..113)

public struct TicketScanResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var eventId: Int
    public var outcome: String
}

public struct PlaybillBioDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var name: String
    public var bio: String
}

public struct PlaybillDTO: Codable, Sendable, Equatable {
    public var productionId: Int
    public var title: String
    public var orgName: String
    public var synopsis: String?
    public var castBios: [PlaybillBioDTO]
}

public struct PlaybillResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var playbill: PlaybillDTO
}

public struct LobbyAnnouncementDTO: Codable, Sendable, Equatable {
    public var message: String
    public var published: Bool
    public var updatedAt: String?
}

public struct LobbyAnnouncementResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var announcement: LobbyAnnouncementDTO
}

public struct LobbyAnnouncementUpdateResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var announcement: LobbyAnnouncementDTO
}

