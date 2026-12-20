import OpenBackstageCore
import SwiftUI

/// Lists open audition productions and the caller's own submissions (TASK-071).
struct AuditionsListView: View {
    @ObservedObject var model: AppModel

    @State private var data: AuditionsListResponse?
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        List {
            if isLoading && data == nil {
                Section {
                    ProgressView("Loading auditions")
                }
            } else if let errorMessage, !errorMessage.isEmpty, data == nil {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            } else if let data {
                Section("Open Productions") {
                    if data.productions.isEmpty {
                        Text("No open productions right now.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(data.productions) { production in
                            let prodSlots = data.slots.filter { $0.productionId == production.id }
                            let mySub = data.mySubmissions.first { $0.productionId == production.id }
                            NavigationLink {
                                AuditionSlotPickerView(
                                    model: model,
                                    production: production,
                                    initialSlots: prodSlots,
                                    initialBookedSlotId: mySub?.slotId,
                                    onChanged: { Task { await reload() } }
                                )
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(production.title)
                                        .font(.body.weight(.medium))
                                    Text("\(prodSlots.filter { !$0.isFull }.count) open slot(s)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }

                Section("My Submissions") {
                    if data.mySubmissions.isEmpty {
                        Text("You have no audition submissions yet.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(data.mySubmissions) { sub in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(sub.song ?? "Draft submission")
                                    .font(.subheadline.weight(.medium))
                                if let slotId = sub.slotId {
                                    Text("Booked slot #\(slotId)")
                                        .font(.caption)
                                        .foregroundStyle(.green)
                                } else {
                                    Text("No slot booked")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Auditions")
        .refreshable { await reload() }
        .task { await reload() }
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.auditions()
            }
            data = loaded
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

/// Server-confirmed audition slot picker supporting book, reschedule, and cancel (TASK-071).
struct AuditionSlotPickerView: View {
    @ObservedObject var model: AppModel
    let production: AuditionProductionDTO
    let initialSlots: [AuditionSlotDTO]
    let initialBookedSlotId: Int?
    var onChanged: () -> Void = {}

    @State private var slots: [AuditionSlotDTO] = []
    @State private var bookedSlotId: Int?
    @State private var busySlotId: Int?
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        List {
            if let statusMessage, !statusMessage.isEmpty {
                Section {
                    Text(statusMessage)
                        .foregroundStyle(.green)
                }
            }
            if let errorMessage, !errorMessage.isEmpty {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }

            Section("Slots") {
                if slots.isEmpty {
                    Text("No audition slots published yet.")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(slots) { slot in
                        let isMine = bookedSlotId == slot.id
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(slot.timeLabel)
                                    .font(.body.weight(isMine ? .semibold : .regular))
                                Text(slot.isFull ? "Full (\(slot.bookedCount)/\(slot.capacity))" : "\(slot.remaining) of \(slot.capacity) remaining")
                                    .font(.caption)
                                    .foregroundStyle(slot.isFull ? .red : .secondary)
                            }
                            Spacer()
                            if isMine {
                                Button("Cancel", role: .destructive) {
                                    Task { await cancel(slotId: slot.id) }
                                }
                                .buttonStyle(.bordered)
                                .disabled(busySlotId != nil)
                            } else {
                                Button(bookedSlotId == nil ? "Book" : "Move") {
                                    Task { await book(slotId: slot.id) }
                                }
                                .buttonStyle(.borderedProminent)
                                .disabled(slot.isFull || busySlotId != nil)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle(production.title)
        .onAppear {
            if slots.isEmpty {
                slots = initialSlots
                bookedSlotId = initialBookedSlotId
            }
        }
        .refreshable { await refresh() }
    }

    @MainActor
    private func refresh() async {
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.auditions()
            }
            slots = loaded.slots.filter { $0.productionId == production.id }
            bookedSlotId = loaded.mySubmissions.first { $0.productionId == production.id }?.slotId
            onChanged()
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func book(slotId: Int) async {
        busySlotId = slotId
        statusMessage = nil
        errorMessage = nil
        defer { busySlotId = nil }
        do {
            let client = model.client
            let response = try await model.authorized {
                try await client.bookAuditionSlot(slotId: slotId)
            }
            bookedSlotId = response.slotId
            statusMessage = response.rescheduled ? "Slot moved." : "Slot booked."
            await refresh()
        } catch {
            errorMessage = model.message(for: error)
            await refresh()
        }
    }

    @MainActor
    private func cancel(slotId: Int) async {
        busySlotId = slotId
        statusMessage = nil
        errorMessage = nil
        defer { busySlotId = nil }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.cancelAuditionSlot(slotId: slotId)
            }
            bookedSlotId = nil
            statusMessage = "Booking cancelled."
            await refresh()
        } catch {
            errorMessage = model.message(for: error)
            await refresh()
        }
    }
}
