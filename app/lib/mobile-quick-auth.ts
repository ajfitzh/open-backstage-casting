import {
  QA_TESTER_TENANT,
  getQaTesterAccounts,
  isQaTesterLoginEnabled,
  resolveQaTesterHandoff,
  type QaTesterAccount,
} from "@/app/lib/qa-tester-accounts";
import {
  createMobileAccessToken,
  createMobileRefreshToken,
  mapRoleToScope,
} from "@/app/lib/mobile-bearer";
import {
  computeCredentialFingerprint,
  createBiometricToken,
} from "@/app/lib/workspace-handoff";
import { normalizeDemoPasscodeInput } from "@/app/lib/demo-mode";
import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";
import {
  getDemoJourney,
  type DemoJourney,
} from "@/lib/test-scenarios/demo-journeys";
import {
  getScenarioCatalogEntry,
  isScenarioName,
  isScenarioPersona,
  type ScenarioName,
  type ScenarioPersona,
} from "@/lib/test-scenarios/catalog";

export const DEFAULT_MOBILE_QA_EMAIL = "director@qa.test";

export interface PublicQaTesterAccount {
  label: string;
  role: string;
  email: string;
}

export interface MobileQaAccountsPayload {
  enabled: boolean;
  tenant: string;
  accounts: PublicQaTesterAccount[];
}

export type ResolveMobileQaResult =
  | { ok: true; tenant: string; account: QaTesterAccount }
  | { ok: false; status: 400 | 403; error: string };

function sanitizeTenantSlug(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

export function listMobileQaTesterAccounts(): MobileQaAccountsPayload {
  if (!isQaTesterLoginEnabled(QA_TESTER_TENANT)) {
    return { enabled: false, tenant: QA_TESTER_TENANT, accounts: [] };
  }
  const accounts = getQaTesterAccounts(QA_TESTER_TENANT).map((account) => ({
    label: account.label,
    role: account.role,
    email: account.email,
  }));
  return {
    enabled: true,
    tenant: QA_TESTER_TENANT,
    accounts,
  };
}

export function resolveMobileQaTesterRequest(input: {
  email?: unknown;
  tenant?: unknown;
}): ResolveMobileQaResult {
  const requestedTenant = sanitizeTenantSlug(input.tenant) || QA_TESTER_TENANT;
  if (!isQaTesterLoginEnabled(requestedTenant)) {
    return {
      ok: false,
      status: 403,
      error: "QA tester login is not enabled for this workspace.",
    };
  }

  const rawEmail =
    typeof input.email === "string" && input.email.trim()
      ? input.email.trim()
      : DEFAULT_MOBILE_QA_EMAIL;
  const account = resolveQaTesterHandoff(requestedTenant, rawEmail);
  if (!account) {
    return {
      ok: false,
      status: 400,
      error: "Unknown QA tester account.",
    };
  }

  return {
    ok: true,
    tenant: QA_TESTER_TENANT,
    account,
  };
}

export type ParsedDemoScenarioRequest =
  | {
      ok: true;
      intent: "journey";
      passcode: string;
      journey: DemoJourney;
    }
  | {
      ok: true;
      intent: "scenario";
      passcode: string;
      scenario: ScenarioName;
      persona: ScenarioPersona;
    }
  | {
      ok: true;
      intent: "switch";
      passcode: string;
      tenant: string;
      persona: ScenarioPersona;
    }
  | {
      ok: false;
      status: 400;
      error: string;
    };

export function parseDemoScenarioRequest(body: unknown): ParsedDemoScenarioRequest {
  if (!body || typeof body !== "object") {
    return { ok: false, status: 400, error: "Invalid request payload." };
  }

  const raw = body as Record<string, unknown>;
  const intent = typeof raw.intent === "string" ? raw.intent.trim() : "";
  const passcode =
    typeof raw.passcode === "string" ? normalizeDemoPasscodeInput(raw.passcode) : "";

  if (intent === "journey") {
    const journeyId = typeof raw.journey === "string" ? raw.journey.trim() : "";
    const journey = getDemoJourney(journeyId);
    if (!journey) {
      return { ok: false, status: 400, error: "Unknown demo journey." };
    }
    return { ok: true, intent: "journey", passcode, journey };
  }

  if (intent === "scenario") {
    const scenarioRaw = typeof raw.scenario === "string" ? raw.scenario.trim() : "";
    if (!isScenarioName(scenarioRaw)) {
      return { ok: false, status: 400, error: "Unknown scenario." };
    }
    const catalog = getScenarioCatalogEntry(scenarioRaw);
    const personaRaw = typeof raw.persona === "string" ? raw.persona.trim() : "";
    if (personaRaw && !isScenarioPersona(personaRaw)) {
      return { ok: false, status: 400, error: "Unknown role." };
    }
    const persona: ScenarioPersona =
      personaRaw && isScenarioPersona(personaRaw) ? personaRaw : catalog.personas[0];
    return {
      ok: true,
      intent: "scenario",
      passcode,
      scenario: scenarioRaw,
      persona,
    };
  }

  if (intent === "switch") {
    const tenant = typeof raw.tenant === "string" ? raw.tenant.trim().toLowerCase() : "";
    const personaRaw = typeof raw.persona === "string" ? raw.persona.trim() : "";
    if (!isScenarioTenantSlug(tenant)) {
      return { ok: false, status: 400, error: "Invalid practice theater." };
    }
    if (!isScenarioPersona(personaRaw)) {
      return { ok: false, status: 400, error: "Unknown role." };
    }
    return {
      ok: true,
      intent: "switch",
      passcode,
      tenant,
      persona: personaRaw,
    };
  }

  return {
    ok: false,
    status: 400,
    error: "Invalid intent. Must be 'journey', 'scenario', or 'switch'.",
  };
}

export interface MobileAuthPayload {
  accessToken: string;
  refreshToken: string;
  biometricToken: string;
  expiresIn: number;
  tokenType: "Bearer";
  tenant: string;
  email: string;
  name: string;
  role: string;
  scope: "parent" | "actor" | "staff";
}

export function buildMobileAuthPayload(
  input: {
    email: string;
    name: string;
    tenant: string;
    role?: string | null;
    appPasswordHash?: string | null;
  },
  options?: { secret?: string; nowMs?: number }
): MobileAuthPayload {
  const memberRole = input.role || "Parent";
  const scope = mapRoleToScope(memberRole);
  const pwdFingerprint = computeCredentialFingerprint(input.appPasswordHash);

  const accessToken = createMobileAccessToken(
    {
      email: input.email,
      name: input.name,
      tenant: input.tenant,
      role: memberRole,
      scope,
      productionId: null,
      pwdFingerprint,
    },
    options
  );

  const refreshToken = createMobileRefreshToken(
    {
      email: input.email,
      name: input.name,
      tenant: input.tenant,
      role: memberRole,
      scope,
      productionId: null,
      pwdFingerprint,
    },
    options
  );

  const biometricToken = createBiometricToken(
    {
      email: input.email,
      name: input.name,
      tenant: input.tenant,
    },
    {
      ...options,
      passwordHash: input.appPasswordHash ?? null,
    }
  );

  return {
    accessToken,
    refreshToken,
    biometricToken,
    expiresIn: 900,
    tokenType: "Bearer",
    tenant: input.tenant,
    email: input.email,
    name: input.name,
    role: memberRole,
    scope,
  };
}
