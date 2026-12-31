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
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        XCTAssertTrue(app.waitForScreenTitle("Today", timeout: 10))

        let historyHeader = app.staticTexts["Show History"]
        app.scrollUntilAboveTabBar(historyHeader)
        XCTAssertTrue(historyHeader.waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Starlight Revue"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["The Painted Door"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 2))
        app.revealPendingConflictBelowNavigationBar()
        RunLoop.current.run(until: Date().addingTimeInterval(1.2))

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "show-history-\(mode)-\(theme)", auditTypes: .all)
        }

        app.staticTexts["Starlight Revue"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Pictures"].waitForExistence(timeout: 8))
        let castToggle = app.buttons["show-history-cast-toggle"]
        var detailSwipes = 0
        while !castToggle.exists && detailSwipes < 6 {
            app.swipeUp()
            detailSwipes += 1
        }
        XCTAssertTrue(castToggle.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["Remy Adler, view role history"].waitForExistence(timeout: 8))
        XCTAssertFalse(ensembleCastMember(in: app).exists)

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "show-history-detail-\(mode)-\(theme)", auditTypes: .all)
        }
    }

    func testCastSectionStartsCollapsedAndExpandsOnTap() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))

        let historyHeader = app.staticTexts["Show History"]
        app.scrollUntilAboveTabBar(historyHeader)
        XCTAssertTrue(app.staticTexts["Starlight Revue"].waitForExistence(timeout: 8))
        app.staticTexts["Starlight Revue"].firstMatch.tap()

        XCTAssertTrue(app.staticTexts["Pictures"].waitForExistence(timeout: 8))
        let castToggle = app.buttons["show-history-cast-toggle"]
        var detailSwipes = 0
        while !castToggle.exists && detailSwipes < 6 {
            app.swipeUp()
            detailSwipes += 1
        }
        XCTAssertTrue(castToggle.waitForExistence(timeout: 8))
        XCTAssertEqual(castToggle.label, "Cast, 40 people, collapsed")
        XCTAssertTrue(app.buttons["Remy Adler, view role history"].waitForExistence(timeout: 5))
        XCTAssertFalse(ensembleCastMember(in: app).exists)

        castToggle.tap()
        var expandSwipes = 0
        while !ensembleCastMember(in: app).exists && expandSwipes < 8 {
            app.swipeUp()
            expandSwipes += 1
        }
        XCTAssertTrue(ensembleCastMember(in: app).waitForExistence(timeout: 5))
        XCTAssertEqual(castToggle.label, "Cast, 40 people, expanded")
    }

    func testActorAndRoleHistoryNavigation() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=light"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))

        let historyHeader = app.staticTexts["Show History"]
        app.scrollUntilAboveTabBar(historyHeader)
        XCTAssertTrue(app.staticTexts["Starlight Revue"].waitForExistence(timeout: 8))
        app.staticTexts["Starlight Revue"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Pictures"].waitForExistence(timeout: 8))

        let actorButton = app.buttons["Remy Adler, view role history"]
        XCTAssertTrue(actorButton.waitForExistence(timeout: 8))
        actorButton.tap()
        XCTAssertTrue(app.navigationBars["Remy Adler"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Harbor Lights"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["The Paper Lantern"].waitForExistence(timeout: 8))

        app.navigationBars.buttons.element(boundBy: 0).tap()
        let roleButton = app.buttons["Host, see everyone who played this role"]
        XCTAssertTrue(roleButton.waitForExistence(timeout: 8))
        roleButton.tap()
        XCTAssertTrue(app.navigationBars["Host"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Eden Walsh"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["Chorus, see everyone who played this role"].exists)
    }

    private func ensembleCastMember(in app: XCUIApplication) -> XCUIElement {
        let text = app.staticTexts["Ensemble 12"]
        if text.exists { return text }
        return app.buttons["Ensemble 12, view role history"]
    }
}
