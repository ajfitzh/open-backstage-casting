# Accessibility & TV Focus Audit Checklist (TASK-145, TASK-146)

## iOS Core Tab Accessibility Audit (`TASK-145`)
- [ ] **VoiceOver labels:** Verify every icon-only button (scan, mute, check-in, call-board refresh) exposes an explicit `accessibilityLabel`.
- [ ] **Dynamic Type:** Confirm `BoxOfficeView`, `TicketWalletView`, `DigitalPlaybillView`, `StaffDailyCallView`, `ScheduleView`, and `NotificationPreferencesView` scale cleanly at `AX3`–`AX5` without clipping.
- [ ] **Contrast:** Verify status indicators (`valid` green / `already_used` orange / error red) pair color with an SF Symbol and text label so meaning never relies on color alone.
- [ ] **Minimum hit target:** Confirm interactive rows and buttons maintain at least 44×44 pt touch targets.

## tvOS Focus & Distance Readability Audit (`TASK-146`)
- [ ] **Focus navigation:** Confirm directional Siri Remote navigation reaches every interactive control on the stage well and cue monitor without focus traps.
- [ ] **10-foot legibility:** Verify call state, scene labels, and countdown timers remain legible from 10 feet on a 1080p display.
- [ ] **LiveKit stage well:** Confirm `StageVideoWell` renders gracefully when no remote video track is published.

## WidgetKit Extension Activation (`TASK-101`)
1. Enable App Group `group.org.openbackstage.ios` on `OpenBackstageiOS` and the widget extension target in Xcode Signing & Capabilities.
2. Add `apple/Apps/NextCallWidget` as an `app-extension` target in `apple/project.yml`.
3. Write `NextCallWidgetSnapshot` JSON to `UserDefaults(suiteName: "group.org.openbackstage.ios")` under key `nextCallWidgetSnapshot` whenever the schedule refreshes.
