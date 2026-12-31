import XCTest
@testable import OpenBackstageCore

final class ViewerAccessTests: XCTestCase {
    func testStaffScopeAndRolesSeeCheckIn() {
        XCTAssertTrue(ViewerAccess.showsStaffCheckIn(role: "Parent/Guardian", scope: "staff"))
        XCTAssertTrue(ViewerAccess.showsStaffCheckIn(role: "Stage Manager", scope: "parent"))
        XCTAssertTrue(ViewerAccess.showsStaffCheckIn(role: "Check In Team", scope: "staff"))
        XCTAssertFalse(ViewerAccess.showsStaffCheckIn(role: "Parent/Guardian", scope: "parent"))
        XCTAssertFalse(ViewerAccess.showsStaffCheckIn(role: "Student", scope: "actor"))
        XCTAssertFalse(ViewerAccess.showsStaffCheckIn(role: "Parent", scope: "family"))
    }

    func testParentCalledStudentsStayInsideHousehold() {
        let members = [
            FamilyMember(id: 1, name: "Pat Parent", roles: ["Parent/Guardian"]),
            FamilyMember(id: 2, name: "Sam Tester", roles: ["Student"]),
        ]
        let called = [
            CalledStudent(studentId: 2, studentName: "Sam Tester", roleName: "Tony Lumpkin"),
            CalledStudent(studentId: 99, studentName: "Other Family", roleName: "Lead"),
        ]

        let visible = ViewerAccess.visibleCalledStudents(
            called,
            members: members,
            viewerName: "Pat Parent",
            role: "Parent/Guardian",
            scope: "parent"
        )

        XCTAssertEqual(visible.map(\.studentName), ["Sam Tester"])
    }

    func testActorCalledStudentsStayOnTheSignedInStudent() {
        let members = [
            FamilyMember(id: 2, name: "Sam Tester", roles: ["Student"]),
            FamilyMember(id: 3, name: "Maya Tester", roles: ["Student"]),
        ]
        let called = [
            CalledStudent(studentId: 2, studentName: "Sam Tester", roleName: "Tony Lumpkin"),
            CalledStudent(studentId: 3, studentName: "Maya Tester", roleName: "Kate Hardcastle"),
        ]

        let visible = ViewerAccess.visibleCalledStudents(
            called,
            members: members,
            viewerName: "Sam Tester",
            role: "Student",
            scope: "actor"
        )

        XCTAssertEqual(visible.map(\.studentName), ["Sam Tester"])
    }

    func testStaffKeepsFullCalledList() {
        let called = [
            CalledStudent(studentId: 2, studentName: "Sam Tester", roleName: "Tony Lumpkin"),
            CalledStudent(studentId: 99, studentName: "Other Family", roleName: "Lead"),
        ]

        let visible = ViewerAccess.visibleCalledStudents(
            called,
            members: [FamilyMember(id: 8, name: "Morgan Ellis", roles: ["Stage Manager"])],
            viewerName: "Morgan Ellis",
            role: "Stage Manager",
            scope: "staff"
        )

        XCTAssertEqual(visible.count, 2)
    }

    func testParentDropsCallsWithNoHouseholdStudents() {
        let rehearsal = Rehearsal(
            eventId: 1,
            productionId: 1,
            productionTitle: "She Stoops to Conquer",
            eventDate: "2026-12-05",
            startTime: "5:00 PM",
            endTime: "8:00 PM",
            eventType: "Rehearsal",
            location: "QA Main Theater",
            calledStudents: [
                CalledStudent(studentId: 99, studentName: "Other Family", roleName: "Lead"),
            ],
            checkedInCount: nil,
            totalCastCount: nil
        )

        let visible = ViewerAccess.visibleRehearsals(
            [rehearsal],
            members: [FamilyMember(id: 2, name: "Sam Tester", roles: ["Student"])],
            viewerName: "Pat Parent",
            role: "Parent/Guardian",
            scope: "parent"
        )

        XCTAssertTrue(visible.isEmpty)
    }
}
