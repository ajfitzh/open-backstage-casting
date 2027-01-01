import OpenBackstageCore
import SwiftUI

/// Cast/crew attendance sheet for the next call.
/// Loads `/api/v1/shifts/roster` and writes `/api/v1/shifts/check-in`.
struct AttendanceSheetView: View {
    @ObservedObject var model: AppModel
    let hub: FamilyHub?
    var isPushed: Bool = false

    @Environment(\.dismiss) private var dismiss
    @State private var people: [AttendanceRosterPerson] = []
    @State private var query = ""
    @State private var isShowingScanner = false
    @State private var isLoading = false
    @State private var busyPersonId: Int?
    @State private var errorMessage: String?
    @State private var rosterEventId: Int?

    var body: some View {
        if isPushed {
            attendanceContent
        } else {
            NavigationStack {
                attendanceContent
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Done") { dismiss() }
                        }
                    }
            }
        }
    }

    private var attendanceContent: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    headerCard
                    searchField
                    if let errorMessage, !errorMessage.isEmpty {
                        Text(errorMessage)
                            .font(.subheadline)
                            .foregroundStyle(Color.stagedLiveRed)
                            .stagedCardStyle()
                    }
                    rosterCard
                }
                .padding(16)
            }

            scanBar
        }
        .stagedScreenBackground()
        .navigationTitle("Attendance")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .task { await reloadRoster() }
        .refreshable { await reloadRoster() }
        .sheet(isPresented: $isShowingScanner, onDismiss: {
            Task { await reloadRoster() }
        }) {
            NavigationStack {
                if let eventId = scannerEventId {
                    TicketScannerView(apiClient: model.client, eventId: eventId)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Done") { isShowingScanner = false }
                            }
                        }
                } else if AppEnvironment.showsQATools {
                    TicketScannerView(apiClient: model.client, eventId: nil)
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
            if isLoading && people.isEmpty {
                ProgressView("Loading roster")
            } else if filteredPeople.isEmpty {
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
                Task { await toggleCheckIn(person.id) }
            } label: {
                StatusPill(
                    text: person.isCheckedIn ? "Checked In" : "Pending",
                    color: person.isCheckedIn ? .stagedEmerald : .secondary
                )
            }
            .buttonStyle(.plain)
            .disabled(busyPersonId == person.id)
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
        rosterEventId ?? hub?.rehearsals.first?.eventId
    }

    @MainActor
    private func reloadRoster() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let eventId = try await resolveRosterEventId()
            rosterEventId = eventId
            let client = model.client
            let response = try await model.authorized {
                try await client.shiftRoster(eventId: eventId)
            }
            people = response.items.map(AttendanceRosterPerson.init(entry:))
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            if people.isEmpty {
                people = AttendanceRosterPerson.seed(from: hub)
            }
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func resolveRosterEventId() async throws -> Int {
        let client = model.client
        let shifts = try await model.authorized {
            try await client.shifts()
        }
        let accepted = shifts.items.filter(\.isDutyReady)
        if let hubEventId = hub?.rehearsals.first?.eventId,
           let match = accepted.first(where: { $0.eventId == hubEventId }),
           let eventId = match.eventId
        {
            return eventId
        }
        if let eventId = accepted.first?.eventId ?? shifts.items.first?.eventId {
            return eventId
        }
        if let hubEventId = hub?.rehearsals.first?.eventId {
            return hubEventId
        }
        throw APIError(statusCode: 400, message: "No rehearsal is available for check-in yet.")
    }

    @MainActor
    private func toggleCheckIn(_ personId: Int) async {
        guard let index = people.firstIndex(where: { $0.id == personId }) else { return }
        guard let eventId = rosterEventId ?? scannerEventId else {
            errorMessage = "No rehearsal is available for check-in yet."
            return
        }
        let previous = people[index].isCheckedIn
        people[index].isCheckedIn.toggle()
        busyPersonId = personId
        defer { busyPersonId = nil }
        do {
            let client = model.client
            let action = previous ? "check_out" : "check_in"
            let response = try await model.authorized {
                try await client.shiftCheckIn(
                    eventId: eventId,
                    subjectPersonId: personId,
                    action: action
                )
            }
            if let current = people.firstIndex(where: { $0.id == personId }) {
                people[current].isCheckedIn = response.checkInTime != nil && response.checkOutTime == nil
            }
            errorMessage = nil
        } catch is CancellationError {
            if let current = people.firstIndex(where: { $0.id == personId }) {
                people[current].isCheckedIn = previous
            }
        } catch {
            if let current = people.firstIndex(where: { $0.id == personId }) {
                people[current].isCheckedIn = previous
            }
            errorMessage = model.message(for: error)
        }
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

    init(id: Int, name: String, role: String, isCheckedIn: Bool) {
        self.id = id
        self.name = name
        self.role = role
        self.isCheckedIn = isCheckedIn
    }

    init(entry: ShiftRosterEntry) {
        self.init(
            id: entry.personId,
            name: entry.displayName,
            role: (entry.roleName?.isEmpty == false) ? (entry.roleName ?? "Cast") : "Cast",
            isCheckedIn: entry.checkedIn
        )
    }

    /// Fallback when the live roster cannot be loaded.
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
}
