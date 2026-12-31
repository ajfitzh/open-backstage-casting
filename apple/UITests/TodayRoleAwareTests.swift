import XCTest

/// Today tab cards follow the signed-in viewer role: parents and actors do not
/// get staff QR check-in or cast-wide attendance counts.
final class TodayRoleAwareTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testParentTodayHidesStaffCheckIn() throws {
        let app = launch(mode: "parent")
        XCTAssertTrue(app.descendants(matching: .any)["today-household"].waitForExistence(timeout: 10), missingTodayMessage(app))
        XCTAssertFalse(app.descendants(matching: .any)["today-check-in"].exists)
        XCTAssertFalse(app.buttons["QR Check-In"].exists)
        XCTAssertFalse(elementExists(app, label: "14/18 Checked In"))
        XCTAssertTrue(
            elementExists(app, label: "Called: Avery Rivera (Wendy), Sam Rivera (Lost Boy)"),
            missingTodayMessage(app)
        )
    }

    func testActorTodayHidesStaffCheckInAndShowsOwnCall() throws {
        let app = launch(mode: "actor")
        XCTAssertFalse(app.descendants(matching: .any)["today-check-in"].exists)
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
        XCTAssertTrue(app.descendants(matching: .any)["today-check-in"].waitForExistence(timeout: 10), missingTodayMessage(app))
        XCTAssertTrue(app.buttons["QR Check-In"].waitForExistence(timeout: 10), missingTodayMessage(app))
        XCTAssertTrue(elementExists(app, label: "14/18 Checked In"), missingTodayMessage(app))
    }

    private func launch(mode: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=\(mode)", "--uitest-theme=light"]
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(
            app.descendants(matching: .any)["today-next-call"].waitForExistence(timeout: 15)
                || app.descendants(matching: .any)["today-household"].waitForExistence(timeout: 2),
            missingTodayMessage(app)
        )
        return app
    }

    private func elementExists(_ app: XCUIApplication, label: String) -> Bool {
        app.descendants(matching: .any)[label].exists
    }

    private func missingTodayMessage(_ app: XCUIApplication) -> String {
        let labels = app.descendants(matching: .any)
            .allElementsBoundByIndex
            .map { element in
                let label = element.label.trimmingCharacters(in: .whitespacesAndNewlines)
                let identifier = element.identifier.trimmingCharacters(in: .whitespacesAndNewlines)
                if !identifier.isEmpty && !label.isEmpty { return "\(identifier)=\(label)" }
                if !identifier.isEmpty { return identifier }
                return label
            }
            .filter { !$0.isEmpty }
        return "Today content missing. Visible labels: \(labels.joined(separator: " | "))"
    }
}
