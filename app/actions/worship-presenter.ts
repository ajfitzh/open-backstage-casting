// app/actions/worship-presenter.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  deleteServicePlanPg,
  deleteWorshipSongPg,
  reorderServicePlanItemsPg,
  saveServicePlanPg,
  saveWorshipSongPg,
  updatePresenterThemePg,
} from "@/app/lib/db/worship-presenter-repo";
import { isSafeMediaOrHttpsUrl } from "@/app/lib/spaces-media";
import {
  SERVICE_ITEM_KINDS,
  SONG_BLOCK_TYPES,
  type OrganizationWorshipPresenterState,
  type PresenterTheme,
  type ServicePlan,
  type ServiceQueueItem,
  type SongBlock,
  type SongSourceFormat,
  type WorshipSong,
} from "@/app/lib/worship-presenter-helpers";

const worshipMediaUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => isSafeMediaOrHttpsUrl(val), {
    message: "Media URL must be a valid https:// URL or /api/media/ path.",
  });

const songBlockSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum(SONG_BLOCK_TYPES),
  label: z.string().trim().min(1).max(80),
  lines: z.array(z.string().max(400)).max(200),
  chordLines: z.array(z.string().max(500)).max(200).optional(),
});

const saveSongSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  id: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(160),
  author: z.string().max(200).optional(),
  copyright: z.string().max(240).optional(),
  ccliNumber: z.string().max(32).optional(),
  songKey: z.string().max(16).optional(),
  tempoBpm: z.number().int().min(20).max(300).nullable().optional(),
  timeSignature: z.string().max(16).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  blocks: z.array(songBlockSchema).max(60),
  defaultArrangement: z.array(z.string().trim().min(1).max(80)).max(120).optional(),
  sourceFormat: z.enum(["chordpro", "openlyrics", "plain", "manual"]).optional(),
});

const deleteSongSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  songId: z.string().trim().min(1).max(80),
});

const themeOverrideSchema = z
  .object({
    backgroundColor: z.string().max(32).optional(),
    textColor: z.string().max(32).optional(),
    accentColor: z.string().max(32).optional(),
    fontFamily: z.string().max(120).optional(),
    fontSizePx: z.number().int().min(20).max(96).optional(),
    showCopyrightFooter: z.boolean().optional(),
    logoUrl: z.string().max(500).optional(),
  })
  .optional();

const slideDeckFrameSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().max(160).optional(),
  bodyLines: z.array(z.string().max(400)).max(40),
  footer: z.string().max(200).optional(),
  imageUrl: worshipMediaUrlSchema.optional(),
  themeOverride: themeOverrideSchema,
  backgroundId: z.string().max(64).optional(),
});

const serviceQueueItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  kind: z.enum(SERVICE_ITEM_KINDS),
  title: z.string().trim().min(1).max(160),
  notes: z.string().max(500).optional(),
  songId: z.string().trim().max(80).optional(),
  arrangementOverride: z.array(z.string().trim().min(1).max(80)).max(120).optional(),
  bodyLines: z.array(z.string().max(400)).max(80).optional(),
  scriptureRef: z.string().max(120).optional(),
  slides: z.array(slideDeckFrameSchema).max(60).optional(),
  logoLabel: z.string().max(120).optional(),
  videoUrl: worshipMediaUrlSchema.optional(),
  videoLoop: z.boolean().optional(),
  videoMuted: z.boolean().optional(),
  themeOverride: themeOverrideSchema,
  backgroundId: z.string().max(64).optional(),
});

const saveServiceSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  id: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(160),
  serviceDate: z.string().trim().min(4).max(32),
  campusOrRoom: z.string().max(120).optional(),
  items: z.array(serviceQueueItemSchema).max(120),
  themeOverride: themeOverrideSchema,
  backgroundId: z.string().max(64).optional(),
});

const deleteServiceSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  serviceId: z.string().trim().min(1).max(80),
});

const reorderServiceSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  serviceId: z.string().trim().min(1).max(80),
  orderedItemIds: z.array(z.string().trim().min(1).max(80)).max(120),
});

const updateThemeSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  theme: z.object({
    backgroundColor: z.string().max(32).optional(),
    textColor: z.string().max(32).optional(),
    accentColor: z.string().max(32).optional(),
    fontFamily: z.string().max(120).optional(),
    fontSizePx: z.number().int().min(20).max(96).optional(),
    showCopyrightFooter: z.boolean().optional(),
    logoUrl: z.string().max(500).optional(),
  }),
});

function revalidatePresenterRoutes(tenant: string) {
  revalidatePath(`/${tenant}/present/plan`);
}

export async function saveWorshipSongAction(input: {
  tenant: string;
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
}): Promise<
  | { success: true; song: WorshipSong; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  const parsed = saveSongSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid song payload.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }

  const res = await saveWorshipSongPg(parsed.data.tenant, parsed.data);
  if (res.success) {
    revalidatePresenterRoutes(parsed.data.tenant);
  }
  return res;
}

export async function deleteWorshipSongAction(input: {
  tenant: string;
  songId: string;
}): Promise<
  | { success: true; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  const parsed = deleteSongSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid delete song request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }

  const res = await deleteWorshipSongPg(parsed.data.tenant, parsed.data.songId);
  if (res.success) {
    revalidatePresenterRoutes(parsed.data.tenant);
  }
  return res;
}

export async function saveServicePlanAction(input: {
  tenant: string;
  id?: string;
  title: string;
  serviceDate: string;
  campusOrRoom?: string;
  items: ServiceQueueItem[];
}): Promise<
  | { success: true; service: ServicePlan; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  const parsed = saveServiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid service plan payload.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }

  const res = await saveServicePlanPg(parsed.data.tenant, parsed.data);
  if (res.success) {
    revalidatePresenterRoutes(parsed.data.tenant);
  }
  return res;
}

export async function deleteServicePlanAction(input: {
  tenant: string;
  serviceId: string;
}): Promise<
  | { success: true; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  const parsed = deleteServiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid delete service request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }

  const res = await deleteServicePlanPg(parsed.data.tenant, parsed.data.serviceId);
  if (res.success) {
    revalidatePresenterRoutes(parsed.data.tenant);
  }
  return res;
}

export async function reorderServicePlanItemsAction(input: {
  tenant: string;
  serviceId: string;
  orderedItemIds: string[];
}): Promise<
  | { success: true; service: ServicePlan; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  const parsed = reorderServiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid reorder request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }

  const res = await reorderServicePlanItemsPg(
    parsed.data.tenant,
    parsed.data.serviceId,
    parsed.data.orderedItemIds
  );
  if (res.success) {
    revalidatePresenterRoutes(parsed.data.tenant);
  }
  return res;
}

export async function updatePresenterThemeAction(input: {
  tenant: string;
  theme: Partial<PresenterTheme>;
}): Promise<
  | { success: true; theme: PresenterTheme; state: OrganizationWorshipPresenterState }
  | { success: false; error: string }
> {
  const parsed = updateThemeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid theme payload.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Worship Presenter requires PostgreSQL." };
  }

  const res = await updatePresenterThemePg(parsed.data.tenant, parsed.data.theme);
  if (res.success) {
    revalidatePresenterRoutes(parsed.data.tenant);
  }
  return res;
}
