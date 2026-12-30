# Native Apple expansion

Engineering plan for a native Swift iOS app and an Apple TV Green Room app. The web app stays the source of truth. This document is the contract for `TASK-035` through `TASK-043` in `docs/CAMPAIGN_LEDGER.md`.

Baseline commit: `12fcddda40f0f0f6fece1ccd96cce800c303cabb`.

## Current baseline

### Capacitor iOS wrapper (leave it in place)

The shipping iOS app is a Capacitor shell around the Next.js site.

| Fact | Path |
| --- | --- |
| Bundle id `org.openbackstage.app` | `capacitor.config.ts` (`appId`), `ios/App/App.xcodeproj/project.pbxproj` (`PRODUCT_BUNDLE_IDENTIFIER`), `ios/App/App/Info.plist` URL name |
| Display name `Staged` | `capacitor.config.ts`, `ios/App/App/Info.plist` |
| Sign in with Apple entitlement | `ios/App/App/App.entitlements` (`com.apple.developer.applesignin` = `Default`) |
| Face ID usage string | `ios/App/App/Info.plist` (`NSFaceIDUsageDescription`) |
| Native bridge | `app/lib/capacitor-native.ts` |

`app/lib/capacitor-native.ts` posts the Apple identity token to `/api/auth/apple-native`, stores a biometric token from `/api/auth/native-token`, and after Face ID posts it to `/api/auth/biometric-exchange`. Every one of those routes finishes by handing the WKWebView a 60-second `/api/auth/handoff` URL. The native shell never holds an API credential of its own.

`app/lib/apple-auth.ts` verifies Apple RS256 identity tokens. `getAllowedAppleAudiences()` allows `org.openbackstage.app`, `APPLE_BUNDLE_ID`, and `APPLE_ID`. `verifyAppleIdentityToken(token, { allowedAudiences })` accepts an extra audience list, which is how the pre-swap bundle `org.openbackstage.ios` will verify without editing that helper.

`app/lib/workspace-handoff.ts` is the HMAC plumbing those routes already share: base64url JSON payload, HMAC-SHA256 signature, `encoded.signature`, `NEXTAUTH_SECRET` or `AUTH_SECRET`, `crypto.timingSafeEqual`. Purposes today are only `"handoff"` (60 seconds) and `"biometric"` (90 days, optional `pwdFingerprint` from `computeCredentialFingerprint`). A biometric token is rejected as a handoff token.

### Sessions are cookie JWTs

NextAuth is `next-auth` `^5.0.0-beta.32` on Next.js `15.5.29` (`package.json`). `auth.ts` exports `handlers`, `auth`, `signIn`, and `signOut`, and implements a `jwt` callback. There is no database session adapter. `auth.config.ts` stores the session in the httpOnly cookie `__Secure-authjs.session-token` (or `authjs.session-token` when `resolveAuthCookiePolicy()` turns secure cookies off). Production cookies use `domain: ".open-backstage.org"`.

`middleware.ts` wraps `auth()` and returns `NextResponse.next()` for every `/api` path. No route reads an `Authorization` header. `getAuthenticatedUser()` in `app/lib/auth-guard.ts` calls `auth()` and therefore only sees the cookie session. Bearer auth does not exist yet.

### 38 REST handlers, 43 server-action modules

There are 38 `app/api/**/route.ts` handlers, including:

- `app/api/auth/apple-native/route.ts`
- `app/api/auth/handoff/route.ts`
- `app/api/auth/native-token/route.ts`
- `app/api/auth/biometric-exchange/route.ts`
- `app/api/auth/mobile-complete/route.ts` and `app/api/auth/mobile-google/route.ts` (web OAuth return paths, not a mobile REST API)
- `app/api/foh/lobby/route.ts`
- `app/api/productions/[productionId]/live-state/route.ts`
- `app/api/intercom/token/route.ts`, `app/api/intercom/feeds/route.ts`, `app/api/intercom/status/route.ts`

Outside `tests/`, 43 modules contain a `"use server"` directive: the 40 files in `app/actions/`, plus `app/actions.ts`, `app/lib/actions.ts`, and `app/[tenant]/(main)/production/[id]/roster/page.tsx`. Parent and actor product behavior (family hub, mailbox, conflicts, daily call) lives in those actions and in `app/lib/db/*-repo.ts`, not in REST.

