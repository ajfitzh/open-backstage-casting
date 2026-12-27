# Native SwiftUI iOS Accessibility & UX Quality Tickets

Drop-in ticket pack for the native SwiftUI iOS app (`apple/` -> `apple/project.yml` -> `xcodegen` -> `OpenBackstage.xcodeproj`).

Instead of Playwright + axe-core, iOS uses `XCUIApplication.performAccessibilityAudit()` inside `XCUITest` (the same engine as Xcode's Accessibility Inspector), which automatically checks contrast, hit regions (< 44×44 pt), Dynamic Type, clipped text, element descriptions, and traits.

## Repository mapping
- **Project spec:** `apple/project.yml` (generates `apple/OpenBackstage.xcodeproj` via `xcodegen generate`)
- **iOS app source:** `apple/Apps/iOS/`
- **UI test target:** `apple/UITests/` (`OpenBackstageiOSUITests`)
- **CI runner:** `.github/workflows/apple-build.yml` (`macos-15` running `swift test`, simulator builds, and `xcodebuild test -only-testing:OpenBackstageiOSUITests`)
- **Active 4-tab `TabView` (`apple/Apps/iOS/RootView.swift`):**
  - Parent / Actor: `Today`, `Schedule`, `Mailbox`, `Script`
  - Crew / Staff: `Today`, `Script`, `Mailbox`, `Crew`

---

## Area 1 — Audit Harness & Automated Screen Sweeps

### IOS-A11Y-01 — Accessibility audit test helper & baseline runner
- **Branch / PR:** `quality/ios-a11y-01-audit-harness`
- **Scope:**
  - Wire `OpenBackstageiOSUITests` target into `apple/project.yml` and run it in `.github/workflows/apple-build.yml`.
  - Add `apple/UITests/AccessibilityAuditHelper.swift` wrapping `performAccessibilityAudit(for: .all)` with `continueAfterFailure = true` so every violation on a screen is reported in one run instead of stopping at the first.
  - Add a toggle/allowlist (`A11yAuditBaseline`) so pre-existing issues can be logged as a baseline during discovery, then flipped to strict zero-violation enforcement in `IOS-A11Y-10`.
  - Extend `apple/UITests/OpenBackstageSmokeTests.swift` with a sign-in audit smoke check.

### IOS-A11Y-02 — Auth, workspace picker & restricted-screen sweep
- **Branch / PR:** `quality/ios-a11y-02-auth-sweep`
- **Scope:**
  - Sweep sign-in (`SignInView`), tenant/workspace switching (`WorkspaceSwitcherView`, verifying non-`cytfred` workspaces), and restricted-access sign-out screens.
  - Verify `accessibilityLabel`, traits, contrast, and hit regions (≥ 44×44 pt).

### IOS-A11Y-03 — Primary 4-tab `TabView` sweep
- **Branch / PR:** `quality/ios-a11y-03-tabs-sweep`
- **Scope:**
  - Launch into each active tab (`Today`, `Schedule`, `Mailbox`, `Script` for parent/actor; `Today`, `Script`, `Mailbox`, `Crew` for crew/staff) on iPhone Simulator in both Light and Dark Mode.
  - Run `performAccessibilityAudit()` on each root view.

### IOS-A11Y-04 — Messaging & mailbox sweep
- **Branch / PR:** `quality/ios-a11y-04-mailbox-sweep`
- **Scope:**
  - Sweep mailbox list (`MailboxView`), thread detail (`MailboxThreadScreen`), and message reactions UI (including layout behavior on narrow widths).
  - Verify every icon-only reaction/compose button has a descriptive `accessibilityLabel` (without redundant words like `"button"`).

---

## Area 2 — Burn Down Violations (Mirroring Web Tickets 08–13)

### IOS-A11Y-05 — Contrast & semantic color fixes (Light + Dark)
- **Branch / PR:** `quality/ios-a11y-05-contrast`
- **Scope:**
  - Fix any `.contrast` failures flagged by `performAccessibilityAudit`.
  - Prefer dynamic semantic SwiftUI colors (`Color.primary`, `Color.secondary`, system backgrounds) over hardcoded hex/opacity values.

### IOS-A11Y-06 — Missing labels, traits & VoiceOver grouping
- **Branch / PR:** `quality/ios-a11y-06-labels-traits`
- **Scope:**
  - Fix `.sufficientElementDescription` and `.trait` failures: add `.accessibilityLabel(...)` to SF Symbol icon buttons, hide decorative icons with `.accessibilityHidden(true)`, and group complex card rows cleanly with `.accessibilityElement(children: .combine)` where appropriate.

### IOS-A11Y-07 — Hit regions (≥ 44×44 pt)
- **Branch / PR:** `quality/ios-a11y-07-hit-regions`
- **Scope:**
  - Fix every `.hitRegion` failure by adding `.frame(minWidth: 44, minHeight: 44)` and `.contentShape(Rectangle())` on small icon buttons, list actions, and reaction chips.

---

## Area 3 — Dynamic Type, Layout & Real-Device Sanity

### IOS-A11Y-08 — Dynamic Type & clipped-text sweep
- **Branch / PR:** `quality/ios-a11y-08-dynamic-type`
- **Scope:**
  - Run `performAccessibilityAudit(for: [.dynamicType, .textClipped])` across the main tabs at default and large accessibility text sizes (`accessibilityExtraLarge`).
  - Replace fixed-height text frames with flexible layouts or `ScrollView` / `ViewThatFits` where text truncates.

### IOS-A11Y-09 — Real-device VoiceOver & gesture walkthrough (Wave 1)
- **Type:** Manual physical device check (iOS Simulator does not support real VoiceOver touch gestures).
- **Scope:**
  - Run a quick 10-minute manual pass on a physical iPhone with VoiceOver enabled: sign in, switch workspaces, navigate tabs, open a message, and sign out.
  - Capture any issues found for follow-up fixes before flipping `IOS-A11Y-10`.

### IOS-A11Y-10 — Flip to zero-violation blocking gate
- **Branch / PR:** `quality/ios-a11y-10-blocking-gate`
- **Scope:**
  - Set `A11yAuditBaseline.enforceZeroViolations = true` and clear `A11yAuditBaseline.entries` in `apple/UITests/AccessibilityAuditHelper.swift` so future Xcode UI test runs fail immediately on any new `.all` audit violation.

---

## Running locally on macOS

```bash
cd apple && xcodegen generate
xcodebuild test \
  -project apple/OpenBackstage.xcodeproj \
  -scheme OpenBackstageiOS \
  -destination 'platform=iOS Simulator,name=iPhone 16 Pro' \
  -only-testing:OpenBackstageiOSUITests \
  CODE_SIGNING_ALLOWED=NO | xcbeautify
```

Run `IOS-A11Y-01`–`04` first to capture the real iOS baseline, burn down `05`–`08`, run the manual `09` walkthrough, and flip `10` before the first TestFlight upload.
