// app/lib/db/worship-presenter-repo.ts
// Protected Drizzle repository for Milestone H1: Worship Song Library & Order of Service Builder.
// Reads and writes `organizations.settings.worshipPresenter` using strict column projections.

import { eq } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import { toMediaUrl } from "@/app/lib/spaces-media";
import {
  DEFAULT_WORSHIP_PRESENTER_STATE,
  deleteServiceFromState,
  deleteSongFromState,
  generateWorshipId,
  normalizePresenterTheme,
  normalizeWorshipPresenterState,
  upsertServiceInState,
  upsertSongInState,
  type OrganizationWorshipPresenterState,
  type PresenterTheme,
  type ServicePlan,
  type ServiceQueueItem,
  type SongBlock,
  type SongSourceFormat,
  type WorshipSong,
} from "@/app/lib/worship-presenter-helpers";

export interface WorshipPresenterDashboardBundle {
  tenantSlug: string;
  organizationName: string;
  state: OrganizationWorshipPresenterState;
}

export interface SaveWorshipSongInput {
  id?: string;
  title: string;
  author?: string;
  copyright?: string;
  ccliNumber?: string;
  songKey?: string;
  tempoBpm?: number | null;
  timeSignature?: string;
  tags?: string[];
  blocks: SongBlock[];
  defaultArrangement?: string[];
  sourceFormat?: SongSourceFormat;
}

export interface SaveServicePlanInput {
  id?: string;
  title: string;
  serviceDate: string;
  campusOrRoom?: string;
  items: ServiceQueueItem[];
}

