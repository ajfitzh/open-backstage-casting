import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct APIError: Error, Sendable, Equatable {
    public var statusCode: Int
    public var message: String
    public var workspaces: [WorkspaceChoice]

    public init(statusCode: Int, message: String, workspaces: [WorkspaceChoice] = []) {
        self.statusCode = statusCode
        self.message = message
        self.workspaces = workspaces
    }
}

public final class APIClient: Sendable {
    public let baseURL: URL
    private let tokenStore: any TokenStoring
    private let transport: Transport

    public init(baseURL: URL, tokenStore: any TokenStoring) {
        self.baseURL = baseURL
        self.tokenStore = tokenStore
        self.transport = { request in
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw APIError(statusCode: -1, message: "The server did not return an HTTP response.")
            }
            return (data, http.statusCode)
        }
    }

    public init(baseURL: URL, tokenStore: any TokenStoring, transport: @escaping Transport) {
        self.baseURL = baseURL
        self.tokenStore = tokenStore
        self.transport = transport
    }

    public func exchangeApple(
        identityToken: String,
        fullName: String? = nil,
        tenant: String? = nil
    ) async throws -> AuthSession {
        let session: AuthSession = try await send(
            path: "/api/v1/auth/exchange",
            method: "POST",
            body: AppleExchangeBody(identityToken: identityToken, fullName: fullName, tenant: tenant),
            authorize: false
        )
        await tokenStore.save(StoredSession(auth: session, serverURL: baseURL.absoluteString))
        return session
    }

    public func exchangeBiometric(biometricToken: String, tenant: String) async throws -> AuthSession {
        let session: AuthSession = try await send(
            path: "/api/v1/auth/exchange",
            method: "POST",
            body: BiometricExchangeBody(biometricToken: biometricToken, tenant: tenant),
            authorize: false
        )
        await tokenStore.save(StoredSession(auth: session, serverURL: baseURL.absoluteString))
        return session
    }

    public func qaAccounts() async throws -> QAAccountsResponse {
        try await send(
            path: "/api/v1/auth/qa-accounts",
            method: "GET",
            authorize: false
        )
    }

    public func exchangeQATester(
        email: String,
        tenant: String = "qa"
    ) async throws -> AuthSession {
        let session: AuthSession = try await send(
            path: "/api/v1/auth/exchange",
            method: "POST",
            body: QATesterExchangeBody(email: email, tenant: tenant),
            authorize: false
        )
        await tokenStore.save(StoredSession(auth: session, serverURL: baseURL.absoluteString))
        return session
    }

    public func demoScenarioCatalog() async throws -> DemoScenarioCatalogResponse {
        try await send(
            path: "/api/v1/auth/demo-scenario",
            method: "GET",
            authorize: false
        )
    }

    public func enterDemoJourney(
        journeyId: String,
        passcode: String
    ) async throws -> AuthSession {
        let session: AuthSession = try await send(
            path: "/api/v1/auth/demo-scenario",
            method: "POST",
            body: DemoJourneyBody(journey: journeyId, passcode: passcode),
            authorize: false
        )
        await tokenStore.save(StoredSession(auth: session, serverURL: baseURL.absoluteString))
        return session
    }

    public func enterDemoScenario(
        scenario: String,
        persona: String? = nil,
        passcode: String
    ) async throws -> AuthSession {
        let session: AuthSession = try await send(
            path: "/api/v1/auth/demo-scenario",
            method: "POST",
            body: DemoScenarioBody(scenario: scenario, persona: persona, passcode: passcode),
            authorize: false
        )
        await tokenStore.save(StoredSession(auth: session, serverURL: baseURL.absoluteString))
        return session
    }

    public func switchDemoPersona(
        tenant: String,
        persona: String,
        passcode: String? = nil
    ) async throws -> AuthSession {
        let useBearer = (passcode?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
        let session: AuthSession = try await send(
            path: "/api/v1/auth/demo-scenario",
            method: "POST",
            body: DemoSwitchBody(tenant: tenant, persona: persona, passcode: passcode),
            authorize: useBearer
        )
        await tokenStore.save(StoredSession(auth: session, serverURL: baseURL.absoluteString))
        return session
    }

    public func refresh() async throws -> AuthSession {
        let existing = await tokenStore.load()
        guard let refreshToken = existing?.refreshToken, !refreshToken.isEmpty else {
            throw APIError(statusCode: 401, message: "Refresh token is missing.")
        }
        let session: AuthSession = try await send(
            path: "/api/v1/auth/refresh",
            method: "POST",
            body: RefreshBody(refreshToken: refreshToken),
            authorize: false
        )
        var stored = StoredSession(auth: session, serverURL: existing?.serverURL ?? baseURL.absoluteString)
        if stored.scenarioName == nil {
            stored.scenarioName = existing?.scenarioName
        }
        if stored.persona == nil {
            stored.persona = existing?.persona
        }
        await tokenStore.save(stored)
        return session
    }

    public func listWorkspaces() async throws -> [AuthorizedWorkspaceDTO] {
        let response: AuthorizedWorkspacesResponse = try await send(
            path: "/api/v1/auth/workspaces",
            method: "GET",
            authorize: true
        )
        return response.workspaces
    }

    public func switchWorkspace(tenant: String) async throws -> AuthSession {
        let existing = await tokenStore.load()
        let session: AuthSession = try await send(
            path: "/api/v1/auth/exchange",
            method: "POST",
            body: SwitchWorkspaceBody(
                tenant: tenant,
                refreshToken: existing?.refreshToken,
                accessToken: existing?.accessToken
            ),
            authorize: true
        )
        var stored = StoredSession(auth: session, serverURL: existing?.serverURL ?? baseURL.absoluteString)
        if stored.scenarioName == nil {
            stored.scenarioName = existing?.scenarioName
        }
        if stored.persona == nil {
            stored.persona = existing?.persona
        }
        await tokenStore.save(stored)
        return session
    }

    public func familyHub() async throws -> FamilyHub {
        try await send(path: "/api/v1/family/hub", method: "GET", authorize: true)
    }

    public func schedule(productionId: Int? = nil) async throws -> Schedule {
        var query: [URLQueryItem] = []
        if let productionId {
            query.append(URLQueryItem(name: "productionId", value: String(productionId)))
        }
        return try await send(path: "/api/v1/schedule", method: "GET", query: query, authorize: true)
    }

    public func submitConflict(
        productionId: Int,
        studentExternalId: Int,
        eventExternalId: Int? = nil,
        conflictType: String,
        notes: String
    ) async throws -> ConflictSubmission {
        try await send(
            path: "/api/v1/family/conflicts",
            method: "POST",
            body: SubmitConflictBody(
                productionId: productionId,
                studentExternalId: studentExternalId,
                eventExternalId: eventExternalId,
                conflictType: conflictType,
                notes: notes
            ),
            authorize: true
        )
    }

    public func updateConflict(
        conflictId: Int,
        conflictType: String,
        notes: String
    ) async throws -> OkResult {
        try await send(
            path: "/api/v1/family/conflicts",
            method: "PATCH",
            body: UpdateConflictBody(conflictId: conflictId, conflictType: conflictType, notes: notes),
            authorize: true
        )
    }

    public func withdrawConflict(conflictId: Int) async throws -> OkResult {
        try await send(
            path: "/api/v1/family/conflicts",
            method: "DELETE",
            query: [URLQueryItem(name: "conflictId", value: String(conflictId))],
            authorize: true
        )
    }

    public func mailbox() async throws -> Mailbox {
        try await send(path: "/api/v1/mailbox", method: "GET", authorize: true)
    }

    public func thread(id: Int) async throws -> MailboxThreadDetail {
        try await send(path: "/api/v1/mailbox/\(id)", method: "GET", authorize: true)
    }

    public func reply(threadId: Int, body: String) async throws -> ReplyResult {
        try await send(
            path: "/api/v1/mailbox/\(threadId)/reply",
            method: "POST",
            body: ReplyBody(body: body),
            authorize: true
        )
    }

    public func claimSlot(slotId: Int) async throws -> SlotResult {
        try await send(path: "/api/v1/mailbox/slots/\(slotId)/claim", method: "POST", authorize: true)
    }

    public func unclaimSlot(slotId: Int) async throws -> SlotResult {
        try await send(path: "/api/v1/mailbox/slots/\(slotId)/unclaim", method: "POST", authorize: true)
    }

    public func script(productionId: Int) async throws -> ScriptDocument {
        try await send(path: "/api/v1/scripts/\(productionId)", method: "GET", authorize: true)
    }

    public func scriptLibrary() async throws -> ScriptLibraryResponse {
        try await send(path: "/api/v1/scripts/library", method: "GET", authorize: true)
    }

    public func scriptLibraryItem(id: Int) async throws -> ScriptDocument {
        try await send(path: "/api/v1/scripts/library/\(id)", method: "GET", authorize: true)
    }

    public func blocking(productionId: Int) async throws -> BlockingResponseDTO {
        try await send(path: "/api/v1/scripts/\(productionId)/blocking", method: "GET", authorize: true)
    }

    public func startPairing() async throws -> PairingStart {
        try await send(
            path: "/api/v1/tv/pair/start",
            method: "POST",
            body: EmptyBody(),
            authorize: false
        )
    }

    public func pollPairing(code: String, pollToken: String) async throws -> PairingPoll {
        let poll: PairingPoll = try await send(
            path: "/api/v1/tv/pair/poll",
            method: "GET",
            query: [
                URLQueryItem(name: "code", value: code),
                URLQueryItem(name: "pollToken", value: pollToken),
            ],
            authorize: false
        )
        if case .approved(let approved) = poll {
            await tokenStore.save(StoredSession(pairing: approved))
        }
        return poll
    }

    public func greenRoom(productionId: Int) async throws -> GreenRoom {
        try await send(
            path: "/api/v1/tv/green-room",
            method: "GET",
            query: [URLQueryItem(name: "productionId", value: String(productionId))],
            authorize: true
        )
    }

    public func registerDevice(token: String, environment: String) async throws -> OkResult {
        try await send(
            path: "/api/v1/devices/apns",
            method: "POST",
            body: DeviceRegistrationBody(token: token, environment: environment),
            authorize: true
        )
    }

    public func unregisterDevice(token: String) async throws -> OkResult {
        try await send(
            path: "/api/v1/devices/apns",
            method: "DELETE",
            body: DeviceTokenBody(token: token),
            authorize: true
        )
    }

    public func mailboxRecipients() async throws -> MailboxRecipients {
        try await send(path: "/api/v1/mailbox/recipients", method: "GET", authorize: true)
    }

    public func createThread(
        kind: String,
        subject: String,
        body: String,
        recipientPersonIds: [Int]? = nil,
        replyPolicy: String? = nil,
        audienceType: String? = nil,
        productionId: Int? = nil,
        classId: Int? = nil,
        studentPersonId: Int? = nil
    ) async throws -> ThreadCreated {
        try await send(
            path: "/api/v1/mailbox/threads",
            method: "POST",
            body: CreateThreadBody(
                kind: kind,
                subject: subject,
                body: body,
                recipientPersonIds: recipientPersonIds,
                replyPolicy: replyPolicy,
                audienceType: audienceType,
                productionId: productionId,
                classId: classId,
                studentPersonId: studentPersonId
            ),
            authorize: true
        )
    }

    /// Decodes both the enabled feed and `liveKit: null`.
    public func stageFeed(productionId: Int, feed: String? = nil) async throws -> TvStageFeed {
        var query = [URLQueryItem(name: "productionId", value: String(productionId))]
        if let feed, !feed.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            query.append(URLQueryItem(name: "feed", value: feed))
        }
        return try await send(
            path: "/api/v1/tv/stage-feed",
            method: "GET",
            query: query,
            authorize: true
        )
    }

    public func staffDailyCall() async throws -> StaffDailyCallResponse {
        try await send(
            path: "/api/v1/staff/daily-call",
            method: "GET",
            authorize: true
        )
    }

    // MARK: - Batch 3: Shifts, Roster, Check-In, Alerts, Stations

    public func shifts() async throws -> ShiftsListResponse {
        try await send(
            path: "/api/v1/shifts",
            method: "GET",
            authorize: true
        )
    }

    public func acceptShift(grantId: Int) async throws -> ShiftActionResponse {
        try await send(
            path: "/api/v1/shifts/\(grantId)/accept",
            method: "POST",
            body: EmptyBody(),
            authorize: true
        )
    }

    public func dropShift(grantId: Int) async throws -> ShiftActionResponse {
        try await send(
            path: "/api/v1/shifts/\(grantId)/drop",
            method: "POST",
            body: EmptyBody(),
            authorize: true
        )
    }

    public func shiftRoster(eventId: Int) async throws -> ShiftRosterResponse {
        try await send(
            path: "/api/v1/shifts/roster",
            method: "GET",
            query: [URLQueryItem(name: "eventId", value: String(eventId))],
            authorize: true
        )
    }

    public func shiftCheckIn(
        eventId: Int,
        subjectPersonId: Int,
        action: String,
        reversesAuditId: Int? = nil
    ) async throws -> ShiftCheckInResponse {
        try await send(
            path: "/api/v1/shifts/check-in",
            method: "POST",
            body: ShiftCheckInBody(
                eventId: eventId,
                subjectPersonId: subjectPersonId,
                action: action,
                reversesAuditId: reversesAuditId
            ),
            authorize: true
        )
    }

    public func runnerAlerts(eventId: Int) async throws -> RunnerAlertsResponse {
        try await send(
            path: "/api/v1/live-state/alerts",
            method: "GET",
            query: [URLQueryItem(name: "eventId", value: String(eventId))],
            authorize: true
        )
    }

    public func acknowledgeRunnerAlert(
        eventId: Int,
        alertId: String
    ) async throws -> AcknowledgeRunnerAlertResponse {
        try await send(
            path: "/api/v1/live-state/alerts",
            method: "POST",
            body: AcknowledgeAlertBody(eventId: eventId, alertId: alertId),
            authorize: true
        )
    }

    public func stationHeartbeat(status: String) async throws -> StationHeartbeatResponse {
        try await send(
            path: "/api/v1/stations/heartbeat",
            method: "POST",
            body: StationHeartbeatBody(status: status),
            authorize: true
        )
    }

    public func revokeStation(id: Int) async throws -> StationRevokeResponse {
        try await send(
            path: "/api/v1/stations/\(id)/revoke",
            method: "POST",
            body: EmptyBody(),
            authorize: true
        )
    }

    public func intercomMobileToken(
        eventId: Int,
        channel: String = "crew"
    ) async throws -> IntercomMobileTokenResponse {
        try await send(
            path: "/api/v1/intercom/mobile-token",
            method: "POST",
            body: IntercomTokenBody(eventId: eventId, channel: channel),
            authorize: true
        )
    }

    // MARK: - Batch 4: Auditions, Booking, Drafts, Conflict Locks

    public func auditions() async throws -> AuditionsListResponse {
        try await send(
            path: "/api/v1/auditions",
            method: "GET",
            authorize: true
        )
    }

    public func bookAuditionSlot(slotId: Int) async throws -> AuditionBookResponse {
        try await send(
            path: "/api/v1/auditions/slots/\(slotId)/book",
            method: "POST",
            body: EmptyBody(),
            authorize: true
        )
    }

    public func cancelAuditionSlot(slotId: Int) async throws -> AuditionCancelResponse {
        try await send(
            path: "/api/v1/auditions/slots/\(slotId)/book",
            method: "DELETE",
            authorize: true
        )
    }

    public func saveAuditionDraft(
        productionId: Int,
        song: String? = nil,
        monologue: String? = nil,
        vocalRange: String? = nil,
        voiceType: String? = nil
    ) async throws -> AuditionDraftResponse {
        try await send(
            path: "/api/v1/auditions/draft",
            method: "POST",
            body: AuditionDraftBody(
                productionId: productionId,
                song: song,
                monologue: monologue,
                vocalRange: vocalRange,
                voiceType: voiceType
            ),
            authorize: true
        )
    }

    public func auditionConflictLocks(
        productionId: Int
    ) async throws -> AuditionConflictLocksResponse {
        try await send(
            path: "/api/v1/auditions/conflicts",
            method: "GET",
            query: [URLQueryItem(name: "productionId", value: String(productionId))],
            authorize: true
        )
    }

    public func agreements() async throws -> AgreementsListResponse {
        try await send(
            path: "/api/v1/agreements",
            method: "GET",
            authorize: true
        )
    }

    public func signAgreement(
        id: Int,
        typedName: String,
        initials: String? = nil
    ) async throws -> SignAgreementResponse {
        try await send(
            path: "/api/v1/agreements/\(id)/sign",
            method: "POST",
            body: SignAgreementBody(typedName: typedName, initials: initials),
            authorize: true
        )
    }

    public func complianceStatus() async throws -> ComplianceStatusResponse {
        try await send(
            path: "/api/v1/compliance/status",
            method: "GET",
            authorize: true
        )
    }

    public func callbacks() async throws -> CallbacksListResponse {
        try await send(
            path: "/api/v1/callbacks",
            method: "GET",
            authorize: true
        )
    }

    public func acknowledgeCallback(id: Int) async throws -> AcknowledgeCallbackResponse {
        try await send(
            path: "/api/v1/callbacks/\(id)/ack",
            method: "POST",
            body: EmptyBody(),
            authorize: true
        )
    }

    // MARK: - Batch 5: Family Profile, Members, Summary

    public func familyProfile() async throws -> FamilyProfileResponse {
        try await send(
            path: "/api/v1/family/profile",
            method: "GET",
            authorize: true
        )
    }

    public func updateFamilyProfile(
        phone: String? = nil,
        address: String? = nil,
        familyEmail: String? = nil
    ) async throws -> FamilyProfileUpdateResponse {
        try await send(
            path: "/api/v1/family/profile",
            method: "PATCH",
            body: FamilyProfilePatchBody(
                phone: phone,
                address: address,
                familyEmail: familyEmail
            ),
            authorize: true
        )
    }

    public func updateFamilyMember(
        personId: Int,
        firstName: String? = nil,
        lastName: String? = nil,
        allergyUpdateRequest: String? = nil
    ) async throws -> FamilyMemberUpdateResponse {
        try await send(
            path: "/api/v1/family/members/\(personId)",
            method: "PATCH",
            body: FamilyMemberPatchBody(
                firstName: firstName,
                lastName: lastName,
                allergyUpdateRequest: allergyUpdateRequest
            ),
            authorize: true
        )
    }

    public func familySummary() async throws -> FamilySummaryResponse {
        try await send(
            path: "/api/v1/family/summary",
            method: "GET",
            authorize: true
        )
    }

    public func presignMedia(
        purpose: String,
        contentType: String,
        sizeBytes: Int,
        personId: Int
    ) async throws -> MediaPresignResponse {
        try await send(
            path: "/api/v1/media/presign",
            method: "POST",
            body: MediaPresignBody(
                purpose: purpose,
                contentType: contentType,
                sizeBytes: sizeBytes,
                personId: personId
            ),
            authorize: true
        )
    }

    public func gallery(productionId: Int) async throws -> GalleryResponse {
        try await send(
            path: "/api/v1/gallery",
            method: "GET",
            query: [URLQueryItem(name: "productionId", value: String(productionId))],
            authorize: true
        )
    }

    public func showHistory(limit: Int = 8, cursor: Int? = nil) async throws -> ShowHistoryListResponse {
        var query = [URLQueryItem(name: "limit", value: String(limit))]
        if let cursor {
            query.append(URLQueryItem(name: "cursor", value: String(cursor)))
        }
        return try await send(
            path: "/api/v1/show-history",
            method: "GET",
            query: query,
            authorize: true
        )
    }

    public func showHistoryDetail(productionId: Int) async throws -> ShowHistoryDetailResponse {
        try await send(
            path: "/api/v1/show-history/\(productionId)",
            method: "GET",
            authorize: true
        )
    }

    public func actorHistory(personId: Int, limit: Int = 20, cursor: Int? = nil) async throws -> ActorHistoryResponse {
        var query = [URLQueryItem(name: "limit", value: String(limit))]
        if let cursor {
            query.append(URLQueryItem(name: "cursor", value: String(cursor)))
        }
        return try await send(
            path: "/api/v1/show-history/actors/\(personId)",
            method: "GET",
            query: query,
            authorize: true
        )
    }

    public func roleHistory(
        title: String,
        role: String,
        limit: Int = 20,
        cursor: Int? = nil
    ) async throws -> RoleHistoryResponse {
        var query = [
            URLQueryItem(name: "title", value: title),
            URLQueryItem(name: "role", value: role),
            URLQueryItem(name: "limit", value: String(limit)),
        ]
        if let cursor {
            query.append(URLQueryItem(name: "cursor", value: String(cursor)))
        }
        return try await send(
            path: "/api/v1/show-history/roles",
            method: "GET",
            query: query,
            authorize: true
        )
    }

    /// Loads a relative API or site path, sending the bearer token for `/api/` routes.
    public func mediaData(from rawURL: String) async throws -> Data {
        let resolved = try resolveMediaURL(rawURL)
        let needsAuth = resolved.path.hasPrefix("/api/")
        return try await loadAbsolute(url: resolved, authorize: needsAuth)
    }

    public func resolveMediaURL(_ rawURL: String) throws -> URL {
        let trimmed = rawURL.trimmingCharacters(in: .whitespacesAndNewlines)
        if let absolute = URL(string: trimmed), absolute.scheme != nil {
            return absolute
        }
        guard let resolved = URL(string: trimmed, relativeTo: baseURL)?.absoluteURL else {
            throw APIError(statusCode: -1, message: "The media URL is invalid.")
        }
        return resolved
    }

    // MARK: - Batch 6: Notification Preferences & Mailbox Attachments

    public func notificationPreferences() async throws -> NotificationPreferencesResponse {
        try await send(
            path: "/api/v1/notifications/preferences",
            method: "GET",
            authorize: true
        )
    }

    public func updateNotificationPreferences(
        mailbox: Bool? = nil,
        callBoard: Bool? = nil,
        conflicts: Bool? = nil,
        shifts: Bool? = nil
    ) async throws -> NotificationPreferencesUpdateResponse {
        try await send(
            path: "/api/v1/notifications/preferences",
            method: "PATCH",
            body: NotificationPreferencesPatchBody(
                mailbox: mailbox,
                callBoard: callBoard,
                conflicts: conflicts,
                shifts: shifts
            ),
            authorize: true
        )
    }

    public func presignMailboxAttachment(
        threadId: Int,
        contentType: String,
        sizeBytes: Int
    ) async throws -> MediaPresignResponse {
        try await send(
            path: "/api/v1/mailbox/attachments/presign",
            method: "POST",
            body: MailboxAttachmentPresignBody(
                threadId: threadId,
                contentType: contentType,
                sizeBytes: sizeBytes
            ),
            authorize: true
        )
    }

    // MARK: - Batch 7: Box Office & Ticket Wallet

    public func ticketShows() async throws -> BoxOfficeShowsResponse {
        try await send(
            path: "/api/v1/tickets/shows",
            method: "GET",
            authorize: true
        )
    }

    public func performanceSeats(performanceId: Int) async throws -> PerformanceSeatsResponse {
        try await send(
            path: "/api/v1/tickets/performances/\(performanceId)/seats",
            method: "GET",
            authorize: true
        )
    }

    public func myTicketOrders() async throws -> MyTicketOrdersResponse {
        try await send(
            path: "/api/v1/tickets/my-orders",
            method: "GET",
            authorize: true
        )
    }

    public func scanTicket(eventId: Int, qrCode: String) async throws -> TicketScanResponse {
        try await send(
            path: "/api/v1/tickets/scan",
            method: "POST",
            body: TicketScanBody(eventId: eventId, qrCode: qrCode),
            authorize: true
        )
    }

    public func playbill(productionId: Int) async throws -> PlaybillResponse {
        try await send(
            path: "/api/v1/playbill/\(productionId)",
            method: "GET",
            authorize: true
        )
    }

    public func lobbyAnnouncements() async throws -> LobbyAnnouncementResponse {
        try await send(
            path: "/api/v1/foh/lobby/announcements",
            method: "GET",
            authorize: true
        )
    }

    public func updateLobbyAnnouncements(message: String, published: Bool) async throws -> LobbyAnnouncementUpdateResponse {
        try await send(
            path: "/api/v1/foh/lobby/announcements",
            method: "PATCH",
            body: LobbyAnnouncementPatchBody(message: message, published: published),
            authorize: true
        )
    }

    public typealias Transport = @Sendable (URLRequest) async throws -> (Data, Int)

    private func send<Response: Decodable>(
        path: String,
        method: String,
        query: [URLQueryItem] = [],
        authorize: Bool
    ) async throws -> Response {
        let data = try await load(
            path: path,
            method: method,
            query: query,
            body: nil,
            authorize: authorize
        )
        return try JSONDecoder().decode(Response.self, from: data)
    }

    private func send<Response: Decodable, Body: Encodable>(
        path: String,
        method: String,
        query: [URLQueryItem] = [],
        body: Body,
        authorize: Bool
    ) async throws -> Response {
        let encoded = try JSONEncoder().encode(body)
        let data = try await load(
            path: path,
            method: method,
            query: query,
            body: encoded,
            authorize: authorize
        )
        return try JSONDecoder().decode(Response.self, from: data)
    }

    /// Authenticated calls send `Authorization: Bearer` from the token store.
    /// Exchange, refresh, pair start, and pair poll pass `authorize: false`.
    private func load(
        path: String,
        method: String,
        query: [URLQueryItem],
        body: Data?,
        authorize: Bool
    ) async throws -> Data {
        let url = try makeURL(path: path, query: query)
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if authorize {
            guard let session = await tokenStore.load() else {
                throw APIError(statusCode: 401, message: "Sign in required.")
            }
            request.setValue("Bearer \(session.accessToken)", forHTTPHeaderField: "Authorization")
        }

        let (data, status) = try await transport(request)
        guard (200..<300).contains(status) else {
            if let envelope = try? JSONDecoder().decode(ErrorEnvelope.self, from: data) {
                throw APIError(
                    statusCode: status,
                    message: envelope.error,
                    workspaces: envelope.workspaces ?? []
                )
            }
            throw APIError(statusCode: status, message: "HTTP \(status)")
        }
        return data
    }

    private func makeURL(path: String, query: [URLQueryItem]) throws -> URL {
        let suffix = path.hasPrefix("/") ? path : "/" + path
        let root = baseURL.absoluteString.hasSuffix("/")
            ? String(baseURL.absoluteString.dropLast())
            : baseURL.absoluteString
        guard var components = URLComponents(string: root + suffix) else {
            throw APIError(statusCode: -1, message: "Invalid URL.")
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url else {
            throw APIError(statusCode: -1, message: "Invalid URL.")
        }
        return url
    }

    private func loadAbsolute(url: URL, authorize: Bool) async throws -> Data {
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("*/*", forHTTPHeaderField: "Accept")
        if authorize {
            guard let session = await tokenStore.load() else {
                throw APIError(statusCode: 401, message: "Sign in required.")
            }
            request.setValue("Bearer \(session.accessToken)", forHTTPHeaderField: "Authorization")
        }

        let (data, status) = try await transport(request)
        guard (200..<300).contains(status) else {
            if let envelope = try? JSONDecoder().decode(ErrorEnvelope.self, from: data) {
                throw APIError(
                    statusCode: status,
                    message: envelope.error,
                    workspaces: envelope.workspaces ?? []
                )
            }
            throw APIError(statusCode: status, message: "The server returned status \(status).")
        }
        return data
    }
}

