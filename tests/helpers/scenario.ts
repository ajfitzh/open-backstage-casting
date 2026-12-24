import { test as base, expect, type Page } from "@playwright/test";
import dotenv from "dotenv";
import path from "node:path";
import {
  createScenario,
  deleteScenarioTenant,
} from "../../lib/test-scenarios/builders.ts";
import type { ScenarioInstance } from "../../lib/test-scenarios/types.ts";
import type { ScenarioName, ScenarioPersona } from "../../lib/test-scenarios/catalog.ts";
import { loginAsQaUser } from "./qa-tenant.ts";
import { tenantOrigin } from "./playwright-origin.ts";

dotenv.config({
  path: path.resolve(process.cwd(), ".env.local"),
  quiet: true,
});

function isLoopbackDatabase(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function scenarioApiOrigin(): string {
  return (
    process.env.PLAYWRIGHT_BASE_URL?.trim() ||
    process.env.PLAYWRIGHT_ORIGIN?.trim() ||
    "http://localhost:3001"
  );
}

function scenarioToken(): string {
  const token = process.env.TEST_SCENARIOS_TOKEN?.trim();
  if (!token) {
    throw new Error("TEST_SCENARIOS_TOKEN is required to call the scenario API.");
  }
  return token;
}

async function createScenarioInstance(name: ScenarioName): Promise<ScenarioInstance> {
  if (isLoopbackDatabase(process.env.DATABASE_URL) && !process.env.PLAYWRIGHT_BASE_URL) {
    return createScenario(name);
  }

  const response = await fetch(`${scenarioApiOrigin()}/api/test/scenarios`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-scenarios-token": scenarioToken(),
    },
    body: JSON.stringify({ name }),
  });
  const body = (await response.json()) as { ok?: boolean; scenario?: ScenarioInstance; error?: string };
  if (!response.ok || !body.scenario) {
    throw new Error(body.error || `Scenario API create failed (${response.status}).`);
  }
  return body.scenario;
}

async function deleteScenarioInstance(tenantSlug: string): Promise<void> {
  if (isLoopbackDatabase(process.env.DATABASE_URL) && !process.env.PLAYWRIGHT_BASE_URL) {
    await deleteScenarioTenant(tenantSlug);
    return;
  }

  await fetch(`${scenarioApiOrigin()}/api/test/scenarios/${tenantSlug}`, {
    method: "DELETE",
    headers: { "x-test-scenarios-token": scenarioToken() },
  });
}

export const test = base.extend<{
  createScenario: (name: ScenarioName) => Promise<ScenarioInstance>;
}>({
  createScenario: async ({}, applyFixture) => {
    const created: string[] = [];
    await applyFixture(async (name) => {
      const scenario = await createScenarioInstance(name);
      created.push(scenario.tenantSlug);
      return scenario;
    });
    for (const slug of created) {
      await deleteScenarioInstance(slug).catch(() => undefined);
    }
  },
});

export { expect };

export async function enterScenarioAs(
  page: Page,
  scenario: ScenarioInstance,
  persona: ScenarioPersona
): Promise<string> {
  const login = scenario.personas[persona];
  const origin = tenantOrigin(scenario.tenantSlug);
  await page.clock.install({ time: new Date(scenario.clockNow) });
  await loginAsQaUser(page, login.email, login.password, origin);
  return origin;
}
