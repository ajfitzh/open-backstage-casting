"use client";

import React from "react";
import { Loader2, X } from "lucide-react";

interface NewSeasonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  seasonName: string;
  onSeasonNameChange: (val: string) => void;
  seasonStart: string;
  onSeasonStartChange: (val: string) => void;
  seasonEnd: string;
  onSeasonEndChange: (val: string) => void;
  isCreating: boolean;
}

export default function NewSeasonModal({
  isOpen,
  onClose,
  onSubmit,
  seasonName,
  onSeasonNameChange,
  seasonStart,
  onSeasonStartChange,
  seasonEnd,
  onSeasonEndChange,
  isCreating,
}: NewSeasonModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">New Planning Season</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="new-season-name"
              className="block text-xs font-semibold text-zinc-300 mb-1.5"
            >
              Season Name
            </label>
            <input
              id="new-season-name"
              type="text"
              required
              value={seasonName}
              onChange={(e) => onSeasonNameChange(e.target.value)}
              placeholder="e.g. 2026–2027 Season"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-season-start"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                Start Date (optional)
              </label>
              <input
                id="new-season-start"
                type="date"
                value={seasonStart}
                onChange={(e) => onSeasonStartChange(e.target.value)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label
                htmlFor="new-season-end"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                End Date (optional)
              </label>
              <input
                id="new-season-end"
                type="date"
                value={seasonEnd}
                onChange={(e) => onSeasonEndChange(e.target.value)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-zinc-300 hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !seasonName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
            >
              {isCreating && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              Create Season
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
