import XCTest

/// Today tab cards follow the signed-in viewer role: parents and actors do not
/// get staff QR check-in or cast-wide attendance counts.
final class TodayRoleAwareTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testParentTodayHidesStaffCheckIn() throws {
        let app = launch(mode: "parent")
        XCTAssertTrue(elementExists(app, label: "Household"), missingTodayMessage(app))
        XCTAssertFalse(elementExists(app, label: "Check-In"))
        XCTAssertFalse(app.buttons["QR Check-In"].exists)
        XCTAssertFalse(elementExists(app, label: "14/18 Checked In"))
        XCTAssertTrue(
            elementExists(app, label: "Called: Avery Rivera (Wendy), Sam Rivera (Lost Boy)"),
            missingTodayMessage(app)
        )
    }

    func testActorTodayHidesStaffCheckInAndShowsOwnCall() throws {
        let app = launch(mode: "actor")
        XCTAssertFalse(app.buttons["QR Check-In"].exists)
        XCTAssertFalse(elementExists(app, label: "14/18 Checked In"))
        XCTAssertTrue(
            elementExists(app, label: "Called: Avery Rivera (Wendy)"),
            missingTodayMessage(app)
        )
        XCTAssertFalse(elementExists(app, label: "Called: Avery Rivera (Wendy), Sam Rivera (Lost Boy)"))
    }

    func testStaffTodayKeepsCheckInAndAttendanceCounts() throws {
        let app = launch(mode: "staff")
        XCTAssertTrue(elementExists(app, label: "Check-In"), missingTodayMessage(app))
        XCTAssertTrue(app.buttons["QR Check-In"].waitForExistence(timeout: 10), missingTodayMessage(app))
        XCTAssertTrue(elementExists(app, label: "14/18 Checked In"), missingTodayMessage(app))
    }

    private func launch(mode: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=\(mode)", "--uitest-theme=light"]
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(waitForToday(app), missingTodayMessage(app))
        return app
    }

    private func waitForToday(_ app: XCUIApplication) -> Bool {
        let deadline = Date().addingTimeInterval(15)
        while Date() < deadline {
            if elementExists(app, label: "Next Call")
                || elementExists(app, label: "Next call: Peter Pan Jr.")
                || elementExists(app, label: "Household")
            {
                return true
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        return false
    }

    private func elementExists(_ app: XCUIApplication, label: String) -> Bool {
        app.descendants(matching: .any)[label].exists
    }

    private func missingTodayMessage(_ app: XCUIApplication) -> String {
        let labels = app.descendants(matching: .any)
            .allElementsBoundByIndex
            .prefix(40)
            .map { element in
                let label = element.label.trimmingCharacters(in: .whitespacesAndNewlines)
                return label.isEmpty ? element.identifier : label
            }
            .filter { !$0.isEmpty }
        return "Today content missing. Visible labels: \(labels.joined(separator: " | "))"
    }
}
