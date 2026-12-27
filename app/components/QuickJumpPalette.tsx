"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CornerDownLeft, Search, X } from "lucide-react";
import { useSimulation } from "@/app/context/SimulationContext";
import {
  filterQuickJumpItems,
  getNavIcon,
  getVisibleQuickJumpItems,
  QUICK_JUMP_OPEN_EVENT,
  type ResolvedQuickJumpItem,
} from "@/app/lib/nav-config";
import { DEFAULT_ORG_MODULES, type OrgModules } from "@/app/lib/org-modules";
import { useDialogA11y } from "@/app/hooks/useDialogA11y";

interface QuickJumpPaletteProps {
  activeProductionId?: string | number | null;
  activeProductionTitle?: string | null;
  isOnShowTeam?: boolean;
  allowParentStageFeed?: boolean;
  enabledModules?: OrgModules;
}

export default function QuickJumpPalette({
  activeProductionId,
  activeProductionTitle,
  isOnShowTeam = false,
  allowParentStageFeed = false,
  enabledModules = DEFAULT_ORG_MODULES,
}: QuickJumpPaletteProps) {
  const router = useRouter();
  const params = useParams();
  const { role: globalRole, productionRole, isSimulating } = useSimulation();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    isOpen,
    dialogRef,
    onClose: () => setIsOpen(false),
    initialFocusRef: inputRef,
  });

  const paramId = params?.id ? Number.parseInt(String(params.id), 10) : Number.NaN;
  const propId = activeProductionId ? Number(activeProductionId) : Number.NaN;
  const effectiveActiveId =
    Number.isFinite(paramId) && paramId > 0
      ? paramId
      : Number.isFinite(propId) && propId > 0
      ? propId
      : null;

  const allItems = useMemo(
    () =>
      getVisibleQuickJumpItems(
        {
          globalRole,
          productionRole,
          isOnShowTeam,
          isSimulating,
          productionSettings: { allowParentStageFeed },
          enabledModules,
        },
        effectiveActiveId
      ),
    [
      globalRole,
      productionRole,
      isOnShowTeam,
      isSimulating,
      allowParentStageFeed,
      enabledModules,
      effectiveActiveId,
    ]
  );

  const filteredItems = useMemo(
    () => filterQuickJumpItems(allItems, query),
    [allItems, query]
  );

  const groupedItems = useMemo(() => {
    const groups: Array<{ title: string; items: Array<{ item: ResolvedQuickJumpItem; flatIndex: number }> }> = [];
    const byTitle = new Map<string, Array<{ item: ResolvedQuickJumpItem; flatIndex: number }>>();

    filteredItems.forEach((item, flatIndex) => {
      const existing = byTitle.get(item.sectionTitle);
      if (existing) {
        existing.push({ item, flatIndex });
      } else {
        const list = [{ item, flatIndex }];
        byTitle.set(item.sectionTitle, list);
        groups.push({ title: item.sectionTitle, items: list });
      }
    });

    return groups;
  }, [filteredItems]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setSelectedIndex(0);
          }
          return next;
        });
      }
    };

    const handleCustomOpen = () => {
      setQuery("");
      setSelectedIndex(0);
      setIsOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener(QUICK_JUMP_OPEN_EVENT, handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(QUICK_JUMP_OPEN_EVENT, handleCustomOpen);
    };
  }, []);

  const activeSelectedIndex =
    filteredItems.length === 0
      ? 0
      : Math.min(selectedIndex, filteredItems.length - 1);

  const navigateTo = (item: ResolvedQuickJumpItem) => {
    setIsOpen(false);
    setQuery("");
    router.push(item.href);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filteredItems.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredItems[activeSelectedIndex];
      if (target) navigateTo(target);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[10vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Jump Navigation"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        onClick={() => setIsOpen(false)}
      />
      <div className="relative w-full max-w-xl rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Search Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-white/10">
          <Search size={18} className="text-slate-400 dark:text-zinc-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to a page, tool, or public link..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          {activeProductionTitle && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-300 max-w-[150px] truncate">
              {activeProductionTitle}
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-500 dark:hover:text-white dark:hover:bg-zinc-800"
            aria-label="Close Quick Jump"
          >
            <X size={16} />
          </button>
        </div>

        {/* Results */}
        <div
          ref={listRef}
          className="max-h-[60vh] overflow-y-auto p-2 space-y-3 custom-scrollbar"
        >
          {groupedItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-zinc-500">
              No matching pages for &ldquo;{query.trim()}&rdquo;
            </div>
          ) : (
            groupedItems.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-500">
                  {group.title}
                </div>
                {group.items.map(({ item, flatIndex }) => {
                  const Icon = getNavIcon(item.icon);
                  const isSelected = flatIndex === activeSelectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(flatIndex)}
                      onClick={() => navigateTo(item)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                        isSelected
                          ? "bg-blue-600 text-white dark:bg-blue-600"
                          : "text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5"
                      }`}
                    >
                      <Icon
                        size={16}
                        className={`shrink-0 ${
                          isSelected ? "text-white" : "text-slate-500 dark:text-zinc-400"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">{item.label}</div>
                        {item.description !== item.sectionTitle && (
                          <div
                            className={`text-[11px] truncate ${
                              isSelected ? "text-blue-100" : "text-slate-500 dark:text-zinc-400"
                            }`}
                          >
                            {item.description}
                          </div>
                        )}
                      </div>
                      {isSelected && <CornerDownLeft size={14} className="shrink-0 opacity-80" />}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hints */}
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-950/60 flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-zinc-500">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span>⌘K Quick Jump</span>
        </div>
      </div>
    </div>
  );
}
