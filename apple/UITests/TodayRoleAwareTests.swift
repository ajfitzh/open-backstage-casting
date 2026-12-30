import XCTest

/// Today tab cards follow the signed-in viewer role: parents and actors do not
/// get staff QR check-in or cast-wide attendance counts.
final class TodayRoleAwareTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testParentTodayHidesStaffCheckIn() throws {
        let app = launch(mode: "parent")
        XCTAssertTrue(app.staticTexts["Next Call"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Household"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Check-In"].exists)
        XCTAssertFalse(app.buttons["QR Check-In"].exists)
        XCTAssertFalse(app.staticTexts["14/18 Checked In"].exists)
        XCTAssertTrue(app.staticTexts["Called: Avery Rivera (Wendy), Sam Rivera (Lost Boy)"].waitForExistence(timeout: 5))
    }

    func testActorTodayHidesStaffCheckInAndShowsOwnCall() throws {
        let app = launch(mode: "actor")
        XCTAssertTrue(app.staticTexts["Next Call"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["QR Check-In"].exists)
        XCTAssertFalse(app.staticTexts["14/18 Checked In"].exists)
        XCTAssertTrue(app.staticTexts["Called: Avery Rivera (Wendy)"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Called: Avery Rivera (Wendy), Sam Rivera (Lost Boy)"].exists)
    }

    func testStaffTodayKeepsCheckInAndAttendanceCounts() throws {
        let app = launch(mode: "staff")
        XCTAssertTrue(app.staticTexts["Next Call"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Check-In"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["QR Check-In"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["14/18 Checked In"].waitForExistence(timeout: 5))
    }

    private func launch(mode: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=\(mode)", "--uitest-theme=light"]
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 10))
        return app
    }
}
