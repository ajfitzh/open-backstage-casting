"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  Lock,
} from "lucide-react";
import ScriptPdfUploadDropzone from "./ScriptPdfUploadDropzone";

interface ScriptPendingLicenseCardProps {
  tenant?: string;
  productionId?: number | null;
  productionTitle: string;
  resolvedDriveUrl: string;
  isStaff: boolean;
}

export default function ScriptPendingLicenseCard({
  tenant,
  productionId,
  productionTitle,
  resolvedDriveUrl,
  isStaff,
}: ScriptPendingLicenseCardProps) {
  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          Back to Show Hub
        </Link>

        <div className="bg-zinc-900 border border-white/10 rounded-3xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            <Lock
              size={24}
              className="text-amber-400"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
              Script Licensing Pending
            </p>

            <h1 className="text-2xl font-black tracking-tight text-white">
              {productionTitle}
            </h1>

            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              The interactive script for this
              production is not yet published in
              Open Backstage.
            </p>
          </div>

          {resolvedDriveUrl ? (
            <div className="pt-2">
              <a
                href={resolvedDriveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest transition-colors shadow-lg"
              >
                <ExternalLink size={14} />
                Open Production Script Folder
              </a>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              {isStaff
                ? "Drop a licensed script PDF below or link a Google Drive folder to enable the Script Reader and 3D Blocking Board."
                : "Check back soon once your production team publishes the rehearsal script."}
            </p>
          )}
        </div>

        {isStaff && tenant && productionId ? (
          <ScriptPdfUploadDropzone
            tenant={tenant}
            productionId={productionId}
            productionTitle={productionTitle}
          />
        ) : null}
      </div>
    </div>
  );
}
