# Native Apple expansion, batch 2

Engineering plan for push, mailbox compose, the actor practice companion, offline cache, the tvOS stage-video token, and the TestFlight cutover. The web app stays the source of truth. This document is the contract for `TASK-044` through `TASK-051` in `docs/CAMPAIGN_LEDGER.md`. It continues `docs/APPLE_EXPANSION_PLAN.md` (`TASK-035` through `TASK-043`).

Baseline commit: `ed3e4e1c12bfb7db32ee1c25d3867cbb1dce9e35`.

## What is already on main

`TASK-035` through `TASK-041` are implemented. `TASK-042` and `TASK-043` are still the Batch 1 contract: `apple/project.yml` and `apple/Apps/` are not in this baseline. Batch 2 edits the Swift files those tickets add. It does not start a second API client.

| Fact | Where it actually is |
| --- | --- |
| Bearer mint and `requireMobileBearer` | `app/lib/mobile-bearer.ts`. Scopes `parent`, `actor`, `staff`, `display`. Purposes `mobile-access` (900s), `mobile-refresh`, `tv-display` (43200s). `createDisplayToken` sets `role` to `"Display"`, `scope` to `"display"`, and `email` to `tv@<tenant>` when the caller omits one. |
| Family hub, schedule, conflicts | `GET /api/v1/family/hub`, `GET /api/v1/schedule`, `POST` / `PATCH` / `DELETE /api/v1/family/conflicts`. Loader `app/lib/mobile-family.ts`. Writes `submitFamilyConflictPg`, `updateFamilyConflictPg`, `withdrawFamilyConflictPg` in `app/lib/db/phase2-repo.ts`. |
| Mailbox read and reply | `GET /api/v1/mailbox`, `GET /api/v1/mailbox/[threadId]`, `POST /api/v1/mailbox/[threadId]/reply`, claim and unclaim under `app/api/v1/mailbox/slots/[slotId]/`. Projection `app/lib/mobile-mailbox.ts` (`mapThreadSummary`, `loadMobileMailbox`). Repo `listThreadsForUserPg`, `getThreadDetailPg`, `postReplyPg`, `createThreadPg` in `app/lib/db/messaging-repo.ts`. |
| Script read | `GET /api/v1/scripts/[productionId]` via `loadMobileScript` in `app/lib/mobile-script.ts`. Gate is `canAccessShowScript` in `app/lib/permissions.ts`. Document load is `getProductionScriptDocumentPg`. The JSON omits `fallbackDriveUrl` and `musicAttachment`. |
| TV pairing and Green Room poll | `app/api/v1/tv/pair/start`, `poll`, `approve`. `GET /api/v1/tv/green-room` calls `buildGreenRoomPayload` in `app/lib/green-room-projection.ts`. `stageFeed.liveKit` is the literal `null`. `stageFeed.watchEnabled` is `productions.allowParentStageFeed` (`db/schema/productions.ts`, column `allow_parent_stage_feed`, default false). |
| LiveKit today | Cookie-gated `POST /api/intercom/token` (`app/api/intercom/token/route.ts` and `handle-post.ts`). `readLiveKitServerConfig` reads `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. A stage watch room is `` `${tenantSlug}-feed-stage` ``. The route builds the JWT with `AccessToken` from `livekit-server-sdk` (`ttl: "4h"`, `roomJoin`, `canPublish`, `canSubscribe`). `GET /api/intercom/feeds` and `GET /api/intercom/status` stay cookie-gated. `LIVE_FEED_CHANNELS` in `app/lib/permissions.ts` is `stage`, `lobby`, `exterior`. |
| Conflict status | There is no `conflicts.status` column. `schema.conflicts` (`db/schema/operations.ts`) stores `conflictType`, `notes`, `submittedVia`, `eventId`, `personId`. The label the family UI shows is `evaluateConflictEditability(...).statusLabel` in `app/lib/parent-hub-helpers.ts`: `"Submitted to SM"`, `"Locked — Mandatory Call"`, `"Locked — Past Date"`, `"Locked — Within 24h Cutoff"`. That label depends on `events.conflictAllowed`, `events.isRequired`, and `events.eventDate`. No app function updates `conflictAllowed` or `isRequired` on an existing event. `createEventPg` and `saveScheduleBatchPg` only insert. |
| Call-board writes | `createEventPg` and `deleteEventPg` in `app/lib/db/admin-crud-repo.ts`. `saveScheduleBatchPg` and `clearSchedulePg` in `app/lib/db/operations-repo.ts`. `schema.events` has no `location` column. Family hub location is the venue name, else `productions.location`, else the org name (`getFamilyHubRehearsalSchedulePg`). |
| Rehearsal audience | `getFamilyHubRehearsalSchedulePg` calls a student from `schema.assignments` plus `schema.sceneAssignments` for that production. Parents are `people.parent1Id`, `people.parent2Id`, and `people.parent3Id` on the child row (`db/schema/core.ts`). `resolveHouseholdPeoplePg` in `phase2-repo.ts` is not exported. |
| Mailbox policy | `validateThreadCreationPolicy` and `evaluateReplyPolicy` and `isMessageVisibleToViewer` and `classifyMessagingPersona` in `app/lib/messaging-helpers.ts`. `CreateThreadInput` and `MailboxContextDTO` and `getMessagingContextPg` are in `messaging-repo.ts`. `createThreadPg` returns `recipientEmails`; mobile routes must keep dropping that array. `MessageReplyPolicy` is `open_two_way`, `private_replies_only`, `announcement_no_replies`. The Batch 1 fixture string `"open"` is not a stored value. |
| Practice logic on the web | Concealment: `shouldConcealScriptElement`, `maskWordBlackout`, `ConcealmentLevel` in `app/lib/script-memorization.ts`. Only `dialogue` and `lyric` for the selected character are concealable. Cold read: `classifyColdReadRole`, `getColdReadSpeechText`, `estimateActorPauseMs`, `countSpokenWords` in `app/lib/script-coldread.ts`. Performance types are `dialogue` and `lyric` (`CHARACTER_PERFORMANCE_TYPES` in `app/lib/script-rehearsal.ts`). Pause defaults are `DEFAULT_COLDREAD_WPM` 150, `DEFAULT_COLDREAD_BASE_BUFFER_MS` 900, `DEFAULT_COLDREAD_MIN_PAUSE_MS` 1500, `DEFAULT_COLDREAD_MAX_PAUSE_MS` 30000. |
| Drizzle journal | `drizzle/meta/_journal.json` idx `13` is tag `0014_tv_device_pairings`. `drizzle/0013_auth_rate_limits.sql` is on disk and is not journaled. The next hand-written migration is `drizzle/0015_apns_device_tokens.sql`, journal idx `14`. |
| Apple package on this baseline | `apple/Packages/OpenBackstageCore/Package.swift` (`// swift-tools-version: 5.9`, iOS 17, tvOS 17, macOS 13, no `.package(` dependencies). `OpenBackstageCore.swift` still exports only `OpenBackstageCoreScaffold`. `TASK-041` added `APIClient.swift` (`public final class APIClient`), `Models.swift`, `TokenStore.swift` (`TokenStoring`, `MemoryTokenStore`, `StoredSession`), `PollingEngine.swift` (`public actor PollingEngine`), `ContractDecodingTests.swift`, and `PollingEngineTests.swift`. `APIClient` already has `exchangeApple`, `exchangeBiometric`, `refresh`, `familyHub`, `schedule`, `submitConflict`, `updateConflict`, `withdrawConflict`, `mailbox`, `thread`, `reply`, `claimSlot`, `unclaimSlot`, `script`, `startPairing`, `pollPairing`, and `greenRoom`. Sources that touch `URLSession` also `import FoundationNetworking` behind `#if canImport(FoundationNetworking)`. No `apple/project.yml` and no `apple/Apps/`. |
| Fixture walker | `ContractDecodingTests.testV1FixturesDecode` reads every `docs/api-contracts/v1-*.json`. A file must contain `response`, `startResponse`, or `pollApprovedResponse`. `decodeResponse` switches on the filename and `XCTFail`s on an unknown name. `GreenRoom.stageFeed` is `StageFeed`. `LiveKitSession` is already `{ url, token, room }` and the green-room test asserts `stageFeed.liveKit` is nil. A new fixture has to grow that switch in the same commit or the next `swift test` fails. |
| CI | `.github/workflows/apple-build.yml` on `macos-15`. `swift test` when `Package.swift` exists. `xcodegen` and unsigned `xcodebuild` for schemes whose names contain `ios` or `tvos` when `apple/project.yml` exists. |
| Capacitor bundle | `org.openbackstage.app` in `capacitor.config.ts` and `ios/App/App/Info.plist`. URL scheme `openbackstage` (`CFBundleURLSchemes`). `getAllowedAppleAudiences()` in `app/lib/apple-auth.ts` already allows `org.openbackstage.app`. `npm run cap:sync` is `npx cap sync ios`. `npm run cap:ios` opens that project. |

