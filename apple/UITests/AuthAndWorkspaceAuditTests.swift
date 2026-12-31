import XCTest

/// Accessibility audits for sign-in, workspace switching, profile sheet,
/// and restricted/revoked station sign-out screens (IOS-A11Y-02).
final class AuthAndWorkspaceAuditTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testSignInLightAndDarkAudit() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=signin", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))
        let slugField = app.textFields["Workspace slug (optional)"].exists
            ? app.textFields["Workspace slug (optional)"]
            : app.textViews["Workspace slug (optional)"]
        XCTAssertTrue(slugField.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Unlock with Face ID"].exists)

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "sign-in-light", auditTypes: .all)
        }

        app.terminate()
        app.launchArguments = ["--uitest-mode=signin", "--uitest-theme=dark"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "sign-in-dark", auditTypes: .all)
        }
    }

    func testSignInWorkspacePickerAudit() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=signin-workspaces", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["Choose a workspace"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.buttons["Harbor Playhouse"].exists)
        XCTAssertTrue(app.buttons["Riverbend Stage"].exists)
        XCTAssertFalse(app.staticTexts["cytfred"].exists)
        XCTAssertFalse(app.buttons["cytfred"].exists)

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "sign-in-workspaces", auditTypes: .all)
        }

        app.buttons["Riverbend Stage"].tap()
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        XCTAssertTrue(app.tabButton("Today").waitForExistence(timeout: 5))
    }

    func testProfileWorkspaceSwitcherAndSignOutAudit() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        XCTAssertTrue(app.tabButton("Today").waitForExistence(timeout: 5))

        app.buttons["Profile"].tap()
        XCTAssertTrue(app.waitForScreenTitle("Profile", timeout: 10))
        let harborPredicate = NSPredicate(format: "label CONTAINS[c] %@ OR value CONTAINS[c] %@", "harbor-playhouse", "harbor-playhouse")
        let cytfredPredicate = NSPredicate(format: "label CONTAINS[c] %@ OR value CONTAINS[c] %@", "cytfred", "cytfred")
        XCTAssertTrue(app.descendants(matching: .any).matching(harborPredicate).firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(app.descendants(matching: .any).matching(cytfredPredicate).firstMatch.exists)

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "profile-sheet", auditTypes: .all)
        }

        let switchButton = app.buttons["Switch workspace"]
        let switchLink = switchButton.exists ? switchButton : app.staticTexts["Switch workspace"]
        XCTAssertTrue(switchLink.exists)
        switchLink.tap()

        XCTAssertTrue(app.waitForScreenTitle("Workspaces", timeout: 10))
        XCTAssertTrue(app.staticTexts["Harbor Playhouse"].exists)
        XCTAssertTrue(app.staticTexts["Riverbend Stage"].exists)
        XCTAssertFalse(app.staticTexts["cytfred"].exists)

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "workspace-switcher", auditTypes: .all)
        }

        app.tapNavigationBack(in: "Workspaces")
        XCTAssertTrue(app.buttons["Sign Out"].waitForExistence(timeout: 10))
        app.buttons["Sign Out"].tap()
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))
    }

    func testSwitchingWorkspaceUpdatesSessionAndRoleTabs() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.tabBars.buttons["Schedule"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.tabBars.buttons["Crew"].exists)

        app.buttons["Profile"].tap()
        XCTAssertTrue(app.navigationBars["Profile"].waitForExistence(timeout: 10))
        let switchLink = app.buttons["Switch workspace"].exists
            ? app.buttons["Switch workspace"]
            : app.staticTexts["Switch workspace"]
        XCTAssertTrue(switchLink.waitForExistence(timeout: 5))
        switchLink.tap()

        XCTAssertTrue(app.navigationBars["Workspaces"].waitForExistence(timeout: 10))
        let riverbend = app.buttons["Riverbend Stage, Admin, not selected"]
        XCTAssertTrue(riverbend.waitForExistence(timeout: 5))
        riverbend.tap()

        XCTAssertTrue(app.tabBars.buttons["Crew"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.tabBars.buttons["Today"].exists)

        app.buttons["Profile"].tap()
        XCTAssertTrue(app.navigationBars["Profile"].waitForExistence(timeout: 10))
        let riverbendPredicate = NSPredicate(
            format: "label CONTAINS[c] %@ OR value CONTAINS[c] %@",
            "riverbend-stage",
            "riverbend-stage"
        )
        XCTAssertTrue(
            app.descendants(matching: .any).matching(riverbendPredicate).firstMatch.waitForExistence(timeout: 5)
        )
        XCTAssertTrue(app.staticTexts["Admin"].waitForExistence(timeout: 5))
    }

    func testRestrictedStationRevokedSignOutAudit() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=station-revoked", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.navigationBars["Station Mode"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["This station device has been revoked by staff."].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Sign Out"].exists)

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "station-revoked-light", auditTypes: .all)
        }

        app.buttons["Sign Out"].tap()
        XCTAssertTrue(app.staticTexts["Staged"].waitForExistence(timeout: 15))

        app.terminate()
        app.launchArguments = ["--uitest-mode=station-revoked", "--uitest-theme=dark"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.staticTexts["This station device has been revoked by staff."].waitForExistence(timeout: 10))

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "station-revoked-dark", auditTypes: .all)
        }
    }
}
