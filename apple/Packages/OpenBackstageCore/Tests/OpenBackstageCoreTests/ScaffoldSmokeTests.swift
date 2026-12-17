import XCTest
@testable import OpenBackstageCore

final class ScaffoldSmokeTests: XCTestCase {
    func testPackageTargetIsLinked() {
        XCTAssertEqual(OpenBackstageCoreScaffold.moduleName, "OpenBackstageCore")
    }
}