`OrganizationSettings` (`db/schema/core.ts`) has `timezone` and has no stage-feed flag. Do not add one. The production switch that already exists is `productions.allowParentStageFeed`.

People columns that mobile JSON and push payloads must not read: `email`, `secondaryEmail`, `familyEmail`, `phone`, `dateOfBirth`, `headshotUrl`, `address`, `medicalNotes`, `medicalProvider`, `medicalInsurance`, `medicalPhone`, `passwordHash`. Script responses stay on the allowlist from Batch 1. No route in this batch returns an asset URL or a minor's photo.

## Files Batch 1 still adds

`TASK-042` and `TASK-043` name these paths. They are not on this baseline. Batch 2 edits them after they land and does not replace `APIClient` with a second client.

| Ticket | Files |
| --- | --- |
| `TASK-042` | `apple/project.yml`, `apple/.gitignore`, `apple/Apps/iOS/OpenBackstageApp.swift`, `RootView.swift`, `SignInView.swift`, `FamilyHubView.swift`, `ScheduleView.swift`, `MailboxView.swift`, `ScriptViewerView.swift`, `KeychainTokenStore.swift`, `Info.plist`, `OpenBackstage.entitlements`. Target `OpenBackstageiOS`, bundle `org.openbackstage.ios`. |
| `TASK-043` | `apple/Apps/tvOS/OpenBackstageTVApp.swift`, `PairingView.swift`, `GreenRoomView.swift`, `Info.plist`. Target `OpenBackstagetvOS`, bundle `org.openbackstage.tvos`. The video well string is `Stage video is off` while `liveKit` is null. |

