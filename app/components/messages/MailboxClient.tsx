"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Lock,
  Mail,
  Megaphone,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  User,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  MailboxContextDTO,
  MailboxThreadDetailDTO,
  MailboxThreadSummaryDTO,
  PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";
import type { MessageReplyPolicy, MessageThreadKind } from "@/db/schema/messaging";
import {
  claimSignupSlotAction,
  createMailboxThreadAction,
  getMailboxBootstrapAction,
  getThreadDetailAction,
  replyToMailboxThreadAction,
  toggleThreadArchiveAction,
  toggleThreadPinAction,
  unclaimSignupSlotAction,
} from "@/app/actions/messaging";
import { formatAttachmentSize } from "@/app/lib/messaging-helpers";
import PhotoLightboxModal from "@/app/components/PhotoLightboxModal";
import { isPreviewableImageType } from "@/app/lib/parent-qa-helpers";

type FilterTab = "all" | "unread" | "direct" | "announcements" | "signups" | "archived";

interface MailboxClientProps {
  tenant: string;
  initialContext: MailboxContextDTO;
  initialThreads: MailboxThreadSummaryDTO[];
  initialUnreadCount: number;
}

interface DraftSlot {
  label: string;
  slotDate: string;
  slotTime: string;
  capacity: number;
  notes: string;
}

