'use client';

import React, { useState } from 'react';
import { Printer, Loader2 } from 'lucide-react';
import { toast } from '@/app/components/ToastProvider';

export interface AuditionSlateButtonProps {
  auditionNumber?: string | number | null;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  variant?: 'card' | 'modal';
  className?: string;
}

function normalizePreviewNumber(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const cleaned = String(raw)
    .replace(/^#+\s*/, '')
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 16);
  return cleaned;
}

export default function AuditionSlateButton({
  auditionNumber,
  fullName,
  firstName,
  lastName,
  variant = 'card',
  className = '',
}: AuditionSlateButtonProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const normalizedNumber = normalizePreviewNumber(auditionNumber);

  if (!normalizedNumber) {
    return null;
  }

  const handleDownloadSlate = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isGenerating) return;

    setIsGenerating(true);
    let objectUrl: string | null = null;

    try {
      const {
        buildAuditionSlatePdf,
        createAuditionSlateFilename,
        normalizeAuditionSlateNumber,
      } = await import('@/app/lib/audition-slate-pdf');

      const safeNumber = normalizeAuditionSlateNumber(auditionNumber);
      if (!safeNumber) {
        toast.error('Cannot generate slate PDF: missing audition number.');
        return;
      }

      const pdfBytes = await buildAuditionSlatePdf({
        auditionNumber: safeNumber,
        fullName,
        firstName,
        lastName,
      });

      const filename = createAuditionSlateFilename(safeNumber);
      const blob = new Blob([new Uint8Array(pdfBytes)], {
        type: 'application/pdf',
      });

      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Failed to generate audition slate PDF. Please try again.';
      toast.error(message);
    } finally {
      if (objectUrl) {
        const urlToRevoke = objectUrl;
        setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1000);
      }
      setIsGenerating(false);
    }
  };

  const accessibleLabel = `Print slate for #${normalizedNumber}`;

  return (
    <button
      type="button"
      onClick={handleDownloadSlate}
      disabled={isGenerating}
      aria-label={accessibleLabel}
      title={accessibleLabel}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-black uppercase tracking-widest transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
        variant === 'modal'
          ? 'px-3.5 py-2 text-[10px] bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white border border-slate-700'
          : 'px-3 py-1.5 text-[10px] bg-slate-800/80 hover:bg-indigo-600 text-slate-300 hover:text-white border border-slate-700/80'
      } ${className}`}
    >
      {isGenerating ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
      <span>{isGenerating ? 'Generating...' : 'Print slate'}</span>
    </button>
  );
}
