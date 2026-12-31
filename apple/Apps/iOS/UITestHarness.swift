#if DEBUG
import Foundation
import OpenBackstageCore
import SwiftUI

enum UITestMode: String, Sendable {
    case signIn = "signin"
    case signInWorkspaces = "signin-workspaces"
    case parent = "parent"
    case actor = "actor"
    case staff = "staff"
    case stationRevoked = "station-revoked"
}

struct UITestConfig: Sendable {
    let mode: UITestMode
    let tenant: String
    let colorSchemeOverride: ColorScheme?

    static let current: UITestConfig? = {
        let args = ProcessInfo.processInfo.arguments
        var mode: UITestMode?
        var tenant = "harbor-playhouse"
        var colorSchemeOverride: ColorScheme?

        for arg in args {
            if let value = arg.splitPrefix("--uitest-mode=") {
                mode = UITestMode(rawValue: value)
            } else if let value = arg.splitPrefix("--uitest-tenant="), !value.isEmpty {
                tenant = value
            } else if let value = arg.splitPrefix("--uitest-theme=") {
                switch value.lowercased() {
                case "light":
                    colorSchemeOverride = .light
                case "dark":
                    colorSchemeOverride = .dark
                default:
                    colorSchemeOverride = nil
                }
            }
        }

        guard let mode else { return nil }
        return UITestConfig(mode: mode, tenant: tenant, colorSchemeOverride: colorSchemeOverride)
    }()

    static var isActive: Bool {
        current != nil
    }

    static let signInWorkspaceChoices: [WorkspaceChoice] = [
        WorkspaceChoice(slug: "harbor-playhouse", name: "Harbor Playhouse"),
        WorkspaceChoice(slug: "riverbend-stage", name: "Riverbend Stage"),
    ]

    var roleLabel: String {
        switch mode {
        case .staff:
            return "Stage Manager"
        case .stationRevoked:
            return "Station"
        case .actor:
            return "Student"
        case .signIn, .signInWorkspaces, .parent:
            return "Parent"
        }
    }

    var authorizedWorkspaces: [AuthorizedWorkspaceDTO] {
        [
            AuthorizedWorkspaceDTO(slug: "harbor-playhouse", name: "Harbor Playhouse", role: roleLabel),
            AuthorizedWorkspaceDTO(
                slug: "riverbend-stage",
                name: "Riverbend Stage",
                role: mode == .parent ? "Admin" : roleLabel
            ),
        ]
    }

    var initialSession: StoredSession? {
        switch mode {
        case .signIn, .signInWorkspaces:
            return nil
        case .parent:
            return StoredSession(
                accessToken: "uitest-parent-token",
                refreshToken: "uitest-parent-refresh",
                expiresIn: 3600,
                tokenType: "Bearer",
                tenant: tenant,
                email: "parent@qa.test",
                name: "Jordan Rivera",
                role: "Parent",
                scope: "parent"
            )
        case .actor:
            return StoredSession(
                accessToken: "uitest-actor-token",
                refreshToken: "uitest-actor-refresh",
                expiresIn: 3600,
                tokenType: "Bearer",
                tenant: tenant,
                email: "avery@qa.test",
                name: "Avery Rivera",
                role: "Student",
                scope: "actor"
            )
        case .staff:
            return StoredSession(
                accessToken: "uitest-staff-token",
                refreshToken: "uitest-staff-refresh",
                expiresIn: 3600,
                tokenType: "Bearer",
                tenant: tenant,
                email: "stage@qa.test",
                name: "Morgan Ellis",
                role: "Stage Manager",
                scope: "staff"
            )
        case .stationRevoked:
            return StoredSession(
                accessToken: "uitest-station-token",
                refreshToken: nil,
                expiresIn: 3600,
                tokenType: "Bearer",
                tenant: tenant,
                email: "station@qa.test",
                name: "Stage Door iPad",
                role: "Station",
                scope: "station"
            )
        }
    }

    func makeTransport() -> APIClient.Transport {
        let mode = self.mode
        let defaultTenant = self.tenant
        UITestFixtures.reset(tenant: defaultTenant)
        return { request in
            let path = request.url?.path ?? ""
            let method = (request.httpMethod ?? "GET").uppercased()
            return UITestFixtures.response(
                path: path,
                method: method,
                body: request.httpBody,
                mode: mode,
                defaultTenant: defaultTenant
            )
        }
    }
}

private extension String {
    func splitPrefix(_ prefix: String) -> String? {
        guard hasPrefix(prefix) else { return nil }
        return String(dropFirst(prefix.count))
    }
}