### Live screens poll

No Green Room route exists. The words show up as copy on `app/[tenant]/(main)/stage-clock/page.tsx` ("Green Room & Backstage Clock") and as a nav keyword on Live Monitors. There is no `/green-room` page and no `/api/**/green-room` handler.

The live theater surfaces are HTTP polls:

| Surface | Gate | Poll |
| --- | --- | --- |
| `GET /api/foh/lobby` | Public. Requires `tenant` and `productionId`. PII-free bundle from `getPublicLobbyDisplayBundlePg` in `app/lib/db/foh-lobby-public-repo.ts`. Announcements are `config.announcements: string[]` (`FohLobbyConfig` in `app/lib/foh-lobby-helpers.ts`). | `app/components/foh/LobbyTvDisplayClient.tsx` every 30s |
| `GET /api/productions/[productionId]/live-state` | Cookie session via `auth()`, then `authorizeLiveStateReader` in `app/lib/p0-auth.ts`. `scope=captions` is the only unauthenticated branch, and it returns `liveCaption` only. Runner alerts are stripped unless `canViewRunnerAlerts(...)`. | Stage clock every 2.5s (`app/[tenant]/(main)/stage-clock/StageClockClient.tsx`); captions every 1.8s |
| Stage Feed `/stage-feed` | Page calls `auth()` and redirects when the session is missing (`app/[tenant]/(main)/stage-feed/page.tsx`). | `StageFeedMonitorClient.tsx` polls feeds every 8s and state every 4s |
| LiveKit intercom | `POST /api/intercom/token` and `GET /api/intercom/feeds` call `getAuthenticatedUser()` before they read LiveKit config (`app/api/intercom/token/handle-post.ts`). Parent watch also depends on `productions.allowParentStageFeed`. | `IntercomMiniBar.tsx` discovery polls |

The script OSC bridge (`app/components/script/viewer/useScriptOscBridge.ts`) is a WebSocket, and script upload emits `text/event-stream`. Neither is a live-show feed. v1 native and tvOS clients poll JSON. They do not open sockets.

`ProductionLiveStateDto` (`app/lib/show-week-types.ts`) is the live-state body: `currentSceneLabel`, `onDeckSceneLabel`, `onDeckCastNames`, `stageClock` (`StageClockState` in `app/lib/stage-clock-helpers.ts`, including `callout` with `urgency` of `info` | `warning` | `urgent`), `liveCaption`, `activeRunnerAlerts`, `rehearsalDismissed`, `updatedAt`.

Today's call for families is `FamilyRehearsalItem` from `getFamilyHubRehearsalSchedulePg` (`app/lib/db/phase2-repo.ts`, type in `app/lib/parent-hub-helpers.ts`). The staff Daily Call screen is `getDailyCallBundleAction` / `loadDailyCallBundleInternal` in `app/actions/daily-call.ts`, and both call `requirePermission(..., "view_cast_list")`, which reads the cookie session. A Bearer route cannot call them.

The family hub page (`app/[tenant]/(main)/page.tsx`) loads `getFamilyMembers`, `getFamilyHubRehearsalSchedulePg`, `getFamilyConflictsPg`, `getFamilySignedAgreementsPg`, and `getProductionLiveStatePg` for the active show. Conflict writes are `submitFamilyConflictPg`, `updateFamilyConflictPg`, and `withdrawFamilyConflictPg` in `app/lib/db/phase2-repo.ts`.

Mailbox reads and writes already exist as `listThreadsForUserPg`, `getThreadDetailPg`, `postReplyPg`, `claimSignupSlotPg`, and `unclaimSignupSlotPg` in `app/lib/db/messaging-repo.ts`. The action wrappers in `app/actions/messaging.ts` call `requireAuthenticatedUser()` (cookie). DTOs are `MailboxThreadSummaryDTO` and `MailboxThreadDetailDTO`. `MailboxPersonSummary` includes `email`; mobile responses must not pass that object through.

