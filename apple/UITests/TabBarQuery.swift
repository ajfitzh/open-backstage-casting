import XCTest

/// Locates the signed-in tab shell on iOS 18 tab bars and iOS 26/27 Liquid Glass
/// tab chrome, where tab items are not always descendants of `XCUIElementTypeTabBar`.
extension XCUIApplication {
    func tabButton(_ title: String) -> XCUIElement {
        let identifier = Self.tabIdentifier(for: title)

        let identified = buttons[identifier]
        if identified.exists {
            return identified.firstMatch
        }

        let tabBarButton = tabBars.buttons[title]
        if tabBarButton.exists {
            return tabBarButton.firstMatch
        }

        let labeled = buttons[title]
        if labeled.exists {
            return labeled.firstMatch
        }

        let predicate = NSPredicate(
            format: "identifier == %@ OR label == %@ OR label BEGINSWITH %@",
            identifier,
            title,
            "\(title),"
        )
        let anyMatch = descendants(matching: .any).matching(predicate).firstMatch
        if anyMatch.exists {
            return anyMatch
        }

        // Prefer the tab-bar query so a miss still reports against the classic hierarchy
        // when that is what the OS exposes; otherwise fall back to the labeled button.
        if tabBars.count > 0 {
            return tabBarButton
        }
        return labeled.firstMatch
    }

    @discardableResult
    func waitForTabbedShell(timeout: TimeInterval = 15) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if tabButton("Today").exists || tabButton("Schedule").exists || tabButton("Crew").exists {
                return true
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        dumpTabShellDiagnostics(reason: "tabbed shell not found")
        return false
    }

    func tapTab(_ title: String, timeout: TimeInterval = 10) {
        let button = tabButton(title)
        if !button.waitForExistence(timeout: timeout) {
            dumpTabShellDiagnostics(reason: "missing tab \(title)")
        }
        XCTAssertTrue(button.exists, "Expected tab '\(title)' in the signed-in shell")
        button.tap()
    }

    @discardableResult
    func waitForScreenTitle(_ title: String, timeout: TimeInterval = 10) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if navigationBars[title].exists {
                return true
            }
            if staticTexts[title].exists {
                return true
            }
            let titled = descendants(matching: .any).matching(
                NSPredicate(format: "label == %@ OR identifier == %@", title, title)
            ).firstMatch
            if titled.exists {
                return true
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        dumpTabShellDiagnostics(reason: "missing screen title \(title)")
        return false
    }

    func tapNavigationBack(in barTitle: String) {
        _ = waitForScreenTitle(barTitle, timeout: 3)
        let identifiedBack = buttons["BackButton"]
        if identifiedBack.exists {
            identifiedBack.tap()
            return
        }
        let bar = navigationBars[barTitle].exists ? navigationBars[barTitle] : navigationBars.firstMatch
        if bar.exists {
            let button = bar.buttons.element(boundBy: 0)
            if button.exists {
                button.tap()
                return
            }
            for label in ["Back", "Profile", "Mailbox"] {
                let named = bar.descendants(matching: .any).matching(
                    NSPredicate(format: "label == %@", label)
                ).firstMatch
                if named.exists {
                    named.tap()
                    return
                }
            }
            let anyControl = bar.descendants(matching: .any).element(boundBy: 0)
            if anyControl.exists {
                anyControl.tap()
                return
            }
        }
        for label in ["Back", "Profile"] {
            if buttons[label].exists {
                buttons[label].tap()
                return
            }
        }
        dumpTabShellDiagnostics(reason: "missing back control on \(barTitle)")
        XCTFail("Expected a back control on '\(barTitle)'")
    }

