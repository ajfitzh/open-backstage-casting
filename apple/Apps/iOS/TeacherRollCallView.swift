import OpenBackstageCore
import SwiftUI

/// Teacher roll call shell (TASK-135).
struct TeacherRollCallView: View {
    let students: [RollCallStudentDTO]

    var body: some View {
        List {
            if students.isEmpty {
                Text("No students enrolled in this class.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(students) { student in
                    HStack {
                        Text(student.name)
                            .font(.body)
                        Spacer()
                        Text(student.mark.capitalized)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Roll Call")
    }
}
