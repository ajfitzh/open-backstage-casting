import Foundation

/// Role/scope rules shared by the native Today tab and tab bar.
public enum ViewerAccess: Sendable {
    private static let staffKeywords = [
        "admin",
        "executive director",
        "production coordinator",
        "education coordinator",
        "finance manager",
        "staff",
        "teacher",
        "director",
        "stage manager",
        "producer",
        "superadmin",
        "contractor",
        "crew",
    ]

    public static func normalized(_ value: String?) -> String {
        (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    /// Staff and crew see operational tools such as QR check-in and cast-wide attendance.
    public static func isStaff(role: String?, scope: String?) -> Bool {
        if normalized(scope) == "staff" {
            return true
        }
        let normalizedRole = normalized(role)
        guard !normalizedRole.isEmpty else { return false }
        return staffKeywords.contains { normalizedRole.contains($0) }
    }

    public static func showsStaffCheckIn(role: String?, scope: String?) -> Bool {
        isStaff(role: role, scope: scope)
    }

    /// Parent and actor Today cards only list household (or, for actors, their own) called students.
    public static func visibleCalledStudents(
        _ students: [CalledStudent],
        members: [FamilyMember],
        viewerName: String,
        role: String?,
        scope: String?
    ) -> [CalledStudent] {
        if isStaff(role: role, scope: scope) {
            return students
        }

        let householdIds = Set(members.map(\.id))
        var visible = householdIds.isEmpty
            ? students
            : students.filter { householdIds.contains($0.studentId) }

        if normalized(scope) == "actor" {
            let selfIds = Set(
                members
                    .filter { $0.name.compare(viewerName, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame }
                    .map(\.id)
            )
            if !selfIds.isEmpty {
                visible = visible.filter { selfIds.contains($0.studentId) }
            }
        }

        return visible
    }

    public static func visibleRehearsals(
        _ rehearsals: [Rehearsal],
        members: [FamilyMember],
        viewerName: String,
        role: String?,
        scope: String?
    ) -> [Rehearsal] {
        if isStaff(role: role, scope: scope) {
            return rehearsals
        }

        return rehearsals.compactMap { rehearsal in
            var copy = rehearsal
            copy.calledStudents = visibleCalledStudents(
                rehearsal.calledStudents,
                members: members,
                viewerName: viewerName,
                role: role,
                scope: scope
            )
            if copy.calledStudents.isEmpty && !members.isEmpty {
                return nil
            }
            return copy
        }
    }
}