Batch 2 adds methods on the existing `APIClient` and reuses `LiveKitSession` and `OkResult`. It does not declare a second `{ url, token, room }` type.

## Shared API rules

Same rules as Batch 1. New handlers live under `app/api/v1/`, export `dynamic = "force-dynamic"`, send `Cache-Control: no-store`, and return `{ "error": string }` with status 400, 401, 403, 404, 409, 429, or 500. They call `requireMobileBearer` and do not call `auth()`. Do not edit `auth.ts`, `auth.config.ts`, `middleware.ts`, `app/api/auth/**`, `app/api/intercom/**`, `ios/`, or `tests/`. Do not commit an `.xcodeproj` or `project.pbxproj`.

`OpenBackstageCore` stays Foundation plus `URLSession`. It does not import SwiftUI, UIKit, UserNotifications, AVFoundation, Network, Security, or LiveKit. Ubuntu verification is `swift test` in `apple/Packages/OpenBackstageCore`. iOS and tvOS UI compile on `macos-15` through `.github/workflows/apple-build.yml`.

Push and compose responses never include an email, a phone number, a medical field, a headshot URL, or `recipientEmails`.

## APNs device registration

### Table `apns_device_tokens`

Add `apnsDeviceTokens` to `db/schema/operations.ts` (`people` and `organizations` are already imported there). `db/schema/index.ts` already re-exports that module. Do not edit the index.

| Column | Drizzle | Notes |
| --- | --- | --- |
| `id` | serial pk | |
| `organization_id` | integer not null, references `organizations.id`, on delete cascade | |
| `person_id` | integer not null, references `people.id`, on delete cascade | Internal `people.id`, not `baserowId` |
| `token` | text not null | Lowercase hex device token. No email column. |
| `environment` | text not null, `"sandbox"` or `"production"` | |
| `created_at` | timestamptz default now not null | |
| `updated_at` | timestamptz default now not null | |

Unique index `apns_device_tokens_org_token_uidx` on `(organization_id, token)`. Index `apns_device_tokens_org_person_idx` on `(organization_id, person_id)`.

Hand-write `drizzle/0015_apns_device_tokens.sql` in the shape of `drizzle/0014_tv_device_pairings.sql`: `CREATE TABLE IF NOT EXISTS`, then indexes, with `--> statement-breakpoint` between statements. Include `REFERENCES ... ON DELETE CASCADE` for `organizations` and `people` so a deleted person does not leave a token. Append journal idx `14`, tag `0015_apns_device_tokens`, after idx `13`. Do not journal `0013`. Do not add a snapshot. Do not run `npm run db:generate`. Do not edit `drizzle/0013_auth_rate_limits.sql` or `drizzle/0014_tv_device_pairings.sql`.

Repository: `app/lib/db/apns-device-repo.ts`.

### `POST /api/v1/devices/apns` and `DELETE /api/v1/devices/apns`

Scopes: `parent`, `actor`, `staff`. A `display` token is rejected by `requireMobileBearer` because `display` is not in that list.

Resolve the org with `getOrganizationBySlugPg`. Resolve the person with `getTenantAccessProfilePg(tenant, principal.email)` and then `resolveOrgRowByPkThenBaserowId(db, schema.people, org.id, Number(profile.id))`, the same pair `loadMobileScript` uses. `getTenantAccessProfilePg` returns `baserowId ?? id` as a string, so the device row stores the resolved `people.id`, not the profile string. Missing org or person is 404.

Request:

```json
{ "token": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", "environment": "sandbox" }
```

`token` matches `^[0-9a-f]{64,200}$` after trim and lowercase. `environment` is `sandbox` or `production`. Anything else is 400.

POST upserts on `(organization_id, token)` and sets `person_id`, `environment`, and `updated_at`. A phone that signs into a different person in the same org moves the row. Response `200` `{ "ok": true }`.

DELETE uses the same JSON body with `token` only. Delete the row when `person_id` is the caller. If the token belongs to someone else in the org, return 403. If no row exists, return `200` `{ "ok": true }`.

Fixture `docs/api-contracts/v1-devices-apns.json`: `path` `/api/v1/devices/apns`, `method` `POST`, `auth` `"bearer"`, `scopes` `["parent","actor","staff"]`, `response` `{ "ok": true }`. In the same commit, add `case "v1-devices-apns.json"` to `decodeResponse` in `ContractDecodingTests.swift` and decode that response as the existing `OkResult`.

### Server dispatch

`app/lib/apns-dispatch.ts` exports `dispatchApnsNotification`, `notifyNewMailboxMessage`, `notifyCallBoardChange`, and `notifyConflictStatus`. It uses `getDb()` and `schema`. It does not import `messaging-repo.ts`, so `postReplyPg` and `createThreadPg` can import it without a cycle. Visibility uses `isMessageVisibleToViewer` and `classifyMessagingPersona` from `app/lib/messaging-helpers.ts`.

