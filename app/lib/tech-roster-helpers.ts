export const DEFAULT_TECH_DUTY_ROLES = [
  "Stage Manager",
  "ASM / Deck SL",
  "ASM / Deck SR",
  "Sound / A1",
  "Mic Tech / A2",
  "Lights / LX",
  "Spot 1",
  "Spot 2",
  "Fly / Curtain",
  "Captions / Projections",
] as const;

export const CRITICAL_TECH_DUTY_ROLES = [
  "Stage Manager",
  "Sound / A1",
  "Lights / LX",
] as const;

export interface TechDutySlotAssignment {
  personId: number | null;
  personName: string;
  confirmed: boolean;
  notes?: string;
}

export interface ProductionTechRosterConfig {
  customRoles: string[];
  /** Keyed by String(eventId) -> Record<roleName, TechDutySlotAssignment> */
  byEventId: Record<string, Record<string, TechDutySlotAssignment>>;
}

export interface TechRosterEventInput {
  id: number;
  eventDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  notes: string;
}

export interface TechRosterCrewOption {
  personId: number;
  name: string;
  roles: string[];
}

export interface TechRosterDoubleBooking {
  eventId: number;
  eventLabel: string;
  personName: string;
  roles: string[];
}

export interface TechRosterCriticalGap {
  eventId: number;
  eventLabel: string;
  role: string;
}

export interface TechRosterWorkloadEntry {
  key: string;
  personId: number | null;
  name: string;
  totalShifts: number;
  confirmedShifts: number;
  roles: string[];
}

export interface TechRosterEventRow {
  event: TechRosterEventInput;
  eventLabel: string;
  slotsByRole: Record<string, TechDutySlotAssignment | null>;
  filledCount: number;
  totalRoles: number;
  doubleBookedRoles: string[];
  unfilledCriticalRoles: string[];
}

export interface TechRosterMatrixResult {
  roles: string[];
  rows: TechRosterEventRow[];
  doubleBookings: TechRosterDoubleBooking[];
  criticalGaps: TechRosterCriticalGap[];
  workload: TechRosterWorkloadEntry[];
  summary: {
    totalSlots: number;
    filledSlots: number;
    confirmedSlots: number;
    coveragePct: number;
    unfilledCriticalCount: number;
    doubleBookingCount: number;
  };
}

export const EMPTY_TECH_ROSTER_CONFIG: ProductionTechRosterConfig = {
  customRoles: [],
  byEventId: {},
};

function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function getAllDutyRoles(customRoles: readonly string[] = []): string[] {
  const seen = new Set<string>();
  const roles: string[] = [];
  for (const r of [...DEFAULT_TECH_DUTY_ROLES, ...customRoles]) {
    const clean = r.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    roles.push(clean);
  }
  return roles;
}

export function normalizeTechRosterConfig(raw: unknown): ProductionTechRosterConfig {
  if (!raw || typeof raw !== "object") {
    return { customRoles: [], byEventId: {} };
  }
  const obj = raw as Record<string, unknown>;
  const customRoles = Array.isArray(obj.customRoles)
    ? Array.from(
        new Set(
          obj.customRoles
            .filter((r): r is string => typeof r === "string")
            .map((r) => r.trim())
            .filter(Boolean)
        )
      )
    : [];

  const byEventId: Record<string, Record<string, TechDutySlotAssignment>> = {};
  if (obj.byEventId && typeof obj.byEventId === "object") {
    for (const [evKey, roleMap] of Object.entries(
      obj.byEventId as Record<string, unknown>
    )) {
      if (!evKey.trim() || !roleMap || typeof roleMap !== "object") continue;
      const cleanRoles: Record<string, TechDutySlotAssignment> = {};
      for (const [roleName, slotVal] of Object.entries(
        roleMap as Record<string, unknown>
      )) {
        if (!roleName.trim() || !slotVal || typeof slotVal !== "object") continue;
        const s = slotVal as Record<string, unknown>;
        const personName =
          typeof s.personName === "string" ? s.personName.trim() : "";
        if (!personName) continue;
        const personId =
          typeof s.personId === "number" &&
          Number.isInteger(s.personId) &&
          s.personId > 0
            ? s.personId
            : null;
        cleanRoles[roleName.trim()] = {
          personId,
          personName,
          confirmed: Boolean(s.confirmed),
          ...(typeof s.notes === "string" && s.notes.trim()
            ? { notes: s.notes.trim() }
            : {}),
        };
      }
      if (Object.keys(cleanRoles).length > 0) {
        byEventId[evKey.trim()] = cleanRoles;
      }
    }
  }

  return { customRoles, byEventId };
}

export function cloneEventAssignments(
  config: ProductionTechRosterConfig,
  sourceEventId: number,
  targetEventId: number
): ProductionTechRosterConfig {
  const sourceSlots = config.byEventId[String(sourceEventId)];
  if (!sourceSlots) return config;

  const cloned: Record<string, TechDutySlotAssignment> = {};
  for (const [role, slot] of Object.entries(sourceSlots)) {
    cloned[role] = {
      personId: slot.personId,
      personName: slot.personName,
      confirmed: false,
      ...(slot.notes ? { notes: slot.notes } : {}),
    };
  }

  return {
    ...config,
    byEventId: {
      ...config.byEventId,
      [String(targetEventId)]: cloned,
    },
  };
}

