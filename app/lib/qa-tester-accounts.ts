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

export function isQaTesterLoginEnabled(tenant: string): boolean {
  if (tenant.toLowerCase() !== QA_TESTER_TENANT) return false;
  if (process.env.ENABLE_QA_TESTER_LOGIN === "false") return false;
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.ENABLE_QA_TESTER_LOGIN === "true"
  );
}

export function getQaTesterAccounts(tenant: string): QaTesterAccount[] {
  if (!isQaTesterLoginEnabled(tenant)) return [];
  return QA_TESTER_ACCOUNTS.map((a) => ({ ...a, password: QA_TESTER_PASSWORD }));
}
