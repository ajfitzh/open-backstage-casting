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
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-today", auditTypes: dynamicTypeAuditTypes)
        }

        app.tabBars.buttons["Schedule"].tap()
        XCTAssertTrue(app.navigationBars["Schedule"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-schedule", auditTypes: dynamicTypeAuditTypes)
        }

        app.tabBars.buttons["Mailbox"].tap()
        XCTAssertTrue(app.navigationBars["Mailbox"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-default-mailbox", auditTypes: dynamicTypeAuditTypes)
        }

        app.tabBars.buttons["Script"].tap()
        XCTAssertTrue(app.navigationBars["Script Viewer"].waitForExistence(timeout: 10))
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
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-today", auditTypes: dynamicTypeAuditTypes)
        }

        app.tabBars.buttons["Schedule"].tap()
        XCTAssertTrue(app.navigationBars["Schedule"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-schedule", auditTypes: dynamicTypeAuditTypes)
        }

        app.tabBars.buttons["Mailbox"].tap()
        XCTAssertTrue(app.navigationBars["Mailbox"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-mailbox", auditTypes: dynamicTypeAuditTypes)
        }

        app.tabBars.buttons["Script"].tap()
        XCTAssertTrue(app.navigationBars["Script Viewer"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-script", auditTypes: dynamicTypeAuditTypes)
        }

        app.terminate()
        app.launchArguments = ["--uitest-mode=staff", "--uitest-theme=light"] + axlArgs
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        let crewTab = app.tabBars.buttons["Crew"]
        XCTAssertTrue(crewTab.waitForExistence(timeout: 15))
        crewTab.tap()
        XCTAssertTrue(app.navigationBars["Crew"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "dt-axl-crew", auditTypes: dynamicTypeAuditTypes)
        }
    }
}
