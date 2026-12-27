import XCTest

/// Smoke UI tests for core iOS launch and navigation (TASK-149).
final class OpenBackstageSmokeTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testAppLaunchesSuccessfully() throws {
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
    }

    func testSignInScreenAccessibilityAudit() throws {
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "sign-in", auditTypes: .all)
        }
    }
}