private enum UITestFixtures {
    private static var activeTenant = "harbor-playhouse"

    static func reset(tenant: String) {
        activeTenant = tenant
    }

    static func response(
        path: String,
        method: String,
        body: Data?,
        mode: UITestMode,
        defaultTenant: String
    ) -> (Data, Int) {
        if path == "/api/v1/auth/workspaces" && method == "GET" {
            let harborRole = mode == .staff ? "Stage Manager" : (mode == .actor ? "Student" : "Parent")
            let riverbendRole = mode == .parent ? "Admin" : harborRole
            let json = """
            {
              "workspaces": [
                { "slug": "harbor-playhouse", "name": "Harbor Playhouse", "role": "\(harborRole)" },
                { "slug": "riverbend-stage", "name": "Riverbend Stage", "role": "\(riverbendRole)" }
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/auth/exchange" && method == "POST" {
            let requestedTenant = extractTenant(from: body) ?? defaultTenant
            if extractMethod(from: body) == "switch-workspace" {
                activeTenant = requestedTenant
            }
            let identity = fixtureIdentity(mode: mode, tenant: requestedTenant)
            let json = """
            {
              "accessToken": "uitest-exchanged-token",
              "refreshToken": "uitest-exchanged-refresh",
              "biometricToken": "uitest-exchanged-biometric",
              "expiresIn": 3600,
              "tokenType": "Bearer",
              "tenant": "\(escapeJSON(requestedTenant))",
              "email": "\(identity.email)",
              "name": "\(identity.name)",
              "role": "\(identity.role)",
              "scope": "\(identity.scope)"
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/auth/refresh" && method == "POST" {
            let identity = fixtureIdentity(mode: mode, tenant: activeTenant)
            let json = """
            {
              "accessToken": "uitest-exchanged-token",
              "refreshToken": "uitest-exchanged-refresh",
              "expiresIn": 3600,
              "tokenType": "Bearer",
              "tenant": "\(escapeJSON(activeTenant))",
              "email": "\(identity.email)",
              "name": "\(identity.name)",
              "role": "\(identity.role)",
              "scope": "\(identity.scope)"
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/devices/apns" && (method == "DELETE" || method == "POST") {
            return (Data(#"{"ok":true}"#.utf8), 200)
        }

        if path == "/api/v1/stations/heartbeat" && method == "POST" {
            if mode == .stationRevoked {
                return (Data(#"{"error":"This station device has been revoked."}"#.utf8), 401)
            }
            let json = """
            {
              "ok": true,
              "station": {
                "id": 7,
                "lastHeartbeatAt": "2026-10-12T18:30:00Z",
                "heartbeatStatus": "online"
              }
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/family/hub" && method == "GET" {
            let identity = fixtureIdentity(mode: mode, tenant: activeTenant)
            let viewerEmail = identity.email
            let viewerName = identity.name
            let viewerRole = identity.role
            let viewerScope = identity.scope
            let orgName = activeTenant == "riverbend-stage" ? "Riverbend Stage" : "Harbor Playhouse"
            let countsJSON = viewerScope == "staff" ? """
            ,
              "checkedInCount": 14,
              "totalCastCount": 18
            """ : ""
            let json = """
            {
              "tenant": "\(escapeJSON(activeTenant))",
              "orgName": "\(orgName)",
              "viewer": {
                "email": "\(viewerEmail)",
                "name": "\(viewerName)",
                "role": "\(viewerRole)",
                "scope": "\(viewerScope)"
              },
              "members": [
                { "id": 11, "name": "Avery Rivera", "roles": ["Wendy"] },
                { "id": 12, "name": "Sam Rivera", "roles": ["Lost Boy"] }
              ],
              "rehearsals": \(rehearsalsJSON),
              "conflicts": [
                {
                  "id": 301,
                  "productionId": 101,
                  "productionTitle": "Peter Pan Jr.",
                  "studentId": 11,
                  "studentName": "Avery Rivera",
                  "eventId": 202,
                  "eventDate": "2026-10-14",
                  "conflictType": "late_arrival",
                  "notes": "Dentist appointment until 5:15 PM",
                  "submittedVia": "mobile",
                  "createdAtIso": "2026-10-10T15:00:00Z"
                }
              ]\(countsJSON)
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/schedule" && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(activeTenant))",
              "productionId": 101,
              "items": \(rehearsalsJSON)
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/mailbox/recipients" && method == "GET" {
            let json = """
            {
              "viewer": {
                "id": 1,
                "name": "Jordan Rivera",
                "persona": "parent"
              },
              "canCompose": true,
              "composeBlockedReason": null,
              "recipients": [
                {
                  "id": 21,
                  "name": "Morgan Ellis",
                  "persona": "staff",
                  "title": "Stage Manager"
                },
                {
                  "id": 22,
                  "name": "Casey Patel",
                  "persona": "staff",
                  "title": "Director"
                }
              ],
              "productions": [
                {
                  "id": 101,
                  "title": "Peter Pan Jr.",
                  "status": "active"
                }
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/mailbox/threads" && method == "POST" {
            return (Data(#"{"ok":true,"threadId":502}"#.utf8), 200)
        }

        if path.hasPrefix("/api/v1/mailbox/slots/") && method == "POST" {
            return (Data(#"{"ok":true,"slotId":1}"#.utf8), 200)
        }

        if path == "/api/v1/mailbox" && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "orgName": "Harbor Playhouse",
              "unreadCount": 1,
              "threads": [
                \(threadOneJSON),
                \(threadTwoJSON)
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path.hasPrefix("/api/v1/mailbox/") && path.hasSuffix("/reply") && method == "POST" {
            return (Data(#"{"ok":true,"messageId":901}"#.utf8), 200)
        }

        if path.hasPrefix("/api/v1/mailbox/") && method == "GET" {
            let idString = path.replacingOccurrences(of: "/api/v1/mailbox/", with: "")
            let selectedThread = idString == "502" ? threadTwoJSON : threadOneJSON
            let json = """
            {
              "thread": \(selectedThread),
              "messages": [
                {
                  "id": 801,
                  "senderName": "Morgan Ellis",
                  "body": "Please bring labeled water bottles and jazz shoes for tech rehearsal this Friday.",
                  "createdAt": "2026-10-12T14:00:00Z"
                },
                {
                  "id": 802,
                  "senderName": "Jordan Rivera",
                  "body": "Thanks! Avery and Sam will arrive ten minutes early.",
                  "createdAt": "2026-10-12T14:25:00Z"
                }
              ],
              "signupSheets": [
                {
                  "id": 41,
                  "title": "Green Room Snacks",
                  "slots": [
                    { "id": 1, "label": "Fruit tray (Friday)", "filled": true },
                    { "id": 2, "label": "Bottled water case (Saturday)", "filled": false }
                  ]
                }
              ],
              "canReply": true,
              "replyDisabledReason": null
            }
            """
            return (Data(json.utf8), 200)
        }

        if path.hasPrefix("/api/v1/scripts/") && method == "GET" {
            let json = """
            {
              "productionId": 101,
              "showTitle": "Peter Pan Jr.",
              "licenseStatus": "active",
              "characters": [
                { "id": "wendy", "scriptName": "WENDY" },
                { "id": "peter", "scriptName": "PETER" }
              ],
              "scenes": [
                {
                  "id": "act1-sc1",
                  "act": 1,
                  "sceneNumber": 1,
                  "title": "The Nursery",
                  "elements": [
                    {
                      "id": "el-1",
                      "type": "stage_direction",
                      "text": "A warm glow from the window lights the nursery floor.",
                      "characterIds": []
                    },
                    {
                      "id": "el-2",
                      "type": "dialogue",
                      "text": "WENDY: Oh, Peter, you are always forgetting your shadow.",
                      "characterIds": ["wendy"]
                    },
                    {
                      "id": "el-3",
                      "type": "dialogue",
                      "text": "PETER: Shadows are terribly tricky things to keep stitched on.",
                      "characterIds": ["peter"]
                    }
                  ]
                }
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/shifts" && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "items": [
                {
                  "id": 601,
                  "organizationId": 1,
                  "personId": 21,
                  "eventId": 201,
                  "productionId": 101,
                  "productionTitle": "Peter Pan Jr.",
                  "eventDate": "2026-10-12",
                  "startTime": "17:00",
                  "endTime": "20:00",
                  "eventType": "rehearsal",
                  "role": "Stage Manager",
                  "startsAt": "2026-10-12T17:00:00Z",
                  "expiresAt": "2026-10-12T22:00:00Z",
                  "acceptedAt": "2026-10-10T09:00:00Z",
                  "droppedAt": null,
                  "status": "accepted",
                  "createdAt": "2026-10-09T12:00:00Z",
                  "updatedAt": "2026-10-10T09:00:00Z"
                }
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/staff/daily-call" && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "date": "2026-10-12",
              "events": [
                {
                  "id": 201,
                  "title": "Act I Blocking Run",
                  "eventDate": "2026-10-12",
                  "startTime": "17:00",
                  "endTime": "19:30",
                  "location": "Mainstage",
                  "productionId": 101
                },
                {
                  "id": 202,
                  "title": "Flying Harness Check",
                  "eventDate": "2026-10-12",
                  "startTime": "19:30",
                  "endTime": "20:00",
                  "location": "Fly Rail",
                  "productionId": 101
                }
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/tv/stage-feed" && method == "GET" {
            let json = """
            {
              "productionId": 101,
              "watchEnabled": true,
              "liveKit": null,
              "feeds": [
                { "key": "stage", "label": "Stage", "liveKit": null },
                { "key": "lobby", "label": "Lobby", "liveKit": null }
              ]
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/show-history" && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "orgName": "Harbor Playhouse",
              "items": [
                {
                  "id": 41,
                  "title": "Starlight Revue",
                  "season": "2024-2025",
                  "year": 2024,
                  "session": "Fall 2024",
                  "status": "Archived",
                  "posterUrl": "/qa/show-history/starlight-revue.png",
                  "photoCount": 2,
                  "castCount": 40
                },
                {
                  "id": 38,
                  "title": "The Painted Door",
                  "season": "2022-2023",
                  "year": 2023,
                  "session": "Spring 2023",
                  "status": "Archived",
                  "posterUrl": "/qa/show-history/painted-door.png",
                  "photoCount": 2,
                  "castCount": 4
                }
              ],
              "nextCursor": null
            }
            """
            return (Data(json.utf8), 200)
        }

        if path.hasPrefix("/api/v1/show-history/actors/") && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "personId": 501,
              "name": "Remy Adler",
              "items": [
                {
                  "assignmentId": 90,
                  "productionId": 41,
                  "title": "Starlight Revue",
                  "season": "2024-2025",
                  "year": 2024,
                  "role": "Host"
                },
                {
                  "assignmentId": 80,
                  "productionId": 30,
                  "title": "Harbor Lights",
                  "season": "2016-2017",
                  "year": 2017,
                  "role": "Lookout"
                },
                {
                  "assignmentId": 70,
                  "productionId": 20,
                  "title": "The Paper Lantern",
                  "season": "2014-2015",
                  "year": 2014,
                  "role": "Village Singer"
                }
              ],
              "nextCursor": null
            }
            """
            return (Data(json.utf8), 200)
        }

        if path == "/api/v1/show-history/roles" && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "title": "Starlight Revue",
              "role": "Host",
              "items": [
                {
                  "assignmentId": 90,
                  "personId": 501,
                  "actorName": "Remy Adler",
                  "productionId": 41,
                  "title": "Starlight Revue",
                  "season": "2024-2025",
                  "year": 2024
                },
                {
                  "assignmentId": 91,
                  "personId": 510,
                  "actorName": "Eden Walsh",
                  "productionId": 39,
                  "title": "Starlight Revue",
                  "season": "2019-2020",
                  "year": 2019
                }
              ],
              "nextCursor": null
            }
            """
            return (Data(json.utf8), 200)
        }

        if path.hasPrefix("/api/v1/show-history/") && method == "GET" {
            let json = """
            {
              "tenant": "\(escapeJSON(defaultTenant))",
              "production": {
                "id": 41,
                "title": "Starlight Revue",
                "season": "2024-2025",
                "year": 2024,
                "session": "Fall 2024",
                "status": "Archived",
                "posterUrl": "/qa/show-history/starlight-revue.png",
                "photoCount": 2,
                "castCount": 40,
                "openingNight": "2024-11-08",
                "closingNight": "2024-11-10",
                "venue": "Harbor Mainstage",
                "cast": [
                  \(largeShowHistoryCastJSON)
                ],
                "media": [
                  {
                    "id": 9,
                    "caption": "Show poster",
                    "url": "/qa/show-history/starlight-revue.png",
                    "type": "Playbill"
                  },
                  {
                    "id": 10,
                    "caption": "Star drop, empty stage",
                    "url": "/qa/show-history/starlight-revue-stage.png",
                    "type": "Photo"
                  }
                ]
              }
            }
            """
            return (Data(json.utf8), 200)
        }

        if path.hasPrefix("/qa/show-history/") && method == "GET" {
            let fileName = (path as NSString).lastPathComponent
            let resource = (fileName as NSString).deletingPathExtension
            if let url = Bundle.main.url(forResource: resource, withExtension: "png", subdirectory: "ShowHistoryPosters")
                ?? Bundle.main.url(forResource: resource, withExtension: "png"),
               let data = try? Data(contentsOf: url) {
                return (data, 200)
            }
        }

        return (Data(#"{"ok":true}"#.utf8), 200)
    }

    private static var largeShowHistoryCastJSON: String {
        var rows = [
            #"{ "personId": 501, "name": "Remy Adler", "role": "Host", "roleHistoryAvailable": true }"#,
            #"{ "personId": 502, "name": "Sawyer Boone", "role": "Comet", "roleHistoryAvailable": true }"#,
            #"{ "personId": 503, "name": "Tatum Ellis", "role": "Moon Singer", "roleHistoryAvailable": true }"#,
            #"{ "personId": 504, "name": "Val Hart", "role": "Chorus", "roleHistoryAvailable": false }"#,
        ]
        for index in 5...40 {
            let padded = String(format: "%02d", index)
            rows.append(#"{ "personId": \#(500 + index), "name": "Ensemble \#(padded)", "role": "Chorus", "roleHistoryAvailable": false }"#)
        }
        return rows.joined(separator: ",\n                  ")
    }

    private static let rehearsalsJSON = """
    [
      {
        "eventId": 201,
        "productionId": 101,
        "productionTitle": "Peter Pan Jr.",
        "eventDate": "2026-10-12",
        "startTime": "17:00",
        "endTime": "19:30",
        "eventType": "rehearsal",
        "location": "Mainstage",
        "calledStudents": [
          { "studentId": 11, "studentName": "Avery Rivera", "roleName": "Wendy" },
          { "studentId": 12, "studentName": "Sam Rivera", "roleName": "Lost Boy" }
        ],
        "checkedInCount": 14,
        "totalCastCount": 18
      },
      {
        "eventId": 202,
        "productionId": 101,
        "productionTitle": "Peter Pan Jr.",
        "eventDate": "2026-10-14",
        "startTime": "17:30",
        "endTime": "20:00",
        "eventType": "tech",
        "location": "Mainstage",
        "calledStudents": [
          { "studentId": 11, "studentName": "Avery Rivera", "roleName": "Wendy" }
        ],
        "checkedInCount": 0,
        "totalCastCount": 18
      }
    ]
    """

    private static let threadOneJSON = """
    {
      "id": 501,
      "kind": "announcement",
      "replyPolicy": "all_can_reply",
      "subject": "Tech Week Call Times & Snacks",
      "productionId": 101,
      "productionTitle": "Peter Pan Jr.",
      "isUnread": true,
      "lastMessageAt": "2026-10-12T14:25:00Z",
      "lastMessagePreview": "Thanks! Avery and Sam will arrive ten minutes early.",
      "createdByName": "Morgan Ellis",
      "hasSignupSheet": true,
      "signupFilledCount": 2,
      "signupTotalCapacity": 4
    }
    """

    private static let threadTwoJSON = """
    {
      "id": 502,
      "kind": "message",
      "replyPolicy": "all_can_reply",
      "subject": "Costume Fitting Reminder",
      "productionId": 101,
      "productionTitle": "Peter Pan Jr.",
      "isUnread": false,
      "lastMessageAt": "2026-10-11T16:10:00Z",
      "lastMessagePreview": "Fittings run in Studio B from 4 PM to 6 PM.",
      "createdByName": "Casey Patel",
      "hasSignupSheet": false,
      "signupFilledCount": 0,
      "signupTotalCapacity": 0
    }
    """

    private static func fixtureIdentity(
        mode: UITestMode,
        tenant: String
    ) -> (email: String, name: String, role: String, scope: String) {
        if mode == .staff {
            return ("stage@qa.test", "Morgan Ellis", "Stage Manager", "staff")
        }
        if mode == .actor {
            return ("avery@qa.test", "Avery Rivera", "Student", "actor")
        }
        if mode == .parent && tenant == "riverbend-stage" {
            return ("parent@qa.test", "Jordan Rivera", "Admin", "staff")
        }
        return ("parent@qa.test", "Jordan Rivera", "Parent", "parent")
    }

    private static func extractMethod(from body: Data?) -> String? {
        guard let body,
              let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              let method = json["method"] as? String
        else { return nil }
        return method
    }

    private static func extractTenant(from body: Data?) -> String? {
        guard let body,
              let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              let tenant = json["tenant"] as? String,
              !tenant.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { return nil }
        return tenant.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func escapeJSON(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "\"", with: "\\\"")
            .replacingOccurrences(of: "\n", with: "\\n")
            .replacingOccurrences(of: "\r", with: "\\r")
    }
}
#endif
