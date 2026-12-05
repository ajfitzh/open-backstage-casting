export type ConflictSeverity = "clear" | "partial" | "full";

export interface DailyCallEventOption {
  id: number;
  eventDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  notes: string;
  linkedSceneIds: number[];
}

export interface DailyCallSceneOption {
  id: number;
  sceneName: string;
  act: string;
  sortOrder: number;
  castPersonIds: number[];
  roleIds: number[];
}

export interface DailyCallCastMember {
  personId: number;
  name: string;
  roles: string[];
  roleIds: number[];
  hasEmail: boolean;
}

export interface DailyCallConflictRecord {
  id: number;
  personId: number;
  eventId: number | null;
  eventDate: string | null;
  conflictType: string | null;
  minutesLateEarly: number | null;
  startTime?: string | null;
  endTime?: string | null;
  notes: string | null;
}

export interface CalledCastConflictEntry {
  personId: number;
  name: string;
  roles: string[];
  calledScenes: string[];
  severity: ConflictSeverity;
  conflictSummary: string | null;
  conflictDetails: string[];
  hasEmail: boolean;
}

export interface DailyCallCrossCheckResult {
  entries: CalledCastConflictEntry[];
  summary: {
    totalCalled: number;
    clearCount: number;
    partialCount: number;
    fullCount: number;
  };
}

