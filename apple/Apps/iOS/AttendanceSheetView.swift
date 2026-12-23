import OpenBackstageCore
import SwiftUI

/// Cast/crew attendance sheet for the next call.
/// Phase 3 (IOS-14) can swap `AttendanceRosterPerson.seed(from:)` and
/// `toggleCheckIn` for `/api/v1/shifts/roster` and `/api/v1/shifts/check-in`.
struct AttendanceSheetView: View {
    @ObservedObject var model: AppModel
    let hub: FamilyHub?

    @Environment(\.dismiss) private var dismiss
    @State private var people: [AttendanceRosterPerson] = []
    @State private var query = ""
    @State private var isShowingScanner = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        headerCard
                        searchField
                        rosterCard
                    }
                    .padding(16)
                }

                scanBar
            }
            .stagedScreenBackground()
            .navigationTitle("Attendance")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .onAppear {
                if people.isEmpty {
                    people = AttendanceRosterPerson.seed(from: hub)
                }
            }
            .sheet(isPresented: $isShowingScanner) {
                NavigationStack {
                    if let eventId = scannerEventId {
                        TicketScannerView(apiClient: model.client, eventId: eventId)
                            .toolbar {
                                ToolbarItem(placement: .cancellationAction) {
                                    Button("Done") { isShowingScanner = false }
                                }
                            }
                    } else {
                        Text("No rehearsal is available for check-in yet.")
                            .foregroundStyle(.secondary)
                            .padding()
                            .navigationTitle("Scan QR Badge")
                            .toolbar {
                                ToolbarItem(placement: .cancellationAction) {
                                    Button("Done") { isShowingScanner = false }
                                }
                            }
                    }
                }
            }
        }
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(headerTitle)
                    .font(.headline)
                Spacer()
                StatusPill(text: countLabel, color: checkedInCount == people.count && !people.isEmpty ? .stagedEmerald : .stagedAmber)
            }
            if let rehearsal = hub?.rehearsals.first {
                Text(rehearsal.productionTitle)
                    .font(.title3.weight(.semibold))
                Text("\(rehearsal.eventType) · \(rehearsal.eventDate)")
                    .font(.subheadline)
                Text("\(rehearsal.startTime)–\(rehearsal.endTime) · \(rehearsal.location)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            } else {
                Text("Open check-in for the next call, or scan a badge.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .stagedCardStyle()
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(.secondary)
            TextField("Search cast and crew", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
        .padding(12)
        .background(Color.stagedCard)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var rosterCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Roster")
                .font(.headline)
            if filteredPeople.isEmpty {
                Text(people.isEmpty ? "No cast or crew on this call yet." : "No matches for that search.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(filteredPeople) { person in
                    rosterRow(person)
                }
            }
        }
        .stagedCardStyle()
    }

    private func rosterRow(_ person: AttendanceRosterPerson) -> some View {
        HStack(spacing: 12) {
            Text(person.initials)
                .font(.caption.weight(.bold))
                .foregroundStyle(Color.stagedAmber)
                .frame(width: 36, height: 36)
                .background(Color.stagedAmber.opacity(0.16))
                .clipShape(Circle())

            VStack(alignment: .leading, spacing: 4) {
                Text(person.name)
                    .font(.body.weight(.medium))
                StatusPill(text: person.role, color: .stagedAmber)
            }

            Spacer()

            Button {
                toggleCheckIn(person.id)
            } label: {
                StatusPill(
                    text: person.isCheckedIn ? "Checked In" : "Pending",
                    color: person.isCheckedIn ? .stagedEmerald : .secondary
                )
            }
            .buttonStyle(.plain)
            .accessibilityLabel(person.isCheckedIn ? "Checked in, tap to mark pending" : "Pending, tap to check in")
        }
        .padding(.vertical, 4)
    }

    private var scanBar: some View {
        Button {
            isShowingScanner = true
        } label: {
            Label("Scan QR Badge", systemImage: "qrcode.viewfinder")
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .tint(Color.stagedEmerald)
        .padding(16)
        .background(Color.stagedCard)
    }

    private var filteredPeople: [AttendanceRosterPerson] {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return people }
        return people.filter { person in
            person.name.localizedCaseInsensitiveContains(trimmed)
                || person.role.localizedCaseInsensitiveContains(trimmed)
        }
    }

    private var checkedInCount: Int {
        people.filter(\.isCheckedIn).count
    }

    private var countLabel: String {
        people.isEmpty ? "Check-in" : "\(checkedInCount)/\(people.count)"
    }

    private var headerTitle: String {
        hub?.rehearsals.first == nil ? "Check-In" : "Next Call"
    }

    private var scannerEventId: Int? {
        hub?.rehearsals.first?.eventId
    }

    /// Local toggle until IOS-14 wires live check-in.
    private func toggleCheckIn(_ personId: Int) {
        guard let index = people.firstIndex(where: { $0.id == personId }) else { return }
        people[index].isCheckedIn.toggle()
    }
}

struct AttendanceRosterPerson: Identifiable, Equatable {
    var id: Int
    var name: String
    var role: String
    var isCheckedIn: Bool

    var initials: String {
        let parts = name.split(separator: " ").prefix(2)
        let letters = parts.compactMap { $0.first }
        let value = String(letters).uppercased()
        return value.isEmpty ? "?" : value
    }

    /// Prefer called students on the next rehearsal, then household members.
    /// IOS-14 can replace this with `ShiftRosterEntry` mapping.
    static func seed(from hub: FamilyHub?) -> [AttendanceRosterPerson] {
        guard let hub else { return [] }
        if let rehearsal = hub.rehearsals.first, !rehearsal.calledStudents.isEmpty {
            return rehearsal.calledStudents.map { student in
                AttendanceRosterPerson(
                    id: student.studentId,
                    name: student.studentName,
                    role: student.roleName.isEmpty ? "Cast" : student.roleName,
                    isCheckedIn: false
                )
            }
        }
        if !hub.members.isEmpty {
            return hub.members.map { member in
                AttendanceRosterPerson(
                    id: member.id,
                    name: member.name,
                    role: member.roles.first ?? "Household",
                    isCheckedIn: false
                )
            }
        }
        return []
    }

    static let previewRows: [AttendanceRosterPerson] = [
        AttendanceRosterPerson(id: 1, name: "Avery Chen", role: "Lead", isCheckedIn: true),
        AttendanceRosterPerson(id: 2, name: "Jordan Hale", role: "Ensemble", isCheckedIn: false),
        AttendanceRosterPerson(id: 3, name: "Sam Rivera", role: "Crew", isCheckedIn: false),
    ]
}