Provider auth is an ES256 JWT signed with `node:crypto` (no new npm dependency). Header `{ "alg": "ES256", "kid": <APNS_KEY_ID> }`. Claims `{ "iss": <APNS_TEAM_ID>, "iat": <seconds> }`. The signing key is `APNS_PRIVATE_KEY` (the `.p8` PEM). POST `https://api.push.apple.com/3/device/<token>` or, when `APNS_USE_SANDBOX` is `1`, `https://api.sandbox.push.apple.com/3/device/<token>`. Headers: `authorization` bearer of that JWT, `apns-topic` from `APNS_BUNDLE_ID` or `org.openbackstage.ios` when unset, `apns-push-type: alert`, `apns-priority: 10`. A `410` response deletes that token row. Do not log the device token, the PEM, or the JWT.

When `APNS_TEAM_ID`, `APNS_KEY_ID`, or `APNS_PRIVATE_KEY` is missing, return `{ sent: 0, configured: false }` and do not throw. Callers await the helper inside try/catch. A push failure does not change the HTTP status of a successful mailbox, schedule, or conflict write.

Alert JSON has `aps.alert.title`, `aps.alert.body`, and `aps.sound` `"default"`. No `aps.badge`. The custom keys are `kind`, and only the ids listed below. No email, no student name, no conflict notes, no message body longer than the preview, no URLs.

| Kind | When | Who | Body |
| --- | --- | --- | --- |
| `mailbox_reply` | End of a successful `postReplyPg`, and end of a successful `createThreadPg` (the opening message). | Participants on `message_thread_participants` for that thread whose `isMuted` is false, excluding the sender, and only when `isMessageVisibleToViewer` is true for the new `messages` row. Staff is `classifyMessagingPersona(roles) === "staff"`. Select `people.id` and `people.roles` only. | Title is the thread `subject`. Body is `buildMessagePreview` (default 120). Keys: `threadId`. |
| `call_board` | Success of `createEventPg`, `deleteEventPg`, `saveScheduleBatchPg`, or `clearSchedulePg`. | `schema.assignments.personId` for that production, plus each of those people's `parent1Id`, `parent2Id`, and `parent3Id`. | Title is `productions.title`. Body is `Call board updated`. Keys: `productionId` as `baserowId` when set, otherwise `productions.id` (the id the family schedule already returns). |
| `conflict_status` | Success of `submitFamilyConflictPg` and `withdrawFamilyConflictPg`. Also success of `updateFamilyConflictPg` when `conflictType` changed. | The household person ids that function already loaded, plus people in the org whose `classifyMessagingPersona(roles)` is `"staff"`. | Submit body is `evaluateConflictEditability(...).statusLabel`. A successful submit is editable, so that label is `Submitted to SM`. Withdraw body is `Conflict withdrawn`. A type change body is `Conflict updated`. Keys: `conflictId`, `productionId` (external id, same rule as the family conflict record), `statusLabel`. |

`deleteEventPg` matches `schema.events.id` today. Select `organizationId` and `productionId` before the delete. Skip dispatch when the select matches nothing. Do not change the delete predicate.

`updateFamilyConflictPg` cannot change `statusLabel`, because that label reads the event and no writer updates `events.conflictAllowed` or `events.isRequired` on an existing row. A notes-only update does not push. The 24-hour cutoff is computed from the clock inside `evaluateConflictEditability` and is not pushed. This batch does not add a cron and does not add a column.

`notifyCallBoardChange` and `notifyConflictStatus` put no cast name in the alert. A rehearsal push goes only to assigned people and their three parent links, not to the whole organization.

### iOS registration and routing

In the iOS app target (`TASK-042` files), not in `OpenBackstageCore`:

- `apple/Apps/iOS/NotificationRouter.swift` imports `UserNotifications`. It requests authorization, calls `registerForRemoteNotifications`, and hex-encodes the device token (lowercase, no spaces). `APIClient.registerDevice` POSTs it. DEBUG builds send `environment: "sandbox"`. Release builds, including TestFlight, send `production`. Sign-out calls `APIClient.unregisterDevice` and then `TokenStoring.clear`.
- Add `aps-environment` = `development` to `apple/Apps/iOS/OpenBackstage.entitlements`. App Store signing replaces that with production. Add `UIBackgroundModes` value `remote-notification` to `apple/Apps/iOS/Info.plist`.
- URL scheme `openbackstage-native` on the iOS target only (`CFBundleURLTypes`, URL name `org.openbackstage.ios`). Do not reuse `openbackstage`. That scheme is already in `ios/App/App/Info.plist` for the Capacitor app.
- `RootView` shows Family Hub, Schedule, Mailbox, or a mailbox thread from the notification `userInfo` and from those URLs: `openbackstage-native://mailbox/<threadId>`, `openbackstage-native://schedule`, `openbackstage-native://family`. `kind` values are `mailbox_reply`, `call_board`, and `conflict_status`.

The tab badge and the app icon badge are the integer `unreadCount` from `GET /api/v1/mailbox`. The app target calls `UNUserNotificationCenter.setBadgeCount`. The push payload does not carry a badge.

## Mailbox compose