export function buildTechRosterMatrix(input: {
  events: readonly TechRosterEventInput[];
  config?: ProductionTechRosterConfig | null;
}): TechRosterMatrixResult {
  const config = input.config ?? EMPTY_TECH_ROSTER_CONFIG;
  const roles = getAllDutyRoles(config.customRoles);
  const criticalSet = new Set<string>(
    CRITICAL_TECH_DUTY_ROLES.map((r) => r.toLowerCase())
  );

  const rows: TechRosterEventRow[] = [];
  const doubleBookings: TechRosterDoubleBooking[] = [];
  const criticalGaps: TechRosterCriticalGap[] = [];

  const workloadMap = new Map<
    string,
    {
      personId: number | null;
      name: string;
      totalShifts: number;
      confirmedShifts: number;
      roles: Set<string>;
    }
  >();

  let totalSlots = 0;
  let filledSlots = 0;
  let confirmedSlots = 0;

  for (const event of input.events) {
    const eventLabel = [
      event.eventDate || "TBD",
      event.eventType || "Tech / Show",
      event.startTime ? `(${event.startTime})` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const eventMap = config.byEventId[String(event.id)] ?? {};
    const slotsByRole: Record<string, TechDutySlotAssignment | null> = {};
    const personRolesInEvent = new Map<string, { name: string; roles: string[] }>();
    const unfilledCriticalRoles: string[] = [];
    let eventFilled = 0;

    for (const role of roles) {
      totalSlots += 1;
      const slot = eventMap[role] ?? null;
      slotsByRole[role] = slot;

      if (!slot || !slot.personName.trim()) {
        if (criticalSet.has(role.toLowerCase())) {
          unfilledCriticalRoles.push(role);
          criticalGaps.push({ eventId: event.id, eventLabel, role });
        }
        continue;
      }

      filledSlots += 1;
      eventFilled += 1;
      if (slot.confirmed) confirmedSlots += 1;

      const personKey =
        slot.personId != null
          ? `id:${slot.personId}`
          : `name:${slot.personName.trim().toLowerCase()}`;

      const evPerson = personRolesInEvent.get(personKey) ?? {
        name: slot.personName.trim(),
        roles: [],
      };
      evPerson.roles.push(role);
      personRolesInEvent.set(personKey, evPerson);

      const wl = workloadMap.get(personKey) ?? {
        personId: slot.personId,
        name: slot.personName.trim(),
        totalShifts: 0,
        confirmedShifts: 0,
        roles: new Set<string>(),
      };
      wl.totalShifts += 1;
      if (slot.confirmed) wl.confirmedShifts += 1;
      wl.roles.add(role);
      workloadMap.set(personKey, wl);
    }

    const doubleBookedRoles: string[] = [];
    for (const info of personRolesInEvent.values()) {
      if (info.roles.length > 1) {
        doubleBookings.push({
          eventId: event.id,
          eventLabel,
          personName: info.name,
          roles: [...info.roles],
        });
        doubleBookedRoles.push(...info.roles);
      }
    }

    rows.push({
      event,
      eventLabel,
      slotsByRole,
      filledCount: eventFilled,
      totalRoles: roles.length,
      doubleBookedRoles,
      unfilledCriticalRoles,
    });
  }

  const workload: TechRosterWorkloadEntry[] = Array.from(workloadMap.entries())
    .map(([key, info]) => ({
      key,
      personId: info.personId,
      name: info.name,
      totalShifts: info.totalShifts,
      confirmedShifts: info.confirmedShifts,
      roles: Array.from(info.roles),
    }))
    .sort((a, b) => {
      if (b.totalShifts !== a.totalShifts) return b.totalShifts - a.totalShifts;
      return a.name.localeCompare(b.name);
    });

  const coveragePct =
    totalSlots > 0 ? Math.round((filledSlots / totalSlots) * 100) : 0;

  return {
    roles,
    rows,
    doubleBookings,
    criticalGaps,
    workload,
    summary: {
      totalSlots,
      filledSlots,
      confirmedSlots,
      coveragePct,
      unfilledCriticalCount: criticalGaps.length,
      doubleBookingCount: doubleBookings.length,
    },
  };
}

export function exportTechRosterCsv(matrix: TechRosterMatrixResult): string {
  const headers = [
    "Event / Date",
    "Call Time",
    "Role",
    "Assigned Crew",
    "Confirmed Status",
    "Notes",
  ];
  const rows: string[] = [headers.map(csvCell).join(",")];

  for (const row of matrix.rows) {
    const callTime = [row.event.startTime, row.event.endTime]
      .filter(Boolean)
      .join("–");
    for (const role of matrix.roles) {
      const slot = row.slotsByRole[role];
      rows.push(
        [
          `${row.event.eventDate} ${row.event.eventType}`.trim(),
          callTime || "TBD",
          role,
          slot?.personName || "OPEN",
          slot ? (slot.confirmed ? "CONFIRMED" : "PENDING") : "UNFILLED",
          slot?.notes || "",
        ]
          .map(csvCell)
          .join(",")
      );
    }
  }

  return rows.join("\n");
}

export function formatTechRosterPlainText(
  matrix: TechRosterMatrixResult,
  productionTitle: string
): string {
  const lines: string[] = [];
  lines.push(`TECH WEEK & BOOTH DUTY ROSTER — ${productionTitle}`);
  lines.push(
    `Coverage: ${matrix.summary.filledSlots}/${matrix.summary.totalSlots} (${matrix.summary.coveragePct}%) | Critical Gaps: ${matrix.summary.unfilledCriticalCount} | Double-Bookings: ${matrix.summary.doubleBookingCount}`
  );
  lines.push("");

  for (const row of matrix.rows) {
    lines.push(`=== ${row.eventLabel} ===`);
    for (const role of matrix.roles) {
      const slot = row.slotsByRole[role];
      const status = slot
        ? `${slot.personName} [${slot.confirmed ? "CONFIRMED" : "PENDING"}]`
        : "OPEN";
      lines.push(`  - ${role}: ${status}`);
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}