Script reads go through `loadShowScriptPageData` in `app/lib/script-page-loader.ts`, which calls `auth()` and simulation cookies. The document itself is `getProductionScriptDocumentPg` (`app/lib/db/productions-repo.ts`) of type `ShowScriptDocument` (`src/types/script.ts`). Access policy is `canAccessShowScript` in `app/lib/permissions.ts`.

Organization timezone is `OrganizationSettings.timezone` on `schema.organizations.settings` (`db/schema/core.ts`). Events store `eventDate` as text (`schema.events` in `db/schema/operations.ts`).

Drizzle journal `drizzle/meta/_journal.json` stops at `0012_production_live_captions`. `drizzle/0013_auth_rate_limits.sql` is already on disk and is not in that journal. Rate limiting is `checkRateLimit` / `recordFailedAttempt` in `app/lib/auth-rate-limit.ts` against `schema.authRateLimits`.

Director tools that stay on the web for v1: the 2D/3D blocking board under `app/[tenant]/(main)/production/[id]/blocking/`, worship presenter, season planner, rentals, and the rest of the staff desktop. The native v1 surface is Apple Sign-In, Face ID, Family Hub, Schedule / Call Board, Mailbox, and Script Viewer.

## Monorepo and the Ubuntu to MacBook workflow

Ralph builds and tests on Ubuntu. The owner compiles, signs, and ships from a MacBook. The generated Xcode project is never committed, and Ralph never edits `project.pbxproj`.

Keep the Capacitor tree `ios/` untouched until the native iOS app reaches parity and the owner deliberately reuses `org.openbackstage.app`. New work lives under `apple/`:

```text
apple/
  project.yml                          XcodeGen spec
  .gitignore                           ignores *.xcodeproj, xcuserdata, DerivedData, .build
  Packages/OpenBackstageCore/          Swift package Ralph builds on Ubuntu
    Package.swift
    Sources/OpenBackstageCore/
    Tests/OpenBackstageCoreTests/
  Apps/iOS/                            thin SwiftUI shell
  Apps/tvOS/                           thin SwiftUI shell
```

`OpenBackstageCore` is pure Foundation plus `URLSession`: models, `Codable` DTOs, an async API client, a `TokenStoring` protocol, an in-memory store, and a polling engine. It imports neither SwiftUI, UIKit, nor Security. On Ubuntu, from `apple/Packages/OpenBackstageCore`:

```bash
swift build && swift test
```

`Package.swift` uses `// swift-tools-version: 5.9` so Ubuntu Swift 5.9+ and the Xcode on `macos-15` both accept it. Platforms are iOS 17, tvOS 17, and macOS 13. Sources stay free of Apple-only frameworks so Linux `swift test` still links.

Keychain and Face ID stay in the iOS shell (`Security`, `LocalAuthentication`). The core package only sees `TokenStoring`.

`apple/Apps/iOS` and `apple/Apps/tvOS` are thin SwiftUI shells. `apple/project.yml` is the XcodeGen spec. On the MacBook the owner runs:

```bash
git pull
cd apple
xcodegen generate
open OpenBackstage.xcodeproj
```

Scheme names are exactly `OpenBackstageiOS` and `OpenBackstagetvOS`. Bundle ids on the new targets are `org.openbackstage.ios` and `org.openbackstage.tvos` so they can be installed beside the Capacitor app. Signing style is Automatic. The generated `apple/OpenBackstage.xcodeproj` is gitignored.

`.github/workflows/apple-build.yml` runs on `macos-15` (free for this public repository) on pushes and pull requests that touch `apple/**` or the workflow file, and on `workflow_dispatch`. It runs `swift test` when `apple/Packages/OpenBackstageCore/Package.swift` exists, and `brew install xcodegen`, `xcodegen generate`, and unsigned `xcodebuild` for the iOS Simulator and tvOS Simulator when `apple/project.yml` exists. When neither file exists, the job prints that the targets are not scaffolded yet and exits 0.

Swift package tests live under `apple/Packages/OpenBackstageCore/Tests/`. They are not files in the repo `tests/` tree. TypeScript tickets in this batch do not add files under `tests/`.

## Shared API rules