private struct ErrorEnvelope: Decodable {
    var error: String
    var workspaces: [WorkspaceChoice]?
}

private struct EmptyBody: Encodable {}

private struct AppleExchangeBody: Encodable {
    var identityToken: String
    var fullName: String?
    var tenant: String?

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode("apple", forKey: .method)
        try container.encode(identityToken, forKey: .identityToken)
        try container.encodeIfPresent(fullName, forKey: .fullName)
        try container.encodeIfPresent(tenant, forKey: .tenant)
    }

    private enum CodingKeys: String, CodingKey {
        case method
        case identityToken
        case fullName
        case tenant
    }
}

private struct BiometricExchangeBody: Encodable {
    var method = "biometric"
    var biometricToken: String
    var tenant: String
}

private struct QATesterExchangeBody: Encodable {
    var method = "qa-tester"
    var email: String
    var tenant: String
}

private struct DemoJourneyBody: Encodable {
    var intent = "journey"
    var journey: String
    var passcode: String
}

private struct DemoScenarioBody: Encodable {
    var intent = "scenario"
    var scenario: String
    var persona: String?
    var passcode: String
}

private struct DemoSwitchBody: Encodable {
    var intent = "switch"
    var tenant: String
    var persona: String
    var passcode: String?
}

private struct RefreshBody: Encodable {
    var refreshToken: String
}

