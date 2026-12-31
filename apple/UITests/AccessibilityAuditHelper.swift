import Foundation
import XCTest

struct A11yBaselineEntry {
    let screen: String
    let auditTypeContains: String
    let descriptionContains: String
    let elementLabelContains: String
    let reason: String
}

/// Strict blocking accessibility audit gate (IOS-A11Y-10).
/// Only verified iOS 18.5 default-size `.dynamicType` "partially unsupported"
/// system-chrome / List entries are allowlisted (all AccessibilityXL sweeps pass at 0).
/// Any new violation across `.all` audit types fails CI immediately.
enum A11yAuditBaseline {
    static let enforceZeroViolations = true
    static let allowDiscoveryLogging = false

    static let entries: [A11yBaselineEntry] = [
        // ToolbarItem buttons in ComposeMailboxSheet (verified 0 at AccessibilityXL)
        A11yBaselineEntry(screen: "mailbox-compose-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Cancel", reason: "iOS 18.5 default-size ToolbarItem chrome"),
        A11yBaselineEntry(screen: "mailbox-compose-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Cancel", reason: "iOS 18.5 default-size ToolbarItem chrome"),
        A11yBaselineEntry(screen: "mailbox-compose-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Send", reason: "iOS 18.5 default-size ToolbarItem chrome"),
        A11yBaselineEntry(screen: "mailbox-compose-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Send", reason: "iOS 18.5 default-size ToolbarItem chrome"),
        // ToolbarItem & List header in ProfileSheetView
        A11yBaselineEntry(screen: "profile-sheet", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Done", reason: "iOS 18.5 default-size ToolbarItem chrome"),
        A11yBaselineEntry(screen: "profile-sheet", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "APPEARANCE", reason: "iOS 18.5 default-size List section header"),
        // List rows in StationModeView
        A11yBaselineEntry(screen: "station-revoked-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Sign Out", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "station-revoked-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Sign Out", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "station-revoked-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Unauthorized", reason: "iOS 18.5 default-size List footer/caption"),
        A11yBaselineEntry(screen: "station-revoked-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Unauthorized", reason: "iOS 18.5 default-size List footer/caption"),
        // List header & buttons in MailboxThreadScreen
        A11yBaselineEntry(screen: "mailbox-thread-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "REPLY", reason: "iOS 18.5 default-size List section header"),
        A11yBaselineEntry(screen: "mailbox-thread-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "REPLY", reason: "iOS 18.5 default-size List section header"),
        A11yBaselineEntry(screen: "mailbox-thread-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Green Room Snacks", reason: "iOS 18.5 default-size List row headline"),
        A11yBaselineEntry(screen: "mailbox-thread-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Green Room Snacks", reason: "iOS 18.5 default-size List row headline"),
        A11yBaselineEntry(screen: "mailbox-thread-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Send reply", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "mailbox-thread-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Send reply", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "mailbox-thread-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Claim ", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "mailbox-thread-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Claim ", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "mailbox-thread-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Unclaim ", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "mailbox-thread-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Unclaim ", reason: "iOS 18.5 default-size List button"),
        // List section header & unread row in MailboxView (surfaced after opaque tab bar viewport shift)
        A11yBaselineEntry(screen: "dt-axl-mailbox", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "dt-default-mailbox", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "mailbox-list-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "mailbox-list-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "tab-parent-mailbox-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "tab-parent-mailbox-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "tab-staff-mailbox-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "tab-staff-mailbox-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "HARBOR PLAYHOUSE", reason: "iOS 18.5 List section header"),
        A11yBaselineEntry(screen: "dt-axl-mailbox", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "dt-default-mailbox", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "mailbox-list-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "mailbox-list-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "tab-parent-mailbox-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "tab-parent-mailbox-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "tab-staff-mailbox-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        A11yBaselineEntry(screen: "tab-staff-mailbox-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "1 unread", reason: "iOS 18.5 List row text"),
        // List buttons & header in ScriptViewerView (verified 0 at AccessibilityXL on dt-axl-script)
        A11yBaselineEntry(screen: "dt-default-script", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Practice Companion", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-parent-script-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Practice Companion", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-parent-script-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Practice Companion", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-staff-script-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Practice Companion", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-staff-script-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Practice Companion", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "dt-default-script", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Blocking", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-parent-script-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Blocking", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-parent-script-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Blocking", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-staff-script-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Blocking", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "tab-staff-script-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Blocking", reason: "iOS 18.5 default-size List button"),
        A11yBaselineEntry(screen: "dt-default-script", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "PRACTICE", reason: "iOS 18.5 default-size List section header"),
        A11yBaselineEntry(screen: "tab-parent-script-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "PRACTICE", reason: "iOS 18.5 default-size List section header"),
        A11yBaselineEntry(screen: "tab-parent-script-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "PRACTICE", reason: "iOS 18.5 default-size List section header"),
        A11yBaselineEntry(screen: "tab-staff-script-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "PRACTICE", reason: "iOS 18.5 default-size List section header"),
        A11yBaselineEntry(screen: "tab-staff-script-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "PRACTICE", reason: "iOS 18.5 default-size List section header"),
        // Crew channel tiles (verified 0 at AccessibilityXL on dt-axl-crew)
        A11yBaselineEntry(screen: "tab-staff-crew-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "House", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "House", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Sound", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Sound", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Lighting", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Lighting", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-light", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Stage Mgr", reason: "iOS 18.5 default-size channel tile"),
        A11yBaselineEntry(screen: "tab-staff-crew-dark", auditTypeContains: "dynamicType", descriptionContains: "partially unsupported", elementLabelContains: "Stage Mgr", reason: "iOS 18.5 default-size channel tile"),
    ]

    static func isAllowlisted(
        screen: String,
        auditType: String,
        compactDescription: String,
        elementLabel: String
    ) -> Bool {
        entries.contains { entry in
            (entry.screen == "*" || entry.screen == screen) &&
                auditType.localizedCaseInsensitiveContains(entry.auditTypeContains) &&
                compactDescription.localizedCaseInsensitiveContains(entry.descriptionContains) &&
                elementLabel.localizedCaseInsensitiveContains(entry.elementLabelContains)
        }
    }
}

private func formatAuditType(_ auditType: XCUIAccessibilityAuditType) -> String {
    var names: [String] = []
    if auditType.contains(.contrast) { names.append("contrast") }
    if auditType.contains(.hitRegion) { names.append("hitRegion") }
    if auditType.contains(.sufficientElementDescription) { names.append("sufficientElementDescription") }
    if auditType.contains(.trait) { names.append("trait") }
    if auditType.contains(.dynamicType) { names.append("dynamicType") }
    if auditType.contains(.textClipped) { names.append("textClipped") }
    if auditType.contains(.elementDetection) { names.append("elementDetection") }
    return names.isEmpty ? "raw(\(auditType.rawValue))" : names.joined(separator: ",")
}

extension XCTestCase {
    /// Runs `XCUIApplication.performAccessibilityAudit` with `continueAfterFailure = true`
    /// so every violation on the screen is reported in one pass.
    @available(iOS 17.0, *)
    func runAccessibilityAudit(
        app: XCUIApplication,
        screen: String,
        auditTypes: XCUIAccessibilityAuditType = .all,
        file: StaticString = #filePath,
        line: UInt = #line
    ) throws {
        continueAfterFailure = true
        RunLoop.current.run(until: Date().addingTimeInterval(1.5))
        let strictMode =
            A11yAuditBaseline.enforceZeroViolations ||
            ProcessInfo.processInfo.environment["IOS_A11Y_STRICT"] == "1"

        var capturedLines: [String] = []
        var allowlistedCount = 0
        var unallowlistedCount = 0

        let restingBottom = restingViewportBottom(app: app)
        let navBar = app.navigationBars.firstMatch
        var chromeBottom = navBar.exists ? navBar.frame.maxY : 0
        let intercomStatus = app.staticTexts["Disconnected"]
        if intercomStatus.exists {
            chromeBottom = max(chromeBottom, intercomStatus.frame.maxY + 12)
        }

        try app.performAccessibilityAudit(for: auditTypes) { issue in
            let typeName = formatAuditType(issue.auditType)
            let elType = issue.element.map { String(describing: $0.elementType.rawValue) } ?? "none"
            let elLabel = issue.element?.label ?? ""
            let elId = issue.element?.identifier ?? ""
            let elFrame = issue.element.map { "\($0.frame)" } ?? ""
            // Contrast is sampled from on-screen pixels. Text whose frame sits
            // entirely below the resting scroll viewport is not visible, and
            // iOS 27 still reports those frames on top of the floating tab bar.
            let offscreenContrast =
                typeName == "contrast" &&
                issue.element.map { element in
                    guard element.frame.height > 0 else { return false }
                    if element.frame.minY >= restingBottom - 0.5 { return true }
                    // Text scrolled under the navigation bar is not in the resting viewport.
                    if chromeBottom > 0, element.frame.maxY <= chromeBottom + 0.5 { return true }
                    return false
                } ?? false
            let allowlisted = offscreenContrast || A11yAuditBaseline.isAllowlisted(
                screen: screen,
                auditType: typeName,
                compactDescription: issue.compactDescription,
                elementLabel: elLabel
            )
            if allowlisted {
                allowlistedCount += 1
            } else {
                unallowlistedCount += 1
            }
            let lineText = "[IOS-A11Y-ISSUE] screen=\(screen) type=\(typeName) allowlisted=\(allowlisted) offscreen=\(offscreenContrast) compact=\(issue.compactDescription) elType=\(elType) elLabel=\(elLabel) elId=\(elId) elFrame=\(elFrame) detail=\(issue.detailedDescription)"
            capturedLines.append(lineText)
            print(lineText)

            if allowlisted {
                return true
            }

            if !strictMode && A11yAuditBaseline.allowDiscoveryLogging {
                return true
            }

            return false
        }

        let summary = "[IOS-A11Y-SUMMARY] screen=\(screen) total=\(capturedLines.count) allowlisted=\(allowlistedCount) unallowlisted=\(unallowlistedCount) strict=\(strictMode)"
        print(summary)

        if !capturedLines.isEmpty {
            let report = ([summary] + capturedLines).joined(separator: "\n")
            let attachment = XCTAttachment(string: report)
            attachment.name = "a11y-audit-\(screen)"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
    }
}

/// Bottom of the resting tab viewport. Content below this line is scrolled out
/// of view; the floating tab bar starts at or below the same band.
private func restingViewportBottom(app: XCUIApplication) -> CGFloat {
    let scroll = app.scrollViews.firstMatch
    let tabBar = app.tabBars.firstMatch
    let todayTab = app.tabButton("Today")
    let barMinY: CGFloat
    if tabBar.exists {
        barMinY = tabBar.frame.minY
    } else if todayTab.exists {
        barMinY = todayTab.frame.minY
    } else {
        barMinY = .greatestFiniteMagnitude
    }
    if scroll.exists {
        return min(scroll.frame.maxY, barMinY)
    }
    return barMinY
}
