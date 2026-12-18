import Foundation
import OpenBackstageCore
import SwiftUI

private let stageAmber = Color(red: 1, green: 0.75, blue: 0)

struct GreenRoomView: View {
    @ObservedObject var model: TVAppModel
    let productionId: Int

    @StateObject private var screen = GreenRoomScreenModel()

    var body: some View {
        HStack(alignment: .top, spacing: 36) {
            ScrollView {
                callBoardColumn
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)

            Rectangle()
                .fill(Color.white.opacity(0.22))
                .frame(width: 2)
                .frame(maxHeight: .infinity)
                .padding(.vertical, 8)

            ScrollView {
                liveColumn
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .padding(48)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black)
        .foregroundStyle(Color.white)
        .task(id: productionId) {
            // `start` arms a 2.5s poll and returns. This wait only keeps the
            // task alive so leaving the screen can stop that poller.
            await screen.start(client: model.client, productionId: productionId)
            while !Task.isCancelled {
                do {
                    try await Task.sleep(for: .seconds(3600))
                } catch {
                    break
                }
            }
            await screen.stop()
        }
        .onDisappear {
            Task { await screen.stop() }
        }
        .onChange(of: screen.unauthorized) { _, failed in
            guard failed else { return }
            Task {
                await model.signOut(notice: "This Apple TV needs to pair again.")
            }
        }
    }

    private var room: GreenRoom? {
        screen.room
    }

    private var errorMessage: String? {
        screen.errorMessage
    }

    private var callBoardColumn: some View {
        VStack(alignment: .leading, spacing: 22) {
            Text(room?.productionTitle ?? "Green Room")
                .font(.system(size: 52, weight: .bold))
                .foregroundStyle(Color.white)
            Text("Call board")
                .font(.title2)
                .foregroundStyle(Color.white.opacity(0.72))
            if let board = room?.callBoard {
                Text(board.date)
                    .font(.title3)
                    .foregroundStyle(Color.white.opacity(0.72))
                if board.calls.isEmpty {
                    Text("No calls today.")
                        .font(.title3)
                        .padding(.top, 8)
                } else {
                    ForEach(board.calls, id: \.id) { call in
                        callRow(call)
                    }
                }
            } else if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.title3)
                    .foregroundStyle(stageAmber)
            } else {
                Text("Loading the green room…")
                    .font(.title3)
            }
        }
    }

    private func callRow(_ call: CallBoardItem) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(call.eventType.isEmpty ? "Call" : call.eventType)
                .font(.title)
            Text("\(call.startTime) – \(call.endTime)")
                .font(.title2)
            if !call.location.isEmpty {
                Text(call.location)
                    .font(.title3)
                    .foregroundStyle(Color.white.opacity(0.8))
            }
            if !call.notes.isEmpty {
                Text(call.notes)
                    .font(.title3)
                    .foregroundStyle(Color.white.opacity(0.8))
            }
        }
        .padding(.vertical, 10)
    }

    private var liveColumn: some View {
        VStack(alignment: .leading, spacing: 28) {
            liveCue
            videoWell
            stageClockPanel
            announcements
            if let errorMessage, !errorMessage.isEmpty, room != nil {
                Text(errorMessage)
                    .font(.title3)
                    .foregroundStyle(stageAmber)
            }
        }
    }

    private var liveCue: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Now")
                .font(.title3)
                .foregroundStyle(Color.white.opacity(0.72))
            Text(filled(room?.live.currentSceneLabel))
                .font(.system(size: 60, weight: .bold))
            Text("On deck")
                .font(.title3)
                .foregroundStyle(Color.white.opacity(0.72))
                .padding(.top, 8)
            Text(filled(room?.live.onDeckSceneLabel))
                .font(.system(size: 40, weight: .semibold))
            Text(castLine)
                .font(.title2)
                .foregroundStyle(Color.white.opacity(0.9))
            if room?.live.rehearsalDismissed == true {
                Text("Rehearsal dismissed")
                    .font(.title2)
                    .foregroundStyle(Color.black)
                    .padding(.horizontal, 18)
                    .padding(.vertical, 8)
                    .background(stageAmber)
            }
        }
    }

    private var castLine: String {
        let names = room?.live.onDeckCastNames ?? []
        return names.isEmpty ? "—" : names.joined(separator: ", ")
    }

    private var videoWell: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 20)
                .fill(Color.white.opacity(0.06))
            RoundedRectangle(cornerRadius: 20)
                .stroke(Color.white.opacity(0.35), lineWidth: 2)
            if let liveKit = room?.stageFeed.liveKit {
                VStack(spacing: 8) {
                    Text("Stage video")
                        .font(.title2)
                    Text(liveKit.room)
                        .font(.title3)
                        .foregroundStyle(Color.white.opacity(0.8))
                }
            } else {
                Text("Stage video is off")
                    .font(.title2)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 280)
    }

    private var stageClockPanel: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Stage clock")
                .font(.title3)
                .foregroundStyle(Color.white.opacity(0.72))
            if let clock = room?.live.stageClock {
                Text(clock.label.isEmpty ? clock.status : clock.label)
                    .font(.title)
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    Text(StageClockReadout.remaining(clock, now: context.date))
                        .font(.system(size: 84, weight: .bold, design: .monospaced))
                        .foregroundStyle(clockColor(clock, now: context.date))
                }
                if clock.status == "hold" {
                    Text(holdLine(clock))
                        .font(.title2)
                        .foregroundStyle(Color.black)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 8)
                        .background(stageAmber)
                }
            } else {
                Text("Idle")
                    .font(.title)
                Text("00:00")
                    .font(.system(size: 84, weight: .bold, design: .monospaced))
            }
        }
    }

    private var announcements: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Announcements")
                .font(.title3)
                .foregroundStyle(Color.white.opacity(0.72))
            if let announcements = room?.announcements {
                if announcements.lobby.isEmpty && announcements.greenRoom == nil {
                    Text("No announcements.")
                        .font(.title3)
                }
                ForEach(Array(announcements.lobby.enumerated()), id: \.offset) { _, line in
                    Text(line)
                        .font(.title2)
                }
                if let callout = announcements.greenRoom {
                    calloutBanner(callout)
                }
            } else if room != nil {
                Text("No announcements.")
                    .font(.title3)
            }
        }
    }

    @ViewBuilder
    private func calloutBanner(_ callout: GreenRoomCallout) -> some View {
        let urgent = callout.urgency == "urgent"
        Text(callout.message)
            .font(.title2)
            .foregroundStyle(urgent ? Color.black : (callout.urgency == "warning" ? stageAmber : Color.white))
            .padding(.horizontal, urgent ? 18 : 0)
            .padding(.vertical, urgent ? 8 : 0)
            .background(urgent ? stageAmber : Color.clear)
    }

    private func holdLine(_ clock: StageClock) -> String {
        let reason = clock.holdReason?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return reason.isEmpty ? "Hold" : reason
    }

    private func filled(_ value: String?) -> String {
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? "—" : trimmed
    }

    private func clockColor(_ clock: StageClock, now: Date) -> Color {
        if clock.status == "idle" { return Color.white }
        if clock.status == "hold" { return stageAmber }
        let seconds = StageClockReadout.seconds(clock, now: now)
        if seconds <= 60 { return stageAmber }
        return Color.white
    }
}

