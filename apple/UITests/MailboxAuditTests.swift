import XCTest

/// Accessibility audits for the native SwiftUI mailbox flow (IOS-A11Y-04).
///
/// The iOS app currently implements `MailboxView` (pinned broadcast, thread rows,
/// and the icon-only `square.and.pencil` compose button), `MailboxThreadScreen`
/// (messages, `SignupSheetBlock` claim/unclaim actions, and reply composer), and
/// `ComposeMailboxSheet` (recipient picker, subject, and message body). There is
/// no separate emoji reaction bar in `apple/Apps/iOS/`.
final class MailboxAuditTests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testMailboxFlowLightModeAudit() throws {
        try auditMailboxFlow(theme: "light")
    }

    func testMailboxFlowDarkModeAudit() throws {
        try auditMailboxFlow(theme: "dark")
    }

    private func auditMailboxFlow(theme: String) throws {
        let app = XCUIApplication()
        app.launchArguments = ["--uitest-mode=parent", "--uitest-theme=\(theme)"]
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.waitForTabbedShell(timeout: 15))
        XCTAssertTrue(app.tabButton("Mailbox").waitForExistence(timeout: 5))

        app.tapTab("Mailbox")
        let mailboxNav = app.navigationBars["Mailbox"]
        XCTAssertTrue(mailboxNav.waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["1 unread"].waitForExistence(timeout: 10))

        // Record actual exposed labels/identifiers for the icon-only compose button and profile button.
        let navButtons = mailboxNav.buttons.allElementsBoundByIndex
        for button in navButtons {
            print("[IOS-A11Y-NAVBUTTON] screen=mailbox-list-\(theme) label=\(button.label) identifier=\(button.identifier)")
        }

        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "mailbox-list-\(theme)", auditTypes: .all)
        }

        // Open thread 501 (has messages + SignupSheetBlock). Match buttons so we tap the NavigationLink
        // row rather than the non-interactive pinned broadcast card at the top of the list.
        let firstThreadPredicate = NSPredicate(format: "label CONTAINS %@", "Tech Week Call Times & Snacks")
        let fallbackThreadPredicate = NSPredicate(format: "label CONTAINS %@", "Costume Fitting Reminder")
        var threadRow = app.buttons.matching(firstThreadPredicate).firstMatch
        if !threadRow.waitForExistence(timeout: 5) {
            threadRow = app.buttons.matching(fallbackThreadPredicate).firstMatch
        }
        XCTAssertTrue(threadRow.waitForExistence(timeout: 10))
        threadRow.tap()

        XCTAssertTrue(app.navigationBars["Thread"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Green Room Snacks"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "mailbox-thread-\(theme)", auditTypes: .all)
        }

        app.navigationBars["Thread"].buttons.element(boundBy: 0).tap()
        XCTAssertTrue(mailboxNav.waitForExistence(timeout: 10))

        // Open ComposeMailboxSheet via the icon-only compose toolbar button.
        let composeButton = mailboxNav.buttons.allElementsBoundByIndex.first { $0.label != "Profile" }
            ?? mailboxNav.buttons.element(boundBy: 0)
        XCTAssertTrue(composeButton.exists)
        composeButton.tap()

        let composeNav = app.navigationBars["New Message"]
        XCTAssertTrue(composeNav.waitForExistence(timeout: 10))
        XCTAssertTrue(composeNav.buttons["Cancel"].waitForExistence(timeout: 10))
        if #available(iOS 17.0, *) {
            try runAccessibilityAudit(app: app, screen: "mailbox-compose-\(theme)", auditTypes: .all)
        }

        composeNav.buttons["Cancel"].tap()
    }
}
