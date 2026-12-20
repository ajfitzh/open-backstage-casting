import Foundation

// MARK: - Family Profile & Members (TASK-080, TASK-081, TASK-082, TASK-091)

public struct FamilyProfileDTO: Codable, Sendable, Equatable {
    public var personId: Int
    public var fullName: String
    public var phone: String?
    public var address: String?
    public var familyEmail: String?
}

public struct FamilyProfileResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var profile: FamilyProfileDTO
}

public struct FamilyProfileUpdateResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var tenant: String
    public var profile: FamilyProfileDTO
}

public struct FamilyMemberUpdateResponse: Codable, Sendable, Equatable {
    public var ok: Bool
    public var personId: Int
    public var applied: [String]
    public var sensitiveChangeStatus: String
}

public struct FamilySummaryResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var pendingAgreementsCount: Int
    public var auditionSubmissionsCount: Int
}

// MARK: - Media Presign & Show Gallery (TASK-084, TASK-085, TASK-086, TASK-087)

public struct MediaPresignResponse: Codable, Sendable, Equatable {
    public var objectKey: String
    public var uploadUrl: String
    public var contentType: String
    public var sizeBytes: Int
    public var expiresIn: Int
}

public struct GalleryItemDTO: Codable, Sendable, Equatable, Identifiable {
    public var id: Int
    public var productionId: Int
    public var caption: String?
    public var thumbnailUrl: String
}

public struct GalleryResponse: Codable, Sendable, Equatable {
    public var tenant: String
    public var productionId: Int
    public var items: [GalleryItemDTO]
}
