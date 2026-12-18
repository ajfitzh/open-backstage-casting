import { NextRequest, NextResponse } from "next/server";
import {
  deleteApnsDeviceToken,
  upsertApnsDeviceToken,
  type ApnsEnvironment,
} from "@/app/lib/db/apns-device-repo";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getDb, schema } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const DEVICE_SCOPES = ["parent", "actor", "staff"] as const;

const TOKEN_PATTERN = /^[0-9a-f]{64,200}$/;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function mobileErrorResponse(error: unknown, fallback: string) {
  if (error instanceof MobileAuthError) {
    return json({ error: error.message }, error.status);
  }
  console.error(fallback, error);
  return json({ error: fallback }, 500);
}

async function readJsonObject(
  req: NextRequest
): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  try {
    const body = (await req.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false, response: json({ error: "Invalid request payload." }, 400) };
    }
    return { ok: true, value: body as Record<string, unknown> };
  } catch {
    return { ok: false, response: json({ error: "Invalid JSON body." }, 400) };
  }
}

function parseToken(value: unknown): { ok: true; token: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "token must be a lowercase hex device token." };
  }
  const token = value.trim().toLowerCase();
  if (!TOKEN_PATTERN.test(token)) {
    return { ok: false, error: "token must be a lowercase hex device token." };
  }
  return { ok: true, token };
}

function parseEnvironment(
  value: unknown
): { ok: true; environment: ApnsEnvironment } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "environment must be sandbox or production." };
  }
  const environment = value.trim();
  if (environment !== "sandbox" && environment !== "production") {
    return { ok: false, error: "environment must be sandbox or production." };
  }
  return { ok: true, environment };
}

async function resolveCaller(tenant: string, email: string) {
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) {
    return { ok: false as const, response: json({ error: "Organization not found." }, 404) };
  }

  const profile = await getTenantAccessProfilePg(tenant, email);
  const externalId = Number(profile?.id);
  if (!profile || !Number.isInteger(externalId) || externalId <= 0) {
    return { ok: false as const, response: json({ error: "Person not found." }, 404) };
  }

  const person = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.people,
    org.id,
    externalId
  );
  if (!person) {
    return { ok: false as const, response: json({ error: "Person not found." }, 404) };
  }

  return { ok: true as const, organizationId: org.id, personId: person.id };
}

export async function POST(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, [...DEVICE_SCOPES]);
    const body = await readJsonObject(req);
    if (!body.ok) return body.response;

    const token = parseToken(body.value.token);
    if (!token.ok) return json({ error: token.error }, 400);

    const environment = parseEnvironment(body.value.environment);
    if (!environment.ok) return json({ error: environment.error }, 400);

    const caller = await resolveCaller(principal.tenant, principal.email);
    if (!caller.ok) return caller.response;

    await upsertApnsDeviceToken({
      organizationId: caller.organizationId,
      personId: caller.personId,
      token: token.token,
      environment: environment.environment,
    });

    return json({ ok: true });
  } catch (error) {
    return mobileErrorResponse(error, "Unable to register device token.");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, [...DEVICE_SCOPES]);
    const body = await readJsonObject(req);
    if (!body.ok) return body.response;

    const token = parseToken(body.value.token);
    if (!token.ok) return json({ error: token.error }, 400);

    const caller = await resolveCaller(principal.tenant, principal.email);
    if (!caller.ok) return caller.response;

    const result = await deleteApnsDeviceToken({
      organizationId: caller.organizationId,
      personId: caller.personId,
      token: token.token,
    });
    if (result === "forbidden") {
      return json({ error: "Device token belongs to another person." }, 403);
    }

    return json({ ok: true });
  } catch (error) {
    return mobileErrorResponse(error, "Unable to unregister device token.");
  }
}
