import { NextRequest, NextResponse } from "next/server";
import { createHandoffToken } from "@/app/lib/workspace-handoff";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import { isScenarioPersona } from "@/lib/test-scenarios/catalog";
import { loadScenarioPersona } from "@/lib/test-scenarios/builders";
import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";
import { rejectIfGated, testScenarioJson } from "@/app/lib/test-scenarios-http";

export const dynamic = "force-dynamic";

function requestHost(req: NextRequest): { host: string; proto: string } {
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host;
  const proto =
    req.headers.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  return { host, proto };
}

export async function POST(req: NextRequest) {
  const denied = rejectIfGated(req);
  if (denied) return denied;

  const body = (await req.json().catch(() => ({}))) as {
    tenant?: string;
    persona?: string;
  };
  const tenant = (body.tenant || "").trim().toLowerCase();
  const persona = (body.persona || "").trim();

  if (!isScenarioTenantSlug(tenant) || !isScenarioPersona(persona)) {
    return testScenarioJson({ ok: false, error: "Invalid scenario tenant or persona." }, 400);
  }

  const account = await loadScenarioPersona(tenant, persona);
  if (!account) {
    return testScenarioJson({ ok: false, error: "Scenario persona not found." }, 404);
  }

  const token = createHandoffToken(
    { email: account.email, name: account.name, tenant },
    { ttlSeconds: 120 }
  );
  const { host, proto } = requestHost(req);
  const handoffUrl = buildTenantUrl(
    tenant,
    host,
    proto,
    `/api/auth/handoff?token=${encodeURIComponent(token)}`
  );

  return testScenarioJson({ ok: true, handoffUrl, tenant, persona, email: account.email });
}

export async function GET(req: NextRequest) {
  const denied = rejectIfGated(req);
  if (denied) return denied;
  return NextResponse.redirect(new URL("/test-scenarios", req.url));
}
