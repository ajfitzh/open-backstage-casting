import type {
  MailboxContextDTO,
  MailboxThreadSummaryDTO,
  PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";
import type { MessageThreadKind } from "@/db/schema/messaging";

export type FilterTab = "all" | "unread" | "direct" | "announcements" | "signups" | "archived";

export interface MailboxClientProps {
  tenant: string;
  initialContext: MailboxContextDTO;
  initialThreads: MailboxThreadSummaryDTO[];
  initialUnreadCount: number;
}

export interface DraftSlot {
  label: string;
  slotDate: string;
  slotTime: string;
  capacity: number;
  notes: string;
}

export interface PreviewAttachment {
  previewUrl: string;
  downloadUrl: string;
  fileName: string;
}

export interface StatusToast {
  type: "error" | "success";
  message: string;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatFullTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getKindBadge(kind: MessageThreadKind) {
  switch (kind) {
    case "direct":
      return { label: "Direct", color: "bg-blue-500/15 text-blue-300 border-blue-500/30" };
    case "class_announcement":
      return {
        label: "Class Bulletin",
        color: "bg-pink-500/15 text-pink-300 border-pink-500/30",
      };
    case "production_announcement":
      return {
        label: "Cast Bulletin",
        color: "bg-purple-500/15 text-purple-300 border-purple-500/30",
      };
    case "signup_sheet":
      return {
        label: "Signup Sheet",
        color: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    default:
      return {
        label: "Announcement",
        color: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      };
  }
}

export function filterMailboxThreads(
  threads: MailboxThreadSummaryDTO[],
  filter: FilterTab,
  searchQuery: string
): MailboxThreadSummaryDTO[] {
  const q = searchQuery.trim().toLowerCase();
  return threads.filter((t) => {
    if (filter === "archived") {
      if (!t.isArchived) return false;
    } else {
      if (t.isArchived) return false;
      if (filter === "unread" && !t.isUnread) return false;
      if (filter === "direct" && t.kind !== "direct") return false;
      if (
        filter === "announcements" &&
        t.kind !== "class_announcement" &&
        t.kind !== "production_announcement" &&
        t.kind !== "org_announcement"
      ) {
        return false;
      }
      if (filter === "signups" && !t.hasSignupSheet && t.kind !== "signup_sheet") {
        return false;
      }
    }

    if (!q) return true;
    return (
      t.subject.toLowerCase().includes(q) ||
      t.counterpartyLabel.toLowerCase().includes(q) ||
      t.lastMessagePreview.toLowerCase().includes(q) ||
      (t.className && t.className.toLowerCase().includes(q)) ||
      (t.studentName && t.studentName.toLowerCase().includes(q))
    );
  });
}

export async function uploadSecureAttachment(
  tenant: string,
  file: File
): Promise<
  { ok: true; attachment: PendingAttachmentInput } | { ok: false; error: string }
> {
  try {
    const presignRes = await fetch("/api/messages/attachments/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      }),
    });
    const presignData = await presignRes.json();
    if (!presignRes.ok) {
      return { ok: false, error: presignData.error || "Could not prepare secure upload." };
    }

    const putRes = await fetch(presignData.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": presignData.contentType },
      body: file,
    });
    if (!putRes.ok) {
      return { ok: false, error: "Secure upload to cloud storage failed." };
    }

    return {
      ok: true,
      attachment: {
        objectKey: presignData.objectKey,
        fileName: presignData.fileName,
        contentType: presignData.contentType,
        sizeBytes: presignData.sizeBytes,
      },
    };
  } catch {
    return { ok: false, error: "Upload failed. Please try again." };
  }
}
