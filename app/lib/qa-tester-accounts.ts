/**
 * Seeded QA tenant accounts (see scripts/seed-qa-tenant.ts) used by the
 * "Tester" quick-login panel on the login page.
 *
 * Only exposed on the `qa` tenant, and only when not in production unless
 * ENABLE_QA_TESTER_LOGIN=true is explicitly set.
 */
export interface QaTesterAccount {
  label: string;
  role: string;
  email: string;
  password: string;
}

export const QA_TESTER_TENANT = "qa";

const QA_TESTER_PASSWORD = process.env.QA_TEST_PASSWORD || "test1234";

const QA_TESTER_ACCOUNTS: Omit<QaTesterAccount, "password">[] = [
  { label: "QA Admin", role: "Admin", email: "admin@qa.test" },
  { label: "Dana Director", role: "Director", email: "director@qa.test" },
  { label: "Miles Music", role: "Staff (Music Director)", email: "music@qa.test" },
  { label: "Casey Checkin", role: "Check In Team", email: "checkin@qa.test" },
  { label: "Pat Parent", role: "Parent/Guardian", email: "parent@qa.test" },
];

/**
 * Non-QA tenants that also show the "Tester" button. On these tenants the
 * button does not sign in locally; it hands the tester off to the QA tenant
 * (qa.<base-host>/login?tester=<email>), which then auto-signs them in.
 */
export const QA_TESTER_LAUNCHER_TENANTS = ["cytfred"];

function isQaTesterEnvEnabled(): boolean {
  if (process.env.ENABLE_QA_TESTER_LOGIN === "false") return false;
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.ENABLE_QA_TESTER_LOGIN === "true"
  );
}

export function isQaTesterLoginEnabled(tenant: string): boolean {
  if (tenant.toLowerCase() !== QA_TESTER_TENANT) return false;
  return isQaTesterEnvEnabled();
}

export function isQaTesterLauncherEnabled(tenant: string): boolean {
  if (!QA_TESTER_LAUNCHER_TENANTS.includes(tenant.toLowerCase())) return false;
  return isQaTesterEnvEnabled();
}

export function getQaTesterAccounts(tenant: string): QaTesterAccount[] {
  if (!isQaTesterLoginEnabled(tenant)) return [];
  return QA_TESTER_ACCOUNTS.map((a) => ({ ...a, password: QA_TESTER_PASSWORD }));
}

/**
 * Accounts listed on a launcher tenant (e.g. cytfred). Passwords are never
 * sent to non-QA tenants; the QA tenant's login page holds them.
 */
export function getQaTesterLauncherAccounts(
  tenant: string
): Omit<QaTesterAccount, "password">[] {
  if (!isQaTesterLauncherEnabled(tenant)) return [];
  return QA_TESTER_ACCOUNTS.map((a) => ({ ...a }));
}

/**
 * Resolve a `?tester=<email>` handoff on the QA tenant to a full account.
 * Returns null unless the tenant is QA, tester login is enabled, and the
 * email is one of the seeded tester accounts.
 */
export function resolveQaTesterHandoff(
  tenant: string,
  email: string | string[] | undefined
): QaTesterAccount | null {
  if (typeof email !== "string" || !email) return null;
  const normalized = email.trim().toLowerCase();
  return (
    getQaTesterAccounts(tenant).find((a) => a.email.toLowerCase() === normalized) ?? null
  );
}
