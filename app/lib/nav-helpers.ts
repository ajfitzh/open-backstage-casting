import {
  canAccessIntercomBridge,
  canControlShowWeek,
  canPublishLiveFeed,
  getAllowedWatchFeeds,
  hasPermission,
  isAdminRole,
  isPlatformAdminRole,
  isStaffRole,
  type LiveFeedProductionSettings,
  type Permission,
} from "./permissions.ts";
import {
  isModuleEnabled,
  type OrgModuleKey,
  type OrgModules,
} from "./org-modules.ts";

export type NavZone = "home" | "production" | "live" | "organization" | "public";

export type NavIconKey =
  | "home"
  | "mail"
  | "user-circle"
  | "theater"
  | "calendar"
  | "book-open"
  | "map-pin"
  | "clipboard-list"
  | "mic-2"
  | "megaphone"
  | "layout-grid"
  | "user-square-2"
  | "alert-octagon"
  | "wrench"
  | "scissors"
  | "mic"
  | "layers"
  | "sparkles"
  | "users"
  | "shield-check"
  | "user-check"
  | "ticket"
  | "tv"
  | "clock"
  | "video"
  | "camera"
  | "bar-chart-3"
  | "wallet"
  | "banknote"
  | "graduation-cap"
  | "file-plus"
  | "sliders-horizontal"
  | "archive"
  | "music-2"
  | "radio"
  | "subtitles"
  | "settings"
  | "package"
  | "receipt"
  | "building-2"
  | "external-link";

export interface NavGate {
  permission?: Permission;
  anyPermission?: Permission[];
  /** Must have a tenant global staff role (matches `(staff)/layout.tsx` `requireStaffAccess`). */
  globalStaffOnly?: boolean;
  /** Shown only to non-staff (Parents / Students / Guests). */
  nonStaffOnly?: boolean;
  /** Education admin roles (Admin, Executive Director, SuperAdmin, Education Coordinator). */
  requiresEducationAdmin?: boolean;
  /** Faculty / Academy portal roles (Education admins + Teacher). */
  requiresFacultyAccess?: boolean;
  /** Live monitor feed access (respects `allowParentStageFeed`). */
  requiresLiveMonitors?: boolean;
  /** Live feed broadcaster access. */
  requiresLiveBroadcast?: boolean;
  /** Show-week stage clock & cue control access. */
  requiresShowWeekControl?: boolean;
  /** 70V speaker / intercom bridge access. */
  requiresIntercomBridge?: boolean;
  /** Tenant admin / Executive Director / SuperAdmin only. */
  requiresAdmin?: boolean;
}

export interface NavItemDef {
  id: string;
  label: string;
  /** Alternate label displayed for non-staff (Parent/Student) users. */
  parentLabel?: string;
  href: string;
  icon: NavIconKey;
  /** If true, active highlight requires exact path match (no child prefix matching). */
  exact?: boolean;
  /** Additional route patterns that should mark this item active (for hub tabs). */
  alsoMatches?: string[];
  showUnreadBadge?: boolean;
  requiredModule?: OrgModuleKey;
  gate?: NavGate;
  keywords?: string[];
}

export interface NavSectionDef {
  id: string;
  zone: NavZone;
  title: string;
  accent: string;
  collapsible: boolean;
  defaultOpen?: boolean;
  defaultOpenForRoles?: string[];
  defaultCollapsedForRoles?: string[];
  requiredModule?: OrgModuleKey;
  /** When true, only render this sidebar section when its module is actively selected via waffle. */
  onlyInActiveModule?: boolean;
  gate?: NavGate;
  items: NavItemDef[];
}

export interface QuickJumpItemDef {
  id: string;
  label: string;
  description: string;
  href: string;
  zone: NavZone | "tools";
  icon: NavIconKey;
  requiredModule?: OrgModuleKey;
  gate?: NavGate;
  keywords?: string[];
  externalTab?: boolean;
}

export interface NavVisibilityContext {
  globalRole: string | string[] | null | undefined;
  productionRole?: string | string[] | null;
  isOnShowTeam?: boolean;
  isSimulating?: boolean;
  productionSettings?: LiveFeedProductionSettings | null;
  /** Organization-level enabled workspace modules (defaults to all enabled). */
  enabledModules?: Partial<OrgModules> | null;
  /** Currently selected waffle mode (sidebar filters by this; QuickJump omits it). */
  activeModule?: OrgModuleKey | null;
}

export interface ResolvedNavSection {
  id: string;
  zone: NavZone;
  title: string;
  accent: string;
  collapsible: boolean;
  defaultOpen: boolean;
  items: NavItemDef[];
}

const EDUCATION_ADMIN_ROLES = new Set([
  "Admin",
  "Executive Director",
  "SuperAdmin",
  "Education Coordinator",
]);

const FACULTY_ROLES = new Set([
  "Admin",
  "Executive Director",
  "SuperAdmin",
  "Education Coordinator",
  "Teacher",
]);

function parseRoleList(roleInput: string | string[] | null | undefined): string[] {
  if (!roleInput) return [];
  if (Array.isArray(roleInput)) {
    return roleInput.map((r) => r.trim()).filter(Boolean);
  }
  return roleInput
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
}

/**
 * Pure Finance Manager accounts (without another show/admin role) should stay
 * focused on Business/Finance rather than seeing Show-Week cameras/stage clock.
 */
