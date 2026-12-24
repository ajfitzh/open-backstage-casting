export function parseScenarioInstant(value: string | null | undefined): Date | null {
  const raw = (value || "").trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export function addUtcDays(base: Date, days: number): Date {
  const next = new Date(base.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}
