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
