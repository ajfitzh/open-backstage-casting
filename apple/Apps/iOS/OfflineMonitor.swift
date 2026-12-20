import Foundation
import Network
import OpenBackstageCore

final class OfflineMonitor {
    private let monitor = NWPathMonitor()
    private let queue = DispatchQueue(label: "org.openbackstage.ios.offline-monitor")
    private let store: OfflineStore
    private let sender: any OfflineMutationSending
    private var isStarted = false
    private var isFlushing = false

    init(store: OfflineStore, sender: any OfflineMutationSending) {
        self.store = store
        self.sender = sender
    }

    func start() {
        guard !isStarted else { return }
        isStarted = true
        monitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            guard let self else { return }
            Task { await self.flushIfNeeded() }
        }
        monitor.start(queue: queue)
    }

    func stop() {
        guard isStarted else { return }
        monitor.cancel()
        isStarted = false
    }

    func flushIfNeeded() async {
        guard !isFlushing else { return }
        isFlushing = true
        defer { isFlushing = false }
        _ = try? await store.flush(using: sender)
    }

    static func isNetworkError(_ error: Error) -> Bool {
        if error is URLError { return true }
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain { return true }
        return false
    }
}