function formatRelativeTime(iso: string): string {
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

function formatFullTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getKindBadge(kind: MessageThreadKind) {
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

export default function MailboxClient({
  tenant,
  initialContext,
  initialThreads,
  initialUnreadCount,
}: MailboxClientProps) {
  const [context] = useState<MailboxContextDTO>(initialContext);
  const [threads, setThreads] = useState<MailboxThreadSummaryDTO[]>(initialThreads);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedThreadId, setSelectedThreadId] = useState<number | null>(null);
  const [threadDetail, setThreadDetail] = useState<MailboxThreadDetailDTO | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{
    previewUrl: string;
    downloadUrl: string;
    fileName: string;
  } | null>(null);

  // Reply state
  const [replyBody, setReplyBody] = useState("");
  const [replyTargetParentId, setReplyTargetParentId] = useState<number | null>(null);
  const [replyTargetParentName, setReplyTargetParentName] = useState<string | null>(null);
  const [replyAttachments, setReplyAttachments] = useState<PendingAttachmentInput[]>([]);
  const [uploadingReplyFile, setUploadingReplyFile] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);

  // Signup claim note state per slot
  const [slotNotes, setSlotNotes] = useState<Record<number, string>>({});
  const [slotStudentIds, setSlotStudentIds] = useState<Record<number, string>>({});
  const [busySlotId, setBusySlotId] = useState<number | null>(null);

  // Compose modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<"direct" | "announcement" | "signup">(
    "direct"
  );
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeRecipientId, setComposeRecipientId] = useState<string>("");
  const [composeAudience, setComposeAudience] = useState<
    "class" | "production" | "all_families" | "staff_only"
  >("class");
  const [composeClassId, setComposeClassId] = useState<string>("");
  const [composeProductionId, setComposeProductionId] = useState<string>("");
  const [composeStudentId, setComposeStudentId] = useState<string>("");
  const [composeReplyPolicy, setComposeReplyPolicy] =
    useState<MessageReplyPolicy>("private_replies_only");
  const [composeSendEmail, setComposeSendEmail] = useState(false);
  const [composeAttachments, setComposeAttachments] = useState<PendingAttachmentInput[]>([]);
  const [uploadingComposeFile, setUploadingComposeFile] = useState(false);
  const composeFileInputRef = useRef<HTMLInputElement | null>(null);

  // Embedded signup sheet builder state (staff)
  const [includeSignupSheet, setIncludeSignupSheet] = useState(false);
  const [sheetTitle, setSheetTitle] = useState("");
  const [sheetDescription, setSheetDescription] = useState("");
  const [sheetAllowMultiple, setSheetAllowMultiple] = useState(true);
  const [sheetClosesAt, setSheetClosesAt] = useState("");
  const [draftSlots, setDraftSlots] = useState<DraftSlot[]>([
    { label: "", slotDate: "", slotTime: "", capacity: 2, notes: "" },
  ]);

  const [submittingCompose, setSubmittingCompose] = useState(false);
  const [statusToast, setStatusToast] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);

  const isStaff = context.viewer.persona === "staff";
  const isStudent = context.viewer.persona === "student";

  const showToast = (type: "error" | "success", message: string) => {
    setStatusToast({ type, message });
    setTimeout(() => {
      setStatusToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const refreshThreads = async (keepSelectedId?: number | null) => {
    const res = await getMailboxBootstrapAction(tenant);
    if (res.ok) {
      setThreads(res.threads);
      setUnreadCount(res.unreadCount);
      const targetId = keepSelectedId !== undefined ? keepSelectedId : selectedThreadId;
      if (targetId) {
        const detailRes = await getThreadDetailAction(tenant, targetId);
        if (detailRes.ok) {
          setThreadDetail(detailRes.detail);
        }
      }
    }
  };

  const handleSelectThread = async (threadId: number) => {
    setSelectedThreadId(threadId);
    setLoadingDetail(true);
    setReplyBody("");
    setReplyAttachments([]);
    setReplyTargetParentId(null);
    setReplyTargetParentName(null);

    const res = await getThreadDetailAction(tenant, threadId);
    setLoadingDetail(false);
    if (!res.ok) {
      showToast("error", res.error);
      return;
    }
    setThreadDetail(res.detail);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, isUnread: false } : t))
    );
    setUnreadCount((prev) => {
      const wasUnread = threads.find((t) => t.id === threadId)?.isUnread;
      return wasUnread ? Math.max(0, prev - 1) : prev;
    });
  };

  const uploadSecureFile = async (
    file: File,
    onSuccess: (att: PendingAttachmentInput) => void,
    setBusy: (b: boolean) => void
  ) => {
    setBusy(true);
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
        showToast("error", presignData.error || "Could not prepare secure upload.");
        return;
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": presignData.contentType },
        body: file,
      });
      if (!putRes.ok) {
        showToast("error", "Secure upload to cloud storage failed.");
        return;
      }

      onSuccess({
        objectKey: presignData.objectKey,
        fileName: presignData.fileName,
        contentType: presignData.contentType,
        sizeBytes: presignData.sizeBytes,
      });
      showToast("success", `Attached ${presignData.fileName} securely.`);
    } catch {
      showToast("error", "Upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!threadDetail) return;
    if (!replyBody.trim() && replyAttachments.length === 0) return;

    setSendingReply(true);
    const res = await replyToMailboxThreadAction(tenant, {
      threadId: threadDetail.thread.id,
      body: replyBody,
      targetParentPersonId: replyTargetParentId,
      attachments: replyAttachments,
    });
    setSendingReply(false);

    if (!res.ok) {
      showToast("error", res.error);
      return;
    }

    setReplyBody("");
    setReplyAttachments([]);
    setReplyTargetParentId(null);
    setReplyTargetParentName(null);
    await refreshThreads(threadDetail.thread.id);
  };

  const handleToggleSignupSlot = async (slotId: number, currentlyClaimed: boolean) => {
    if (!threadDetail) return;
    setBusySlotId(slotId);
    const res = currentlyClaimed
      ? await unclaimSignupSlotAction(tenant, slotId)
      : await claimSignupSlotAction(tenant, slotId, {
          note: slotNotes[slotId] || "",
          studentPersonId: slotStudentIds[slotId] ? Number(slotStudentIds[slotId]) : null,
        });
    setBusySlotId(null);

    if (!res.ok) {
      showToast("error", res.error);
      return;
    }

    showToast(
      "success",
      currentlyClaimed ? "Spot released." : "Signed up! Thank you for helping."
    );
    await refreshThreads(threadDetail.thread.id);
  };

  const handleToggleArchive = async () => {
    if (!threadDetail) return;
    const nextArchived = !threadDetail.thread.isArchived;
    const res = await toggleThreadArchiveAction(
      tenant,
      threadDetail.thread.id,
      nextArchived
    );
    if (!res.ok) {
      showToast("error", res.error);
      return;
    }
    showToast("success", nextArchived ? "Moved to archive." : "Restored to inbox.");
    await refreshThreads(threadDetail.thread.id);
  };

  const handleTogglePin = async () => {
    if (!threadDetail) return;
    const nextPinned = !threadDetail.thread.isPinned;
    const res = await toggleThreadPinAction(tenant, threadDetail.thread.id, nextPinned);
    if (!res.ok) {
      showToast("error", res.error);
      return;
    }
    await refreshThreads(threadDetail.thread.id);
  };

  const resetComposeForm = () => {
    setComposeMode("direct");
    setComposeSubject("");
    setComposeBody("");
    setComposeRecipientId("");
    setComposeAudience("class");
    setComposeClassId("");
    setComposeProductionId("");
    setComposeStudentId("");
    setComposeReplyPolicy("private_replies_only");
    setComposeSendEmail(false);
    setComposeAttachments([]);
    setIncludeSignupSheet(false);
    setSheetTitle("");
    setSheetDescription("");
    setSheetAllowMultiple(true);
    setSheetClosesAt("");
    setDraftSlots([{ label: "", slotDate: "", slotTime: "", capacity: 2, notes: "" }]);
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeSubject.trim() || !composeBody.trim()) {
      showToast("error", "Please enter both a subject and message.");
      return;
    }

    let kind: MessageThreadKind = "direct";
    let audienceType: "direct" | "class" | "production" | "all_families" | "staff_only" =
      "direct";

    if (isStaff && composeMode !== "direct") {
      audienceType = composeAudience;
      if (composeMode === "signup") {
        kind = "signup_sheet";
      } else if (composeAudience === "class") {
        kind = "class_announcement";
      } else if (composeAudience === "production") {
        kind = "production_announcement";
      } else {
        kind = "org_announcement";
      }
    }

    const useSheet = isStaff && (composeMode === "signup" || includeSignupSheet);
    const cleanedSlots = draftSlots
      .filter((s) => s.label.trim())
      .map((s) => ({
        label: s.label.trim(),
        slotDate: s.slotDate.trim() || undefined,
        slotTime: s.slotTime.trim() || undefined,
        capacity: Math.max(1, Number(s.capacity) || 1),
        notes: s.notes.trim() || undefined,
      }));

    if (useSheet && (!sheetTitle.trim() || cleanedSlots.length === 0)) {
      showToast("error", "Add a signup sheet title and at least one slot.");
      return;
    }

    setSubmittingCompose(true);
    const res = await createMailboxThreadAction(tenant, {
      kind,
      replyPolicy: kind === "direct" ? "open_two_way" : composeReplyPolicy,
      subject: composeSubject.trim(),
      body: composeBody.trim(),
      recipientPersonIds:
        kind === "direct" && composeRecipientId ? [Number(composeRecipientId)] : [],
      audienceType,
      classId: composeClassId ? Number(composeClassId) : null,
      productionId: composeProductionId ? Number(composeProductionId) : null,
      studentPersonId: composeStudentId ? Number(composeStudentId) : null,
      attachments: composeAttachments,
      signupSheet: useSheet
        ? {
            title: sheetTitle.trim(),
            description: sheetDescription.trim() || undefined,
            allowMultipleSlotsPerFamily: sheetAllowMultiple,
            closesAt: sheetClosesAt ? new Date(sheetClosesAt).toISOString() : null,
            slots: cleanedSlots,
          }
        : null,
      sendEmailNotification: isStaff && composeSendEmail,
    });
    setSubmittingCompose(false);

    if (!res.ok) {
      showToast("error", res.error);
      return;
    }

    setComposeOpen(false);
    resetComposeForm();
    showToast("success", "Message sent.");
    await refreshThreads(res.threadId);
    await handleSelectThread(res.threadId);
  };

  // Filtered threads
  const filteredThreads = useMemo(() => {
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
  }, [threads, filter, searchQuery]);

  // For parents picking a class, highlight the class teacher at top of coordinator dropdown
  const selectedClassTeacherId = useMemo(() => {
    if (!composeClassId) return null;
    const cls = context.classes.find((c) => String(c.id) === composeClassId);
    return cls?.teacherId ?? null;
  }, [composeClassId, context.classes]);

  const sortedCoordinatorsForParent = useMemo(() => {
    if (!selectedClassTeacherId) return context.coordinatorContacts;
    return [...context.coordinatorContacts].sort((a, b) => {
      if (a.id === selectedClassTeacherId) return -1;
      if (b.id === selectedClassTeacherId) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [context.coordinatorContacts, selectedClassTeacherId]);

  return (
    <div className="h-[calc(100dvh-4rem)] flex flex-col bg-zinc-950 text-white overflow-hidden">
      {/* Toast Banner */}
      {statusToast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border text-xs font-bold shadow-2xl flex items-center gap-2 ${
            statusToast.type === "error"
              ? "bg-red-950/95 border-red-500/40 text-red-200"
              : "bg-emerald-950/95 border-emerald-500/40 text-emerald-200"
          }`}
        >
          <span>{statusToast.message}</span>
          <button onClick={() => setStatusToast(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Top Header Bar */}
      <div className="shrink-0 px-4 lg:px-6 py-3.5 border-b border-white/10 bg-zinc-900/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Mail size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-black tracking-tight text-white">
                Family &amp; Coordinator Mailbox
              </h1>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-blue-500 text-white text-[10px] font-black">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck size={12} className="text-emerald-400 shrink-0" />
              {isStudent
                ? "Read-only class & show bulletins • Direct messaging is between parents and coordinators"
                : "Safe adult-to-coordinator messaging, volunteer signup sheets & private encrypted attachments"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isStudent && (
            <button
              onClick={() => {
                resetComposeForm();
                setComposeOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors shadow-lg shadow-blue-600/20"
            >
              <Plus size={15} />
              {isStaff ? "New Message / Sheet" : "Message Coordinator"}
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Pane Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANE: Thread List */}
        <aside
          className={`w-full lg:w-[360px] xl:w-[400px] shrink-0 border-r border-white/10 flex flex-col bg-zinc-900/30 ${
            selectedThreadId ? "hidden lg:flex" : "flex"
          }`}
        >
          {/* Search & Filter Pills */}
          <div className="p-3 border-b border-white/10 space-y-2.5">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages, classes, students..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/60"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 custom-scrollbar">
              {(
                [
                  { id: "all", label: "Inbox" },
                  { id: "unread", label: "Unread" },
                  { id: "direct", label: "Direct" },
                  { id: "announcements", label: "Bulletins" },
                  { id: "signups", label: "Signups" },
                  { id: "archived", label: "Archive" },
                ] as { id: FilterTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                    filter === tab.id
                      ? "bg-blue-600 text-white"
                      : "bg-zinc-900/80 text-zinc-400 hover:text-white hover:bg-zinc-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Thread Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center">
                <Mail size={28} className="mx-auto text-zinc-700 mb-3" />
                <p className="text-sm font-bold text-zinc-300">No messages here</p>
                <p className="text-xs text-zinc-500 mt-1">
                  {isStudent
                    ? "Class and cast announcements from your coordinators will appear here."
                    : "Start a conversation with a coordinator or send a class signup sheet."}
                </p>
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isSelected = t.id === selectedThreadId;
                const badge = getKindBadge(t.kind);
                return (
                  <button
                    key={t.id}
                    onClick={() => handleSelectThread(t.id)}
                    className={`w-full text-left p-3.5 transition-colors hover:bg-white/[0.04] ${
                      isSelected ? "bg-blue-500/10 border-l-2 border-l-blue-500" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {t.isUnread && (
                          <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                        )}
                        {t.isPinned && (
                          <Pin size={11} className="text-amber-400 shrink-0" />
                        )}
                        <span className="text-xs font-bold text-zinc-300 truncate">
                          {t.counterpartyLabel}
                        </span>
                      </div>
                      <span className="text-[10px] text-zinc-500 shrink-0">
                        {formatRelativeTime(t.lastMessageAt)}
                      </span>
                    </div>

                    <div
                      className={`text-sm truncate ${
                        t.isUnread ? "font-black text-white" : "font-semibold text-zinc-200"
                      }`}
                    >
                      {t.subject}
                    </div>

                    <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">
                      {t.lastMessagePreview}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badge.color}`}
                      >
                        {badge.label}
                      </span>
                      {t.studentName && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-300">
                          Re: {t.studentName}
                        </span>
                      )}
                      {t.attachmentCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-300">
                          <Paperclip size={10} />
                          {t.attachmentCount}
                        </span>
                      )}
                      {t.hasSignupSheet && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300">
                          <ClipboardList size={10} />
                          {t.signupFilledCount}/{t.signupTotalCapacity} spots
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Thread Detail */}
        <section
          className={`flex-1 flex flex-col min-w-0 bg-zinc-950 ${
            selectedThreadId ? "flex" : "hidden lg:flex"
          }`}
        >
          {!selectedThreadId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center text-blue-400 mb-4">
                <Mail size={26} />
              </div>
              <h2 className="text-base font-bold text-white">Select a conversation</h2>
              <p className="text-xs text-zinc-400 max-w-sm mt-1.5">
                View class announcements, claim volunteer signup sheet spots, download
                secure attachments, or message a coordinator directly.
              </p>
            </div>
          ) : loadingDetail || !threadDetail ? (
            <div className="flex-1 flex items-center justify-center text-xs text-zinc-400">
              Loading conversation...
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="shrink-0 px-4 lg:px-6 py-3.5 border-b border-white/10 bg-zinc-900/50 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    onClick={() => setSelectedThreadId(null)}
                    className="lg:hidden mt-0.5 p-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white"
                    aria-label="Back to inbox"
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-black text-white truncate">
                      {threadDetail.thread.subject}
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          getKindBadge(threadDetail.thread.kind).color
                        }`}
                      >
                        {getKindBadge(threadDetail.thread.kind).label}
                      </span>
                      {threadDetail.thread.className && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-300">
                          Class: {threadDetail.thread.className}
                        </span>
                      )}
                      {threadDetail.thread.productionTitle && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-300">
                          Show: {threadDetail.thread.productionTitle}
                        </span>
                      )}
                      {threadDetail.thread.studentName && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-300">
                          Student: {threadDetail.thread.studentName}
                        </span>
                      )}
                      {threadDetail.thread.replyPolicy === "private_replies_only" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          <Lock size={10} />
                          Private replies to coordinator only
                        </span>
                      )}
                      {threadDetail.thread.replyPolicy === "announcement_no_replies" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                          <Megaphone size={10} />
                          Read-only announcement
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isStaff && (
                    <button
                      onClick={handleTogglePin}
                      title={threadDetail.thread.isPinned ? "Unpin" : "Pin to top"}
                      className={`p-2 rounded-lg border text-xs transition-colors ${
                        threadDetail.thread.isPinned
                          ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                          : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
                      }`}
                    >
                      <Pin size={14} />
                    </button>
                  )}
                  <button
                    onClick={handleToggleArchive}
                    title={threadDetail.thread.isArchived ? "Unarchive" : "Archive"}
                    className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white transition-colors"
                  >
                    <Archive size={14} />
                  </button>
                </div>
              </div>

              {/* Scrollable Conversation + Signup Sheets */}
              <div className="flex-1 overflow-y-auto px-4 lg:px-6 py-5 space-y-5 custom-scrollbar">
                {/* Embedded Signup Sheets */}
                {threadDetail.signupSheets.map((sheet) => {
                  const totalSpots = sheet.slots.reduce(
                    (acc, sl) => acc + Math.max(1, sl.capacity),
                    0
                  );
                  const filledSpots = sheet.slots.reduce(
                    (acc, sl) => acc + sl.claims.length,
                    0
                  );
                  const pct =
                    totalSpots > 0 ? Math.min(100, Math.round((filledSpots / totalSpots) * 100)) : 0;
                  const isClosed = sheet.isClosed;

                  return (
                    <div
                      key={sheet.id}
                      className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4 lg:p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-emerald-400 text-[11px] font-black uppercase tracking-wider">
                            <ClipboardList size={14} />
                            Interactive Signup Sheet
                            {isClosed && (
                              <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px]">
                                Closed
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-black text-white mt-0.5">
                            {sheet.title}
                          </h3>
                          {sheet.description && (
                            <p className="text-xs text-zinc-300 mt-1">{sheet.description}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-black text-emerald-300">
                            {filledSpots} / {totalSpots} filled
                          </div>
                          {sheet.closesAt && (
                            <div className="text-[10px] text-zinc-400 mt-0.5">
                              Closes {formatFullTimestamp(sheet.closesAt)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {/* Slots */}
                      <div className="space-y-2.5">
                        {sheet.slots.map((slot) => {
                          const spotsLeft = Math.max(0, slot.capacity - slot.claims.length);
                          const isFull = spotsLeft === 0;
                          const isBusy = busySlotId === slot.id;

                          return (
                            <div
                              key={slot.id}
                              className="rounded-xl border border-white/10 bg-zinc-900/80 p-3.5 flex flex-col gap-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <div className="text-sm font-bold text-white flex items-center gap-2">
                                    {slot.label}
                                    {slot.claimedByViewer && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                        <CheckCircle2 size={11} />
                                        You&apos;re signed up
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-zinc-400">
                                    {slot.slotDate && (
                                      <span className="inline-flex items-center gap-1">
                                        <Calendar size={11} />
                                        {slot.slotDate}
                                      </span>
                                    )}
                                    {slot.slotTime && (
                                      <span className="inline-flex items-center gap-1">
                                        <Clock size={11} />
                                        {slot.slotTime}
                                      </span>
                                    )}
                                    <span
                                      className={
                                        isFull ? "text-zinc-500 font-bold" : "text-emerald-400 font-bold"
                                      }
                                    >
                                      {isFull
                                        ? `Full (${slot.claims.length}/${slot.capacity})`
                                        : `${spotsLeft} of ${slot.capacity} spots open`}
                                    </span>
                                  </div>
                                  {slot.notes && (
                                    <p className="text-xs text-zinc-400 mt-1">{slot.notes}</p>
                                  )}
                                </div>

                                {!isStudent && (
                                  <button
                                    disabled={
                                      isBusy ||
                                      Boolean(isClosed) ||
                                      (!slot.claimedByViewer && isFull)
                                    }
                                    onClick={() =>
                                      handleToggleSignupSlot(slot.id, slot.claimedByViewer)
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-40 ${
                                      slot.claimedByViewer
                                        ? "bg-zinc-800 hover:bg-red-500/20 hover:text-red-300 text-zinc-300 border border-white/10"
                                        : "bg-emerald-600 hover:bg-emerald-500 text-white"
                                    }`}
                                  >
                                    {isBusy
                                      ? "Saving..."
                                      : slot.claimedByViewer
                                        ? "Release Spot"
                                        : "Sign Up"}
                                  </button>
                                )}
                              </div>

                              {/* Optional note & child selector before claiming */}
                              {!isStudent && !slot.claimedByViewer && !isFull && !isClosed && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <input
                                    type="text"
                                    value={slotNotes[slot.id] || ""}
                                    onChange={(e) =>
                                      setSlotNotes((prev) => ({
                                        ...prev,
                                        [slot.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Optional note (e.g. bringing gluten-free snacks)..."
                                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white placeholder:text-zinc-500"
                                  />
                                  {context.children.length > 0 && (
                                    <select
                                      value={slotStudentIds[slot.id] || ""}
                                      onChange={(e) =>
                                        setSlotStudentIds((prev) => ({
                                          ...prev,
                                          [slot.id]: e.target.value,
                                        }))
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-zinc-200"
                                    >
                                      <option value="">Student (optional)</option>
                                      {context.children.map((ch) => (
                                        <option key={ch.id} value={ch.id}>
                                          {ch.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              )}

                              {/* Existing claims */}
                              {slot.claims.length > 0 && (
                                <div className="pt-2 border-t border-white/5 flex flex-wrap gap-1.5">
                                  {slot.claims.map((c) => (
                                    <span
                                      key={c.id}
                                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-950 border border-white/10 text-[11px] text-zinc-300"
                                    >
                                      <User size={11} className="text-emerald-400" />
                                      <span className="font-semibold">{c.personName}</span>
                                      {c.studentName && (
                                        <span className="text-zinc-500">
                                          ({c.studentName})
                                        </span>
                                      )}
                                      {c.note && (
                                        <span className="text-zinc-400 italic">
                                          &ldquo;{c.note}&rdquo;
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Message Bubbles */}
                <div className="space-y-3">
                  {threadDetail.messages.map((msg) => {
                    const isMine = msg.senderPersonId === context.viewer.id;
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-2xl border p-4 ${
                          msg.isPrivateReply
                            ? "bg-amber-950/15 border-amber-500/30"
                            : isMine
                              ? "bg-blue-950/25 border-blue-500/30"
                              : "bg-zinc-900/70 border-white/10"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-white">
                              {msg.senderName}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                msg.senderPersona === "staff"
                                  ? "bg-blue-500/15 text-blue-300"
                                  : "bg-zinc-800 text-zinc-300"
                              }`}
                            >
                              {msg.senderPersona === "staff" ? "Coordinator / Staff" : "Parent"}
                            </span>
                            {msg.isPrivateReply && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300">
                                <Lock size={10} />
                                Private Reply
                                {isStaff && msg.visibleToPersonName
                                  ? ` (${msg.visibleToPersonName})`
                                  : ""}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {isStaff &&
                              msg.isPrivateReply &&
                              msg.senderPersonId &&
                              msg.senderPersona !== "staff" && (
                                <button
                                  onClick={() => {
                                    setReplyTargetParentId(msg.senderPersonId);
                                    setReplyTargetParentName(msg.senderName);
                                  }}
                                  className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline"
                                >
                                  Reply Privately
                                </button>
                              )}
                            <span className="text-[10px] text-zinc-500">
                              {formatFullTimestamp(msg.createdAt)}
                            </span>
                          </div>
                        </div>

                        <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
                          {msg.body}
                        </p>

                        {/* Secure Attachments */}
                        {msg.attachments.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap gap-2">
                            {msg.attachments.map((att) => {
                              const inlineUrl = `/api/messages/attachments/${att.id}?tenant=${encodeURIComponent(
                                tenant
                              )}`;
                              const downloadUrl = `${inlineUrl}&download=1`;
                              const isImage = isPreviewableImageType(
                                att.contentType,
                                att.fileName
                              );

                              if (isImage) {
                                return (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={() =>
                                      setPreviewAttachment({
                                        previewUrl: inlineUrl,
                                        downloadUrl,
                                        fileName: att.fileName,
                                      })
                                    }
                                    className="inline-flex items-center gap-2.5 p-2 pr-3 rounded-xl bg-zinc-950/90 hover:bg-zinc-800 border border-white/10 transition-colors group text-left"
                                    title={`Preview ${att.fileName}`}
                                  >
                                    <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                                      <img
                                        src={inlineUrl}
                                        alt={att.fileName}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                      />
                                      <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                        <ZoomIn size={14} />
                                      </span>
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-white truncate max-w-[200px] flex items-center gap-1">
                                        <Lock size={10} className="text-emerald-400 shrink-0" />
                                        {att.fileName}
                                      </div>
                                      <div className="text-[10px] text-zinc-400">
                                        {formatAttachmentSize(att.sizeBytes)} • Click to preview
                                      </div>
                                    </div>
                                  </button>
                                );
                              }

                              return (
                                <a
                                  key={att.id}
                                  href={downloadUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-zinc-950/90 hover:bg-zinc-800 border border-white/10 transition-colors group"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                                    <FileText size={14} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate max-w-[200px] flex items-center gap-1">
                                      <Lock size={10} className="text-emerald-400 shrink-0" />
                                      {att.fileName}
                                    </div>
                                    <div className="text-[10px] text-zinc-500">
                                      {formatAttachmentSize(att.sizeBytes)} • Private Secure File
                                    </div>
                                  </div>
                                  <Download
                                    size={14}
                                    className="text-zinc-500 group-hover:text-white shrink-0"
                                  />
                                </a>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Reply Composer Footer */}
              <div className="shrink-0 p-3 lg:p-4 border-t border-white/10 bg-zinc-900/60">
                {!threadDetail.canReply ? (
                  <div className="rounded-xl bg-zinc-900 border border-white/10 px-4 py-3 text-xs text-zinc-400 flex items-center gap-2">
                    <Lock size={14} className="text-amber-400 shrink-0" />
                    <span>{threadDetail.replyDisabledReason}</span>
                  </div>
                ) : (
                  <form onSubmit={handleSendReply} className="space-y-2.5">
                    {threadDetail.replyWillBePrivate && (
                      <div className="text-[11px] text-emerald-300 flex items-center gap-1.5 font-semibold">
                        <Lock size={12} />
                        Your reply goes privately to the coordinator — other parents and students will not see it.
                      </div>
                    )}

                    {isStaff && replyTargetParentId && (
                      <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Lock size={12} />
                          Replying privately to {replyTargetParentName}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTargetParentId(null);
                            setReplyTargetParentName(null);
                          }}
                          className="text-amber-300 hover:text-white"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}

                    {replyAttachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {replyAttachments.map((att, idx) => (
                          <span
                            key={att.objectKey}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 border border-white/10 text-xs text-zinc-200"
                          >
                            <Lock size={11} className="text-emerald-400" />
                            <span className="truncate max-w-[160px]">{att.fileName}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setReplyAttachments((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="text-zinc-400 hover:text-red-400"
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-end gap-2">
                      <input
                        ref={replyFileInputRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) {
                            uploadSecureFile(
                              file,
                              (att) => setReplyAttachments((prev) => [...prev, att]),
                              setUploadingReplyFile
                            );
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingReplyFile}
                        onClick={() => replyFileInputRef.current?.click()}
                        title="Attach secure file (PDF, image, doc, audio)"
                        className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-zinc-300 hover:text-white transition-colors shrink-0 disabled:opacity-50"
                      >
                        <Paperclip size={16} />
                      </button>

                      <textarea
                        rows={2}
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder={
                          threadDetail.replyWillBePrivate
                            ? "Write a private reply to the coordinator..."
                            : "Write a reply..."
                        }
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/60 resize-none"
                      />

                      <button
                        type="submit"
                        disabled={
                          sendingReply ||
                          uploadingReplyFile ||
                          (!replyBody.trim() && replyAttachments.length === 0)
                        }
                        className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
                      >
                        <Send size={14} />
                        {sendingReply ? "Sending..." : "Send"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* COMPOSE MODAL */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-zinc-900 border border-white/10 shadow-2xl custom-scrollbar">
            <div className="sticky top-0 z-10 px-5 py-4 bg-zinc-900 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">
                  {isStaff ? "New Mailbox Message" : "Message a Coordinator or Teacher"}
                </h2>
                <p className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                  <ShieldCheck size={12} className="text-emerald-400" />
                  {isStaff
                    ? "Reach parents securely without student-to-student messaging"
                    : "Direct messages go privately to teachers and staff coordinators"}
                </p>
              </div>
              <button
                onClick={() => setComposeOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateThread} className="p-5 space-y-4">
              {/* Staff mode selector */}
              {isStaff && (
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "direct", label: "Direct to Parent", icon: User },
                      { id: "announcement", label: "Class / Cast Bulletin", icon: Megaphone },
                      { id: "signup", label: "Signup Sheet", icon: ClipboardList },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setComposeMode(m.id);
                        if (m.id === "signup") setIncludeSignupSheet(true);
                      }}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                        composeMode === m.id
                          ? "bg-blue-600/20 border-blue-500 text-blue-300"
                          : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                      }`}
                    >
                      <m.icon size={14} />
                      {m.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Parent context selectors (child + class -> auto-highlights teacher) */}
              {!isStaff && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {context.children.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                        Regarding Student
                      </label>
                      <select
                        value={composeStudentId}
                        onChange={(e) => {
                          setComposeStudentId(e.target.value);
                          const child = context.children.find(
                            (c) => String(c.id) === e.target.value
                          );
                          if (child && child.classIds.length === 1) {
                            const cid = String(child.classIds[0]);
                            setComposeClassId(cid);
                            const cls = context.classes.find((c) => String(c.id) === cid);
                            if (cls?.teacherId) setComposeRecipientId(String(cls.teacherId));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                      >
                        <option value="">Select child (optional)</option>
                        {context.children.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {context.classes.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                        Related Class
                      </label>
                      <select
                        value={composeClassId}
                        onChange={(e) => {
                          setComposeClassId(e.target.value);
                          const cls = context.classes.find(
                            (c) => String(c.id) === e.target.value
                          );
                          if (cls?.teacherId) setComposeRecipientId(String(cls.teacherId));
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                      >
                        <option value="">General / No specific class</option>
                        {context.classes.map((cls) => (
                          <option key={cls.id} value={cls.id}>
                            {cls.name}
                            {cls.teacherName ? ` (${cls.teacherName})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Recipient / Audience picker */}
              {!isStaff || composeMode === "direct" ? (
                <div>
                  <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                    {isStaff ? "Parent or Staff Recipient *" : "Coordinator / Teacher *"}
                  </label>
                  <select
                    required
                    value={composeRecipientId}
                    onChange={(e) => setComposeRecipientId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                  >
                    <option value="">Select recipient...</option>
                    {!isStaff ? (
                      sortedCoordinatorsForParent.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.title}
                          {c.id === selectedClassTeacherId ? " ★ Class Teacher" : ""}
                        </option>
                      ))
                    ) : (
                      <>
                        <optgroup label="Parents & Guardians">
                          {context.parentContacts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.email ? ` (${p.email})` : ""}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Staff & Coordinators">
                          {context.coordinatorContacts
                            .filter((c) => c.id !== context.viewer.id)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} — {c.title}
                              </option>
                            ))}
                        </optgroup>
                      </>
                    )}
                  </select>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl bg-zinc-950/70 border border-white/10 p-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                        Audience
                      </label>
                      <select
                        value={composeAudience}
                        onChange={(e) =>
                          setComposeAudience(
                            e.target.value as
                              | "class"
                              | "production"
                              | "all_families"
                              | "staff_only"
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white"
                      >
                        <option value="class">Class Parents &amp; Teacher</option>
                        <option value="production">Production Cast Parents</option>
                        <option value="all_families">All Active Families</option>
                        <option value="staff_only">Staff &amp; Coordinators Only</option>
                      </select>
                    </div>

                    {composeAudience === "class" && (
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                          Select Class *
                        </label>
                        <select
                          required
                          value={composeClassId}
                          onChange={(e) => setComposeClassId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white"
                        >
                          <option value="">Choose class...</option>
                          {context.classes.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.name} ({cls.schedule})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {composeAudience === "production" && (
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                          Select Production *
                        </label>
                        <select
                          required
                          value={composeProductionId}
                          onChange={(e) => setComposeProductionId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white"
                        >
                          <option value="">Choose production...</option>
                          {context.productions.map((prod) => (
                            <option key={prod.id} value={prod.id}>
                              {prod.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                        Reply Policy
                      </label>
                      <select
                        value={composeReplyPolicy}
                        onChange={(e) =>
                          setComposeReplyPolicy(e.target.value as MessageReplyPolicy)
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white"
                      >
                        <option value="private_replies_only">
                          Private Replies to Coordinator Only (Procare Default)
                        </option>
                        <option value="announcement_no_replies">
                          Announcement Only (No Replies)
                        </option>
                      </select>
                    </div>

                    <label className="flex items-center gap-2.5 pt-5 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={composeSendEmail}
                        onChange={(e) => setComposeSendEmail(e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-900 text-blue-600"
                      />
                      <span>Also notify recipients by email</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Subject & Message */}
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder={
                    composeMode === "signup"
                      ? "e.g. Tech Week Snack Duty & Parent Chaperones"
                      : "e.g. Costume Fitting Reminder / Absence Note"
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">
                  Message *
                </label>
                <textarea
                  required
                  rows={4}
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Write your message here..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white placeholder:text-zinc-500 resize-y"
                />
              </div>

              {/* Staff Embedded Signup Sheet Builder */}
              {isStaff && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/10 p-3.5 space-y-3">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-bold text-emerald-300 flex items-center gap-2">
                      <ClipboardList size={14} />
                      Include Interactive Signup Sheet
                    </span>
                    <input
                      type="checkbox"
                      checked={composeMode === "signup" || includeSignupSheet}
                      disabled={composeMode === "signup"}
                      onChange={(e) => setIncludeSignupSheet(e.target.checked)}
                      className="rounded border-emerald-700 bg-zinc-900 text-emerald-500"
                    />
                  </label>

                  {(composeMode === "signup" || includeSignupSheet) && (
                    <div className="space-y-3 pt-2 border-t border-emerald-500/20">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={sheetTitle}
                          onChange={(e) => setSheetTitle(e.target.value)}
                          placeholder="Signup Sheet Title (e.g. Dress Rehearsal Snacks) *"
                          className="px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                        <input
                          type="datetime-local"
                          value={sheetClosesAt}
                          onChange={(e) => setSheetClosesAt(e.target.value)}
                          title="Optional signup deadline"
                          className="px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-zinc-300"
                        />
                      </div>

                      <input
                        type="text"
                        value={sheetDescription}
                        onChange={(e) => setSheetDescription(e.target.value)}
                        placeholder="Instructions for parents (optional)"
                        className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                      />

                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sheetAllowMultiple}
                          onChange={(e) => setSheetAllowMultiple(e.target.checked)}
                          className="rounded border-zinc-700 bg-zinc-900 text-emerald-500"
                        />
                        Allow families to sign up for multiple spots
                      </label>

                      <div className="space-y-2">
                        <div className="text-[11px] font-bold text-zinc-400 uppercase">
                          Signup Slots
                        </div>
                        {draftSlots.map((slot, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-12 gap-2 items-center bg-zinc-950/80 p-2 rounded-lg border border-white/5"
                          >
                            <input
                              type="text"
                              value={slot.label}
                              onChange={(e) =>
                                setDraftSlots((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, label: e.target.value } : s
                                  )
                                )
                              }
                              placeholder="Slot label (e.g. Water & Fruit) *"
                              className="col-span-12 sm:col-span-5 px-2.5 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={slot.slotDate}
                              onChange={(e) =>
                                setDraftSlots((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, slotDate: e.target.value } : s
                                  )
                                )
                              }
                              placeholder="Date (e.g. Fri Apr 10)"
                              className="col-span-5 sm:col-span-3 px-2.5 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={slot.slotTime}
                              onChange={(e) =>
                                setDraftSlots((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, slotTime: e.target.value } : s
                                  )
                                )
                              }
                              placeholder="Time"
                              className="col-span-4 sm:col-span-2 px-2.5 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white"
                            />
                            <input
                              type="number"
                              min={1}
                              max={99}
                              value={slot.capacity}
                              onChange={(e) =>
                                setDraftSlots((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? { ...s, capacity: Number(e.target.value) || 1 }
                                      : s
                                  )
                                )
                              }
                              title="Spots"
                              className="col-span-2 sm:col-span-1 px-2 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white text-center"
                            />
                            <button
                              type="button"
                              disabled={draftSlots.length <= 1}
                              onClick={() =>
                                setDraftSlots((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="col-span-1 text-zinc-500 hover:text-red-400 disabled:opacity-30 flex justify-center"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSlots((prev) => [
                              ...prev,
                              { label: "", slotDate: "", slotTime: "", capacity: 2, notes: "" },
                            ])
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 hover:text-emerald-300"
                        >
                          <Plus size={14} /> Add another slot
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Secure Attachments Uploader */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase flex items-center gap-1.5">
                    <Lock size={11} className="text-emerald-400" />
                    Secure Attachments (Private &amp; Authenticated Only)
                  </span>
                  <input
                    ref={composeFileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) {
                        uploadSecureFile(
                          file,
                          (att) => setComposeAttachments((prev) => [...prev, att]),
                          setUploadingComposeFile
                        );
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingComposeFile}
                    onClick={() => composeFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 disabled:opacity-50"
                  >
                    <Paperclip size={13} />
                    {uploadingComposeFile ? "Uploading..." : "Attach File"}
                  </button>
                </div>

                {composeAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {composeAttachments.map((att, idx) => (
                      <span
                        key={att.objectKey}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-zinc-200"
                      >
                        <Lock size={11} className="text-emerald-400" />
                        <span>{att.fileName}</span>
                        <span className="text-zinc-500">
                          ({formatAttachmentSize(att.sizeBytes)})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setComposeAttachments((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="text-zinc-400 hover:text-red-400"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCompose || uploadingComposeFile}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-bold text-white inline-flex items-center gap-1.5"
                >
                  <Send size={14} />
                  {submittingCompose ? "Sending..." : "Send Message"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PhotoLightboxModal
        isOpen={Boolean(previewAttachment)}
        onClose={() => setPreviewAttachment(null)}
        imageUrl={previewAttachment?.previewUrl || null}
        downloadUrl={previewAttachment?.downloadUrl || null}
        downloadFileName={previewAttachment?.fileName}
        title={previewAttachment?.fileName || "Attached Photo"}
        subtitle="Secure Attachment Preview"
      />
    </div>
  );
}