function isPureFinanceManager(ctx: NavVisibilityContext): boolean {
  const globalRoles = parseRoleList(ctx.globalRole);
  const prodRoles = parseRoleList(ctx.productionRole);
  if (globalRoles.length === 0 || prodRoles.length > 0 || ctx.isOnShowTeam) {
    return false;
  }
  return globalRoles.every((role) => role === "Finance Manager");
}

function hasAnyRole(
  roleInput: string | string[] | null | undefined,
  targets: string[]
): boolean {
  const parsed = parseRoleList(roleInput);
  return targets.some((target) => parsed.includes(target));
}

export function canSeeNavGate(
  gate: NavGate | undefined,
  ctx: NavVisibilityContext
): boolean {
  if (!gate) return true;

  const globalRole = ctx.globalRole ?? "";
  const prodRole = ctx.productionRole ?? null;
  const effectiveShowTeam = ctx.isSimulating ? false : Boolean(ctx.isOnShowTeam);
  const globalRoles = parseRoleList(globalRole);
  const isPlatformAdmin = isPlatformAdminRole(globalRole);

  if (gate.nonStaffOnly) {
    if (isStaffRole(globalRole, prodRole) || effectiveShowTeam) return false;
  }

  if (gate.requiresAdmin) {
    if (!isAdminRole(globalRole) && !isPlatformAdmin) return false;
  }

  if (gate.globalStaffOnly) {
    if (!isStaffRole(globalRole, null) && !isPlatformAdmin) return false;
  }

  if (gate.requiresEducationAdmin) {
    const allowed =
      isPlatformAdmin ||
      (globalRoles.some((r) => EDUCATION_ADMIN_ROLES.has(r)) &&
        hasPermission(globalRole, null, "edit_compliance"));
    if (!allowed) return false;
  }

  if (gate.requiresFacultyAccess) {
    const allowed =
      isPlatformAdmin || globalRoles.some((r) => FACULTY_ROLES.has(r));
    if (!allowed) return false;
  }

  if (gate.requiresLiveMonitors) {
    if (isPureFinanceManager(ctx)) return false;
    const feeds = getAllowedWatchFeeds(
      globalRole,
      ctx.productionSettings ?? null,
      prodRole,
      effectiveShowTeam
    );
    if (feeds.length === 0) return false;
  }

  if (gate.requiresLiveBroadcast) {
    if (isPureFinanceManager(ctx)) return false;
    if (!canPublishLiveFeed(globalRole, prodRole, effectiveShowTeam)) return false;
  }

  if (gate.requiresShowWeekControl) {
    if (isPureFinanceManager(ctx)) return false;
    if (!canControlShowWeek(globalRole, prodRole, effectiveShowTeam)) return false;
  }

  if (gate.requiresIntercomBridge) {
    if (isPureFinanceManager(ctx)) return false;
    if (!canAccessIntercomBridge(globalRole, prodRole, effectiveShowTeam)) return false;
  }

  if (gate.permission) {
    if (!isPlatformAdmin && !hasPermission(globalRole, prodRole, gate.permission)) {
      return false;
    }
  }

  if (gate.anyPermission && gate.anyPermission.length > 0) {
    const hasOne =
      isPlatformAdmin ||
      gate.anyPermission.some((perm) => hasPermission(globalRole, prodRole, perm));
    if (!hasOne) return false;
  }

  return true;
}

