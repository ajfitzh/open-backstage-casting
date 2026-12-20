# App Store & TestFlight Cutover Checklist (`TASK-151`)

Everything in Batches 1–10 and the deferred hardening artifacts is merged on `main`. Use this checklist to finish signing, device verification, and release in Xcode and App Store Connect.

## 1. Xcode Project & Signing
- [ ] Run `xcodegen generate` in `apple/` on macOS with Xcode 16+.
- [ ] Select your Apple Developer **Team ID** for `OpenBackstageiOS` (`org.openbackstage.ios`) and `OpenBackstagetvOS` (`org.openbackstage.tvos`).
- [ ] Confirm **Sign in with Apple** and **Push Notifications** (`aps-environment`) capabilities match your App Store provisioning profiles.
- [ ] Set `CURRENT_PROJECT_VERSION` build number and confirm `MARKETING_VERSION` is `1.0.0`.

## 2. Optional WidgetKit Extension (`TASK-101`)
- [ ] Enable App Group `group.org.openbackstage.ios` on `OpenBackstageiOS` and a new `OpenBackstageNextCallWidget` extension target.
- [ ] Add `apple/Apps/NextCallWidget` as an `app-extension` target in `apple/project.yml`.
- [ ] Write `NextCallWidgetSnapshot` JSON into `UserDefaults(suiteName: "group.org.openbackstage.ios")` under key `nextCallWidgetSnapshot` on schedule refresh.

## 3. Background Refresh & Live Wiring (`TASK-144`)
- [ ] Register `BGAppRefreshTask` identifiers in `Info.plist` for background schedule/mailbox refresh if shipping background fetch in v1.0.
- [ ] Wire any remaining Batch 8–10 view shells to their live `APIClient` endpoints as backend write contracts are finalized.

## 4. Device, Accessibility & Smoke Verification (`TASK-145`, `TASK-146`, `TASK-149`)
- [ ] Run `apple/UITests/OpenBackstageSmokeTests.swift` on a physical iOS device and simulator.
- [ ] Complete the checklist in `docs/ACCESSIBILITY_AND_TV_FOCUS_AUDIT.md` (VoiceOver labels, Dynamic Type `AX3`–`AX5`, color+symbol contrast, 44×44 pt targets, tvOS Siri Remote focus & 10-foot legibility).
- [ ] Verify LiveKit intercom audio (`NSMicrophoneUsageDescription`) and tvOS `StageVideoWell` on real hardware.

## 5. Privacy & TestFlight / App Store Connect
- [ ] Verify `PrivacyInfo.xcprivacy` declarations match all SDKs (including `LiveKit` `2.10.0`).
- [ ] Archive and upload **Release** builds for iOS and tvOS to TestFlight.
- [ ] Smoke-test QA login, schedule, mailbox, box office, ticket scanner, playbill, and duty mode with internal testers.
- [ ] Confirm production environment variables (`ENABLE_QA_TESTER_LOGIN`, LiveKit keys, DB URL) before promoting to App Store review.
