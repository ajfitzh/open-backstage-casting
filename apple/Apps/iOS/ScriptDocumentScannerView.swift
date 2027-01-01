import PDFKit
import SwiftUI
import VisionKit

struct ScriptDocumentScannerView: UIViewControllerRepresentable {
    var onComplete: (Data, Int) -> Void   // (pdfData, pageCount)
    var onCancel: () -> Void
    var onError: (Error) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let controller = VNDocumentCameraViewController()
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ uiViewController: VNDocumentCameraViewController, context: Context) {}

    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let parent: ScriptDocumentScannerView

        init(_ parent: ScriptDocumentScannerView) {
            self.parent = parent
        }

        func documentCameraViewController(
            _ controller: VNDocumentCameraViewController,
            didFinishWith scan: VNDocumentCameraScan
        ) {
            let pdfDocument = PDFDocument()
            for pageIndex in 0..<scan.pageCount {
                let image = scan.imageOfPage(at: pageIndex)
                if let page = PDFPage(image: image) {
                    pdfDocument.insert(page, at: pageIndex)
                }
            }

            if let data = pdfDocument.dataRepresentation() {
                parent.onComplete(data, scan.pageCount)
            } else {
                parent.onError(
                    NSError(
                        domain: "ScriptScanner",
                        code: -1,
                        userInfo: [NSLocalizedDescriptionKey: "Failed to build PDF from scanned pages."]
                    )
                )
            }
        }

        func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
            parent.onCancel()
        }

        func documentCameraViewController(
            _ controller: VNDocumentCameraViewController,
            didFailWithError error: Error
        ) {
            parent.onError(error)
        }
    }
}
