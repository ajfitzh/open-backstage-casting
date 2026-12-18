import Foundation
import OpenBackstageCore
import SwiftUI

private let stageAmber = Color(red: 1, green: 0.75, blue: 0)
private let approveInstruction = "Approve these digits at /tv-pair on a staff phone."

struct PairingView: View {
    @ObservedObject var model: TVAppModel

    @State private var code = ""
    @State private var detail = "Requesting a pairing code…"
    @State private var generation = 0

    var body: some View {
        VStack(spacing: 36) {
            Text("Staged TV")
                .font(.largeTitle)
                .foregroundStyle(Color.white)
            Text("Pair this Apple TV")
                .font(.title2)
                .foregroundStyle(Color.white.opacity(0.8))
            Text(displayCode)
                .font(.system(size: 120, weight: .bold, design: .monospaced))
                .tracking(8)
                .minimumScaleFactor(0.4)
                .lineLimit(1)
                .foregroundStyle(Color.white)
                .accessibilityLabel(code.isEmpty ? "Pairing code" : "Pairing code \(code)")
            Text(detail)
                .font(.title3)
                .multilineTextAlignment(.center)
                .foregroundStyle(Color.white)
                .frame(maxWidth: 980)
            if let notice = model.notice, !notice.isEmpty {
                Text(notice)
                    .font(.title3)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(stageAmber)
                    .frame(maxWidth: 980)
            }
            Button("New code") {
                model.clearNotice()
                generation += 1
            }
            .font(.title2)
        }
        .padding(64)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black)
        .task(id: generation) {
            await runPairing()
        }
    }

    private var displayCode: String {
        let trimmed = code.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count == 6 else {
            return trimmed.isEmpty ? "------" : trimmed
        }
        let split = trimmed.index(trimmed.startIndex, offsetBy: 3)
        return "\(trimmed[..<split]) \(trimmed[split...])"
    }

    /// Asks for a code, shows the six digits, then polls every 2 seconds until
    /// staff approval or expiry. A new code cancels this loop.
    private func runPairing() async {
        detail = "Requesting a pairing code…"
        do {
            let started = try await model.client.startPairing()
            guard !Task.isCancelled else { return }
            code = started.code
            detail = approveInstruction
            while !Task.isCancelled {
                try await Task.sleep(for: .seconds(2))
                guard !Task.isCancelled else { return }
                do {
                    let poll = try await model.client.pollPairing(
                        code: started.code,
                        pollToken: started.pollToken
                    )
                    switch poll {
                    case .pending:
                        detail = approveInstruction
                    case .expired:
                        detail = "This code expired. Request a new code."
                        return
                    case .approved:
                        await model.adoptStoredSession()
                        return
                    }
                } catch is CancellationError {
                    return
                } catch let urlError as URLError where urlError.code == .cancelled {
                    return
                } catch {
                    let message = model.message(for: error)
                    if !message.isEmpty {
                        detail = message
                    }
                }
            }
        } catch is CancellationError {
            return
        } catch let urlError as URLError where urlError.code == .cancelled {
            return
        } catch {
            if Task.isCancelled { return }
            let message = model.message(for: error)
            detail = message.isEmpty ? "The pairing request failed." : message
        }
    }
}