private struct SwitchWorkspaceBody: Encodable {
    var method = "switch-workspace"
    var tenant: String
    var refreshToken: String?
    var accessToken: String?
}

private struct SubmitConflictBody: Encodable {
    var productionId: Int
    var studentExternalId: Int
    var eventExternalId: Int?
    var conflictType: String
    var notes: String
}

private struct UpdateConflictBody: Encodable {
    var conflictId: Int
    var conflictType: String
    var notes: String
}

private struct ReplyBody: Encodable {
    var body: String
}

private struct DeviceRegistrationBody: Encodable {
    var token: String
    var environment: String
}

private struct DeviceTokenBody: Encodable {
    var token: String
}

/// Compose body for `POST /api/v1/mailbox/threads`. Attachments, signup sheets,
/// and `sendEmailNotification` are intentionally absent.
private struct CreateThreadBody: Encodable {
    var kind: String
    var subject: String
    var body: String
    var recipientPersonIds: [Int]?
    var replyPolicy: String?
    var audienceType: String?
    var productionId: Int?
    var classId: Int?
    var studentPersonId: Int?
}

private struct ShiftCheckInBody: Encodable {
    var eventId: Int
    var subjectPersonId: Int
    var action: String
    var reversesAuditId: Int?
}

private struct AcknowledgeAlertBody: Encodable {
    var eventId: Int
    var alertId: String
}