export const NAV_SECTION_DEFS: NavSectionDef[] = [
  // ── ZONE 1: HOME (Always visible, non-collapsible) ────────────────────────
  {
    id: "home",
    zone: "home",
    title: "Home",
    accent: "text-blue-500",
    collapsible: false,
    defaultOpen: true,
    items: [
      {
        id: "home-dashboard",
        label: "Dashboard",
        parentLabel: "Family Hub",
        href: "/",
        icon: "home",
        exact: true,
        keywords: ["home", "overview", "family hub", "dashboard"],
      },
      {
        id: "home-mailbox",
        label: "Mailbox",
        href: "/messages",
        icon: "mail",
        showUnreadBadge: true,
        keywords: ["inbox", "messages", "email", "announcements"],
      },
      {
        id: "home-family",
        label: "My Family",
        href: "/settings/family",
        icon: "user-circle",
        keywords: ["household", "master profile", "students", "kids"],
      },
    ],
  },

  // ── ZONE 2: ACTIVE PRODUCTION (Bound to header Production Switcher) ───────
  {
    id: "show-creative",
    zone: "production",
    title: "Show & Creative",
    requiredModule: "theater",
    accent: "text-blue-500",
    collapsible: true,
    defaultOpen: true,
    defaultCollapsedForRoles: ["Education Coordinator"],
    gate: { permission: "view_cast_list" },
    items: [
      {
        id: "show-hub",
        label: "Show Hub",
        href: "/production",
        icon: "theater",
        exact: true,
        keywords: ["production hub", "overview", "workflow"],
      },
      {
        id: "show-schedule",
        label: "Schedule",
        href: "/production/active/schedule",
        icon: "calendar",
        keywords: ["scheduler", "rehearsals", "calendar"],
      },
      {
        id: "show-script",
        label: "Script & Songs",
        href: "/production/active/script",
        icon: "book-open",
        alsoMatches: ["/shows/"],
        keywords: ["libretto", "music", "practice", "cues"],
      },
      {
        id: "show-blocking",
        label: "Blocking Board",
        href: "/production/active/blocking",
        icon: "map-pin",
        keywords: ["stage", "choreography", "positions", "3d"],
      },
      {
        id: "show-report",
        label: "Nightly Report",
        href: "/production/active/report",
        icon: "clipboard-list",
        gate: { permission: "manage_casting" },
        keywords: ["rehearsal report", "notes", "attendance"],
      },
    ],
  },
  {
    id: "casting-roster",
    zone: "production",
    title: "Casting & Roster",
    requiredModule: "theater",
    accent: "text-indigo-600 dark:text-indigo-400",
    collapsible: true,
    defaultOpen: false,
    gate: { anyPermission: ["view_auditions", "view_cast_list"] },
    items: [
      {
        id: "casting-auditions",
        label: "Auditions",
        href: "/production/active/auditions",
        icon: "mic-2",
        gate: { permission: "view_auditions" },
        keywords: ["audition deck", "scoring", "panel"],
      },
      {
        id: "casting-callbacks",
        label: "Callbacks",
        href: "/production/active/callbacks",
        icon: "megaphone",
        gate: { permission: "manage_casting" },
        keywords: ["callback room", "invites"],
      },
      {
        id: "casting-grid",
        label: "Cast Grid",
        href: "/production/active/casting",
        icon: "layout-grid",
        gate: { permission: "manage_casting" },
        keywords: ["casting", "roles", "assignments"],
      },
      {
        id: "casting-roster-master",
        label: "Master Roster",
        href: "/production/active/roster",
        icon: "user-square-2",
        gate: { permission: "manage_casting" },
        keywords: ["directory", "cast list", "people"],
      },
      {
        id: "casting-conflicts",
        label: "Conflict Matrix",
        href: "/production/active/conflicts",
        icon: "alert-octagon",
        gate: { permission: "view_cast_list" },
        keywords: ["absences", "scheduling conflicts"],
      },
    ],
  },
  {
    id: "tech-backstage",
    zone: "production",
    title: "Tech & Backstage",
    requiredModule: "theater",
    accent: "text-cyan-500",
    collapsible: true,
    defaultOpen: false,
    gate: { permission: "view_cast_list" },
    items: [
      {
        id: "tech-daily-call",
        label: "Daily Call",
        href: "/production/active/daily-call",
        icon: "clipboard-list",
        keywords: ["call sheet", "today", "rehearsal call"],
      },
      {
        id: "tech-roster",
        label: "Tech Roster",
        href: "/production/active/tech-roster",
        icon: "wrench",
        keywords: ["tech week", "crew", "run crew"],
      },
      {
        id: "tech-costumes",
        label: "Costumes",
        href: "/production/active/costumes",
        icon: "scissors",
        keywords: ["wardrobe", "measurements", "garments"],
      },
      {
        id: "tech-mic-plot",
        label: "Mic Plot",
        href: "/production/active/mic-plot",
        icon: "mic",
        keywords: ["wireless", "audio", "microphones", "sound"],
      },
      {
        id: "tech-presets",
        label: "Presets & Quick-Changes",
        href: "/production/active/presets",
        icon: "layers",
        alsoMatches: ["/production/active/quick-changes"],
        keywords: ["deck sheets", "props", "dresser", "quick change"],
      },
      {
        id: "tech-playbill",
        label: "Playbill Studio",
        href: "/production/active/playbill",
        icon: "sparkles",
        keywords: ["digital playbill", "program", "bios"],
      },
    ],
  },
  {
    id: "committees",
    zone: "production",
    title: "Committees & Volunteers",
    requiredModule: "theater",
    accent: "text-violet-600 dark:text-violet-400",
    collapsible: true,
    defaultOpen: false,
    defaultOpenForRoles: ["Committee Team"],
    gate: { permission: "manage_committees" },
    items: [
      {
        id: "committees-assignments",
        label: "Assignments",
        href: "/production/active/committees",
        icon: "users",
        exact: true,
        keywords: ["committee team", "chairs", "parents"],
      },
      {
        id: "committees-volunteers",
        label: "Volunteer Shifts",
        href: "/production/active/volunteers",
        icon: "shield-check",
        keywords: ["signups", "shifts", "ushers", "backstage moms"],
      },
      {
        id: "committees-reports",
        label: "Weekly Reports",
        href: "/production/active/committees/reports",
        icon: "clipboard-list",
        keywords: ["committee reports", "logbook"],
      },
    ],
  },

  // ── ZONE 3: LIVE / SHOW-WEEK & CHECK-IN ───────────────────────────────────
  {
    id: "live-ops",
    zone: "live",
    title: "Live & Check-In",
    requiredModule: "theater",
    accent: "text-emerald-500",
    collapsible: true,
    defaultOpen: true,
    defaultCollapsedForRoles: ["Education Coordinator"],
    items: [
      {
        id: "live-daily-checkin",
        label: "Daily Check-In",
        href: "/production/active/rehearsal-check-in",
        icon: "user-check",
        gate: { permission: "view_checkin" },
        keywords: ["rehearsal check-in", "attendance", "kiosk"],
      },
      {
        id: "live-audition-checkin",
        label: "Audition Check-In",
        href: "/production/active/audition-check-in",
        icon: "mic",
        gate: { permission: "view_checkin" },
        keywords: ["audition desk", "headshots", "numbers"],
      },
      {
        id: "live-box-office",
        label: "Box Office & QR",
        href: "/box-office",
        icon: "ticket",
        gate: { permission: "view_checkin" },
        keywords: ["tickets", "scanner", "will call", "doors"],
      },
      {
        id: "live-foh",
        label: "FOH & Lobby TV",
        href: "/production/active/foh",
        icon: "tv",
        gate: { permission: "view_checkin" },
        keywords: ["front of house", "lobby display", "house open"],
      },
      {
        id: "live-stage-clock",
        label: "Stage Clock",
        href: "/stage-clock",
        icon: "clock",
        gate: { requiresShowWeekControl: true },
        keywords: ["run of show", "countdown", "timer", "show week"],
      },
      {
        id: "live-tv-pair",
        label: "Apple TV Pairing",
        href: "/tv-pair",
        icon: "tv",
        gate: { requiresShowWeekControl: true },
        keywords: ["apple tv", "green room", "pairing"],
      },
      {
        id: "live-monitors",
        label: "Live Monitors",
        href: "/stage-feed",
        icon: "video",
        exact: true,
        gate: { requiresLiveMonitors: true },
        keywords: ["stage feed", "greenroom", "camera", "video"],
      },
      {
        id: "live-broadcast",
        label: "Broadcast Camera",
        href: "/stage-feed/broadcast",
        icon: "camera",
        gate: { requiresLiveBroadcast: true },
        keywords: ["stream", "publish camera", "video feed"],
      },
    ],
  },

  // ── ZONE 4: ORGANIZATION (Show-Independent) ───────────────────────────────
  {
    id: "org-ops",
    zone: "organization",
    title: "Organization",
    accent: "text-slate-600 dark:text-zinc-400",
    collapsible: true,
    defaultOpen: false,
    gate: { permission: "view_cast_list", globalStaffOnly: true },
    items: [
      {
        id: "org-compliance",
        label: "Compliance Hub",
        href: "/season",
        icon: "clipboard-list",
        exact: true,
        keywords: ["waivers", "tuition", "season overview", "compliance"],
      },
      {
        id: "org-season-planner",
        label: "Season Planner",
        href: "/season-planner",
        icon: "layout-grid",
        keywords: ["seasons", "roadmap", "licensing", "catalog"],
      },
      {
        id: "org-venues",
        label: "Venues & Seating",
        href: "/venues",
        icon: "map-pin",
        keywords: ["theaters", "seating charts", "leases", "stages"],
      },
      {
        id: "org-inventory",
        label: "Inventory & Rentals",
        href: "/inventory",
        icon: "wrench",
        requiredModule: "rentals",
        alsoMatches: ["/inventory/props", "/rentals/orders", "/rentals/customers"],
        keywords: ["tech gear", "qr", "props", "rentals", "equipment"],
      },
    ],
  },
  {
    id: "finance",
    zone: "organization",
    title: "Finance & Reports",
    accent: "text-amber-500",
    collapsible: true,
    defaultOpen: false,
    defaultOpenForRoles: ["Finance Manager"],
    gate: { permission: "view_financials", globalStaffOnly: true },
    items: [
      {
        id: "finance-reports",
        label: "Reports & Fees",
        href: "/reports",
        icon: "bar-chart-3",
        exact: true,
        keywords: ["financials", "revenue", "fees", "accounting"],
      },
      {
        id: "finance-ledgers",
        label: "Family Ledgers",
        href: "/reports/ledgers",
        icon: "wallet",
        keywords: ["balances", "invoices", "payments", "billing"],
      },
      {
        id: "finance-analytics",
        label: "Show Analytics",
        href: "/analytics",
        icon: "banknote",
        keywords: ["ticket sales", "occupancy", "metrics"],
      },
      {
        id: "finance-donations",
        label: "Donors & Sponsors",
        href: "/donations",
        icon: "receipt",
        keywords: ["donations", "sponsors", "fundraising", "gifts"],
      },
      {
        id: "finance-playbill-export",
        label: "Print Playbill Export",
        href: "/reports/playbill",
        icon: "book-open",
        keywords: ["playbill pdf", "print program", "export"],
      },
    ],
  },
  {
    id: "academy",
    zone: "organization",
    title: "Academy",
    requiredModule: "education",
    accent: "text-pink-500",
    collapsible: true,
    defaultOpen: false,
    defaultOpenForRoles: ["Education Coordinator", "Teacher"],
    gate: { requiresFacultyAccess: true },
    items: [
      {
        id: "academy-classes",
        label: "Class Manager",
        href: "/education",
        icon: "graduation-cap",
        exact: true,
        gate: { requiresEducationAdmin: true },
        keywords: ["education", "classes", "enrollment", "attendance"],
      },
      {
        id: "academy-planning",
        label: "Class Planner",
        href: "/education/planning",
        icon: "layout-grid",
        gate: { requiresEducationAdmin: true },
        keywords: ["rooms", "classroom schedule", "syllabus"],
      },
      {
        id: "academy-proposals",
        label: "Proposals & Bounties",
        href: "/education/proposals",
        icon: "file-plus",
        gate: { requiresEducationAdmin: true },
        keywords: ["class proposals", "teacher bounties"],
      },
      {
        id: "academy-hiring",
        label: "Hiring Portal",
        href: "/education/hiring",
        icon: "user-square-2",
        gate: { requiresEducationAdmin: true },
        keywords: ["applicants", "instructors", "teachers"],
      },
      {
        id: "academy-portal",
        label: "Faculty Portal",
        href: "/education/portal",
        icon: "sparkles",
        gate: { requiresFacultyAccess: true },
        keywords: ["teacher portal", "my classes", "open bounties"],
      },
    ],
  },
  {
    id: "rentals",
    zone: "organization",
    title: "Rentals & Inventory",
    requiredModule: "rentals",
    onlyInActiveModule: true,
    accent: "text-amber-500",
    collapsible: true,
    defaultOpen: true,
    gate: { permission: "view_cast_list", globalStaffOnly: true },
    items: [
      {
        id: "rentals-orders",
        label: "Rental Orders",
        href: "/rentals/orders",
        icon: "receipt",
        keywords: ["rentals", "orders", "invoices", "availability"],
      },
      {
        id: "rentals-props",
        label: "Props Inventory",
        href: "/inventory/props",
        icon: "package",
        keywords: ["props", "inventory", "warehouse"],
      },
      {
        id: "rentals-customers",
        label: "Renter CRM",
        href: "/rentals/customers",
        icon: "building-2",
        keywords: ["renters", "crm", "customers", "sister theaters"],
      },
    ],
  },
  {
    id: "worship",
    zone: "organization",
    title: "Worship Presenter",
    requiredModule: "worship",
    onlyInActiveModule: true,
    accent: "text-indigo-600 dark:text-indigo-400",
    collapsible: true,
    defaultOpen: true,
    gate: { permission: "manage_casting", globalStaffOnly: true },
    items: [
      {
        id: "worship-plan",
        label: "Service Planner",
        href: "/present/plan",
        icon: "music-2",
        keywords: ["presenter", "worship", "slides", "lyrics", "order of service"],
      },
      {
        id: "worship-operator",
        label: "Operator Console",
        href: "/present/operator",
        icon: "tv",
        keywords: ["operator", "live slides", "projection", "worship"],
      },
    ],
  },

  // ── ZONE 5: PUBLIC QUICK LINKS (Parents & Students only) ──────────────────
  {
    id: "explore-public",
    zone: "public",
    title: "Explore",
    accent: "text-slate-600 dark:text-zinc-400",
    collapsible: false,
    defaultOpen: true,
    gate: { nonStaffOnly: true },
    items: [
      {
        id: "public-tickets",
        label: "Buy Tickets",
        href: "/tickets",
        icon: "ticket",
        keywords: ["box office", "seats", "shows"],
      },
      {
        id: "public-classes",
        label: "Classes",
        href: "/classes",
        icon: "graduation-cap",
        keywords: ["academy", "workshops", "catalog"],
      },
      {
        id: "public-playbill",
        label: "Digital Playbill",
        href: "/playbill",
        icon: "sparkles",
        keywords: ["program", "cast bios"],
      },
    ],
  },
];