New-thread compose was left on the web in Batch 1. Batch 2 adds two bearer routes. Both use scopes `parent`, `actor`, `staff` and the persona from `getMessagingContextPg`, not the scope string alone. `mapRoleToScope` can mark a student as `actor`. `validateThreadCreationPolicy` still rejects a student sender.

### `GET /api/v1/mailbox/recipients`

Calls `getMessagingContextPg(principal.tenant, principal.email)`. Null context is 404.

```json
{
  "viewer": { "id": 1, "name": "Parent", "persona": "parent" },
  "canCompose": true,
  "composeBlockedReason": null,
  "recipients": [{ "id": 2, "name": "Stage Manager", "persona": "staff", "title": "Stage Manager" }],
  "productions": []
}
```

`viewer.id` and `recipients[].id` are `people.id`, the id `createThreadPg` already compares to `context.viewer.id`. Copy `name`, `persona`, and `title` off `MailboxPersonSummary`. Do not copy `email` or `roles`.

Recipients are `coordinatorContacts` for every persona. When `viewer.persona` is `"staff"`, also include `parentContacts`. Drop every summary whose `persona` is `"student"`. `productions` is `MailboxProductionOption` (`id`, `title`, `status`) when the viewer is staff, and `[]` otherwise. Those production ids are `productions.id`, the same integers `createThreadPg` passes to `schema.assignments.productionId`. They are not the `baserowId ?? id` values on `GET /api/v1/schedule`.

`canCompose` is false when `viewer.persona` is `"student"`. `composeBlockedReason` is then the student error string from `validateThreadCreationPolicy`. Otherwise it is null. Do not return `children`, `classes`, or `parentContacts` as a raw dump.

Fixture `docs/api-contracts/v1-mailbox-recipients.json` uses the JSON above, `path` `/api/v1/mailbox/recipients`, `method` `GET`, scopes `["parent","actor","staff"]`. Add `MailboxRecipients` to `Models.swift` (`viewer`, `canCompose`, `composeBlockedReason`, `recipients`, `productions`) and a `decodeResponse` case for this filename in the same commit. Recipient and production fields are the keys above and nothing else. `composeBlockedReason` decodes as `String?`.

### `POST /api/v1/mailbox/threads`

Body, parent (and any non-staff persona that `validateThreadCreationPolicy` allows, which is only a parent sending `direct`):

```json
{
  "kind": "direct",
  "subject": "Question",
  "body": "Can we leave at 8?",
  "recipientPersonIds": [2]
}
```

Staff may also send the audience types `createThreadPg` already implements:

```json
{
  "kind": "production_announcement",
  "replyPolicy": "private_replies_only",
  "subject": "Call",
  "body": "Call is at 6.",
  "audienceType": "production",
  "productionId": 1
}
```

`kind` is the `MessageThreadKind` union on `db/schema/messaging.ts`. `replyPolicy` is the `MessageReplyPolicy` union. `createThreadPg` forces `open_two_way` for `kind: "direct"` and otherwise defaults `replyPolicy` to `private_replies_only`.

A student persona returns 403 with the policy error and does not insert. A parent request with `kind` other than `direct` returns 403 with the existing group-announcement error. Do not pass `attachments`, `signupSheet`, or `sendEmailNotification` into `createThreadPg`. Those fields can carry files or `recipientEmails`. Ignore them if a client sends them.

Response `200` `{ "ok": true, "threadId": 1 }`. Drop `recipientEmails`, `orgName`, and `senderName` from the `createThreadPg` result. `createThreadPg` already calls `notifyNewMailboxMessage` for the opening row, so the route does not send a second push.

Fixture `docs/api-contracts/v1-mailbox-compose.json`: `path` `/api/v1/mailbox/threads`, `method` `POST`, scopes `["parent","actor","staff"]`, `response` `{ "ok": true, "threadId": 1 }`. Add `ThreadCreated` (`ok`, `threadId`) next to `ReplyResult` in `Models.swift`, and a `decodeResponse` case, in the same commit. Do not decode this payload as `OkResult`. `OkResult` has only `ok`, and the extra `threadId` would be dropped by the test.

### Compose sheet

`apple/Apps/iOS/ComposeMailboxSheet.swift` is SwiftUI. `MailboxView` presents it. It calls `APIClient.mailboxRecipients` and `APIClient.createThread`. When `canCompose` is false, the sheet shows `composeBlockedReason` and does not POST. The recipient row shows `name` and `title`. After `200`, the sheet closes and the list reloads. Empty and error states are visible text.

## Practice companion

This is client-side on top of `GET /api/v1/scripts/[productionId]`. No new script route, no new column, and no call to `loadShowScriptPageData`. The document is the Batch 1 allowlist: `productionId`, `showTitle`, `licenseStatus`, `characters` (`id`, `scriptName`), `scenes` (`id`, `act`, `sceneNumber`, `title`, `elements`). An element is `id`, `type`, `text`, `characterIds`. Types are the `ScriptElementType` union in `src/types/script.ts`.

`canAccessShowScript` stays the server gate. Practice code does not invent a second copy of the script and does not request `fallbackDriveUrl`, `musicAttachment`, or any media URL.

### Progressive hide, in `OpenBackstageCore`

