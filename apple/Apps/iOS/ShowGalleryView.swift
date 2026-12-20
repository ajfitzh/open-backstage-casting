import OpenBackstageCore
import SwiftUI

/// Approved show gallery grid and full-screen pinch-zoom/swipe lightbox (TASK-087).
struct ShowGalleryView: View {
    @ObservedObject var model: AppModel
    let productionId: Int
    let productionTitle: String

    @State private var items: [GalleryItemDTO] = []
    @State private var isLoading = false
    @State private var selectedItem: GalleryItemDTO?
    @State private var errorMessage: String?

    var body: some View {
        Group {
            if isLoading && items.isEmpty {
                ProgressView("Loading gallery")
            } else if let errorMessage, !errorMessage.isEmpty, items.isEmpty {
                Text(errorMessage)
                    .foregroundStyle(.red)
                    .padding()
            } else if items.isEmpty {
                Text("No approved gallery photos yet.")
                    .foregroundStyle(.secondary)
                    .padding()
            } else {
                List(items) { item in
                    Button {
                        selectedItem = item
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "photo")
                                .foregroundStyle(.secondary)
                            Text(item.caption ?? "Photo #\(item.id)")
                                .foregroundStyle(.primary)
                        }
                    }
                }
            }
        }
        .navigationTitle("\(productionTitle) Gallery")
        .refreshable { await reload() }
        .task { await reload() }
        .fullScreenCover(item: $selectedItem) { item in
            PhotoLightboxView(items: items, initialItemId: item.id)
        }
    }

    @MainActor
    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.gallery(productionId: productionId)
            }
            items = loaded.items
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

struct PhotoLightboxView: View {
    let items: [GalleryItemDTO]
    let initialItemId: Int

    @Environment(\.dismiss) private var dismiss
    @State private var selectedId: Int = 0
    @State private var scale: CGFloat = 1.0

    var body: some View {
        NavigationStack {
            TabView(selection: $selectedId) {
                ForEach(items) { item in
                    VStack(spacing: 12) {
                        if let url = URL(string: item.thumbnailUrl) {
                            AsyncImage(url: url) { image in
                                image
                                    .resizable()
                                    .scaledToFit()
                                    .scaleEffect(scale)
                                    .gesture(
                                        MagnificationGesture()
                                            .onChanged { value in scale = max(1.0, min(value, 4.0)) }
                                            .onEnded { _ in if scale < 1.05 { scale = 1.0 } }
                                    )
                            } placeholder: {
                                ProgressView()
                            }
                        }
                        if let caption = item.caption {
                            Text(caption)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .tag(item.id)
                }
            }
            .tabViewStyle(.page)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .onAppear {
                selectedId = initialItemId
            }
        }
    }
}