All new handlers live under `app/api/v1/` and export `dynamic = "force-dynamic"`. Success and error bodies are JSON. Errors are `{ "error": string }` with status 400, 401, 403, 404, 409, 429, or 500. Responses send `Cache-Control: no-store`.

The cookie session, `auth.ts`, `auth.config.ts`, `middleware.ts`, and the existing `/api/auth/*` routes stay as they are. Web sign-in still ends in a handoff URL. Native sign-in ends in bearer tokens.

`app/lib/mobile-bearer.ts` mints and verifies tokens with the same HMAC construction as `signPayload` in `app/lib/workspace-handoff.ts` (new file, same algorithm). Purposes are `"mobile-access"` (15 minutes), `"mobile-refresh"` (90 days), and `"tv-display"` (12 hours, no refresh). Those purpose strings are not `"handoff"` or `"biometric"`, so `verifyHandoffToken` rejects them. Claims:

```json
{
  "purpose": "mobile-access",
  "email": "parent@example.com",
  "name": "Parent",
  "tenant": "cytfred",
  "role": "Parent",
  "scope": "parent",
  "productionId": null,
  "exp": 0,
  "iat": 0,
  "pwdFingerprint": "optional"
}
```

`scope` is one of `parent`, `actor`, `staff`, `display`. Map the member role with `isStaffRole` from `app/lib/permissions.ts`: staff wins, then a role matching `student`, `actor`, or `cast` is `actor`, otherwise `parent`. `display` is minted only by TV approval.

`requireMobileBearer(req, allowedScopes)` reads `Authorization: Bearer`. It does not call `auth()`. When the `Host` header is a tenant subdomain (`extractTenantFromHost` in `app/lib/tenant-utils.ts`), the host tenant must equal the token tenant. On the apex host the token tenant is authoritative.

A refresh token carries `pwdFingerprint` from `computeCredentialFingerprint(member.appPassword)` and is rejected when the fingerprint no longer matches, same rule as `app/api/auth/biometric-exchange/route.ts`. Refresh rotates both tokens. A `tv-display` token is rejected by `/api/v1/auth/refresh`.

Tenant resolution for Apple exchange follows `app/api/auth/apple-native/route.ts` up through the membership lookup (`verifyAppleIdentityToken`, `findUserByEmail`, `createGoogleUser`, `findWorkspacesForEmail`) and then diverges: the response is bearer tokens, never `launchUrl`. Pass `allowedAudiences: getAllowedAppleAudiences(["org.openbackstage.ios"])`. An explicit `tenant` wins. With no tenant and exactly one workspace, use that slug. With several workspaces return 409 and `{ "error", "workspaces": [{ "slug", "name" }] }`. With none return 404. Do not mint a `__main__` token.

Biometric exchange uses `verifyBiometricToken` and the same membership and fingerprint checks as `app/api/auth/biometric-exchange/route.ts`, then returns bearer tokens.

Mobile JSON is an allowlist. Family routes must not emit `appPassword`, phone, address, medical, allergy, or another person's email. Mailbox routes must not emit `MailboxPersonSummary.email` or `recipientEmails`. The Green Room payload always sets `activeRunnerAlerts` to `[]` and does not include patron, contact, or medical fields.

### `POST /api/v1/auth/exchange`

Request body, one of:

```json
{ "method": "apple", "identityToken": "...", "fullName": "Ada Lovelace", "tenant": "cytfred" }
```

```json
{ "method": "biometric", "biometricToken": "...", "tenant": "cytfred" }
```

`tenant` may be omitted for Apple when workspace lookup is unambiguous. Biometric requires `tenant`.

Response `200`:

```json
{
  "accessToken": "string",
  "refreshToken": "string",
  "expiresIn": 900,
  "tokenType": "Bearer",
  "tenant": "cytfred",
  "email": "parent@example.com",
  "name": "Parent",
  "role": "Parent",
  "scope": "parent"
}
```

### `POST /api/v1/auth/refresh`

Request `{ "refreshToken": "string" }`. Response is the same object as exchange, with a new access token and a new refresh token. `expiresIn` is `900`.

### `GET /api/v1/family/hub`

Scopes: `parent`, `actor`, `staff`.

