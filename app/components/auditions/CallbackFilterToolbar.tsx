"use client";

import React from "react";
import Link from "next/link";
import {
  Sparkles,
  ArrowLeft,
  UserPlus,
  Mail,
  Columns,
  Search,
} from "lucide-react";
import CastPublishBar from "@/app/components/casting/CastPublishBar";
import type { JudgeRole } from "./AuditionsClient";

export interface CallbackFilterToolbarProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  calledBackCount: number;
  judgeName: string;
  judgeRole: JudgeRole;
  onJudgeRoleChange: (role: JudgeRole) => void;
  compareCount: number;
  onOpenCompareModal: () => void;
  onOpenPromoteModal: () => void;
  onOpenInviteModal: () => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  groupFilter: string;
  onGroupFilterChange: (group: string) => void;
  callbackGroups: string[];
}

export function CallbackFilterToolbar({
  tenant,
  productionId,
  productionTitle,
  calledBackCount,
  judgeName,
  judgeRole,
  onJudgeRoleChange,
  compareCount,
  onOpenCompareModal,
  onOpenPromoteModal,
  onOpenInviteModal,
  searchQuery,
  onSearchQueryChange,
  groupFilter,
  onGroupFilterChange,
  callbackGroups,
}: CallbackFilterToolbarProps) {
  return (
    <header className="px-4 py-3 md:px-6 md:py-4 border-b-2 bg-zinc-950 border-purple-500 shrink-0 space-y-3">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-purple-600/20 border border-purple-500/40 text-purple-300 text-[10px] font-black uppercase tracking-widest flex items-center gap-1">
              <Sparkles size={11} /> Callback Room
            </span>
            <h1 className="text-lg md:text-2xl font-black italic uppercase tracking-tight">
              {productionTitle}
            </h1>
            <span className="text-xs font-bold text-zinc-400">
              {calledBackCount} Called Back
            </span>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-[10px] uppercase text-zinc-400 font-bold">{judgeName}</span>
            <span className="text-zinc-700">•</span>
            <select
              value={judgeRole}
              onChange={(e) => onJudgeRoleChange(e.target.value as JudgeRole)}
              aria-label="Judge Discipline"
              className="bg-zinc-900 border border-white/10 rounded px-2 py-0.5 text-[10px] font-black uppercase text-zinc-200 outline-none"
            >
              <option value="Director">Director</option>
              <option value="Music">Music Director</option>
              <option value="Choreographer">Choreographer</option>
              <option value="Drop-In">Panel Judge</option>
              <option value="Admin">Producer / Admin</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          <Link
            href={`/${tenant}/production/${productionId}/auditions`}
            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft size={13} /> Audition Deck
          </Link>
          <button
            type="button"
            onClick={onOpenPromoteModal}
            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shadow-lg shadow-purple-900/30"
          >
            <UserPlus size={13} /> Add to Callbacks
          </button>
          <button
            type="button"
            disabled={calledBackCount === 0}
            onClick={onOpenInviteModal}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shadow-lg shadow-emerald-900/30"
          >
            <Mail size={13} /> Send Callback Invites
          </button>
          <CastPublishBar tenant={tenant} productionId={productionId} mode="callbacks" />
          {compareCount >= 2 && (
            <button
              type="button"
              onClick={onOpenCompareModal}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shadow-lg"
            >
              <Columns size={13} /> Compare ({compareCount})
            </button>
          )}
        </div>
      </div>

      {/* Search & Group Filter Pills */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
          />
          <input
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search called-back actors, role groups, or audition #..."
            className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-purple-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onGroupFilterChange("ALL")}
            className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase whitespace-nowrap border ${
              groupFilter === "ALL"
                ? "bg-purple-600 border-purple-400 text-white"
                : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
            }`}
          >
            All ({calledBackCount})
          </button>
          {callbackGroups.map((grp) => (
            <button
              key={grp}
              type="button"
              onClick={() => onGroupFilterChange(grp)}
              className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase whitespace-nowrap border ${
                groupFilter === grp
                  ? "bg-purple-600 border-purple-400 text-white"
                  : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
              }`}
            >
              {grp}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
