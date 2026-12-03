// app/lib/parent-theme.ts

export type ParentThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type ThemeSurface = "parent" | "staff";
export type SemanticButtonTone = "primary" | "secondary" | "warning" | "destructive";

export const PARENT_THEME_STORAGE_KEY = "obc_parent_theme";
export const PARENT_THEME_CHANGE_EVENT = "obc-parent-theme-change";

export const PARENT_THEME_OPTIONS: ReadonlyArray<{
  value: ParentThemePreference;
  label: string;
  description: string;
}> = [
  {
    value: "light",
    label: "Light",
    description: "Bright, high-contrast daytime view (recommended for families)",
  },
  {
    value: "dark",
    label: "Dark",
    description: "Low-glare theater view for dimly lit rooms",
  },
  {
    value: "system",
    label: "System",
    description: "Matches your device appearance setting automatically",
  },
];

/**
 * Normalizes any persisted or untrusted theme value.
 * Defaults to "light" so parent-facing routes open in high-contrast Light Mode.
 */
export function parseParentThemePreference(
  raw: string | null | undefined
): ParentThemePreference {
  if (raw === "light" || raw === "dark" || raw === "system") {
    return raw;
  }
  return "light";
}

/**
 * Resolves a stored preference + OS color-scheme flag into a concrete theme.
 */
export function resolveParentTheme(
  preference: ParentThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  return systemPrefersDark ? "dark" : "light";
}

const ALWAYS_PARENT_PATH_PATTERNS = [
  /\/audition-form(?:\/|$)/i,
  /\/settings\/family(?:\/|$)/i,
];

const ALWAYS_STAFF_DARK_PATH_PATTERNS = [
  /\/blocking(?:\/|$)/i,
  /\/stage-feed(?:\/|$)/i,
  /\/intercom(?:\/|$)/i,
  /\/box-office(?:\/|$)/i,
  /\/show-caller(?:\/|$)/i,
  /\/kiosk(?:\/|$)/i,
  /\/checkin(?:\/|$)/i,
  /\/casting(?:\/|$)/i,
];

/**
 * Determines whether the current route/user should render with the parent-facing
 * theme surface (default Light, user-toggleable) or the staff/tech booth surface
 * (preserved Dark Mode).
 */
export function resolveThemeSurface({
  pathname,
  isStaff,
}: {
  pathname?: string | null;
  isStaff: boolean;
}): ThemeSurface {
  const path = (pathname || "").trim();

  if (path && ALWAYS_PARENT_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return "parent";
  }

  if (path && ALWAYS_STAFF_DARK_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return "staff";
  }

  return isStaff ? "staff" : "parent";
}

/**
 * Synchronous inline <head> script that sets `data-parent-theme` and
 * `data-parent-theme-pref` on <html> before first paint to prevent FOUC.
 */
export function getParentThemeInitScript(): string {
  return `(function(){try{var k=${JSON.stringify(
    PARENT_THEME_STORAGE_KEY
  )};var p=localStorage.getItem(k);if(p!=='light'&&p!=='dark'&&p!=='system'){p='light';}var d=p==='dark'||(p==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=d?'dark':'light';document.documentElement.dataset.parentThemePref=p;document.documentElement.dataset.parentTheme=r;}catch(e){document.documentElement.dataset.parentThemePref='light';document.documentElement.dataset.parentTheme='light';}})();`;
}

/**
 * Standardized semantic button styles with WCAG AA/AAA contrast in both
 * Light Mode and Dark Mode:
 * - primary: Main forward actions (Submit, Save, Register, Continue, Pay, Accept)
 * - secondary: Safe non-primary actions (View, Cancel, Copy Link, Back, Close, QR Pass)
 * - warning: Attention-needed or caution actions (Report Conflict, Pending Action)
 * - destructive: Strictly delete / remove / withdraw actions
 */
export const SEMANTIC_BUTTON_CLASSES: Record<SemanticButtonTone, string> = {
  primary:
    "bg-blue-600 hover:bg-blue-700 text-white border border-blue-600 hover:border-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 dark:border-blue-500 dark:text-white shadow-sm",
  secondary:
    "bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 hover:border-slate-400 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-100 dark:border-zinc-700 dark:hover:border-zinc-600 shadow-xs",
  warning:
    "bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 hover:border-amber-400 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/40",
  destructive:
    "bg-red-50 hover:bg-red-100 text-red-700 border border-red-300 hover:border-red-400 dark:bg-red-500/15 dark:hover:bg-red-500/25 dark:text-red-300 dark:border-red-500/35",
};

export function getSemanticButtonClass(
  tone: SemanticButtonTone,
  extraClasses?: string
): string {
  return extraClasses
    ? `${SEMANTIC_BUTTON_CLASSES[tone]} ${extraClasses}`
    : SEMANTIC_BUTTON_CLASSES[tone];
}
