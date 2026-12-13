// app/api/worship-presenter/route.ts
// Protected API route for Milestone H1: Worship Song Library & Order of Service Builder.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  deleteServicePlanPg,
  deleteWorshipSongPg,
  getWorshipPresenterDashboardPg,
  reorderServicePlanItemsPg,
  saveServicePlanPg,
  saveWorshipSongPg,
  updatePresenterThemePg,
} from "@/app/lib/db/worship-presenter-repo";
import { isSafeMediaOrHttpsUrl } from "@/app/lib/spaces-media";
import {
  buildPortableServicePack,
  filterWorshipSongs,
  serializePortableServicePackJson,
  SERVICE_ITEM_KINDS,
  SONG_BLOCK_TYPES,
} from "@/app/lib/worship-presenter-helpers";

export const dynamic = "force-dynamic";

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

const slideDeckFrameSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().max(160).optional(),
  bodyLines: z.array(z.string().max(400)).max(40),
  footer: z.string().max(200).optional(),
  imageUrl: worshipMediaUrlSchema.optional(),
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
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save_song"),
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
  }),
  z.object({
    action: z.literal("delete_song"),
    tenant: z.string().trim().min(1).max(80),
    songId: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal("save_service"),
    tenant: z.string().trim().min(1).max(80),
    id: z.string().trim().min(1).max(80).optional(),
    title: z.string().trim().min(1).max(160),
    serviceDate: z.string().trim().min(4).max(32),
    campusOrRoom: z.string().max(120).optional(),
    items: z.array(serviceQueueItemSchema).max(120),
  }),
  z.object({
    action: z.literal("delete_service"),
    tenant: z.string().trim().min(1).max(80),
    serviceId: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal("reorder_service_items"),
    tenant: z.string().trim().min(1).max(80),
    serviceId: z.string().trim().min(1).max(80),
    orderedItemIds: z.array(z.string().trim().min(1).max(80)).max(120),
  }),
  z.object({
    action: z.literal("update_theme"),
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
  }),
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tenant = (searchParams.get("tenant") || "").trim().toLowerCase();

  if (!tenant) {
    return NextResponse.json(
      { error: "Valid tenant query parameter is required." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(tenant, "manage_casting");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Worship Presenter requires PostgreSQL." },
      { status: 503 }
    );
  }

  const bundle = await getWorshipPresenterDashboardPg(tenant);
  if (!bundle) {
    return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  }

  const serviceId = (searchParams.get("serviceId") || "").trim();
  const format = (searchParams.get("format") || "").trim().toLowerCase();

  if (serviceId && format === "pack") {
    const service = bundle.state.services.find((sv) => sv.id === serviceId);
    if (!service) {
      return NextResponse.json({ error: "Service plan not found." }, { status: 404 });
    }
    const pack = buildPortableServicePack({
      tenantSlug: bundle.tenantSlug,
      organizationName: bundle.organizationName,
      service,
      songs: bundle.state.songs,
      theme: bundle.state.defaultTheme,
      includeChords: true,
    });
    const safeSlug =
      service.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "service";
    return new NextResponse(serializePortableServicePackJson(pack), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-service-pack.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const q = searchParams.get("q") || undefined;
  const filteredSongs = filterWorshipSongs(bundle.state.songs, q);

  return NextResponse.json(
    {
      tenantSlug: bundle.tenantSlug,
      organizationName: bundle.organizationName,
      songs: filteredSongs,
      services: bundle.state.services,
      defaultTheme: bundle.state.defaultTheme,
      updatedAt: bundle.state.updatedAt,
    },
    { status: 200 }
  );
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request payload." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Worship Presenter requires PostgreSQL." },
      { status: 503 }
    );
  }

  switch (parsed.data.action) {
    case "save_song": {
      const res = await saveWorshipSongPg(parsed.data.tenant, parsed.data);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }
    case "delete_song": {
      const res = await deleteWorshipSongPg(parsed.data.tenant, parsed.data.songId);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }
    case "save_service": {
      const res = await saveServicePlanPg(parsed.data.tenant, parsed.data);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }
    case "delete_service": {
      const res = await deleteServicePlanPg(parsed.data.tenant, parsed.data.serviceId);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }
    case "reorder_service_items": {
      const res = await reorderServicePlanItemsPg(
        parsed.data.tenant,
        parsed.data.serviceId,
        parsed.data.orderedItemIds
      );
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }
    case "update_theme": {
      const res = await updatePresenterThemePg(parsed.data.tenant, parsed.data.theme);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }
  }
}