`app/lib/mobile-family.ts` loads the household with `getFamilyMembersPg` (`app/lib/db/casting-repo.ts`), resolves production external ids from `schema.assignments` for those people (`baserowId` when set, otherwise `id`), then calls `getFamilyHubRehearsalSchedulePg` and `getFamilyConflictsPg`. Rehearsals stay household-scoped: `calledStudents` only includes people returned for that viewer. Optional `checkedInCount` / `totalCastCount` are staff-only cast-wide attendance tallies and are omitted for `parent` and `actor`.

Response `200`:

```json
{
  "tenant": "cytfred",
  "orgName": "string",
  "viewer": { "email": "parent@example.com", "name": "Parent", "role": "Parent", "scope": "parent" },
  "members": [{ "id": 1, "name": "Student", "roles": ["Student"] }],
  "rehearsals": [
    {
      "eventId": 1,
      "productionId": 1,
      "productionTitle": "Show",
      "eventDate": "2026-12-17",
      "startTime": "18:00",
      "endTime": "21:00",
      "eventType": "Rehearsal",
      "location": "Studio",
      "calledStudents": [{ "studentId": 1, "studentName": "Student", "roleName": "Role" }]
    }
  ],
  "conflicts": [
    {
      "id": 1,
      "productionId": 1,
      "productionTitle": "Show",
      "studentId": 1,
      "studentName": "Student",
      "eventId": 1,
      "eventDate": "2026-12-17",
      "conflictType": "Absent",
      "notes": "",
      "submittedVia": "Family Hub",
      "createdAtIso": "2026-12-17T00:00:00.000Z"
    }
  ]
}
```

Member `roles` is a string array. Build `name` from the person display name. Copy rehearsal items from `FamilyRehearsalItem` using only the keys above (`isRequired`, `conflictAllowed`, `notes`, and `callGroups` stay off this payload). Copy conflicts from `FamilyConflictRecord` using only the keys above.

### `GET /api/v1/schedule`

Scopes: `parent`, `actor`, `staff`. Query `productionId` optional. Same rehearsal objects as `family/hub.rehearsals`, filtered to that production when the query is present. Response `{ "tenant", "productionId", "items" }` where `productionId` is the query number or `null`.

### `POST /api/v1/family/conflicts`

Scopes: `parent`, `actor`, `staff`. Body `{ "productionId", "studentExternalId", "eventExternalId", "conflictType", "notes" }`. Calls `submitFamilyConflictPg`. Response `200` `{ "ok": true, "conflictId": number }` or `400` `{ "error" }` from the repo's `success: false` path.

### `PATCH /api/v1/family/conflicts`

Body `{ "conflictId", "conflictType", "notes" }`. Calls `updateFamilyConflictPg`. Response `{ "ok": true }`.

### `DELETE /api/v1/family/conflicts?conflictId=`

Calls `withdrawFamilyConflictPg`. Response `{ "ok": true }`.

### `GET /api/v1/mailbox`

Scopes: `parent`, `actor`, `staff`. Calls `listThreadsForUserPg`. Response:

```json
{
  "tenant": "cytfred",
  "orgName": "string",
  "unreadCount": 0,
  "threads": [
    {
      "id": 1,
      "kind": "direct",
      "replyPolicy": "open",
      "subject": "Call",
      "productionId": 1,
      "productionTitle": "Show",
      "isUnread": true,
      "lastMessageAt": "2026-12-17T00:00:00.000Z",
      "lastMessagePreview": "See you at 6",
      "createdByName": "Stage Manager",
      "hasSignupSheet": false,
      "signupFilledCount": 0,
      "signupTotalCapacity": 0
    }
  ]
}
```

Map those keys from `MailboxThreadSummaryDTO`. Omit participant emails, class rosters, and contact lists from `MailboxContextDTO`.

### `GET /api/v1/mailbox/[threadId]`

Calls `getThreadDetailPg`. Response `{ "thread", "messages", "signupSheets", "canReply", "replyDisabledReason" }`. `thread` uses the summary keys above. Each message is `{ "id", "senderName", "body", "createdAt" }`. Each signup sheet is `{ "id", "title", "slots": [{ "id", "label", "filled" }] }` using the existing sheet DTO's id, title, and slot id/label, plus a boolean `filled` when the slot has a claimant. Do not include claimant email or phone.

