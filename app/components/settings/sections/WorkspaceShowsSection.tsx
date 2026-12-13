"use client";

import React, { useState } from 'react';
import { CheckCircle2, Edit2, Loader2, Save } from 'lucide-react';
import { switchProduction } from '@/app/actions';
import { setProductionStatus } from '@/app/actions/admin';
import { updateProductionDetails } from '@/app/actions/admin-crud';
import type { SettingsShow } from './types';

interface WorkspaceShowsSectionProps {
  tenant: string;
  activeId: number;
  canManageTeam: boolean;
  showList: SettingsShow[];
  onShowListChange: React.Dispatch<React.SetStateAction<SettingsShow[]>>;
}

export function WorkspaceShowsSection({
  tenant,
  activeId,
  canManageTeam,
  showList,
  onShowListChange,
}: WorkspaceShowsSectionProps) {
  const [updatingShowId, setUpdatingShowId] = useState<number | null>(null);
  const [editingShowId, setEditingShowId] = useState<number | null>(null);
  const [showDraft, setShowDraft] = useState({
    title: '',
    location: '',
    productionFee: '0',
    status: 'Active',
  });
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const startEditingShow = (show: SettingsShow) => {
    setEditingShowId(show.id);
    setShowDraft({
      title: show.title || '',
      location: show.location || '',
      productionFee: String(show.productionFee ?? 0),
      status: show.status || 'Active',
    });
  };

  const handleSaveShowDetails = async (showId: number) => {
    setUpdatingShowId(showId);
    setNotice(null);
    const res = await updateProductionDetails(tenant, showId, {
      title: showDraft.title,
      location: showDraft.location,
      productionFee: Number(showDraft.productionFee || 0),
      status: showDraft.status,
    });
    setUpdatingShowId(null);
    if (res.success) {
      onShowListChange((prev) =>
        prev.map((s) =>
          s.id === showId
            ? {
                ...s,
                title: showDraft.title.trim() || s.title,
                location: showDraft.location.trim(),
                productionFee: Number(showDraft.productionFee || 0),
                status: showDraft.status,
              }
            : s
        )
      );
      setEditingShowId(null);
      setNotice({ type: 'success', text: `Updated "${showDraft.title}".` });
    } else {
      setNotice({ type: 'error', text: res.error || 'Could not update production details.' });
    }
  };

  const handleProductionStatusChange = async (showId: number, status: string) => {
    setUpdatingShowId(showId);
    setNotice(null);
    const res = await setProductionStatus(tenant, showId, status);
    setUpdatingShowId(null);
    if (res.success) {
      onShowListChange((prev) => prev.map((s) => (s.id === showId ? { ...s, status } : s)));
      setNotice({ type: 'success', text: `Production status updated to "${status}".` });
    } else {
      setNotice({ type: 'error', text: res.error || 'Could not update production status.' });
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div>
        <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">
          Workspace &amp; Shows
        </h2>
        <p className="text-zinc-500 text-sm">
          Switch your active production workspace
          {canManageTeam ? ' or update production statuses.' : '.'}
        </p>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-bold border ${
            notice.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {showList.map((show) => {
          const isEditingShow = editingShowId === show.id;
          return (
            <div
              key={show.id}
              className={`w-full flex flex-col gap-4 p-4 rounded-xl border transition-all ${
                activeId === show.id
                  ? 'bg-emerald-900/10 border-emerald-500/50'
                  : 'bg-black/20 border-white/5 hover:border-white/10'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <form action={switchProduction} className="flex-1">
                  <input type="hidden" name="productionId" value={show.id} />
                  <input type="hidden" name="redirectPath" value="/settings" />
                  <button className="w-full flex items-center gap-4 text-left">
                    <div
                      className={`w-12 h-12 rounded-lg flex items-center justify-center text-lg font-black shrink-0 ${
                        activeId === show.id
                          ? 'bg-emerald-500 text-white'
                          : 'bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {(show.title || '?').charAt(0)}
                    </div>
                    <div>
                      <div
                        className={`text-sm font-bold ${
                          activeId === show.id ? 'text-white' : 'text-zinc-300'
                        }`}
                      >
                        {show.title}
                      </div>
                      <div className="text-xs font-medium text-zinc-500">
                        {show.location || show.season || 'Production'}
                        {show.status ? ` • ${show.status}` : ''}
                        {typeof show.productionFee === 'number' && show.productionFee > 0
                          ? ` • $${show.productionFee} fee`
                          : ''}
                      </div>
                    </div>
                  </button>
                </form>

                <div className="flex items-center gap-2 shrink-0">
                  {activeId === show.id && (
                    <div className="flex items-center gap-1.5 text-emerald-500 text-xs font-bold uppercase tracking-widest mr-1">
                      <CheckCircle2 size={16} /> Selected
                    </div>
                  )}
                  {canManageTeam && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          isEditingShow ? setEditingShowId(null) : startEditingShow(show)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                      >
                        <Edit2 size={12} /> {isEditingShow ? 'Close' : 'Edit'}
                      </button>
                      <select
                        aria-label={`Status for ${show.title}`}
                        disabled={updatingShowId === show.id}
                        value={show.status || 'Active'}
                        onChange={(e) => handleProductionStatusChange(show.id, e.target.value)}
                        className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-200 focus:border-blue-500 outline-none disabled:opacity-50"
                      >
                        <option value="Active">Active</option>
                        <option value="Upcoming">Upcoming</option>
                        <option value="Archived">Archived</option>
                      </select>
                    </>
                  )}
                </div>
              </div>

              {isEditingShow && (
                <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Show Title
                    </label>
                    <input
                      value={showDraft.title}
                      onChange={(e) => setShowDraft({ ...showDraft, title: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Location / Venue
                    </label>
                    <input
                      value={showDraft.location}
                      onChange={(e) => setShowDraft({ ...showDraft, location: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Production Fee ($)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={showDraft.productionFee}
                      onChange={(e) =>
                        setShowDraft({ ...showDraft, productionFee: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div className="sm:col-span-4 flex justify-end">
                    <button
                      type="button"
                      disabled={updatingShowId === show.id}
                      onClick={() => handleSaveShowDetails(show.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold uppercase text-white disabled:opacity-50"
                    >
                      {updatingShowId === show.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Save size={14} />
                      )}
                      Save Show Details
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
