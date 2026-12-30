import XCTest

/// Dynamic Type and clipped-text audits at default size and
/// `UICTContentSizeCategoryAccessibilityXL` across sign-in and main tabs (IOS-A11Y-08).
final class DynamicTypeAuditTests: XCTestCase {
    @available(iOS 17.0, *)
    private var dynamicTypeAuditTypes: XCUIAccessibilityAuditType {
        [.dynamicType, .textClipped]
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testDefaultDynamicTypeSweep() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=signin", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-sign-in", auditTypes: dynamicTypeAuditTypes)
        }

        app.terminate()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        XCTAssertTrue(app.tabButton("Today").waitForExistence(timeout: 5))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-today", auditTypes: dynamicTypeAuditTypes)
        }

        app.tapTab("Schedule")
        XCTAssertTrue(app.waitForScreenTitle("Schedule", timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-schedule", auditTypes: dynamicTypeAuditTypes)
        }

        app.tapTab("Mailbox")
        XCTAssertTrue(app.waitForScreenTitle("Mailbox", timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-mailbox", auditTypes: dynamicTypeAuditTypes)
        }

        app.tapTab("Script")
        XCTAssertTrue(
            app.waitForScreenTitle("Script Viewer", timeout: 10) ||
                app.staticTexts["Peter Pan Jr."].waitForExistence(timeout: 10)
        )
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-script", auditTypes: dynamicTypeAuditTypes)
        }
    }

    func testAccessibilityXLDynamicTypeSweep() throws {
        let axlArgs = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]

        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=signin", "--uitest-theme=light"] + axlArgs
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-sign-in", auditTypes: dynamicTypeAuditTypes)
        }

        app.terminate()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=light"] + axlArgs
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        XCTAssertTrue(app.tabButton("Today").waitForExistence(timeout: 5))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-today", auditTypes: dynamicTypeAuditTypes)
        }

        app.tapTab("Schedule")
        XCTAssertTrue(app.waitForScreenTitle("Schedule", timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-schedule", auditTypes: dynamicTypeAuditTypes)
        }

        app.tapTab("Mailbox")
        XCTAssertTrue(app.waitForScreenTitle("Mailbox", timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-mailbox", auditTypes: dynamicTypeAuditTypes)
        }

        app.tapTab("Script")
        XCTAssertTrue(
            app.waitForScreenTitle("Script Viewer", timeout: 10) ||
                app.staticTexts["Peter Pan Jr."].waitForExistence(timeout: 10)
        )
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-script", auditTypes: dynamicTypeAuditTypes)
        }

        app.terminate()
        app.launchArguments = ["--uitest-mode=staff", "--uitest-theme=light"] + axlArgs
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        app.tapTab("Crew")
        XCTAssertTrue(app.waitForScreenTitle("Crew", timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-crew", auditTypes: dynamicTypeAuditTypes)
        }
    }
}
