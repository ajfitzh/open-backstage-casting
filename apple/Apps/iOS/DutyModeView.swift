import OpenBackstageCore
import SwiftUI

/// Compact banner shown while a volunteer or staff member has an active shift grant (TASK-064).
struct DutyModeBanner: View {
    let grant: ShiftGrantDTO

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "person.badge.clock.fill")
                .foregroundStyle(.white)
            VStack(alignment: .leading, spacing: 2) {
                Text("Duty Mode · \(grant.role)")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.85))
            }
            Spacer()
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Color.blue)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private var subtitle: String {
        let title = grant.productionTitle ?? "Event \(grant.eventId ?? 0)"
        let window = [grant.startTime, grant.endTime]
            .compactMap { $0 }
            .joined(separator: "–")
        return window.isEmpty ? title : "\(title) · \(window)"
    }
}

/// Shift-scoped roster with server-confirmed single-tap check-in/out and Undo toast (TASK-064).
struct ShiftRosterView: View {
    @ObservedObject var model: AppModel
    let grant: ShiftGrantDTO

    @State private var items: [ShiftRosterEntry] = []
    @State private var isLoading = false
    @State private var busyPersonId: Int?
    @State private var errorMessage: String?
    @State private var undoToast: UndoToastState?

    var body: some View {
        List {
            Section {
                DutyModeBanner(grant: grant)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }

            if let undoToast {
                Section {
                    HStack {
                        Text(undoToast.message)
                            .font(.subheadline)
                        Spacer()
                        Button("Undo") {
                            Task { await performUndo(undoToast) }
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.small)
                    }
                }
            }

            if isLoading && items.isEmpty {
                Section {
                    ProgressView("Loading roster")
                }
            } else if let errorMessage, !errorMessage.isEmpty, items.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if items.isEmpty {
                Section("Roster") {
                    Text("No roster entries for this event.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("Roster") {
                    ForEach(items) { entry in
                        HStack(alignment: .center, spacing: 12) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(entry.displayName)
                                    .font(.body.weight(.medium))
                                if let roleName = entry.roleName, !roleName.isEmpty {
                                    Text(roleName)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                HStack(spacing: 6) {
                                    if entry.hasAllergyFlag {
                                        badge("Allergy", color: .orange)
                                    }
                                    if entry.hasSafetyFlag {
                                        badge("Safety", color: .red)
                                    }
                                    if entry.pickupAuthorizedFlag {
                                        badge("Pickup OK", color: .green)
                                    }
                                }
                            }
                            Spacer()
                            Button(entry.checkedIn ? "Check Out" : "Check In") {
                                Task {
                                    await performAction(
                                        personId: entry.personId,
                                        displayName: entry.displayName,
                                        action: entry.checkedIn ? "check_out" : "check_in"
                                    )
                                }
                            }
                            .buttonStyle(.bordered)
                            .disabled(busyPersonId == entry.personId)
                        }
                    }
                }
            }
        }
        .navigationTitle("Shift Roster")
        .refreshable { await reload() }
        .task { await reload() }
    }

    private func badge(_ label: String, color: Color) -> some View {
        Text(label)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(color.opacity(0.15))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    @MainActor
    private func reload() async {
        guard let eventId = grant.eventId else {
            items = []
            errorMessage = "Shift grant has no event assigned."
            return
        }
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.shiftRoster(eventId: eventId)
            }
            items = response.items
            errorMessage = nil
        } catch let error as APIError where error.statusCode == 401 || error.statusCode == 403 {
            items = []
            undoToast = nil
            errorMessage = "Shift expired or access removed."
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func performAction(personId: Int, displayName: String, action: String) async {
        guard let eventId = grant.eventId else { return }
        busyPersonId = personId
        defer { busyPersonId = nil }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.shiftCheckIn(
                    eventId: eventId,
                    subjectPersonId: personId,
                    action: action
                )
            }
            if !response.noOp, let auditId = response.auditId {
                let verb = action == "check_in" ? "Checked in" : "Checked out"
                undoToast = UndoToastState(
                    eventId: eventId,
                    personId: personId,
                    auditId: auditId,
                    message: "\(verb) \(displayName)"
                )
            }
            await reload()
        } catch let error as APIError where error.statusCode == 401 || error.statusCode == 403 {
            items = []
            undoToast = nil
            errorMessage = "Shift expired or access removed."
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func performUndo(_ toast: UndoToastState) async {
        busyPersonId = toast.personId
        defer { busyPersonId = nil }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.shiftCheckIn(
                    eventId: toast.eventId,
                    subjectPersonId: toast.personId,
                    action: "undo",
                    reversesAuditId: toast.auditId
                )
            }
            undoToast = nil
            await reload()
        } catch let error as APIError where error.statusCode == 401 || error.statusCode == 403 {
            items = []
            undoToast = nil
            errorMessage = "Shift expired or access removed."
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

private struct UndoToastState {
    let eventId: Int
    let personId: Int
    let auditId: Int
    let message: String
}

/// Shift-scoped active runner alerts list with server-confirmed acknowledgement (TASK-064).
struct RunnerAlertsView: View {
    @ObservedObject var model: AppModel
    let grant: ShiftGrantDTO

    @State private var alerts: [RunnerAlertDTO] = []
    @State private var isLoading = false
    @State private var busyAlertId: String?
    @State private var errorMessage: String?

    var body: some View {
        List {
            Section {
                DutyModeBanner(grant: grant)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }

            if isLoading && alerts.isEmpty {
                Section {
                    ProgressView("Loading alerts")
                }
            } else if let errorMessage, !errorMessage.isEmpty, alerts.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if alerts.isEmpty {
                Section("Runner Alerts") {
                    Text("No active runner alerts.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("Runner Alerts") {
                    ForEach(alerts) { alert in
                        HStack(alignment: .center, spacing: 12) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(alert.actorName)
                                    .font(.body.weight(.semibold))
                                Text(alert.location)
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                                Text("Requested by \(alert.createdBy)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button("Ack") {
                                Task { await acknowledge(alert.id) }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(busyAlertId == alert.id)
                        }
                    }
                }
            }
        }
        .navigationTitle("Runner Alerts")
        .refreshable { await reload() }
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        guard let eventId = grant.eventId else {
            alerts = []
            errorMessage = "Shift grant has no event assigned."
            return
        }
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.runnerAlerts(eventId: eventId)
            }
            alerts = response.alerts
            errorMessage = nil
        } catch let error as APIError where error.statusCode == 401 || error.statusCode == 403 {
            alerts = []
            errorMessage = "Shift expired or access removed."
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func acknowledge(_ alertId: String) async {
        guard let eventId = grant.eventId else { return }
        busyAlertId = alertId
        defer { busyAlertId = nil }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.acknowledgeRunnerAlert(eventId: eventId, alertId: alertId)
            }
            await reload()
        } catch let error as APIError where error.statusCode == 401 || error.statusCode == 403 {
            alerts = []
            errorMessage = "Shift expired or access removed."
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
