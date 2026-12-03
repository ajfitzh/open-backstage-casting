// app/components/casting/StudentQrPassModal.tsx
"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CalendarPlus, Check, Copy, Download, Printer, QrCode, X } from "lucide-react";
import { buildStudentQrPayload } from "@/app/lib/features-helpers";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import { toast } from "@/app/components/ToastProvider";
import {
  buildWebcalUrl,
  CALENDAR_COPY_INSTRUCTIONS,
  QR_PASS_SUBTITLE,
} from "@/app/lib/parent-qa-helpers";

interface StudentQrPassModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: string;
  studentId: number | string;
  studentName: string;
  roleName?: string;
  showTitle: string;
  calendarFeedPath?: string;
}

export default function StudentQrPassModal({
  isOpen,
  onClose,
  tenant,
  studentId,
  studentName,
  roleName,
  showTitle,
  calendarFeedPath = "",
}: StudentQrPassModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedFeed, setCopiedFeed] = useState(false);

  const qrPayload = buildStudentQrPayload(tenant, studentId);
  const icsUrl = calendarFeedPath;

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    QRCode.toDataURL(qrPayload, {
      width: 300,
      margin: 2,
      color: { dark: "#09090b", light: "#ffffff" },
    })
      .then((url) => {
        if (mounted) setQrDataUrl(url);
      })
      .catch((err) => console.error("QR generation failed:", err));
    return () => {
      mounted = false;
    };
  }, [isOpen, qrPayload]);

  if (!isOpen) return null;

  const webcalHref =
    typeof window !== "undefined" && icsUrl
      ? buildWebcalUrl(window.location.origin, icsUrl)
      : icsUrl;

  const handleClose = () => {
    setCopiedFeed(false);
    onClose();
  };

  const handleCopyCalendarFeed = async () => {
    try {
      const fullUrl = `${window.location.origin}${icsUrl}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedFeed(true);
      toast.success(CALENDAR_COPY_INSTRUCTIONS);
    } catch {
      setCopiedFeed(true);
      toast.info(CALENDAR_COPY_INSTRUCTIONS);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Backstage Check-In Pass for ${studentName}`}
        className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/15 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl print:border-black print:bg-white print:text-black"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2 text-white">
            <QrCode size={18} />
            <span className="text-xs font-black uppercase tracking-widest">
              Backstage Check-In Pass
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors"
            aria-label="Close QR pass"
          >
            <X size={16} />
          </button>
        </div>

        {/* Badge Content */}
        <div className="p-6 text-center space-y-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-700 dark:text-blue-400 print:text-black">
              {showTitle}
            </p>
            <h3 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5 print:text-black">
              {studentName}
            </h3>
            {roleName && (
              <span className="inline-block mt-1.5 px-3 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-white/15 text-[11px] font-bold text-slate-800 dark:text-zinc-200 print:border-black print:text-black">
                {roleName}
              </span>
            )}
          </div>

          {/* Pure white quiet zone preserved in BOTH Light and Dark modes for instant camera scanning */}
          <div className="bg-white p-4 rounded-2xl inline-flex items-center justify-center shadow-sm border-2 border-slate-200 dark:border-white/20">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Check-in QR pass for ${studentName}`}
                className="w-52 h-52"
              />
            ) : (
              <div className="w-52 h-52 flex items-center justify-center text-slate-600 text-xs font-bold">
                Generating Pass...
              </div>
            )}
          </div>

          <p className="text-xs font-medium text-slate-700 dark:text-zinc-200 leading-snug print:text-black">
            {QR_PASS_SUBTITLE}
          </p>
          <p className="text-[11px] font-mono font-semibold text-slate-500 dark:text-zinc-400 select-all">ID #{studentId}</p>
        </div>

        {/* Actions */}
        <div className="px-6 pb-6 space-y-2.5 print:hidden">
          <div className={`grid gap-2 ${icsUrl ? "grid-cols-2" : "grid-cols-1"}`}>
            <button
              type="button"
              onClick={() => window.print()}
              className={getSemanticButtonClass(
                "secondary",
                "py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              )}
            >
              <Printer size={14} /> Print Badge
            </button>
            {icsUrl ? (
              <a
                href={webcalHref || icsUrl}
                className={getSemanticButtonClass(
                  "primary",
                  "py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                )}
              >
                <CalendarPlus size={14} /> Add to Calendar
              </a>
            ) : null}
          </div>
          {icsUrl ? (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={icsUrl}
                download
                className={getSemanticButtonClass(
                  "secondary",
                  "py-2 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                )}
              >
                <Download size={13} /> Download .ICS
              </a>
              <button
                type="button"
                onClick={handleCopyCalendarFeed}
                className={getSemanticButtonClass(
                  "secondary",
                  "py-2 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                )}
              >
                {copiedFeed ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={13} />}
                {copiedFeed ? "Link Copied!" : "Copy Cal Link"}
              </button>
            </div>
          ) : null}
          {copiedFeed && (
            <div className="rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 p-3 text-[11px] font-medium text-blue-950 dark:text-blue-100 leading-relaxed text-left">
              {CALENDAR_COPY_INSTRUCTIONS}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