### `POST /api/v1/mailbox/[threadId]/reply`

Body `{ "body": "string" }`. Calls `postReplyPg`. Response `{ "ok": true, "messageId": number }`. Drop `recipientEmails` from the repo result.

### `POST /api/v1/mailbox/slots/[slotId]/claim` and `.../unclaim`

Call `claimSignupSlotPg` and `unclaimSignupSlotPg`. Response `{ "ok": true, "slotId": number }`.

New-thread compose stays on the web in this batch.

### `GET /api/v1/scripts/[productionId]`

Scopes: `parent`, `actor`, `staff`. Do not call `loadShowScriptPageData`. Resolve the person with `getTenantAccessProfilePg`, the production role with `getUserProductionRolePg`, and cast membership from `schema.assignments` for that person and production. Allow the document only when `canAccessShowScript` is true. Load it with `getProductionScriptDocumentPg`.

Response:

```json
{
  "productionId": 1,
  "showTitle": "Show",
  "licenseStatus": "pending",
  "characters": [{ "id": "c1", "scriptName": "Kate" }],
  "scenes": [
    {
      "id": "s1",
      "act": 1,
      "sceneNumber": 1,
      "title": "Scene",
      "elements": [{ "id": "e1", "type": "dialogue", "text": "Hello", "characterIds": ["c1"] }]
    }
  ]
}
```

Omit `fallbackDriveUrl`, `musicAttachment`, and any asset URL.

### `POST /api/v1/tv/pair/start`

No bearer token. Body `{}`. Rate limit with `recordFailedAttempt("tv-pair-start:" + clientIp, 10, 10 * 60 * 1000, 10 * 60 * 1000)` from `app/lib/auth-rate-limit.ts`. Client IP is the first hop of `x-forwarded-for`, or `"unknown"`. When `allowed` is false, return 429.

Generate a 6-digit numeric code (`000000`–`999999`, zero-padded) and a 32-byte url-safe `pollToken`. Store only `sha256(pollToken)` (hex). Insert `tv_device_pairings` with status `pending` and `expires_at` five minutes out. Response `200`:

```json
{
  "code": "123456",
  "pollToken": "string",
  "expiresAt": "2026-12-17T00:05:00.000Z"
}
```

The code is what a staff member types. The poll token is the device secret. Guessing the six digits does not mint a display token.

Table `tv_device_pairings` in `db/schema/operations.ts` (already re-exported by `db/schema/index.ts`):

| Column | Type |
| --- | --- |
| `id` | serial pk |
| `code` | text not null |
| `poll_token_hash` | text not null |
| `organization_id` | integer, null until approval |
| `production_id` | integer, null until approval |
| `status` | text not null, `pending` \| `approved` \| `consumed` \| `expired` |
| `expires_at` | timestamptz not null |
| `approved_by_email` | text, null |
| `created_at` | timestamptz default now |

Hand-write `drizzle/0014_tv_device_pairings.sql` in the style of `drizzle/0013_auth_rate_limits.sql`, plus an index on `(code, status)`. Append journal idx `13`, tag `0014_tv_device_pairings`, after idx `12`. Do not journal `0013`, do not add a snapshot, and do not run `npm run db:generate`.

Repository: `app/lib/db/tv-pairing-repo.ts`.

### `POST /api/v1/tv/pair/approve`

Cookie session, not bearer. `requireStaffAccess(tenant)` from `app/lib/auth-guard.ts`, tenant from `extractTenantFromHost`. Body `{ "code": "123456", "productionId": number }`. Reject unless a `pending` row matches `code` and `expires_at` is in the future. Set `organization_id`, `production_id`, `approved_by_email`, and status `approved`. Response `{ "ok": true, "code": "123456" }`.

Staff UI hook, new files only plus one nav item: `app/[tenant]/(main)/(staff)/tv-pair/page.tsx` and `TvPairApproveClient.tsx`. The page is a short form (code, production id) that POSTs JSON to `/api/v1/tv/pair/approve` with same-origin cookies. In `app/lib/nav-helpers.ts`, immediately after the `live-stage-clock` item, add `{ id: "live-tv-pair", label: "Apple TV Pairing", href: "/tv-pair", icon: "tv", gate: { requiresShowWeekControl: true }, keywords: ["apple tv", "green room", "pairing"] }`. Do not reorder other items.