private enum StageClockReadout {
    static func remaining(_ clock: StageClock, now: Date) -> String {
        format(seconds: seconds(clock, now: now))
    }

    static func seconds(_ clock: StageClock, now: Date) -> Int {
        if clock.status == "idle" { return 0 }
        if clock.status == "running", let iso = clock.targetEndsAtIso {
            guard let ends = parseISO(iso) else { return 0 }
            let rounded = ends.timeIntervalSince(now).rounded(.up)
            guard rounded.isFinite, let whole = Int(exactly: rounded) else { return 0 }
            return whole
        }
        if let paused = clock.pausedRemainingSeconds {
            return paused
        }
        return clock.durationSeconds
    }

    private static func format(seconds: Int) -> String {
        let negative = seconds < 0
        let absolute = negative ? -seconds : seconds
        let hours = absolute / 3600
        let minutes = (absolute % 3600) / 60
        let secs = absolute % 60
        let prefix = negative ? "+" : ""
        if hours > 0 {
            return "\(prefix)\(hours):\(two(minutes)):\(two(secs))"
        }
        return "\(prefix)\(two(minutes)):\(two(secs))"
    }

    private static func two(_ value: Int) -> String {
        value < 10 ? "0\(value)" : "\(value)"
    }

    private static func parseISO(_ value: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: value) {
            return date
        }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: value)
    }
}

final class GreenRoomScreenModel: ObservableObject, @unchecked Sendable {
    @Published private(set) var room: GreenRoom?
    @Published private(set) var errorMessage: String?
    @Published private(set) var unauthorized = false

    private let engine = PollingEngine()

    /// Polls `greenRoom` on the stage-clock interval. The first load runs
    /// immediately; later loads follow every 2.5 seconds.
    func start(client: APIClient, productionId: Int) async {
        await engine.start(interval: 2.5) { [weak self] in
            do {
                let snapshot = try await client.greenRoom(productionId: productionId)
                let screen = self
                await MainActor.run {
                    guard let screen else { return }
                    screen.room = snapshot
                    screen.errorMessage = nil
                }
            } catch is CancellationError {
                return
            } catch let urlError as URLError where urlError.code == .cancelled {
                return
            } catch let error as APIError where error.statusCode == 401 {
                let screen = self
                await MainActor.run {
                    guard let screen else { return }
                    screen.unauthorized = true
                }
            } catch {
                let message = Self.describe(error)
                guard !message.isEmpty else { return }
                let screen = self
                await MainActor.run {
                    guard let screen else { return }
                    screen.errorMessage = message
                }
            }
        }
    }

    func stop() async {
        await engine.stop()
    }

    private static func describe(_ error: Error) -> String {
        if error is CancellationError { return "" }
        if let api = error as? APIError {
            return api.message.isEmpty ? "The green room could not refresh." : api.message
        }
        let text = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? "The green room could not refresh." : text
    }
}
