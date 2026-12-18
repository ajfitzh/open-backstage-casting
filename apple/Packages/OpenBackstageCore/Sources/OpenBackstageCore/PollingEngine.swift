import Foundation

/// Repeats `fetch` until `stop()`. A thrown fetch is ignored so the next tick still runs.
public actor PollingEngine {
    private var task: Task<Void, Never>?
    private let sleeper: @Sendable (TimeInterval) async -> Void

    public init() {
        self.sleeper = { interval in
            let nanoseconds = Int64((max(0, interval) * 1_000_000_000).rounded())
            try? await Task.sleep(for: .nanoseconds(nanoseconds))
        }
    }

    init(sleeper: @escaping @Sendable (TimeInterval) async -> Void) {
        self.sleeper = sleeper
    }

    public func start(
        interval: TimeInterval,
        fetch: @escaping @Sendable () async throws -> Void
    ) {
        stop()
        let sleeper = self.sleeper
        task = Task {
            while !Task.isCancelled {
                do {
                    try await fetch()
                } catch is CancellationError {
                    break
                } catch {
                    // Keep the loop alive. Callers that need the error record it inside fetch.
                }
                if Task.isCancelled { break }
                await sleeper(interval)
                if Task.isCancelled { break }
            }
        }
    }

    public func stop() {
        task?.cancel()
        task = nil
    }
}