New file `apple/Packages/OpenBackstageCore/Sources/OpenBackstageCore/PracticeCompanion.swift`. The public type is `enum PracticeCompanion`. Percents are `25`, `50`, `75`, and `100` only. Entry points are `PracticeCompanion.concealLine`, `PracticeCompanion.shouldConcealElement`, `PracticeCompanion.buildCueQueue`, and `PracticeCompanion.pauseMs`.

Conceal a line only when the element `type` is `dialogue` or `lyric` and `characterIds` contains the selected character id. That is the rule in `shouldConcealScriptElement`. Every other element, including another character's cue line and `stage_direction`, is returned unchanged.

Split the line on whitespace and keep the separators. A word is concealable when it contains a letter or number. Hidden words replace those characters with `█` and keep punctuation, the same visible result as `maskWordBlackout`. The hide is a prefix, so it is progressive: sort concealable words in order, hide the first `ceil(count * percent / 100)` of them. Every word hidden at 25 is hidden at 50, 75, and 100. At 100 every concealable word is hidden. Tap-to-peek is a set of element ids. A peeked id returns the original `text` until the next tap. An empty selected character id conceals nothing.

This is not `shouldHideWordInPartialMode`. That helper hashes words, so 50 percent is not a superset of 25 percent. The native mode is the progressive prefix above.

### Cold read cue list, in `OpenBackstageCore`

Same file. Build a queue from the decoded scenes for one selected character id:

- `dialogue` or `lyric` whose `characterIds` contain the selected id: role `actor`. The synthesizer does not speak it. `pauseMs` is `estimateActorPauseMs` at the defaults. Formula from `app/lib/script-coldread.ts`: `speakingMs = (countSpokenWords(text) / 150) * 60000`, `rawMs = (900 + speakingMs) * 1`, clamp to `1500...30000`, then round to the nearest 100. Zero spoken words returns `1500`. A two-word line returns `1700`.
- `dialogue` or `lyric` for anyone else: role `cue`. `speechText` is the element text trimmed, with leading `♪` or `♫` removed and internal whitespace collapsed, the cleaning in `getColdReadSpeechText`.
- Every other `ScriptElementType`, including `stage_direction`, stays out of the queue. Web Cold read can include those when `includeStageDirections` is true. This batch leaves that flag false.

`speechText` for an actor item is empty. The app speaks only `cue` items.

### iOS speech UI

`apple/Apps/iOS/PracticeCompanionView.swift` imports SwiftUI and `AVFoundation`. `ScriptViewerView` presents it for the script `APIClient.script` already loaded. The viewer picks a character by `scriptName`. The hide control is the four percents. A concealed line toggles peek on tap. Cue lines stay readable.

Cold read uses `AVSpeechSynthesizer` on `speechText` for `cue` items and waits `pauseMs` for `actor` items. It does not import a web speech API and does not upload the line. Rate buttons may set `AVSpeechUtterance.rate` within `AVSpeechUtteranceMinimumSpeechRate` and `AVSpeechUtteranceMaximumSpeechRate`. The pause clock stays the `pauseMs` from the package.

Tests: `apple/Packages/OpenBackstageCore/Tests/OpenBackstageCoreTests/PracticeCompanionTests.swift`. Assert the prefix property, an unchanged cue line, peek, the 1500 and 1700 pause vectors, and that a `stage_direction` is absent from the queue.

## Offline cache and mutation queue

New file `apple/Packages/OpenBackstageCore/Sources/OpenBackstageCore/OfflineStore.swift`. The public type is `struct OfflineStore` with `load`, `save`, `enqueue`, and `flush`. Foundation only (`FileManager`, `JSONEncoder`). The store takes a directory URL so tests use a temporary directory. It does not read or write the token store. Keychain stays in `KeychainTokenStore`.

Cache the response bodies of `familyHub`, `schedule`, `mailbox`, `thread`, and `script`, keyed by tenant plus the resource. Script files are the allowlisted DTO only. Do not cache pairing tokens, LiveKit tokens, or device tokens.

`PendingMutation` is one of `submitConflict`, `updateConflict`, `withdrawConflict`, and `reply`. New-thread compose is not queued. It needs a live recipient list. The queue is JSON on disk in FIFO order.

`flush` calls the existing `APIClient` methods. `2xx` drops the item. `400`, `403`, `404`, and `409` drop the item and keep the error string. `401` stops the flush and leaves the rest queued. A network failure leaves the item queued. Tests use a stub sender and do not open a socket.

`apple/Apps/iOS/OfflineMonitor.swift` imports `Network`. `NWPathMonitor` calls `flush` when the path becomes satisfied. `OpenBackstageApp` also flushes on `scenePhase` `.active`. `FamilyHubView`, `ScheduleView`, `MailboxView`, and `ScriptViewerView` render the cached DTO when the load fails with a network error and show the visible text `Offline`. Conflict submit, conflict update, conflict withdraw, and mailbox reply enqueue when the send fails with a network error, then flush on the next reconnect.

## tvOS stage video

`GET /api/v1/tv/green-room` stays a 2.5 second poll with `liveKit: null`. `TASK-040` froze that literal, and the poll must not mint a LiveKit JWT. The video token is a separate call the tvOS app makes when the well is on screen, and again when that token is near expiry. The intercom token TTL is `"4h"`.

