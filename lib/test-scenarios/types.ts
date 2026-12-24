import type { ScenarioName, ScenarioPersona } from "./catalog.ts";

export interface ScenarioPersonaLogin {
  persona: ScenarioPersona;
  label: string;
  email: string;
  password: string;
  role: string;
  personId: number;
}

export interface ScenarioInstance {
  name: ScenarioName;
  tenantSlug: string;
  organizationId: number;
  productionId: number;
  productionTitle: string;
  clockNow: string;
  expiresAt: string;
  password: string;
  personas: Record<ScenarioPersona, ScenarioPersonaLogin>;
  auditionPerformerName: string;
  callbackPerformerName: string;
  remainingAuditionPerformerName: string;
  castMemberName: string;
  volunteerShiftRole: string;
}