private struct StationHeartbeatBody: Encodable {
    var status: String
}

private struct IntercomTokenBody: Encodable {
    var eventId: Int
    var channel: String
}

private struct AuditionDraftBody: Encodable {
    var productionId: Int
    var song: String?
    var monologue: String?
    var vocalRange: String?
    var voiceType: String?
}

private struct SignAgreementBody: Encodable {
    var typedName: String
    var initials: String?
}

private struct FamilyProfilePatchBody: Encodable {
    var phone: String?
    var address: String?
    var familyEmail: String?
}

private struct FamilyMemberPatchBody: Encodable {
    var firstName: String?
    var lastName: String?
    var allergyUpdateRequest: String?
}

private struct MediaPresignBody: Encodable {
    var purpose: String
    var contentType: String
    var sizeBytes: Int
    var personId: Int
}

private struct NotificationPreferencesPatchBody: Encodable {
    var mailbox: Bool?
    var callBoard: Bool?
    var conflicts: Bool?
    var shifts: Bool?
}

private struct MailboxAttachmentPresignBody: Encodable {
    var threadId: Int
    var contentType: String
    var sizeBytes: Int
}

private struct TicketScanBody: Encodable {
    var eventId: Int
    var qrCode: String
}

private struct LobbyAnnouncementPatchBody: Encodable {
    var message: String
    var published: Bool
}