### `GET /api/v1/tv/stage-feed?productionId=`

Scopes: `display` and `staff`. Same production check as `app/api/v1/tv/green-room/route.ts`: a `display` principal may read only `principal.productionId`. Missing or non-positive `productionId` is 400. Unknown production is 404.

Implement `buildTvStageFeed` in `app/lib/tv-stage-feed.ts`. Do not change `buildGreenRoomPayload`. Do not call `handleIntercomTokenPost`, `getAuthenticatedUser`, or `auth()`.

Gate, in order:

1. Load the production with `resolveOrgRowByPkThenBaserowId` on `schema.productions`, the lookup `buildGreenRoomPayload` uses.
2. `watchEnabled` is `production.allowParentStageFeed`. There is no organization setting to consult.
3. When `watchEnabled` is false, return `200` and `liveKit: null`. Do not read LiveKit env.
4. When `readLiveKitServerConfig(process.env)` returns null, return `200` and `liveKit: null`. Do not answer 503. The well stays on the off state.
5. Otherwise mint a subscribe-only token with `AccessToken` from `livekit-server-sdk`, the same constructor as `app/api/intercom/token/route.ts`: `ttl` `"4h"`, grant `roomJoin: true`, `room` `` `${tenant}-feed-stage` ``, `canPublish: false`, `canSubscribe: true`. Feed key is `stage` only. Do not mint `lobby` or `exterior`. Identity is `tv-<productionId>-<8 hex chars>` from `randomUUID`. Do not put `principal.email` (`tv@<tenant>`) into the identity. Do not call `setCamera` or enable the microphone. `canPublish` stays false, which is the same subscribe side as `feed-watch` in `handleIntercomTokenPost`.

Enabled `200`:

```json
{
  "productionId": 1,
  "watchEnabled": true,
  "liveKit": {
    "url": "wss://example.livekit.cloud",
    "token": "jwt",
    "room": "cytfred-feed-stage"
  }
}
```

Disabled `200`:

```json
{
  "productionId": 1,
  "watchEnabled": false,
  "liveKit": null
}
```

`url` is `LIVEKIT_URL` unchanged. The `liveKit` object is the existing `LiveKitSession` (`url`, `token`, `room`). Do not add a second session struct. Fixture `docs/api-contracts/v1-tv-stage-feed.json` has `path` `/api/v1/tv/stage-feed`, `method` `GET`, `scopes` `["display","staff"]`, `response` equal to the enabled object, and `disabledResponse` equal to the disabled object. Add `TvStageFeed` (`productionId`, `watchEnabled`, `liveKit: LiveKitSession?`) and a `decodeResponse` case for `response` in the same commit. The walker does not read `disabledResponse`. `APIClient.stageFeed` still decodes both shapes, and the package test for this ticket asserts `disabledResponse` decodes with `liveKit == nil`.

### tvOS well

`APIClient.stageFeed` decodes both shapes. `liveKit` is optional.

`apple/Apps/tvOS/StageVideoWell.swift` is the only file that imports `LiveKit`. `GreenRoomView` keeps the text `Stage video is off` when `liveKit` is null. When it is non-null, the well calls `Room.connect(url:token:)` and assigns the first remote `VideoTrack` to `VideoView` on the main actor, which is the UIKit path in the LiveKit Swift SDK README. Do not import `LiveKitComponents`. Do not call `localParticipant.setCamera` or `setMicrophone`. On connect failure, show `Stage video is off` again.

`apple/project.yml` adds the remote package only on `OpenBackstagetvOS`:

```yaml
packages:
  LiveKit:
    url: https://github.com/livekit/client-sdk-swift
    exactVersion: "<tag>"
```

`exactVersion` is a git tag, not `main`. The `main` `Package.swift` currently declares `// swift-tools-version: 6.2`, which the `macos-15` runner does not compile. Before writing the pin, read that tag's `Package.swift` and confirm it declares `tvOS` and a `swift-tools-version` that `xcodebuild` on `macos-15` accepts. The product name is `LiveKit`. `OpenBackstageCore` does not depend on it, so Ubuntu `swift test` stays green.

## TestFlight and the bundle-id cutover

Batch 2 prepares the native targets. It does not take `org.openbackstage.app` and it does not delete `ios/`.

Add `apple/Apps/iOS/PrivacyInfo.xcprivacy` and `apple/Apps/tvOS/PrivacyInfo.xcprivacy`. Both set `NSPrivacyTracking` false and `NSPrivacyTrackingDomains` to an empty array. Collected data types, all with `NSPrivacyCollectedDataTypeLinked` true, `NSPrivacyCollectedDataTypeTracking` false, and purpose `NSPrivacyCollectedDataTypePurposeAppFunctionality`:

- `NSPrivacyCollectedDataTypeEmailAddress`
- `NSPrivacyCollectedDataTypeName`

Those are the `email` and `name` claims `createMobileAccessToken` already puts in the bearer payload. Do not declare location, photos, health, or a minor-specific type. The script and the cache are the show's text, not a new collection category.

