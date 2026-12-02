import type { HandoffPayload } from "./workspace-handoff.ts";

export interface SyntheticAuthIdentity {
  id: string;
  name: string;
  email: string;
  role: "Admin" | "Guest" | "User";
}

export interface DatabaseEnvironment {
  databaseUrl?: string;
  databaseUrlUnpooled?: string;
}

export function isDevelopmentPasswordBypass(
  nodeEnv: string | undefined,
  password: string
): boolean {
  return (
    nodeEnv === "development" &&
    password === "dev-mode-bypass"
  );
}

export function hasConfiguredDatabase(
  environment: DatabaseEnvironment
): boolean {
  return Boolean(
    environment.databaseUrl?.trim() ||
      environment.databaseUrlUnpooled?.trim()
  );
}

export function createSyntheticDevelopmentAdmin(
  email: string
): SyntheticAuthIdentity {
  const normalizedEmail =
    email.trim().toLowerCase() || "local-admin@localhost";

  return {
    id: "dev-bypass-9999",
    name: "Local Admin",
    email: normalizedEmail,
    role: "Admin",
  };
}

/**
 * A signed handoff token proves token integrity and scope, but it does not
 * independently grant an application role.
 *
 * Tenant handoffs without a matching database member remain Guest. Main-domain
 * handoffs remain ordinary User identities for workspace discovery.
 */
export function createUnresolvedHandoffIdentity(
  payload: Pick<HandoffPayload, "email" | "name">,
  tenant: string | null | undefined
): SyntheticAuthIdentity {
  const email = payload.email.trim().toLowerCase();

  return {
    id: `handoff-${email}`,
    name: payload.name?.trim() || email,
    email,
    role: tenant ? "Guest" : "User",
  };
}