export function escapeHtml(value: unknown): string {
  const s = value == null ? "" : String(value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Parses 12h or 24h time strings ("18:00", "6:30 PM", "6:30pm", "18:00:00") into minutes since midnight.
 */
export function parseTimeToMinutes(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const ampmMatch = trimmed.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm)$/i);
  if (ampmMatch) {
    let hours = Number(ampmMatch[1]);
    const mins = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
    const meridiem = ampmMatch[3].toLowerCase();
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null;
    if (meridiem === "pm" && hours !== 12) hours += 12;
    if (meridiem === "am" && hours === 12) hours = 0;
    return hours * 60 + mins;
  }

  const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24Match) {
    const hours = Number(h24Match[1]);
    const mins = Number(h24Match[2]);
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  return null;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const meridiem = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, "0")} ${meridiem}`;
}

function classifySingleConflict(
  conflict: DailyCallConflictRecord,
  callStartMin: number | null,
  callEndMin: number | null
): { severity: ConflictSeverity; detail: string } {
  const reasonSuffix = conflict.notes?.trim() ? ` — ${conflict.notes.trim()}` : "";
  const conflictStart = parseTimeToMinutes(conflict.startTime);
  const conflictEnd = parseTimeToMinutes(conflict.endTime);

  // 1. Explicit time range overlap
  if (
    conflictStart !== null &&
    conflictEnd !== null &&
    conflictEnd > conflictStart &&
    callStartMin !== null &&
    callEndMin !== null &&
    callEndMin > callStartMin
  ) {
    const overlapStart = Math.max(callStartMin, conflictStart);
    const overlapEnd = Math.min(callEndMin, conflictEnd);
    if (overlapEnd <= overlapStart) {
      return { severity: "clear", detail: "" };
    }

    const windowText = `${formatMinutesToTime(overlapStart)}–${formatMinutesToTime(overlapEnd)}`;
    if (overlapStart <= callStartMin && overlapEnd >= callEndMin) {
      return {
        severity: "full",
        detail: `Full conflict ${windowText}${reasonSuffix}`,
      };
    }

    if (overlapStart <= callStartMin) {
      return {
        severity: "partial",
        detail: `Conflict ${windowText} (Late arrival)${reasonSuffix}`,
      };
    }

    if (overlapEnd >= callEndMin) {
      return {
        severity: "partial",
        detail: `Conflict ${windowText} (Leaves at ${formatMinutesToTime(overlapStart)})${reasonSuffix}`,
      };
    }

    return {
      severity: "partial",
      detail: `Conflict ${windowText} (Mid-rehearsal)${reasonSuffix}`,
    };
  }

  // 2. Structured conflictType + minutesLateEarly (standard DB schema)
  const typeLower = (conflict.conflictType || "").trim().toLowerCase();
  const mins =
    typeof conflict.minutesLateEarly === "number" &&
    Number.isFinite(conflict.minutesLateEarly) &&
    conflict.minutesLateEarly > 0
      ? Math.round(conflict.minutesLateEarly)
      : null;

  const callDuration =
    callStartMin !== null && callEndMin !== null && callEndMin > callStartMin
      ? callEndMin - callStartMin
      : null;

  if (typeLower.includes("late")) {
    if (mins !== null && callDuration !== null && mins >= callDuration) {
      return {
        severity: "full",
        detail: `Full conflict (${mins}m late covers entire call)${reasonSuffix}`,
      };
    }
    if (mins !== null && callStartMin !== null) {
      const arriveAt = callStartMin + mins;
      return {
        severity: "partial",
        detail: `Conflict ${formatMinutesToTime(callStartMin)}–${formatMinutesToTime(
          arriveAt
        )} (Late arrival)${reasonSuffix}`,
      };
    }
    return {
      severity: "partial",
      detail: `Late arrival${mins ? ` (${mins}m)` : ""}${reasonSuffix}`,
    };
  }

  if (typeLower.includes("early") || typeLower.includes("leave")) {
    if (mins !== null && callDuration !== null && mins >= callDuration) {
      return {
        severity: "full",
        detail: `Full conflict (leaves ${mins}m early covers entire call)${reasonSuffix}`,
      };
    }
    if (mins !== null && callEndMin !== null) {
      const leaveAt = Math.max(0, callEndMin - mins);
      return {
        severity: "partial",
        detail: `Conflict ${formatMinutesToTime(leaveAt)}–${formatMinutesToTime(
          callEndMin
        )} (Leaves at ${formatMinutesToTime(leaveAt)})${reasonSuffix}`,
      };
    }
    return {
      severity: "partial",
      detail: `Early departure${mins ? ` (${mins}m)` : ""}${reasonSuffix}`,
    };
  }

  if (typeLower.includes("partial")) {
    return {
      severity: "partial",
      detail: `Partial conflict${reasonSuffix}`,
    };
  }

  return {
    severity: "full",
    detail: `${conflict.conflictType?.trim() || "Full Absence"}${reasonSuffix}`,
  };
}

const SEVERITY_RANK: Record<ConflictSeverity, number> = {
  full: 0,
  partial: 1,
  clear: 2,
};

export function resolveCalledCastWithConflicts(input: {
  selectedSceneIds: readonly number[];
  scenes: readonly DailyCallSceneOption[];
  cast: readonly DailyCallCastMember[];
  conflicts: readonly DailyCallConflictRecord[];
  eventId?: number | null;
  eventDate?: string | null;
  callStartTime?: string | null;
  callEndTime?: string | null;
}): DailyCallCrossCheckResult {
  const selectedIdSet = new Set(input.selectedSceneIds);
  const selectedScenes = input.scenes.filter((s) => selectedIdSet.has(s.id));

  const castById = new Map<number, DailyCallCastMember>();
  for (const member of input.cast) {
    castById.set(member.personId, member);
  }

  // Map personId -> Set of scene names they are called for
  const calledScenesByPerson = new Map<number, Set<string>>();

  for (const scene of selectedScenes) {
    const sceneLabel = scene.act ? `${scene.act}: ${scene.sceneName}` : scene.sceneName;
    const matchedPersonIds = new Set<number>();

    for (const pid of scene.castPersonIds) {
      matchedPersonIds.add(pid);
    }

    if (scene.roleIds.length > 0) {
      const sceneRoleSet = new Set(scene.roleIds);
      for (const member of input.cast) {
        if (member.roleIds.some((rid) => sceneRoleSet.has(rid))) {
          matchedPersonIds.add(member.personId);
        }
      }
    }

    for (const pid of matchedPersonIds) {
      if (!castById.has(pid)) continue;
      let set = calledScenesByPerson.get(pid);
      if (!set) {
        set = new Set<string>();
        calledScenesByPerson.set(pid, set);
      }
      set.add(sceneLabel);
    }
  }

  const normalizedDate = (input.eventDate || "").trim().slice(0, 10);
  const callStartMin = parseTimeToMinutes(input.callStartTime);
  const callEndMin = parseTimeToMinutes(input.callEndTime);

  // Filter conflicts relevant to this rehearsal event or date
  const relevantConflictsByPerson = new Map<number, DailyCallConflictRecord[]>();
  for (const conflict of input.conflicts) {
    const matchesEvent =
      input.eventId != null && conflict.eventId != null && conflict.eventId === input.eventId;
    const conflictDate = (conflict.eventDate || "").trim().slice(0, 10);
    const matchesDate = Boolean(normalizedDate && conflictDate && conflictDate === normalizedDate);
    if (!matchesEvent && !matchesDate) continue;

    const list = relevantConflictsByPerson.get(conflict.personId);
    if (list) list.push(conflict);
    else relevantConflictsByPerson.set(conflict.personId, [conflict]);
  }

  const entries: CalledCastConflictEntry[] = [];
  let clearCount = 0;
  let partialCount = 0;
  let fullCount = 0;

  for (const [personId, sceneSet] of calledScenesByPerson.entries()) {
    const member = castById.get(personId)!;
    const personConflicts = relevantConflictsByPerson.get(personId) ?? [];

    let worstSeverity: ConflictSeverity = "clear";
    const details: string[] = [];

    for (const conflict of personConflicts) {
      const classified = classifySingleConflict(conflict, callStartMin, callEndMin);
      if (classified.severity === "clear") continue;
      if (SEVERITY_RANK[classified.severity] < SEVERITY_RANK[worstSeverity]) {
        worstSeverity = classified.severity;
      }
      if (classified.detail) details.push(classified.detail);
    }

    if (worstSeverity === "full") fullCount += 1;
    else if (worstSeverity === "partial") partialCount += 1;
    else clearCount += 1;

    entries.push({
      personId,
      name: member.name,
      roles: [...member.roles],
      calledScenes: Array.from(sceneSet),
      severity: worstSeverity,
      conflictSummary: details.length > 0 ? details[0] : null,
      conflictDetails: details,
      hasEmail: member.hasEmail,
    });
  }

  entries.sort((a, b) => {
    const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name);
  });

  return {
    entries,
    summary: {
      totalCalled: entries.length,
      clearCount,
      partialCount,
      fullCount,
    },
  };
}

export interface DailyCallFormatInput {
  productionTitle: string;
  eventTitle: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  location?: string;
  notes?: string;
  selectedSceneNames: string[];
  result: DailyCallCrossCheckResult;
}

export function formatDailyCallPlainText(input: DailyCallFormatInput): string {
  const lines: string[] = [];
  lines.push(`DAILY CALL — ${input.productionTitle}`);
  lines.push(
    `${input.eventTitle || "Rehearsal"} | ${input.eventDate || "TBD"} | ${
      input.startTime || "TBD"
    }–${input.endTime || "TBD"}`
  );
  if (input.location?.trim()) {
    lines.push(`Location: ${input.location.trim()}`);
  }
  if (input.selectedSceneNames.length > 0) {
    lines.push(`Scenes: ${input.selectedSceneNames.join(", ")}`);
  }
  lines.push(
    `Called: ${input.result.summary.totalCalled} (Clear: ${input.result.summary.clearCount}, Partial: ${input.result.summary.partialCount}, Full Conflicts: ${input.result.summary.fullCount})`
  );
  lines.push("");

  for (const entry of input.result.entries) {
    const roleSuffix = entry.roles.length > 0 ? ` (${entry.roles.join(", ")})` : "";
    const statusTag =
      entry.severity === "full"
        ? `[FULL CONFLICT: ${entry.conflictSummary || "Absent"}]`
        : entry.severity === "partial"
        ? `[PARTIAL: ${entry.conflictSummary || "Partial"}]`
        : "[CLEAR]";
    lines.push(`- ${entry.name}${roleSuffix} ${statusTag}`);
  }

  if (input.notes?.trim()) {
    lines.push("");
    lines.push(`Notes: ${input.notes.trim()}`);
  }

  return lines.join("\n");
}

export function formatDailyCallCsv(input: DailyCallFormatInput): string {
  const headers = [
    "Actor",
    "Roles",
    "Called Scenes",
    "Conflict Status",
    "Conflict Note",
  ];
  const rows: string[] = [headers.map(csvCell).join(",")];

  for (const entry of input.result.entries) {
    rows.push(
      [
        entry.name,
        entry.roles.join("; "),
        entry.calledScenes.join("; "),
        entry.severity.toUpperCase(),
        entry.conflictDetails.join(" | "),
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return rows.join("\n");
}

export function formatDailyCallEmailHtml(
  input: DailyCallFormatInput & { orgName: string }
): string {
  const scenesHtml =
    input.selectedSceneNames.length > 0
      ? `<div style="margin: 16px 0;">
          <h3 style="margin: 0 0 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #4b5563;">Scenes Called</h3>
          <div>${input.selectedSceneNames
            .map(
              (s) =>
                `<span style="display:inline-block; margin: 0 6px 6px 0; padding: 4px 10px; border-radius: 6px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 12px; font-weight: 600;">${escapeHtml(
                  s
                )}</span>`
            )
            .join("")}</div>
        </div>`
      : "";

  const conflictedEntries = input.result.entries.filter((e) => e.severity !== "clear");
  const conflictHtml =
    conflictedEntries.length > 0
      ? `<div style="margin: 16px 0; padding: 12px 14px; border-radius: 8px; background: #fef3c7; border: 1px solid #fcd34d;">
          <h3 style="margin: 0 0 6px; font-size: 12px; text-transform: uppercase; color: #92400e;">Conflict Cross-Check Alerts</h3>
          <ul style="margin: 0; padding-left: 18px; color: #78350f; font-size: 13px;">
            ${conflictedEntries
              .map(
                (e) =>
                  `<li><strong>${escapeHtml(e.name)}</strong> (${escapeHtml(
                    e.severity.toUpperCase()
                  )}) — ${escapeHtml(e.conflictSummary || "Conflict logged")}</li>`
              )
              .join("")}
          </ul>
        </div>`
      : "";

  const rosterRowsHtml = input.result.entries
    .map(
      (entry) => `<tr>
        <td style="padding: 8px 10px; border-bottom: 1px solid #e5e7eb; font-weight: 600; font-size: 13px;">${escapeHtml(
          entry.name
        )}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #e5e7eb; font-size: 12px; color: #4b5563;">${escapeHtml(
          entry.roles.join(", ") || "Cast"
        )}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #e5e7eb; font-size: 12px; color: #374151;">${escapeHtml(
          entry.calledScenes.join(", ")
        )}</td>
      </tr>`
    )
    .join("");

  const notesHtml = input.notes?.trim()
    ? `<div style="margin: 16px 0; padding: 12px 14px; border-radius: 8px; background: #f3f4f6; font-size: 13px; color: #1f2937;">
        <strong>Notes:</strong><br/>${escapeHtml(input.notes.trim()).replace(/\n/g, "<br/>")}
      </div>`
    : "";

  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 14px; color: #111827;">
    <p style="margin: 0; font-size: 11px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #2563eb;">
      ${escapeHtml(input.orgName)} • Daily Call Sheet
    </p>
    <h1 style="margin: 6px 0 4px; font-size: 22px; color: #111827;">
      ${escapeHtml(input.productionTitle)} — ${escapeHtml(input.eventTitle || "Rehearsal")}
    </h1>
    <p style="margin: 0 0 14px; font-size: 14px; color: #4b5563;">
      <strong>Date:</strong> ${escapeHtml(input.eventDate || "TBD")} &nbsp;•&nbsp;
      <strong>Call Time:</strong> ${escapeHtml(input.startTime || "TBD")} – ${escapeHtml(
    input.endTime || "TBD"
  )}
      ${
        input.location?.trim()
          ? `<br/><strong>Location:</strong> ${escapeHtml(input.location.trim())}`
          : ""
      }
    </p>
    ${scenesHtml}
    ${conflictHtml}
    <table style="width: 100%; border-collapse: collapse; margin-top: 12px;">
      <thead>
        <tr style="background: #f9fafb; text-align: left;">
          <th style="padding: 8px 10px; font-size: 11px; text-transform: uppercase; color: #6b7280;">Actor</th>
          <th style="padding: 8px 10px; font-size: 11px; text-transform: uppercase; color: #6b7280;">Roles</th>
          <th style="padding: 8px 10px; font-size: 11px; text-transform: uppercase; color: #6b7280;">Called Scenes</th>
        </tr>
      </thead>
      <tbody>${rosterRowsHtml}</tbody>
    </table>
    ${notesHtml}
  </div>`;
}