`NSPrivacyAccessedAPITypes` contains one entry, `NSPrivacyAccessedAPICategoryUserDefaults`, reason `CA92.1`, because the app target may read `UserDefaults` for the last selected tab. Do not add a file-timestamp or disk-space category unless the implementation calls those APIs. `OfflineStore` uses `FileManager` to read and write files and does not call `attributesOfItem` or `volumeAvailableCapacity`.

`apple/project.yml` for both targets:

- Settings lines `MARKETING_VERSION: "1.0.0"` and `CURRENT_PROJECT_VERSION: "1"`.
- `ASSETCATALOG_COMPILER_APPICON_NAME` `AppIcon`.
- An asset catalog at `apple/Apps/iOS/Assets.xcassets/AppIcon.appiconset` and `apple/Apps/tvOS/Assets.xcassets/AppIcon.appiconset`. One opaque 1024 PNG, `AppIcon.png`, plus `Contents.json` for the single-size app-icon idiom. No alpha.
- iOS `Info.plist` gains a `UILaunchScreen` dictionary. tvOS `Info.plist` gains the same. No new storyboard.

Bundle ids stay `org.openbackstage.ios` and `org.openbackstage.tvos` in `project.yml`. `APNS_BUNDLE_ID` stays `org.openbackstage.ios` until the owner does the swap below.

### Owner cutover, after TestFlight on `org.openbackstage.ios` is the build that will ship

1. Confirm `.github/workflows/apple-build.yml` is green for that commit.
2. In `apple/project.yml`, change the iOS `PRODUCT_BUNDLE_IDENTIFIER` from `org.openbackstage.ios` to `org.openbackstage.app`. Leave the tvOS id on `org.openbackstage.tvos`.
3. Change the iOS URL scheme from `openbackstage-native` to `openbackstage`, matching `CFBundleURLSchemes` in `ios/App/App/Info.plist`, in the same commit as the bundle id. Until that commit, the Capacitor app still owns `openbackstage`.
4. Set the server env `APNS_BUNDLE_ID` to `org.openbackstage.app`. Leave `APNS_USE_SANDBOX` unset for TestFlight and App Store. Keep `getAllowedAppleAudiences(["org.openbackstage.ios"])` in `app/api/v1/auth/exchange/route.ts` so already-installed TestFlight builds still exchange. `org.openbackstage.app` is already `DEFAULT_BUNDLE_ID` in `app/lib/apple-auth.ts`. Do not edit that helper.
5. Archive `OpenBackstageiOS` and `OpenBackstagetvOS` separately and upload with the Organizer. Automatic signing. The iOS archive is the one whose bundle id is now `org.openbackstage.app`.
6. After that iOS build is the live App Store build, stop running `npm run cap:sync` and `npm run cap:ios`. A later commit removes `ios/` and the `@capacitor/ios` dependency. Do not delete `ios/` in the bundle-id commit. `capacitor.config.ts` stays until that later commit. Web sign-in through `/api/auth/apple-native` keeps working because it already accepts `org.openbackstage.app`.

## SwiftPM and XcodeGen

| Belongs in `OpenBackstageCore` (Ubuntu `swift test`) | Belongs in the app target (`apple-build.yml` on `macos-15`) |
| --- | --- |
| Codable DTOs for the new fixtures, including optional `liveKit` | `UNUserNotificationCenter`, `registerForRemoteNotifications`, badge count |
| `APIClient.registerDevice`, `unregisterDevice`, `mailboxRecipients`, `createThread`, `stageFeed` | `ComposeMailboxSheet`, `NotificationRouter`, URL scheme handling in `RootView` |
| `PracticeCompanion` hide and cue queue | `AVSpeechSynthesizer` in `PracticeCompanionView` |
| `OfflineStore` cache and `flush` | `NWPathMonitor` in `OfflineMonitor` |
| Decoding `{ url, token, room }` | `import LiveKit`, `Room.connect`, `VideoView` in `StageVideoWell` |

`Package.swift` stays `// swift-tools-version: 5.9` and gains no `.package(` dependency. `ScaffoldSmokeTests.swift` stays. Every new `docs/api-contracts/v1-*.json` file includes `response` and gets a `decodeResponse` case in `ContractDecodingTests.swift` in the same commit. `disabledResponse` is extra and does not satisfy the walker by itself.

## What this batch does not do

- No edits under `ios/`, `tests/`, `auth.ts`, `auth.config.ts`, `middleware.ts`, or `app/api/auth/**`.
- No edit to `app/api/intercom/**` and no LiveKit token inside `buildGreenRoomPayload`.
- No WebSocket replacement for the Green Room poll.
- No `conflicts.status` column, no cron for the 24-hour lock, and no writer for `events.conflictAllowed`.
- No push that names a student or includes conflict notes, medical fields, or a headshot.
- No mailbox attachments, signup sheets, or `sendEmailNotification` on `POST /api/v1/mailbox/threads`.
- No offline queue for composing a new thread.
- No second script endpoint and no download of script media. `canAccessShowScript` remains the only script gate.
- No LiveKit import in `OpenBackstageCore`, and no camera or microphone publish from tvOS.
- No bundle id swap and no deletion of `ios/` inside `TASK-044` through `TASK-051`. The swap is the owner runbook above.
- No committed `.xcodeproj` or `project.pbxproj`.
- No 2D or 3D blocking board, worship presenter, or other director tools in the native apps.
