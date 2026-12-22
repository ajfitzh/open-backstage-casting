"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ClipboardList,
  Lock,
  Megaphone,
  Paperclip,
  Send,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import type {
  MailboxContextDTO,
  PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";
import type { MessageReplyPolicy, MessageThreadKind } from "@/db/schema/messaging";
import { createMailboxThreadAction } from "@/app/actions/messaging";
import { formatAttachmentSize } from "@/app/lib/messaging-helpers";
import { uploadSecureAttachment, type DraftSlot } from "./types";
import { SignupSheetBuilder } from "./SignupSheetBuilder";

interface MailboxComposeModalProps {
  tenant: string;
  context: MailboxContextDTO;
  isStaff: boolean;
  onClose: () => void;
  onCreated: (threadId: number) => Promise<void>;
  onToast: (type: "error" | "success", message: string) => void;
}

export function MailboxComposeModal({
  tenant,
  context,
  isStaff,
  onClose,
  onCreated,
  onToast,
}: MailboxComposeModalProps) {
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
  const [composeSendSms, setComposeSendSms] = useState(false);
  const [composeAttachments, setComposeAttachments] = useState<PendingAttachmentInput[]>([]);
  const [uploadingComposeFile, setUploadingComposeFile] = useState(false);
  const composeFileInputRef = useRef<HTMLInputElement | null>(null);

  const [includeSignupSheet, setIncludeSignupSheet] = useState(false);
  const [sheetTitle, setSheetTitle] = useState("");
  const [sheetDescription, setSheetDescription] = useState("");
  const [sheetAllowMultiple, setSheetAllowMultiple] = useState(true);
  const [sheetClosesAt, setSheetClosesAt] = useState("");
  const [draftSlots, setDraftSlots] = useState<DraftSlot[]>([
    { label: "", slotDate: "", slotTime: "", capacity: 2, notes: "" },
  ]);
  const [submittingCompose, setSubmittingCompose] = useState(false);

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

  const handleUploadFile = async (file: File) => {
    setUploadingComposeFile(true);
    const res = await uploadSecureAttachment(tenant, file);
    setUploadingComposeFile(false);
    if (!res.ok) {
      onToast("error", res.error);
      return;
    }
    setComposeAttachments((prev) => [...prev, res.attachment]);
    onToast("success", `Attached ${res.attachment.fileName} securely.`);
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeSubject.trim() || !composeBody.trim()) {
      onToast("error", "Please enter both a subject and message.");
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
      onToast("error", "Add a signup sheet title and at least one slot.");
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
      sendSmsNotification: isStaff && composeSendSms,
    });
    setSubmittingCompose(false);

    if (!res.ok) {
      onToast("error", res.error);
      return;
    }

    await onCreated(res.threadId);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 shadow-2xl custom-scrollbar">
        <div className="sticky top-0 z-10 px-5 py-4 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              {isStaff ? "New Mailbox Message" : "Message a Coordinator or Teacher"}
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
              <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400" />
              {isStaff
                ? "Reach parents securely without student-to-student messaging"
                : "Direct messages go privately to teachers and staff coordinators"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleCreateThread} className="p-5 space-y-4">
          {/* Staff mode selector */}
          {isStaff && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                      ? "bg-blue-600/20 border-blue-500 text-blue-700 dark:text-blue-300"
                      : "bg-slate-50 dark:bg-zinc-950 border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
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
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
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
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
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
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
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
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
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
              <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
                {isStaff ? "Parent or Staff Recipient *" : "Coordinator / Teacher *"}
              </label>
              <select
                required
                value={composeRecipientId}
                onChange={(e) => setComposeRecipientId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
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
            <div className="space-y-3 rounded-xl bg-slate-50 dark:bg-zinc-950/70 border border-slate-200 dark:border-white/10 p-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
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
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
                  >
                    <option value="class">Class Parents &amp; Teacher</option>
                    <option value="production">Production Cast Parents</option>
                    <option value="all_families">All Active Families</option>
                    <option value="staff_only">Staff &amp; Coordinators Only</option>
                  </select>
                </div>

                {composeAudience === "class" && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
                      Select Class *
                    </label>
                    <select
                      required
                      value={composeClassId}
                      onChange={(e) => setComposeClassId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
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
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
                      Select Production *
                    </label>
                    <select
                      required
                      value={composeProductionId}
                      onChange={(e) => setComposeProductionId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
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
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
                    Reply Policy
                  </label>
                  <select
                    value={composeReplyPolicy}
                    onChange={(e) =>
                      setComposeReplyPolicy(e.target.value as MessageReplyPolicy)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white"
                  >
                    <option value="private_replies_only">
                      Private Replies to Coordinator Only (Procare Default)
                    </option>
                    <option value="announcement_no_replies">
                      Announcement Only (No Replies)
                    </option>
                  </select>
                </div>

                <div className="space-y-2 pt-4">
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={composeSendEmail}
                      onChange={(e) => setComposeSendEmail(e.target.checked)}
                      className="rounded border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-blue-600"
                    />
                    <span>Also notify recipients by email</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={composeSendSms}
                      onChange={(e) => setComposeSendSms(e.target.checked)}
                      className="rounded border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-blue-600"
                    />
                    <span>Also send as SMS (opted-in recipients only)</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Subject & Message */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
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
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase mb-1">
              Message *
            </label>
            <textarea
              required
              rows={4}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your message here..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400 resize-y"
            />
          </div>

          {/* Staff Embedded Signup Sheet Builder */}
          {isStaff && (
            <SignupSheetBuilder
              composeMode={composeMode}
              includeSignupSheet={includeSignupSheet}
              onIncludeSignupSheetChange={setIncludeSignupSheet}
              sheetTitle={sheetTitle}
              onSheetTitleChange={setSheetTitle}
              sheetDescription={sheetDescription}
              onSheetDescriptionChange={setSheetDescription}
              sheetAllowMultiple={sheetAllowMultiple}
              onSheetAllowMultipleChange={setSheetAllowMultiple}
              sheetClosesAt={sheetClosesAt}
              onSheetClosesAtChange={setSheetClosesAt}
              draftSlots={draftSlots}
              onDraftSlotsChange={setDraftSlots}
            />
          )}

          {/* Secure Attachments Uploader */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase flex items-center gap-1.5">
                <Lock size={11} className="text-emerald-600 dark:text-emerald-400" />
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
                    handleUploadFile(file);
                  }
                }}
              />
              <button
                type="button"
                disabled={uploadingComposeFile}
                onClick={() => composeFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 disabled:opacity-50"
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-zinc-200"
                  >
                    <Lock size={11} className="text-emerald-600 dark:text-emerald-400" />
                    <span>{att.fileName}</span>
                    <span className="text-slate-500 dark:text-zinc-500">
                      ({formatAttachmentSize(att.sizeBytes)})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setComposeAttachments((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="text-slate-400 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-300"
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
  );
}