/**
 * Low-frequency, hub-tab, power-user, and public storefront preview routes
 * surfaced in the Cmd+K Quick Jump palette without cluttering the sidebar.
 */
export const QUICK_JUMP_EXTRA_ITEMS: QuickJumpItemDef[] = [
  {
    id: "qj-props-inventory",
    label: "Props Inventory",
    description: "Catalog & track organization props",
    href: "/inventory/props",
    zone: "organization",
    icon: "package",
    requiredModule: "rentals",
    gate: { permission: "view_cast_list", globalStaffOnly: true },
    keywords: ["props", "inventory", "warehouse"],
  },
  {
    id: "qj-rental-orders",
    label: "Rental Orders",
    description: "Manage outbound prop/costume rental orders",
    href: "/rentals/orders",
    zone: "organization",
    icon: "receipt",
    requiredModule: "rentals",
    gate: { permission: "view_cast_list", globalStaffOnly: true },
    keywords: ["rentals", "orders", "invoices", "availability"],
  },
  {
    id: "qj-rental-customers",
    label: "External Renter CRM",
    description: "Sister theaters & external rental contacts",
    href: "/rentals/customers",
    zone: "organization",
    icon: "building-2",
    requiredModule: "rentals",
    gate: { permission: "view_cast_list", globalStaffOnly: true },
    keywords: ["renters", "crm", "customers", "sister theaters"],
  },
  {
    id: "qj-quick-changes",
    label: "Quick-Change Calculator",
    description: "Backstage quick-change timing & dresser tracks",
    href: "/production/active/quick-changes",
    zone: "production",
    icon: "scissors",
    gate: { permission: "view_cast_list" },
    keywords: ["quick changes", "dressers", "costume swaps"],
  },
  {
    id: "qj-show-calibration",
    label: "Show Calibration",
    description: "Scene workload points & rehearsal time estimates",
    href: "/production/active/analysis",
    zone: "production",
    icon: "sliders-horizontal",
    gate: { permission: "manage_casting" },
    keywords: ["analysis", "calibration", "scene points", "load"],
  },
  {
    id: "qj-production-team",
    label: "Production Team",
    description: "Creative staff & show team assignments",
    href: "/production/active/team",
    zone: "production",
    icon: "users",
    keywords: ["directors", "crew", "creative team", "staff"],
  },
  {
    id: "qj-archive-vault",
    label: "Archive Vault",
    description: "Past show revival packages & historical assets",
    href: "/archive-vault",
    zone: "organization",
    icon: "archive",
    gate: { permission: "manage_casting", globalStaffOnly: true },
    keywords: ["archive", "revival", "past shows", "vault"],
  },
  {
    id: "qj-worship-plan",
    label: "Worship / Presenter",
    description: "Song library & Order of Service builder",
    href: "/present/plan",
    zone: "tools",
    icon: "music-2",
    requiredModule: "worship",
    gate: { permission: "manage_casting", globalStaffOnly: true },
    keywords: ["presenter", "worship", "slides", "lyrics", "order of service"],
  },
  {
    id: "qj-worship-operator",
    label: "Presenter Operator Console",
    description: "Live slide projection & confidence control",
    href: "/present/operator",
    zone: "live",
    icon: "tv",
    requiredModule: "worship",
    gate: { permission: "manage_casting", globalStaffOnly: true },
    keywords: ["operator", "live slides", "projection", "worship"],
  },
  {
    id: "qj-intercom-bridge",
    label: "70V Intercom Bridge",
    description: "Dedicated backstage speaker & paging kiosk",
    href: "/intercom/bridge",
    zone: "live",
    icon: "radio",
    gate: { requiresIntercomBridge: true },
    keywords: ["speaker", "paging", "70v", "intercom", "booth"],
  },
  {
    id: "qj-live-captions",
    label: "Live Captions Display",
    description: "Full-screen supertitles / live caption monitor",
    href: "/production/active/captions",
    zone: "live",
    icon: "subtitles",
    gate: { permission: "view_cast_list" },
    keywords: ["captions", "supertitles", "accessibility", "lyrics"],
  },
  {
    id: "qj-settings",
    label: "Settings",
    description: "Account profile, waivers, and system configuration",
    href: "/settings",
    zone: "organization",
    icon: "settings",
    keywords: ["system settings", "account", "billing", "avatar", "roles"],
  },
  {
    id: "qj-public-tickets",
    label: "Public Ticket Storefront",
    description: "Preview public ticket purchasing page",
    href: "/tickets",
    zone: "tools",
    icon: "external-link",
    gate: { globalStaffOnly: true },
    keywords: ["public", "tickets", "storefront", "checkout"],
  },
  {
    id: "qj-public-classes",
    label: "Public Class Catalog",
    description: "Preview public Academy registration catalog",
    href: "/classes",
    zone: "tools",
    icon: "external-link",
    gate: { globalStaffOnly: true },
    keywords: ["public", "classes", "academy", "registration"],
  },
  {
    id: "qj-public-audition-form",
    label: "Public Audition Form",
    description: "Open the public audition registration form",
    href: "/audition-form",
    zone: "tools",
    icon: "external-link",
    keywords: ["audition", "signup", "form", "register"],
  },
  {
    id: "qj-public-playbill",
    label: "Public Digital Playbill",
    description: "Open the audience-facing mobile playbill",
    href: "/playbill",
    zone: "tools",
    icon: "external-link",
    gate: { globalStaffOnly: true },
    keywords: ["public", "playbill", "audience"],
  },
  {
    id: "qj-public-lobby",
    label: "FOH Lobby TV Display",
    description: "Open the public lobby display kiosk screen",
    href: "/lobby",
    zone: "tools",
    icon: "tv",
    gate: { permission: "view_checkin" },
    keywords: ["lobby", "tv", "kiosk", "foh", "display"],
  },
  {
    id: "qj-public-archive",
    label: "Public Show Archive",
    description: "Preview the public past-productions showcase",
    href: "/archive",
    zone: "tools",
    icon: "external-link",
    keywords: ["public", "archive", "history"],
  },
];