### `GET /api/v1/tv/pair/poll?code=&pollToken=`

No bearer. Constant-time compare the token hash. Status `pending` or unknown returns `{ "status": "pending" }` (do not reveal whether the code exists). Expired returns `{ "status": "expired" }`. When status is `approved` and the hash matches, mint a `tv-display` access token bound to that tenant and `productionId`, set status to `consumed`, and return:

```json
{
  "status": "approved",
  "accessToken": "string",
  "expiresIn": 43200,
  "tokenType": "Bearer",
  "tenant": "cytfred",
  "productionId": 1,
  "scope": "display"
}
```

There is no refresh token. A second poll after consume returns `{ "status": "expired" }`.

### `GET /api/v1/tv/green-room?productionId=`

Scopes: `display` and `staff`. A `display` token may only read `principal.productionId`. A `staff` token may pass any production id in its tenant. Do not call `loadDailyCallBundleInternal`, `getDailyCallBundleAction`, or `auth()`.

`app/lib/green-room-projection.ts` builds:

```json
{
  "tenant": "cytfred",
  "productionId": 1,
  "productionTitle": "Show",
  "asOf": "2026-12-17T00:00:00.000Z",
  "live": {
    "currentSceneLabel": "Act I",
    "onDeckSceneLabel": "Act I Scene 2",
    "onDeckCastNames": ["Ada"],
    "stageClock": null,
    "rehearsalDismissed": false,
    "updatedAt": null
  },
  "callBoard": {
    "date": "2026-12-17",
    "calls": [
      {
        "id": 1,
        "eventType": "Performance",
        "startTime": "19:00",
        "endTime": "22:00",
        "location": "Mainstage",
        "notes": ""
      }
    ]
  },
  "announcements": {
    "lobby": ["House opens at 6:30"],
    "greenRoom": { "message": "Places", "urgency": "urgent", "createdAt": "2026-12-17T00:00:00.000Z" }
  },
  "stageFeed": { "watchEnabled": false, "liveKit": null }
}
```

Sources:

- Live cue and stage clock from `getProductionLiveStatePg`. Copy `stageClock` through as `StageClockState` or `null`. Always return `activeRunnerAlerts` as `[]` by omitting the field entirely (it is not in the payload above).
- `callBoard.date` is today in `OrganizationSettings.timezone`, or UTC when timezone is missing or invalid. `calls` are `schema.events` for that production whose `eventDate` equals that date. Keys only as above.
- `announcements.lobby` is `getPublicLobbyDisplayBundlePg(...).config.announcements`. `announcements.greenRoom` is `live.stageClock.callout` mapped to `{ message, urgency, createdAt }`, or `null`.
- `stageFeed.watchEnabled` is `productions.allowParentStageFeed`. `liveKit` stays `null`. Minting a LiveKit watch token needs the cookie-gated `/api/intercom/token` path and server credentials; that is a later batch. The tvOS shell still lays out the video well.

## Step 1 — Native Swift iOS MVP

`OpenBackstageCore` decodes the JSON fixtures under `docs/api-contracts/`. Public types:

- `TokenStoring` with `load`, `save`, and `clear`, plus `MemoryTokenStore` for tests and for the SwiftUI previews.
- `APIClient` (`baseURL`, `tokenStore`) with `exchangeApple`, `exchangeBiometric`, `refresh`, `familyHub`, `schedule`, `submitConflict`, `updateConflict`, `withdrawConflict`, `mailbox`, `thread`, `reply`, `claimSlot`, `unclaimSlot`, `script`, `startPairing`, `pollPairing`, and `greenRoom`.
- `PollingEngine` as an actor: `start(interval:fetch:)` and `stop()`, used by tvOS at 2.5 seconds for `greenRoom` (the stage-clock interval).

The iOS shell (`apple/Apps/iOS`) is SwiftUI only:

- Sign in with Apple (`AuthenticationServices`) calling `exchangeApple`.
- Face ID (`LocalAuthentication`) unlocking the Keychain biometric token and calling `exchangeBiometric`. The Keychain store conforms to `TokenStoring` and lives in the app target.
- Tabs or a stack: Family Hub, Schedule / Call Board, Mailbox, Script Viewer. Each screen renders the decoded DTO as text lists. Empty and error states are visible text.
- No blocking board, no 3D, no LiveKit, no WKWebView.

`apple/project.yml` defines target and scheme `OpenBackstageiOS`, platform iOS, deployment target 17.0, bundle id `org.openbackstage.ios`, display name `Staged`, `CODE_SIGN_STYLE: Automatic`, `SWIFT_VERSION: 5.9`, sources `Apps/iOS`, package dependency `Packages/OpenBackstageCore`. Entitlement file `Apps/iOS/OpenBackstage.entitlements` contains `com.apple.developer.applesignin` = `Default`. Info.plist includes `NSFaceIDUsageDescription` ("Staged uses Face ID to unlock your theater workspace."), `CFBundleDisplayName` `Staged`, and `ITSAppUsesNonExemptEncryption` false.

## Step 2 — Apple TV

`apple/Apps/tvOS` depends on the same package. `project.yml` gains target and scheme `OpenBackstagetvOS`, platform tvOS, deployment target 17.0, bundle id `org.openbackstage.tvos`, display name `Staged TV`.

The UI is a dark 10-foot layout:

1. Pairing screen. On launch with no display token, call `startPairing` and show the six digits in large type, with the instruction to approve them at `/tv-pair` on a staff phone. Poll `pollPairing` every 2 seconds until `approved`, `expired`, or the user asks for a new code.
2. Green Room. After approval, `PollingEngine` loads `greenRoom`. A horizontal split: left column is today's call board; right column is the live cue (`currentSceneLabel` / `onDeckSceneLabel` / `onDeckCastNames`), the stage-clock label and remaining time, and announcements (lobby lines, then the green-room callout). Background is black, type is white, urgent callouts use a high-contrast amber.
3. Stage video well under the live cue. When `stageFeed.liveKit` is null, the well reads "Stage video is off". The well is ready for a later `{ url, token, room }` object and does not import LiveKit in this batch.

## MacBook compile and TestFlight checklist

1. Install full Xcode (the App Store app, not the command-line tools alone) and point `xcode-select` at `/Applications/Xcode.app`.
2. `brew install xcodegen`.
3. `git pull`, then `cd apple && xcodegen generate && open OpenBackstage.xcodeproj`.
4. Confirm the `macos-15` workflow is green before signing. That job uses `CODE_SIGNING_ALLOWED=NO` and does not need certificates.
5. On `OpenBackstageiOS` and `OpenBackstagetvOS`, select the Apple Developer team. Leave Automatic signing. Bundle ids stay `org.openbackstage.ios` and `org.openbackstage.tvos` while `ios/App` still owns `org.openbackstage.app`.
6. Run the iOS scheme on a simulator: Sign in with Apple (the entitlement is already in the target; the pre-swap audience is allowed by exchange), Face ID via the simulator's Features menu, then Family Hub, Schedule, Mailbox, and a script. Run the tvOS scheme on an Apple TV simulator: pairing code, then the split Green Room after a staff approval.
7. Archive each scheme (Product > Archive) and upload with the Organizer for TestFlight. tvOS and iOS are separate archives.
8. When the native iOS app is ready to replace Capacitor, change the iOS target's `PRODUCT_BUNDLE_IDENTIFIER` to `org.openbackstage.app`, keep the Sign in with Apple entitlement, ship that build, and only then retire `ios/`. Until that swap, do not edit `ios/`.

## What this batch does not do

- No edits under `ios/`, `tests/`, `auth.ts`, `middleware.ts`, or the existing `/api/auth/*` handlers.
- No Bearer session for the website. Browsers keep the cookie JWT.
- No WebSocket replacement for live state.
- No LiveKit token on the Green Room payload.
- No 2D or 3D blocking board, worship presenter, or other director tools in the native apps.
- No committed `.xcodeproj` or `project.pbxproj`.
