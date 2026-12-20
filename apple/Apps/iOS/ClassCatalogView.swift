import OpenBackstageCore
import SwiftUI

/// Class catalog and enrollment confirmation shell (TASK-133).
struct ClassCatalogView: View {
    let classes: [ClassCatalogItemDTO]

    var body: some View {
        List {
            if classes.isEmpty {
                Text("No classes open for enrollment.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(classes) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.title)
                            .font(.headline)
                        if let instructor = item.instructor {
                            Text(instructor)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        if let schedule = item.scheduleLabel {
                            Text(schedule)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle("Class Catalog")
    }
}