export function resolveNavHref(
  href: string,
  activeProductionId: number | string | null | undefined
): string {
  if (!href) return "/";
  if (!href.includes("/active/")) return href;

  const numericId =
    typeof activeProductionId === "number"
      ? activeProductionId
      : activeProductionId
      ? Number.parseInt(String(activeProductionId), 10)
      : Number.NaN;

  if (Number.isFinite(numericId) && numericId > 0) {
    return href.replace("/active/", `/${numericId}/`);
  }
  // Safe tenant-relative fallback (middleware automatically prefixes /[tenant])
  return "/production";
}

export function normalizeAppPath(
  pathname: string | null | undefined,
  tenant?: string | null
): string {
  if (!pathname) return "/";
  const clean = pathname.split("?")[0].split("#")[0] || "/";
  if (tenant) {
    const prefix = `/${tenant}`;
    if (clean === prefix) return "/";
    if (clean.startsWith(`${prefix}/`)) {
      return clean.slice(prefix.length) || "/";
    }
  }
  return clean;
}

function matchesTargetPath(
  normalizedPath: string,
  targetPath: string,
  exact: boolean
): boolean {
  if (targetPath === "/") return normalizedPath === "/";
  if (exact) return normalizedPath === targetPath;
  if (normalizedPath === targetPath) return true;
  const trimmedTarget = targetPath.endsWith("/") ? targetPath : `${targetPath}/`;
  return normalizedPath.startsWith(trimmedTarget);
}

