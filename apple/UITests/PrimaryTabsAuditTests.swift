import XCTest

/// Accessibility audits for every root tab of the 4-tab TabView in both
/// Light and Dark Mode for Parent/Actor and Crew/Staff roles (IOS-A11Y-03).
final class PrimaryTabsAuditTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testParentTabsLightModeAudit() throws {
        try auditParentTabs(theme: "light")
    }

    func testParentTabsDarkModeAudit() throws {
        try auditParentTabs(theme: "dark")
    }

    func testStaffTabsLightModeAudit() throws {
        try auditStaffTabs(theme: "light")
    }

    func testStaffTabsDarkModeAudit() throws {
        try auditStaffTabs(theme: "dark")
    }

    private func auditParentTabs(theme: String) throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=\(theme)"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))

        // Today tab
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Next Call"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Household"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-parent-today-\(theme)", auditTypes: .all)
        }

        // Schedule tab
        app.tabBars.buttons["Schedule"].tap()
        XCTAssertTrue(app.navigationBars["Schedule"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Call Board"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-parent-schedule-\(theme)", auditTypes: .all)
        }

        // Mailbox tab
        app.tabBars.buttons["Mailbox"].tap()
        XCTAssertTrue(app.navigationBars["Mailbox"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["1 unread"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-parent-mailbox-\(theme)", auditTypes: .all)
        }

        // Script tab
        app.tabBars.buttons["Script"].tap()
        XCTAssertTrue(app.navigationBars["Script Viewer"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Peter Pan Jr."].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-parent-script-\(theme)", auditTypes: .all)
        }
    }

    private func auditStaffTabs(theme: String) throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=staff", "--uitest-theme=\(theme)"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Crew"].waitForExistence(timeout: 15))

        // Today tab
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Next Call"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Household"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-staff-today-\(theme)", auditTypes: .all)
        }

        // Script tab
        let scriptTab = app.tabBars.buttons["Script"]
        XCTAssertTrue(scriptTab.waitForExistence(timeout: 10))
        scriptTab.tap()
        XCTAssertTrue(app.navigationBars["Script Viewer"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Peter Pan Jr."].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-staff-script-\(theme)", auditTypes: .all)
        }

        // Mailbox tab
        let mailboxTab = app.tabBars.buttons["Mailbox"]
        XCTAssertTrue(mailboxTab.waitForExistence(timeout: 10))
        mailboxTab.tap()
        XCTAssertTrue(app.navigationBars["Mailbox"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["1 unread"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-staff-mailbox-\(theme)", auditTypes: .all)
        }

        // Crew tab
        let crewTab = app.tabBars.buttons["Crew"]
        XCTAssertTrue(crewTab.waitForExistence(timeout: 10))
        crewTab.tap()
        XCTAssertTrue(app.navigationBars["Crew"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Hold-to-Talk"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Stage"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "tab-staff-crew-\(theme)", auditTypes: .all)
        }
    }
}
