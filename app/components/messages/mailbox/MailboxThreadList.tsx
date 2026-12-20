"use client";

import React from "react";
import { ClipboardList, Mail, Paperclip, Pin, Search } from "lucide-react";
import type { MailboxThreadSummaryDTO } from "@/app/lib/db/messaging-repo";
import { formatRelativeTime, getKindBadge, type FilterTab } from "./types";

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: "all", label: "Inbox" },
  { id: "unread", label: "Unread" },
  { id: "direct", label: "Direct" },
  { id: "announcements", label: "Bulletins" },
  { id: "signups", label: "Signups" },
  { id: "archived", label: "Archive" },
];

interface MailboxThreadListProps {
  threads: MailboxThreadSummaryDTO[];
  selectedThreadId: number | null;
  filter: FilterTab;
  onFilterChange: (filter: FilterTab) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  onSelectThread: (threadId: number) => void;
  isStudent: boolean;
}

export function MailboxThreadList({
  threads,
  selectedThreadId,
  filter,
  onFilterChange,
  searchQuery,
  onSearchQueryChange,
  onSelectThread,
  isStudent,
}: MailboxThreadListProps) {
  return (
    <aside
      className={`w-full min-w-0 overflow-x-hidden lg:w-[360px] xl:w-[400px] shrink-0 border-r border-slate-200 dark:border-white/10 flex flex-col bg-white/70 dark:bg-zinc-900/30 ${
        selectedThreadId ? "hidden lg:flex" : "flex"
      }`}
    >
      {/* Search & Filter Pills */}
      <div className="p-3 border-b border-slate-200 dark:border-white/10 space-y-2.5">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search messages, classes, students..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-base sm:text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400 focus:outline-none focus:border-blue-500/60"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 custom-scrollbar">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => onFilterChange(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                filter === tab.id
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-zinc-900/80 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Thread Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5 custom-scrollbar">
        {threads.length === 0 ? (
          <div className="p-8 text-center">
            <Mail size={28} className="mx-auto text-slate-300 dark:text-zinc-700 mb-3" />
            <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">No messages here</p>
            <p className="text-xs text-slate-500 dark:text-zinc-500 mt-1">
              {isStudent
                ? "Class and cast announcements from your coordinators will appear here."
                : "Start a conversation with a coordinator or send a class signup sheet."}
            </p>
          </div>
        ) : (
          threads.map((t) => {
            const isSelected = t.id === selectedThreadId;
            const badge = getKindBadge(t.kind);
            return (
              <button
                key={t.id}
                onClick={() => onSelectThread(t.id)}
                className={`w-full text-left p-3.5 transition-colors hover:bg-slate-100/70 dark:hover:bg-white/[0.04] ${
                  isSelected ? "bg-blue-500/10 border-l-2 border-l-blue-500" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {t.isUnread && (
                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                    )}
                    {t.isPinned && (
                      <Pin size={11} className="text-amber-500 dark:text-amber-400 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-700 dark:text-zinc-300 truncate">
                      {t.counterpartyLabel}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-zinc-500 shrink-0">
                    {formatRelativeTime(t.lastMessageAt)}
                  </span>
                </div>

                <div
                  className={`text-sm truncate ${
                    t.isUnread ? "font-black text-slate-900 dark:text-white" : "font-semibold text-slate-800 dark:text-zinc-200"
                  }`}
                >
                  {t.subject}
                </div>

                <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 mt-0.5">
                  {t.lastMessagePreview}
                </p>

                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badge.color}`}
                  >
                    {badge.label}
                  </span>
                  {t.studentName && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Re: {t.studentName}
                    </span>
                  )}
                  {t.attachmentCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                      <Paperclip size={10} />
                      {t.attachmentCount}
                    </span>
                  )}
                  {t.hasSignupSheet && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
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
  );
}