export function isNavItemActive(
  item: Pick<NavItemDef, "href" | "exact" | "alsoMatches">,
  pathname: string | null | undefined,
  activeProductionId: number | string | null | undefined,
  tenant?: string | null
): boolean {
  const normalizedPath = normalizeAppPath(pathname, tenant);
  const resolvedHref = resolveNavHref(item.href, activeProductionId);

  // Prevent false highlight when an `/active/` item fell back to `/production`
  if (
    item.href.includes("/active/") &&
    resolvedHref === "/production" &&
    normalizedPath === "/production"
  ) {
    return false;
  }

  if (matchesTargetPath(normalizedPath, resolvedHref, Boolean(item.exact))) {
    return true;
  }

  if (item.alsoMatches && item.alsoMatches.length > 0) {
    return item.alsoMatches.some((pattern) => {
      const resolvedPattern = resolveNavHref(pattern, activeProductionId);
      if (pattern.includes("/active/") && resolvedPattern === "/production") {
        return false;
      }
      return matchesTargetPath(normalizedPath, resolvedPattern, false);
    });
  }

  return false;
}

export function getItemDisplayLabel(
  item: Pick<NavItemDef, "label" | "parentLabel">,
  ctx: NavVisibilityContext
): string {
  if (!item.parentLabel) return item.label;
  const effectiveShowTeam = ctx.isSimulating ? false : Boolean(ctx.isOnShowTeam);
  const staff = isStaffRole(ctx.globalRole, ctx.productionRole ?? null) || effectiveShowTeam;
  return staff ? item.label : item.parentLabel;
}