async function getProjectedOrgBySlug(tenantSlug: string) {
  const cleanSlug = tenantSlug.trim().toLowerCase();
  if (!cleanSlug) return null;
  const db = getDb();
  const [org] = await db
    .select({
      id: schema.organizations.id,
      slug: schema.organizations.slug,
      name: schema.organizations.name,
      settings: schema.organizations.settings,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);
  return org ?? null;
}

function mapThemeUrls(theme: Partial<PresenterTheme> | undefined): Partial<PresenterTheme> | undefined {
  if (!theme) return theme;
  return {
    ...theme,
    ...(theme.logoUrl ? { logoUrl: toMediaUrl(theme.logoUrl) } : {}),
  };
}

function readPresenterState(
  settings: Record<string, unknown> | null
): OrganizationWorshipPresenterState {
  const normalized =
    !settings || settings.worshipPresenter === undefined
      ? normalizeWorshipPresenterState(DEFAULT_WORSHIP_PRESENTER_STATE)
      : normalizeWorshipPresenterState(settings.worshipPresenter);

  return {
    ...normalized,
    defaultTheme: {
      ...normalized.defaultTheme,
      ...(normalized.defaultTheme.logoUrl
        ? { logoUrl: toMediaUrl(normalized.defaultTheme.logoUrl) }
        : {}),
    },
    services: normalized.services.map((service) => ({
      ...service,
      ...(service.themeOverride
        ? { themeOverride: mapThemeUrls(service.themeOverride) }
        : {}),
      items: service.items.map((item) => ({
        ...item,
        ...(item.videoUrl ? { videoUrl: toMediaUrl(item.videoUrl) } : {}),
        ...(item.themeOverride
          ? { themeOverride: mapThemeUrls(item.themeOverride) }
          : {}),
        ...(item.slides
          ? {
              slides: item.slides.map((slide) => ({
                ...slide,
                ...(slide.imageUrl ? { imageUrl: toMediaUrl(slide.imageUrl) } : {}),
                ...(slide.themeOverride
                  ? { themeOverride: mapThemeUrls(slide.themeOverride) }
                  : {}),
              })),
            }
          : {}),
      })),
    })),
  };
}

async function persistPresenterState(
  org: { id: number; slug: string; settings: Record<string, unknown> | null },
  nextState: OrganizationWorshipPresenterState
): Promise<OrganizationWorshipPresenterState> {
  const clean = normalizeWorshipPresenterState({
    ...nextState,
    updatedAt: new Date().toISOString(),
  });

  const currentSettings = org.settings ?? {};
  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        worshipPresenter: clean,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}

export async function getWorshipPresenterDashboardPg(
  tenantSlug: string
): Promise<WorshipPresenterDashboardBundle | null> {
  if (!isPostgresEnabled()) return null;
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  return {
    tenantSlug: org.slug,
    organizationName: org.name,
    state: readPresenterState((org.settings ?? null) as Record<string, unknown> | null),
  };
}

export async function saveWorshipSongPg(
  tenantSlug: string,
  input: SaveWorshipSongInput
): Promise<
  | { success: true; song: WorshipSong; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const current = readPresenterState((org.settings ?? null) as Record<string, unknown> | null);
  const now = new Date().toISOString();
  const existing = input.id ? current.songs.find((s) => s.id === input.id) : undefined;
  const songId = existing?.id || input.id?.trim() || generateWorshipId("song");

  const validBlockIds = new Set(input.blocks.map((b) => b.id));
  const rawArrangement =
    input.defaultArrangement && input.defaultArrangement.length > 0
      ? input.defaultArrangement.filter((id) => validBlockIds.has(id))
      : input.blocks.map((b) => b.id);

  const song: WorshipSong = {
    id: songId,
    title: input.title.trim(),
    author: (input.author || "").trim(),
    copyright: (input.copyright || "").trim(),
    ccliNumber: (input.ccliNumber || "").replace(/[^0-9]/g, ""),
    songKey: (input.songKey || "").trim(),
    tempoBpm:
      typeof input.tempoBpm === "number" && Number.isFinite(input.tempoBpm) && input.tempoBpm > 0
        ? Math.round(input.tempoBpm)
        : null,
    timeSignature: (input.timeSignature || "4/4").trim() || "4/4",
    tags: Array.from(
      new Set((input.tags || []).map((t) => t.trim()).filter(Boolean))
    ),
    blocks: input.blocks,
    defaultArrangement: rawArrangement.length > 0 ? rawArrangement : input.blocks.map((b) => b.id),
    sourceFormat: input.sourceFormat || existing?.sourceFormat || "manual",
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  const savedState = await persistPresenterState(
    { id: org.id, slug: org.slug, settings: (org.settings ?? null) as Record<string, unknown> | null },
    upsertSongInState(current, song)
  );

  return { success: true, song, state: savedState };
}

export async function deleteWorshipSongPg(
  tenantSlug: string,
  songId: string
): Promise<
  | { success: true; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const current = readPresenterState((org.settings ?? null) as Record<string, unknown> | null);
  const savedState = await persistPresenterState(
    { id: org.id, slug: org.slug, settings: (org.settings ?? null) as Record<string, unknown> | null },
    deleteSongFromState(current, songId)
  );

  return { success: true, state: savedState };
}

export async function saveServicePlanPg(
  tenantSlug: string,
  input: SaveServicePlanInput
): Promise<
  | { success: true; service: ServicePlan; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const current = readPresenterState((org.settings ?? null) as Record<string, unknown> | null);
  const now = new Date().toISOString();
  const existing = input.id ? current.services.find((sv) => sv.id === input.id) : undefined;
  const serviceId = existing?.id || input.id?.trim() || generateWorshipId("svc");

  const service: ServicePlan = {
    id: serviceId,
    title: input.title.trim(),
    serviceDate: input.serviceDate.trim(),
    ...(input.campusOrRoom?.trim() ? { campusOrRoom: input.campusOrRoom.trim() } : {}),
    items: input.items,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  const savedState = await persistPresenterState(
    { id: org.id, slug: org.slug, settings: (org.settings ?? null) as Record<string, unknown> | null },
    upsertServiceInState(current, service)
  );

  return { success: true, service, state: savedState };
}

export async function deleteServicePlanPg(
  tenantSlug: string,
  serviceId: string
): Promise<
  | { success: true; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const current = readPresenterState((org.settings ?? null) as Record<string, unknown> | null);
  const savedState = await persistPresenterState(
    { id: org.id, slug: org.slug, settings: (org.settings ?? null) as Record<string, unknown> | null },
    deleteServiceFromState(current, serviceId)
  );

  return { success: true, state: savedState };
}

export async function reorderServicePlanItemsPg(
  tenantSlug: string,
  serviceId: string,
  orderedItemIds: string[]
): Promise<
  | { success: true; service: ServicePlan; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const current = readPresenterState((org.settings ?? null) as Record<string, unknown> | null);
  const existing = current.services.find((sv) => sv.id === serviceId);
  if (!existing) return { success: false, error: "Service plan not found." };

  const byId = new Map(existing.items.map((item) => [item.id, item]));
  const reordered: ServiceQueueItem[] = [];
  const seen = new Set<string>();

  for (const id of orderedItemIds) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      reordered.push(item);
      seen.add(id);
    }
  }
  // Preserve any items omitted from orderedItemIds at the end so data is never lost
  for (const item of existing.items) {
    if (!seen.has(item.id)) {
      reordered.push(item);
    }
  }

  const updatedService: ServicePlan = {
    ...existing,
    items: reordered,
    updatedAt: new Date().toISOString(),
  };

  const savedState = await persistPresenterState(
    { id: org.id, slug: org.slug, settings: (org.settings ?? null) as Record<string, unknown> | null },
    upsertServiceInState(current, updatedService)
  );

  return { success: true, service: updatedService, state: savedState };
}

export async function updatePresenterThemePg(
  tenantSlug: string,
  themePatch: Partial<PresenterTheme>
): Promise<
  | { success: true; theme: PresenterTheme; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const current = readPresenterState((org.settings ?? null) as Record<string, unknown> | null);
  const nextTheme = normalizePresenterTheme({
    ...current.defaultTheme,
    ...themePatch,
  });

  const savedState = await persistPresenterState(
    { id: org.id, slug: org.slug, settings: (org.settings ?? null) as Record<string, unknown> | null },
    {
      ...current,
      defaultTheme: nextTheme,
    }
  );

  return { success: true, theme: nextTheme, state: savedState };
}
