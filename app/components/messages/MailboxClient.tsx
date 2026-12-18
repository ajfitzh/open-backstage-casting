"use client";

import React, { useMemo, useState } from "react";
import { Mail, Plus, ShieldCheck, X } from "lucide-react";
import type {
  MailboxContextDTO,
  MailboxThreadDetailDTO,
  MailboxThreadSummaryDTO,
  PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";
import {
  claimSignupSlotAction,
  getMailboxBootstrapAction,
  getThreadDetailAction,
  replyToMailboxThreadAction,
  toggleThreadArchiveAction,
  toggleThreadPinAction,
  unclaimSignupSlotAction,
} from "@/app/actions/messaging";
import PhotoLightboxModal from "@/app/components/PhotoLightboxModal";
import {
  filterMailboxThreads,
  uploadSecureAttachment,
  type FilterTab,
  type MailboxClientProps,
  type PreviewAttachment,
  type StatusToast,
} from "./mailbox/types";
import { MailboxThreadList } from "./mailbox/MailboxThreadList";
import { MailboxThreadDetail } from "./mailbox/MailboxThreadDetail";
import { MailboxComposeModal } from "./mailbox/MailboxComposeModal";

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
  const [previewAttachment, setPreviewAttachment] = useState<PreviewAttachment | null>(null);

  // Reply state
  const [replyBody, setReplyBody] = useState("");
  const [replyTargetParentId, setReplyTargetParentId] = useState<number | null>(null);
  const [replyTargetParentName, setReplyTargetParentName] = useState<string | null>(null);
  const [replyAttachments, setReplyAttachments] = useState<PendingAttachmentInput[]>([]);
  const [uploadingReplyFile, setUploadingReplyFile] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Signup claim note state per slot
  const [slotNotes, setSlotNotes] = useState<Record<number, string>>({});
  const [slotStudentIds, setSlotStudentIds] = useState<Record<number, string>>({});
  const [busySlotId, setBusySlotId] = useState<number | null>(null);

  // Compose modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [statusToast, setStatusToast] = useState<StatusToast | null>(null);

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

  const handleUploadReplyFile = async (file: File) => {
    setUploadingReplyFile(true);
    const res = await uploadSecureAttachment(tenant, file);
    setUploadingReplyFile(false);
    if (!res.ok) {
      showToast("error", res.error);
      return;
    }
    setReplyAttachments((prev) => [...prev, res.attachment]);
    showToast("success", `Attached ${res.attachment.fileName} securely.`);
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

  const handleThreadCreated = async (threadId: number) => {
    setComposeOpen(false);
    showToast("success", "Message sent.");
    await refreshThreads(threadId);
    await handleSelectThread(threadId);
  };

  const filteredThreads = useMemo(
    () => filterMailboxThreads(threads, filter, searchQuery),
    [threads, filter, searchQuery]
  );

  return (
    <div className="h-[calc(100dvh-4rem)] flex flex-col bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white overflow-hidden">
      {/* Toast Banner */}
      {statusToast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border text-xs font-bold shadow-2xl flex items-center gap-2 ${
            statusToast.type === "error"
              ? "bg-red-50 dark:bg-red-950/95 border-red-200 dark:border-red-500/40 text-red-900 dark:text-red-200"
              : "bg-emerald-50 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200"
          }`}
        >
          <span>{statusToast.message}</span>
          <button onClick={() => setStatusToast(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Top Header Bar */}
      <div className="shrink-0 px-4 lg:px-6 py-3.5 border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Mail size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-black tracking-tight text-slate-900 dark:text-white">
                Family &amp; Coordinator Mailbox
              </h1>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-blue-500 text-white text-[10px] font-black">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              {isStudent
                ? "Read-only class & show bulletins • Direct messaging is between parents and coordinators"
                : "Safe adult-to-coordinator messaging, volunteer signup sheets & private encrypted attachments"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isStudent && (
            <button
              onClick={() => setComposeOpen(true)}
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
        <MailboxThreadList
          threads={filteredThreads}
          selectedThreadId={selectedThreadId}
          filter={filter}
          onFilterChange={setFilter}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onSelectThread={handleSelectThread}
          isStudent={isStudent}
        />

        <MailboxThreadDetail
          tenant={tenant}
          context={context}
          selectedThreadId={selectedThreadId}
          threadDetail={threadDetail}
          loadingDetail={loadingDetail}
          isStaff={isStaff}
          isStudent={isStudent}
          busySlotId={busySlotId}
          slotNotes={slotNotes}
          slotStudentIds={slotStudentIds}
          replyBody={replyBody}
          replyTargetParentId={replyTargetParentId}
          replyTargetParentName={replyTargetParentName}
          replyAttachments={replyAttachments}
          uploadingReplyFile={uploadingReplyFile}
          sendingReply={sendingReply}
          onBackToInbox={() => setSelectedThreadId(null)}
          onTogglePin={handleTogglePin}
          onToggleArchive={handleToggleArchive}
          onSlotNoteChange={(slotId, value) =>
            setSlotNotes((prev) => ({ ...prev, [slotId]: value }))
          }
          onSlotStudentChange={(slotId, value) =>
            setSlotStudentIds((prev) => ({ ...prev, [slotId]: value }))
          }
          onToggleSlot={handleToggleSignupSlot}
          onSelectPrivateReplyTarget={(personId, personName) => {
            setReplyTargetParentId(personId);
            setReplyTargetParentName(personName);
          }}
          onClearReplyTarget={() => {
            setReplyTargetParentId(null);
            setReplyTargetParentName(null);
          }}
          onPreviewAttachment={setPreviewAttachment}
          onReplyBodyChange={setReplyBody}
          onRemoveReplyAttachment={(idx) =>
            setReplyAttachments((prev) => prev.filter((_, i) => i !== idx))
          }
          onUploadReplyFile={handleUploadReplyFile}
          onSendReply={handleSendReply}
        />
      </div>

      {composeOpen && (
        <MailboxComposeModal
          tenant={tenant}
          context={context}
          isStaff={isStaff}
          onClose={() => setComposeOpen(false)}
          onCreated={handleThreadCreated}
          onToast={showToast}
        />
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