function isNavModuleAllowed(
  requiredModule: OrgModuleKey | undefined,
  ctx: NavVisibilityContext,
  checkActiveModule: boolean
): boolean {
  if (!requiredModule) return true;
  if (!isModuleEnabled(ctx.enabledModules, requiredModule)) return false;
  if (checkActiveModule && ctx.activeModule && ctx.activeModule !== requiredModule) {
    return false;
  }
  return true;
}

export function getVisibleNavSections(
  ctx: NavVisibilityContext
): ResolvedNavSection[] {
  const sections: ResolvedNavSection[] = [];

  for (const section of NAV_SECTION_DEFS) {
    if (!isNavModuleAllowed(section.requiredModule, ctx, true)) continue;
    if (section.onlyInActiveModule && ctx.activeModule !== section.requiredModule) {
      continue;
    }
    if (!canSeeNavGate(section.gate, ctx)) continue;

    const visibleItems = section.items.filter(
      (item) =>
        isNavModuleAllowed(item.requiredModule, ctx, true) &&
        canSeeNavGate(item.gate, ctx)
    );
    if (visibleItems.length === 0) continue;

    let defaultOpen = section.defaultOpen ?? false;
    if (
      section.defaultOpenForRoles &&
      hasAnyRole(ctx.globalRole, section.defaultOpenForRoles)
    ) {
      defaultOpen = true;
    }
    if (
      section.defaultCollapsedForRoles &&
      hasAnyRole(ctx.globalRole, section.defaultCollapsedForRoles) &&
      !isAdminRole(ctx.globalRole)
    ) {
      defaultOpen = false;
    }

    sections.push({
      id: section.id,
      zone: section.zone,
      title: section.title,
      accent: section.accent,
      collapsible: section.collapsible,
      defaultOpen: section.collapsible ? defaultOpen : true,
      items: visibleItems,
    });
  }

  return sections;
}

export function getDefaultOpenSectionMap(
  sections: ResolvedNavSection[],
  pathname: string | null | undefined,
  activeProductionId: number | string | null | undefined,
  tenant?: string | null
): Record<string, boolean> {
  const openMap: Record<string, boolean> = {};
  for (const section of sections) {
    const containsActive = section.items.some((item) =>
      isNavItemActive(item, pathname, activeProductionId, tenant)
    );
    openMap[section.id] = !section.collapsible || section.defaultOpen || containsActive;
  }
  return openMap;
}

export interface ResolvedQuickJumpItem {
  id: string;
  label: string;
  description: string;
  href: string;
  zone: NavZone | "tools";
  sectionTitle: string;
  icon: NavIconKey;
  keywords: string[];
}

export function getVisibleQuickJumpItems(
  ctx: NavVisibilityContext,
  activeProductionId: number | string | null | undefined
): ResolvedQuickJumpItem[] {
  const results: ResolvedQuickJumpItem[] = [];
  const seenHrefs = new Set<string>();

  // QuickJump allows jumping across ALL enabled org modules regardless of active waffle mode
  const quickJumpCtx: NavVisibilityContext = { ...ctx, activeModule: null };
  const sections = getVisibleNavSections(quickJumpCtx);
  for (const section of sections) {
    for (const item of section.items) {
      const href = resolveNavHref(item.href, activeProductionId);
      if (seenHrefs.has(href)) continue;
      seenHrefs.add(href);
      results.push({
        id: item.id,
        label: getItemDisplayLabel(item, quickJumpCtx),
        description: section.title,
        href,
        zone: section.zone,
        sectionTitle: section.title,
        icon: item.icon,
        keywords: item.keywords ?? [],
      });
    }
  }

  for (const extra of QUICK_JUMP_EXTRA_ITEMS) {
    if (!isNavModuleAllowed(extra.requiredModule, quickJumpCtx, false)) continue;
    if (!canSeeNavGate(extra.gate, quickJumpCtx)) continue;
    const href = resolveNavHref(extra.href, activeProductionId);
    if (seenHrefs.has(href)) continue;
    seenHrefs.add(href);
    const label =
      extra.id === "qj-settings"
        ? isAdminRole(ctx.globalRole) || isPlatformAdminRole(ctx.globalRole)
          ? "System Settings"
          : "Account Settings"
        : extra.label;
    results.push({
      id: extra.id,
      label,
      description: extra.description,
      href,
      zone: extra.zone,
      sectionTitle:
        extra.zone === "production"
          ? "Active Production"
          : extra.zone === "live"
          ? "Live & Show-Week"
          : extra.zone === "organization"
          ? "Organization"
          : "Tools & Public",
      icon: extra.icon,
      keywords: extra.keywords ?? [],
    });
  }

  return results;
}

