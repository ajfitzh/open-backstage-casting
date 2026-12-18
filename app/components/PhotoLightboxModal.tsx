"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Download, ExternalLink, X } from "lucide-react";

interface PhotoLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string | null;
  title?: string;
  subtitle?: string;
  downloadUrl?: string | null;
  downloadFileName?: string;
}

export default function PhotoLightboxModal({
  isOpen,
  onClose,
  imageUrl,
  title = "Photo Preview",
  subtitle,
  downloadUrl,
  downloadFileName,
}: PhotoLightboxModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !imageUrl || typeof document === "undefined") {
    return null;
  }

  const effectiveDownloadUrl = downloadUrl || imageUrl;

  return createPortal(
    <div
      className="fixed inset-0 z-[240] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="relative max-w-4xl w-full max-h-[90dvh] flex flex-col bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/15 rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900/90 flex items-center justify-between gap-4">
          <div className="min-w-0">
            {subtitle && (
              <span className="block text-[10px] font-black uppercase tracking-widest text-blue-700 dark:text-blue-400 truncate">
                {subtitle}
              </span>
            )}
            <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
              {title}
            </h4>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={effectiveDownloadUrl}
              download={downloadFileName || true}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 text-xs font-bold transition-colors"
              title="Download photo"
            >
              <Download size={14} />
              <span className="hidden sm:inline">Download</span>
            </a>
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 border border-slate-300 dark:border-zinc-700 transition-colors"
              title="Open image in new tab"
              aria-label="Open image in new tab"
            >
              <ExternalLink size={15} />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 border border-slate-300 dark:border-zinc-700 transition-colors"
              aria-label="Close photo preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Image Stage */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 flex items-center justify-center bg-slate-950">
          <img
            src={imageUrl}
            alt={title}
            className="max-h-[76dvh] w-auto max-w-full object-contain rounded-xl shadow-lg"
          />
        </div>
      </div>
    </div>,
    document.querySelector("[data-theme-surface]") ?? document.body
  );
}