    /// Nudges Today so a visible Pending label sits fully below the navigation bar.
    func revealPendingConflictBelowNavigationBar() {
        let pending = staticTexts["Pending"].firstMatch
        let nav = navigationBars["Today"]
        guard pending.exists, nav.exists else { return }
        print("[IOS-UITEST-CLEARANCE] pending=\(pending.frame) nav=\(nav.frame)")
        guard pending.frame.minY < nav.frame.maxY + 12 else { return }
        let start = coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.42))
        let end = coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.58))
        start.press(forDuration: 0.05, thenDragTo: end)
    }

    /// Scrolls until `element` is on screen and above the floating tab bar.
    func scrollUntilAboveTabBar(_ element: XCUIElement, maxSwipes: Int = 8) {
        for _ in 0..<maxSwipes {
            let barMinY: CGFloat
            if tabBars.firstMatch.exists {
                barMinY = tabBars.firstMatch.frame.minY
            } else if tabButton("Today").exists {
                barMinY = tabButton("Today").frame.minY
            } else {
                barMinY = 791
            }
            if element.exists, element.frame.height > 0, element.frame.minY > 80, element.frame.maxY <= barMinY {
                return
            }
            swipeUp()
        }
    }

    /// Fails when a hittable Today label is drawn under the floating tab bar at rest.
    func assertVisibleTodayContentClearsTabBar(
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let tabBar = tabBars.firstMatch
        let todayTab = tabButton("Today")
        let barMinY: CGFloat
        if tabBar.exists {
            barMinY = tabBar.frame.minY
        } else if todayTab.exists {
            barMinY = todayTab.frame.minY
        } else {
            XCTFail("Expected the tab bar before checking Today clearance", file: file, line: line)
            return
        }

        let scroll = scrollViews.firstMatch
        if scroll.exists {
            print("[IOS-UITEST-CLEARANCE] scroll=\(scroll.frame) barMinY=\(barMinY)")
            XCTAssertLessThanOrEqual(
                scroll.frame.maxY,
                barMinY + 1,
                "Today scroll view extends under the tab bar (scroll maxY \(scroll.frame.maxY), bar minY \(barMinY))",
                file: file,
                line: line
            )
            XCTAssertGreaterThan(
                scroll.frame.maxY,
                barMinY - 24,
                "Today scroll view stops too far above the tab bar (scroll maxY \(scroll.frame.maxY), bar minY \(barMinY))",
                file: file,
                line: line
            )
        }
        let visibleBottom = scroll.exists ? min(scroll.frame.maxY, barMinY) : barMinY
        for text in staticTexts.allElementsBoundByIndex {
            guard text.exists else { continue }
            let frame = text.frame
            // Only resting text inside the visible scroll area has to clear the bar.
            guard frame.height > 0, frame.minY < visibleBottom, frame.maxY > 0 else { continue }
            let label = text.label
            print("[IOS-UITEST-CLEARANCE] label=\(label) frame=\(frame) barMinY=\(barMinY)")
            let visibleMaxY = min(frame.maxY, visibleBottom)
            XCTAssertLessThanOrEqual(
                visibleMaxY,
                barMinY + 1,
                "\(label) sits under the tab bar at rest (visible maxY \(visibleMaxY), bar minY \(barMinY))",
                file: file,
                line: line
            )
        }
    }

    func dumpTabShellDiagnostics(reason: String) {
        let tabTitles = ["Today", "Schedule", "Mailbox", "Script", "Crew"]
        var lines: [String] = [
            "[IOS-UITEST-HIERARCHY] reason=\(reason)",
            "tabBars=\(tabBars.count) buttons=\(buttons.count) navBars=\(navigationBars.count)",
            "signIn=\(staticTexts["Staged"].exists) opening=\(staticTexts["Opening Staged"].exists) nextCall=\(staticTexts["Next Call"].exists) todayNav=\(navigationBars["Today"].exists) todayText=\(staticTexts["Today"].exists) scheduleNav=\(navigationBars["Schedule"].exists) mailboxNav=\(navigationBars["Mailbox"].exists)",
        ]
        for title in tabTitles {
            lines.append(
                "tab.\(title) tabBarButton=\(tabBars.buttons[title].exists) button=\(buttons[title].exists) id=\(buttons[Self.tabIdentifier(for: title)].exists)"
            )
        }
        let snapshot = debugDescription
        let clipped = snapshot.count > 12_000 ? String(snapshot.prefix(12_000)) + "\n…truncated…" : snapshot
        lines.append(clipped)
        for line in lines {
            for chunk in line.split(separator: "\n", omittingEmptySubsequences: false) {
                print("[IOS-UITEST-HIERARCHY] \(chunk)")
            }
        }
    }

    private static func tabIdentifier(for title: String) -> String {
        "tab.\(title.lowercased())"
    }
}