export function filterQuickJumpItems(
  items: ResolvedQuickJumpItem[],
  query: string
): ResolvedQuickJumpItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const terms = q.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = [
      item.label,
      item.description,
      item.sectionTitle,
      item.href,
      ...item.keywords,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

// ---------------------------------------------------------------------------
// Production 4-Phase Navigation (Contextual Sidebar + Horizontal Tab Bar)
// ---------------------------------------------------------------------------

export type ProductionPhaseId = "casting" | "rehearsal" | "tech" | "show";

export interface ProductionPhaseDef {
  id: ProductionPhaseId;
  label: string;
  shortLabel: string;
  /** Route segments under `/production/[id]/` (or org-level live paths like `box-office`, `intercom/bridge`). */
  segments: readonly string[];
}

export const PRODUCTION_PHASES: readonly ProductionPhaseDef[] = [
  {
    id: "casting",
    label: "Casting & Prep",
    shortLabel: "Casting",
    segments: ["auditions", "callbacks", "casting", "cast", "conflicts", "roster"],
  },
  {
    id: "rehearsal",
    label: "Rehearsal & Script",
    shortLabel: "Rehearsal",
    segments: ["schedule", "daily-call", "script", "blocking", "analysis"],
  },
  {
    id: "tech",
    label: "Tech & Design",
    shortLabel: "Tech",
    segments: [
      "mic-plot",
      "tech-roster",
      "costumes",
      "presets",
      "quick-changes",
      "captions",
      "stage-clock",
      "stage-feed",
      "intercom/bridge",
    ],
  },
  {
    id: "show",
    label: "Show & FOH",
    shortLabel: "Show & FOH",
    segments: [
      "box-office",
      "foh",
      "playbill",
      "report",
      "committees",
      "volunteers",
      "team",
    ],
  },
];

/** Extracts the active production ID from a pathname like `/qa/production/12/blocking` or `/production/12/cast`. */
export function extractProductionIdFromPathname(
  pathname: string | null | undefined
): number | null {
  if (!pathname) return null;
  const match = pathname.match(/\/production\/(\d+)(?:\/|$)/);
  if (!match) return null;
  const id = Number.parseInt(match[1], 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/**
 * Extracts the trailing route segment under `/production/[id]/<segment>`.
 * Returns `null` if the pathname is not a `/production/[id]/*` route.
 */
export function getProductionRouteSegment(
  pathname: string | null | undefined
): string | null {
  if (!pathname) return null;
  const match = pathname.match(/\/production\/\d+\/(.+?)(?:\/|$|\?)/);
  if (match) return match[1].replace(/\/+$/, "");
  return null;
}

/**
 * Detects the active 4-phase tab from the current pathname.
 * Returns `null` when not on a `/production/[id]/*` route.
 */
export function getProductionPhaseFromPathname(
  pathname: string | null | undefined
): ProductionPhaseId | null {
  if (!pathname) return null;
  const prodId = extractProductionIdFromPathname(pathname);
  if (prodId === null) return null;

  const afterMatch = pathname.match(/\/production\/\d+\/([^?#]+)/);
  if (!afterMatch) return "casting";
  const rest = afterMatch[1].replace(/^\/+|\/+$/g, "");

  for (const phase of PRODUCTION_PHASES) {
    for (const seg of phase.segments) {
      if (rest === seg || rest.startsWith(`${seg}/`)) {
        return phase.id;
      }
    }
  }

  return "casting";
}

export interface ResolvedProductionPhaseItem {
  id: string;
  segment: string;
  label: string;
  href: string;
  icon: NavIconKey;
  exact?: boolean;
  alsoMatches?: string[];
  showUnreadBadge?: boolean;
}

export interface ResolvedProductionPhase {
  id: ProductionPhaseId;
  label: string;
  shortLabel: string;
  items: ResolvedProductionPhaseItem[];
  /** First permitted route in this phase, or `null` if the user has no access to any route in it. */
  firstHref: string | null;
}

const ORG_LEVEL_PRODUCTION_SEGMENTS: Readonly<Record<string, { label: string; href: string; icon: NavIconKey }>> = {
  "stage-clock": { label: "Stage Clock", href: "/stage-clock", icon: "clock" },
  "stage-feed": { label: "Stage Feed", href: "/stage-feed", icon: "video" },
  "intercom/bridge": { label: "Intercom Bridge", href: "/intercom/bridge", icon: "radio" },
  "box-office": { label: "Box Office", href: "/box-office", icon: "ticket" },
};

/**
 * Returns the 4 workflow phases filtered strictly through existing RBAC gates
 * from `getVisibleNavSections(ctx)` so no unauthorized link is ever shown.
 */
export function getVisibleProductionPhases(
  ctx: NavVisibilityContext,
  productionId: number | string
): ResolvedProductionPhase[] {
  const sections = getVisibleNavSections(ctx);
  const allVisibleItems = sections.flatMap((s) => s.items);

  return PRODUCTION_PHASES.map((phase) => {
    const items: ResolvedProductionPhaseItem[] = [];
    const seen = new Set<string>();

    for (const segment of phase.segments) {
      const targetProdSuffix = `/production/${productionId}/${segment}`;
      const orgMeta = ORG_LEVEL_PRODUCTION_SEGMENTS[segment];

      const matched = allVisibleItems.find((item) => {
        const resolved = resolveNavHref(item.href, productionId);
        return (
          resolved === targetProdSuffix ||
          resolved.endsWith(`/production/${productionId}/${segment}`) ||
          (orgMeta ? resolved === orgMeta.href : false)
        );
      });

      if (!matched) continue;
      const href = resolveNavHref(matched.href, productionId);
      if (seen.has(href)) continue;
      seen.add(href);

      items.push({
        id: matched.id,
        segment,
        label: getItemDisplayLabel(matched, ctx),
        href,
        icon: matched.icon,
        exact: matched.exact,
        alsoMatches: matched.alsoMatches,
        showUnreadBadge: matched.showUnreadBadge,
      });
    }

    return {
      id: phase.id,
      label: phase.label,
      shortLabel: phase.shortLabel,
      items,
      firstHref: items[0]?.href ?? null,
    };
  }).filter((phase) => phase.items.length > 0);
}

