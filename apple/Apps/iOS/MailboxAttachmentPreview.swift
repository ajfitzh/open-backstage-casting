import SwiftUI

/// Attachment picker and preview shell for mailbox threads (TASK-095).
/// Presigned upload requests use `/api/v1/mailbox/attachments/presign`.
struct MailboxAttachmentPreview: View {
    let filename: String
    let contentType: String

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: iconName)
                .font(.title3)
                .foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 2) {
                Text(filename)
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)
                Text(contentType)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
        }
        .padding(.vertical, 4)
    }

    private var iconName: String {
        if contentType.hasPrefix("image/") { return "photo" }
        if contentType == "application/pdf" { return "doc.richtext" }
        return "paperclip"
    }
}
