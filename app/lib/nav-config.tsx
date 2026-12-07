// app/lib/nav-config.tsx
import {
  AlertOctagon,
  Archive,
  Banknote,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Camera,
  ClipboardList,
  Clock,
  ExternalLink,
  FilePlus,
  GraduationCap,
  Home,
  Layers,
  LayoutGrid,
  Mail,
  MapPin,
  Megaphone,
  Mic,
  Mic2,
  Music2,
  Package,
  Radio,
  Receipt,
  Scissors,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Theater,
  Ticket,
  Tv,
  UserCheck,
  UserCircle,
  Users,
  UserSquare2,
  Video,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import {
  NAV_SECTION_DEFS,
  QUICK_JUMP_EXTRA_ITEMS,
  type NavIconKey,
  type NavZone,
} from "@/app/lib/nav-helpers";

export const NAV_ICON_MAP: Record<NavIconKey, LucideIcon> = {
  home: Home,
  mail: Mail,
  "user-circle": UserCircle,
  theater: Theater,
  calendar: Calendar,
  "book-open": BookOpen,
  "map-pin": MapPin,
  "clipboard-list": ClipboardList,
  "mic-2": Mic2,
  megaphone: Megaphone,
  "layout-grid": LayoutGrid,
  "user-square-2": UserSquare2,
  "alert-octagon": AlertOctagon,
  wrench: Wrench,
  scissors: Scissors,
  mic: Mic,
  layers: Layers,
  sparkles: Sparkles,
  users: Users,
  "shield-check": ShieldCheck,
  "user-check": UserCheck,
  ticket: Ticket,
  tv: Tv,
  clock: Clock,
  video: Video,
  camera: Camera,
  "bar-chart-3": BarChart3,
  wallet: Wallet,
  banknote: Banknote,
  "graduation-cap": GraduationCap,
  "file-plus": FilePlus,
  "sliders-horizontal": SlidersHorizontal,
  archive: Archive,
  "music-2": Music2,
  radio: Radio,
  subtitles: Subtitles,
  settings: Settings,
  package: Package,
  receipt: Receipt,
  "building-2": Building2,
  "external-link": ExternalLink,
};

export const ZONE_META: Record<
  NavZone,
  { label: string; badgeClass?: string }
> = {
  home: { label: "Home" },
  production: { label: "Active Production" },
  live: { label: "Live & Show-Week" },
  organization: { label: "Organization" },
  public: { label: "Public" },
};

export const QUICK_JUMP_OPEN_EVENT = "openBackstage:openQuickJump";

export function openQuickJumpPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(QUICK_JUMP_OPEN_EVENT));
  }
}

export function getNavIcon(key: NavIconKey): LucideIcon {
  return NAV_ICON_MAP[key] || LayoutGrid;
}

/**
 * Legacy compatibility projection of NAV_SECTIONS for any unmigrated consumer.
 * New code should use NAV_SECTIONS + getVisibleNavSections() directly.
 */
export const NAV_CONFIG = NAV_SECTION_DEFS.map((section) => ({
  title: section.title,
  color: section.accent,
  permission: section.gate?.permission,
  items: section.items.map((item) => ({
    label: item.label,
    href: item.href,
    icon: getNavIcon(item.icon),
    permission: item.gate?.permission,
    showUnreadBadge: item.showUnreadBadge,
  })),
}));

export { NAV_SECTION_DEFS as NAV_SECTIONS, QUICK_JUMP_EXTRA_ITEMS };
export * from "@/app/lib/nav-helpers";