import Foundation
import XCTest

struct A11yBaselineEntry {
    let screen: String
    let auditTypeContains: String
    let descriptionContains: String
}

/// Temporary allowlist & discovery mode for iOS accessibility audit burn-down.
/// Flip `enforceZeroViolations = true` and clear `entries` in IOS-A11Y-10.
enum A11yAuditBaseline {
    static let enforceZeroViolations = false
    static let allowDiscoveryLogging = true

    static let entries: [A11yBaselineEntry] = []

    static func isAllowlisted(
        screen: String,
        auditType: String,
        compactDescription: String
    ) -> Bool {
        guard !enforceZeroViolations else { return false }
        return entries.contains { entry in
            (entry.screen == "*" || entry.screen == screen) &&
                auditType.localizedCaseInsensitiveContains(entry.auditTypeContains) &&
                compactDescription.localizedCaseInsensitiveContains(entry.descriptionContains)
        }
    }
}

private func formatAuditType(_ auditType: XCUIAccessibilityAuditType) -> String {
    var names: [String] = []
    if auditType.contains(.contrast) { names.append("contrast") }
    if auditType.contains(.hitRegion) { names.append("hitRegion") }
    if auditType.contains(.sufficientElementDescription) { names.append("sufficientElementDescription") }
    if auditType.contains(.trait) { names.append("trait") }
    if auditType.contains(.dynamicType) { names.append("dynamicType") }
    if auditType.contains(.textClipped) { names.append("textClipped") }
    if auditType.contains(.elementDetection) { names.append("elementDetection") }
    return names.isEmpty ? "raw(\(auditType.rawValue))" : names.joined(separator: ",")
}

extension XCTestCase {
    /// Runs `XCUIApplication.performAccessibilityAudit` with `continueAfterFailure = true`
    /// so every violation on the screen is reported in one pass.
    @available(iOS 17.0, *)
    func runAccessibilityAudit(
        app: XCUIApplication,
        screen: String,
        auditTypes: XCUIAccessibilityAuditType = .all,
        file: StaticString = #filePath,
        line: UInt = #line
    ) throws {
        continueAfterFailure = true
        let strictMode =
            A11yAuditBaseline.enforceZeroViolations ||
            ProcessInfo.processInfo.environment["IOS_A11Y_STRICT"] == "1"

        var capturedLines: [String] = []

        try app.performAccessibilityAudit(for: auditTypes) { issue in
            let typeName = formatAuditType(issue.auditType)
            let elType = issue.element.map { String(describing: $0.elementType.rawValue) } ?? "none"
            let elLabel = issue.element?.label ?? ""
            let elId = issue.element?.identifier ?? ""
            let lineText = "[IOS-A11Y-ISSUE] screen=\(screen) type=\(typeName) compact=\(issue.compactDescription) elType=\(elType) elLabel=\(elLabel) elId=\(elId) detail=\(issue.detailedDescription)"
            capturedLines.append(lineText)
            print(lineText)

            if A11yAuditBaseline.isAllowlisted(
                screen: screen,
                auditType: typeName,
                compactDescription: issue.compactDescription
            ) {
                return true
            }

            if !strictMode && A11yAuditBaseline.allowDiscoveryLogging {
                return true
            }

            return false
        }

        let summary = "[IOS-A11Y-SUMMARY] screen=\(screen) total=\(capturedLines.count) strict=\(strictMode)"
        print(summary)

        if !capturedLines.isEmpty {
            let report = ([summary] + capturedLines).joined(separator: "\n")
            let attachment = XCTAttachment(string: report)
            attachment.name = "a11y-audit-\(screen)"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
    }
}
