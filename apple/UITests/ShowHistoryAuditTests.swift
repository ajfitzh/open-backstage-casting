import XCTest

/// Show history carousel on Today, including a detail open, in light and dark mode.
final class ShowHistoryAuditTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testParentShowHistoryLightMode() throws {
        try auditShowHistory(mode: "parent", theme: "light")
    }

    func testStaffShowHistoryDarkMode() throws {
        try auditShowHistory(mode: "staff", theme: "dark")
    }

    private func auditShowHistory(mode: String, theme: String) throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=\(mode)", "--uitest-theme=\(theme)"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 10))

        let historyHeader = app.staticTexts["Show History"]
        var swipes = 0
        while !historyHeader.exists && swipes < 8 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(historyHeader.waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Starlight Revue"].waitForExistence(timeout: 8))

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "show-history-\(mode)-\(theme)", auditTypes: .all)
        }

        app.staticTexts["Starlight Revue"].tap()
        XCTAssertTrue(app.staticTexts["Cast"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Remy Adler"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Pictures"].waitForExistence(timeout: 8))

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "show-history-detail-\(mode)-\(theme)", auditTypes: .all)
        }
    }
}
