"use client";

import React, { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import {
  PARENT_THEME_CHANGE_EVENT,
  PARENT_THEME_OPTIONS,
  PARENT_THEME_STORAGE_KEY,
  parseParentThemePreference,
  resolveParentTheme,
  type ParentThemePreference,
  type ResolvedTheme,
} from "@/app/lib/parent-theme";

function subscribeThemePreference(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (!event.key || event.key === PARENT_THEME_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(PARENT_THEME_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(PARENT_THEME_CHANGE_EVENT, onStoreChange);
  };
}

function getThemePreferenceSnapshot(): ParentThemePreference {
  try {
    return parseParentThemePreference(localStorage.getItem(PARENT_THEME_STORAGE_KEY));
  } catch {
    return "light";
  }
}

function getThemePreferenceServerSnapshot(): ParentThemePreference {
  return "light";
}

function subscribeSystemDark(onStoreChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) {
    return () => {};
  }
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getSystemDarkServerSnapshot(): boolean {
  return false;
}

export function applyParentThemeToDocument(
  preference: ParentThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  const resolved = resolveParentTheme(preference, systemPrefersDark);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.parentThemePref = preference;
    document.documentElement.dataset.parentTheme = resolved;
  }
  return resolved;
}

export function setParentThemePreference(nextPreference: ParentThemePreference) {
  try {
    localStorage.setItem(PARENT_THEME_STORAGE_KEY, nextPreference);
  } catch {
    // Ignore storage quota / private mode failures
  }
  const systemDark = getSystemDarkSnapshot();
  applyParentThemeToDocument(nextPreference, systemDark);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PARENT_THEME_CHANGE_EVENT));
  }
}

export function useParentTheme(): {
  preference: ParentThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ParentThemePreference) => void;
} {
  const preference = useSyncExternalStore(
    subscribeThemePreference,
    getThemePreferenceSnapshot,
    getThemePreferenceServerSnapshot
  );
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDarkSnapshot,
    getSystemDarkServerSnapshot
  );
  const resolvedTheme = resolveParentTheme(preference, systemPrefersDark);

  useEffect(() => {
    applyParentThemeToDocument(preference, systemPrefersDark);
  }, [preference, systemPrefersDark]);

  return {
    preference,
    resolvedTheme,
    setPreference: setParentThemePreference,
  };
}

function ThemeIcon({ value, size = 14 }: { value: ParentThemePreference; size?: number }) {
  if (value === "light") return <Sun size={size} aria-hidden="true" />;
  if (value === "dark") return <Moon size={size} aria-hidden="true" />;
  return <Monitor size={size} aria-hidden="true" />;
}

export default function ParentThemeToggle({
  variant = "compact",
  className = "",
}: {
  variant?: "compact" | "full";
  className?: string;
}) {
  const { preference, resolvedTheme, setPreference } = useParentTheme();

  if (variant === "full") {
    return (
      <div className={`space-y-3 ${className}`}>
        <div
          role="radiogroup"
          aria-label="Display theme"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
        >
          {PARENT_THEME_OPTIONS.map((option) => {
            const isSelected = preference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setPreference(option.value)}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? "bg-blue-50 border-blue-600 text-blue-950 ring-2 ring-blue-600/20 dark:bg-blue-600/15 dark:border-blue-500 dark:text-white dark:ring-blue-500/20 shadow-xs"
                    : "bg-white hover:bg-slate-50 border-slate-300 text-slate-800 dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200"
                }`}
              >
                <span
                  className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isSelected
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700 dark:bg-zinc-900 dark:text-zinc-400"
                  }`}
                >
                  <ThemeIcon value={option.value} size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-black uppercase tracking-wider">
                    {option.label}
                  </span>
                  <span className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mt-0.5 leading-snug">
                    {option.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] font-medium text-slate-600 dark:text-zinc-400">
          Currently displaying{" "}
          <strong className="text-slate-900 dark:text-white capitalize">
            {resolvedTheme} Mode
          </strong>
          . Saved on this device for Family Hub, Auditions, and Parent Settings.
        </p>
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme preference"
      className={`inline-flex items-center p-1 rounded-xl bg-slate-200/80 border border-slate-300 dark:bg-zinc-900 dark:border-zinc-700 shadow-xs ${className}`}
    >
      {PARENT_THEME_OPTIONS.map((option) => {
        const isSelected = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            title={`${option.label} theme`}
            onClick={() => setPreference(option.value)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              isSelected
                ? "bg-white text-slate-900 shadow-xs border border-slate-300/80 dark:bg-blue-600 dark:text-white dark:border-blue-500"
                : "text-slate-700 hover:text-slate-950 border border-transparent dark:text-zinc-400 dark:hover:text-white"
            }`}
          >
            <ThemeIcon value={option.value} size={13} />
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
