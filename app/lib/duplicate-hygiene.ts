// Pure planners for case/whitespace duplicate rows and orphaned assignments.
//
// Duplicate keys ignore case and repeated whitespace. Punctuation stays, so
// "Annie" and "Annie Jr." are different shows. Blank names are never grouped.
//
// Keeper choice is lexicographic: higher usage scores win, then the lowest id.
// Master shows score productions, then blueprint roles. Venues score
// productions, then seats. Blueprint roles score assignments. Seats score
// ticket rows, then orders whose seat_ids mention the seat.
//
// Applying a plan is the script's job. These helpers do not touch a database.

export type AssignmentInsertPurpose = "import" | "open-slot";

export type RoleMergeOrigin = "same-show" | "show-merge";

export type ProductionBackfillVia = "audition" | "scene-assignments" | "sole-production";

export type PersonBackfillVia = "audition" | "scene-assignments";

export type OrphanReason =
  | "missing-production"
  | "conflicting-production"
  | "open-slot"
  | "conflicting-person";

export interface ReferenceColumn {
  table: string;
  column: string;
  kind: "fk" | "int-array";
}

/** Scalar foreign keys and integer arrays that store these ids. */
export const MASTER_SHOW_REFERENCE_COLUMNS: readonly ReferenceColumn[] = [
  { table: "productions", column: "master_show_id", kind: "fk" },
  { table: "blueprint_roles", column: "master_show_id", kind: "fk" },
];

export const BLUEPRINT_ROLE_REFERENCE_COLUMNS: readonly ReferenceColumn[] = [
  { table: "assignments", column: "role_id", kind: "fk" },
  { table: "scenes", column: "blueprint_role_ids", kind: "int-array" },
];

export const VENUE_REFERENCE_COLUMNS: readonly ReferenceColumn[] = [
  { table: "productions", column: "venue_id", kind: "fk" },
  { table: "spaces", column: "venue_id", kind: "fk" },
  { table: "rental_rates", column: "venue_id", kind: "fk" },
  { table: "seats", column: "venue_id", kind: "fk" },
];

/** performances has no venue_id. Ticket inventory follows the production. */
export const SEAT_REFERENCE_COLUMNS: readonly ReferenceColumn[] = [
  { table: "tickets", column: "seat_id", kind: "fk" },
  { table: "ticket_orders", column: "seat_ids", kind: "int-array" },
];

export const ASSIGNMENT_REFERENCE_COLUMNS: readonly ReferenceColumn[] = [
  { table: "scene_assignments", column: "assignment_id", kind: "fk" },
];

export interface MasterShowFields {
  licensor: string | null;
  minimumCast: number | null;
  maximumCast: number | null;
  vocalDifficulty: number | null;
  royaltyEstimate: number | null;
  brandStrength: number | null;
  staffingTier: string | null;
  contentTags: string[];
}

export interface VenueFields {
  marketingName: string | null;
  chapters: string | null;
  seatingCapacity: number | null;
  locationNotes: string | null;
  address: string | null;
  seatingChartUrl: string | null;
  type: string | null;
  contactName: string | null;
}

export interface MasterShowRecord extends Partial<MasterShowFields> {
  id: number;
  title: string;
}

export interface ProductionRef {
  id: number;
  masterShowId: number | null;
  venueId: number | null;
}

export interface BlueprintRoleRecord {
  id: number;
  masterShowId: number | null;
  roleName: string;
}

export interface AssignmentRecord {
  id: number;
  productionId: number | null;
  personId: number | null;
  roleId: number | null;
  auditionId: number | null;
}

export interface SceneRoleRef {
  id: number;
  blueprintRoleIds: readonly number[];
}

export interface VenueRecord extends Partial<VenueFields> {
  id: number;
  name: string;
}

export interface VenueChildRef {
  id: number;
  venueId: number | null;
}

export interface SeatRecord {
  id: number;
  venueId: number | null;
  section: string | null;
  rowLabel: string | null;
  seatNumber: number | null;
}

export interface TicketSeatRef {
  id: number;
  seatId: number | null;
}

export interface OrderSeatRef {
  id: number;
  seatIds: readonly number[];
}

export interface AuditionRef {
  id: number;
  productionId: number | null;
  performerId: number | null;
}

export interface SceneAssignmentRef {
  id: number;
  assignmentId: number | null;
  productionId: number | null;
  personId: number | null;
}

export interface DuplicateHygieneInput {
  masterShows: readonly MasterShowRecord[];
  productions: readonly ProductionRef[];
  blueprintRoles: readonly BlueprintRoleRecord[];
  assignments: readonly AssignmentRecord[];
  scenes: readonly SceneRoleRef[];
  venues: readonly VenueRecord[];
  spaces: readonly VenueChildRef[];
  rentalRates: readonly VenueChildRef[];
  seats: readonly SeatRecord[];
  tickets: readonly TicketSeatRef[];
  ticketOrders: readonly OrderSeatRef[];
  auditions: readonly AuditionRef[];
  sceneAssignments: readonly SceneAssignmentRef[];
}

export interface FieldPatch<T> {
  previous: T;
  next: T;
}

export interface MasterShowDuplicatePlan {
  id: number;
  title: string;
  productionIds: number[];
  productionCount: number;
  roleIdsToMove: number[];
  roleIdsToMerge: number[];
}

export interface MasterShowMergeGroup {
  key: string;
  keeperId: number;
  keeperTitle: string;
  keeperProductionCount: number;
  keeperRoleCount: number;
  fieldPatch: FieldPatch<MasterShowFields> | null;
  duplicates: MasterShowDuplicatePlan[];
}

export interface BlueprintRoleDuplicatePlan {
  id: number;
  roleName: string;
  masterShowId: number | null;
  origin: RoleMergeOrigin;
  assignmentIds: number[];
  sceneIds: number[];
}

export interface BlueprintRoleMergeGroup {
  key: string;
  keeperId: number;
  keeperName: string;
  destinationMasterShowId: number | null;
  keeperAssignmentCount: number;
  duplicates: BlueprintRoleDuplicatePlan[];
}

export interface VenueDuplicatePlan {
  id: number;
  name: string;
  productionIds: number[];
  spaceIds: number[];
  rentalRateIds: number[];
  seatIds: number[];
}

export interface VenueMergeGroup {
  key: string;
  keeperId: number;
  keeperName: string;
  keeperProductionCount: number;
  keeperSeatCount: number;
  fieldPatch: FieldPatch<VenueFields> | null;
  duplicates: VenueDuplicatePlan[];
}

export interface SeatDuplicatePlan {
  id: number;
  fromVenueId: number | null;
  section: string | null;
  rowLabel: string | null;
  seatNumber: number | null;
  ticketIds: number[];
  orderIds: number[];
}

export interface SeatMergeGroup {
  key: string;
  venueId: number;
  keeperId: number;
  section: string | null;
  rowLabel: string | null;
  seatNumber: number | null;
  keeperTicketCount: number;
  keeperOrderCount: number;
  duplicates: SeatDuplicatePlan[];
}

export interface AssignmentBackfill {
  id: number;
  productionId: number | null;
  nextProductionId: number | null;
  personId: number | null;
  nextPersonId: number | null;
  roleId: number | null;
  auditionId: number | null;
  productionVia: ProductionBackfillVia | null;
  personVia: PersonBackfillVia | null;
}

export interface OrphanAssignment {
  id: number;
  productionId: number | null;
  personId: number | null;
  roleId: number | null;
  auditionId: number | null;
  resolvedProductionId: number | null;
  resolvedPersonId: number | null;
  reason: OrphanReason;
  sceneAssignmentCount: number;
  /** True only when production_id stays null and nothing references the row. */
  deletable: boolean;
}

export interface OrphanGroup {
  reason: OrphanReason;
  deletable: boolean;
  assignments: OrphanAssignment[];
}

export interface DuplicateHygieneSummary {
  masterShowGroups: number;
  masterShowDeletes: number;
  blueprintRoleGroups: number;
  blueprintRoleDeletes: number;
  venueGroups: number;
  venueDeletes: number;
  seatGroups: number;
  seatDeletes: number;
  seatTicketsToRepoint: number;
  seatOrdersToRewrite: number;
  assignmentBackfills: number;
  orphanGroups: number;
  unrecoverableOrphans: number;
  deletableOrphans: number;
  openSlots: number;
}

export interface DuplicateHygienePlan {
  masterShows: MasterShowMergeGroup[];
  blueprintRoles: BlueprintRoleMergeGroup[];
  venues: VenueMergeGroup[];
  seats: SeatMergeGroup[];
  assignmentBackfills: AssignmentBackfill[];
  orphans: OrphanAssignment[];
  orphanGroups: OrphanGroup[];
  summary: DuplicateHygieneSummary;
}

export interface CanonicalRow {
  id: number;
  key: string;
}

export interface BatchCanonicalPlan<T> {
  insert: T[];
  reuse: { item: T; id: number }[];
  aliasOfInsert: T[];
}

const PRODUCTION_VIA_PRIORITY: readonly ProductionBackfillVia[] = [
  "audition",
  "scene-assignments",
  "sole-production",
];

/**
 * Case- and whitespace-insensitive identity. Blank input returns "".
 * Punctuation is kept so similarly named but distinct titles stay apart.
 */
export function duplicateNameKey(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Natural seat identity within a venue.
 * Section and row labels are case/whitespace-insensitive. Seat number is exact.
 * A seat with no venue, or with no section, row, and number, is not grouped.
 */
export function seatIdentityKey(seat: {
  venueId: number | null;
  section: string | null;
  rowLabel: string | null;
  seatNumber: number | null;
}): string | null {
  if (seat.venueId == null) return null;
  const section = duplicateNameKey(seat.section);
  const row = duplicateNameKey(seat.rowLabel);
  if (!section && !row && seat.seatNumber == null) return null;
  return `${seat.venueId}|${section}|${row}|${seat.seatNumber ?? ""}`;
}

/**
 * Imports must not create production-less or person-less assignment rows.
 * App casting slots may omit person_id when production_id is set.
 */
export function classifyAssignmentInsert(input: {
  productionId: number | null;
  personId: number | null;
  purpose: AssignmentInsertPurpose;
}): "insert" | "skip-orphan" {
  if (input.productionId == null) return "skip-orphan";
  if (input.purpose === "import" && input.personId == null) return "skip-orphan";
  return "insert";
}

/** Lowest id wins when several existing rows already share a key. */
export function buildCanonicalIndex(rows: readonly CanonicalRow[]): Map<string, number> {
  const index = new Map<string, number>();
  const ordered = [...rows].sort((a, b) => a.id - b.id);
  for (const row of ordered) {
    if (!row.key || index.has(row.key)) continue;
    index.set(row.key, row.id);
  }
  return index;
}

export function rememberCanonicalId(index: Map<string, number>, key: string, id: number): void {
  if (!key || index.has(key)) return;
  index.set(key, id);
}

/**
 * One insert per new key. Later rows in the batch alias that insert.
 * An empty key is not a duplicate key: every such row is inserted.
 * A row whose selfId already owns the key is updated in place instead of
 * being treated as a second copy of itself.
 */
export function planBatchCanonical<T extends { key: string; selfId?: number | null }>(
  index: ReadonlyMap<string, number>,
  items: readonly T[]
): BatchCanonicalPlan<T> {
  const insert: T[] = [];
  const reuse: { item: T; id: number }[] = [];
  const aliasOfInsert: T[] = [];
  const pending = new Set<string>();
  for (const item of items) {
    if (!item.key) {
      insert.push(item);
      continue;
    }
    const existing = index.get(item.key);
    if (existing != null && existing !== item.selfId) {
      reuse.push({ item, id: existing });
      continue;
    }
    if (pending.has(item.key)) {
      aliasOfInsert.push(item);
      continue;
    }
    pending.add(item.key);
    insert.push(item);
  }
  return { insert, reuse, aliasOfInsert };
}

/** Drop later seats that repeat section/row/number. The first copy is kept. */
export function dedupeIncomingSeats<
  T extends {
    section?: string | null;
    rowLabel?: string | null;
    seatNumber?: number | null;
  },
>(seats: readonly T[]): T[] {
  const seen = new Set<string>();
  const kept: T[] = [];
  for (const seat of seats) {
    const key = seatIdentityKey({
      venueId: 1,
      section: seat.section ?? null,
      rowLabel: seat.rowLabel ?? null,
      seatNumber: seat.seatNumber ?? null,
    });
    if (key == null) {
      kept.push(seat);
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(seat);
  }
  return kept;
}

/** Replace fromId with toId and keep the first occurrence of each id. */
export function rewriteIdList(
  ids: readonly number[],
  fromId: number,
  toId: number
): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const id of ids) {
    const next = id === fromId ? toId : id;
    if (seen.has(next)) continue;
    seen.add(next);
    out.push(next);
  }
  return out;
}

export function unexpectedReferenceColumns(
  known: readonly Pick<ReferenceColumn, "table" | "column">[],
  live: readonly Pick<ReferenceColumn, "table" | "column">[]
): ReferenceColumn[] {
  const seen = new Set(known.map((column) => `${column.table}.${column.column}`));
  const extra: ReferenceColumn[] = [];
  for (const column of live) {
    const key = `${column.table}.${column.column}`;
    if (seen.has(key)) continue;
    seen.add(key);
    extra.push({ table: column.table, column: column.column, kind: "fk" });
  }
  extra.sort((a, b) => `${a.table}.${a.column}`.localeCompare(`${b.table}.${b.column}`));
  return extra;
}

export function emptyMasterShowFields(): MasterShowFields {
  return {
    licensor: null,
    minimumCast: null,
    maximumCast: null,
    vocalDifficulty: null,
    royaltyEstimate: null,
    brandStrength: null,
    staffingTier: null,
    contentTags: [],
  };
}

export function emptyVenueFields(): VenueFields {
  return {
    marketingName: null,
    chapters: null,
    seatingCapacity: null,
    locationNotes: null,
    address: null,
    seatingChartUrl: null,
    type: null,
    contactName: null,
  };
}

function masterShowFieldsOf(row: Partial<MasterShowFields>): MasterShowFields {
  return {
    licensor: row.licensor ?? null,
    minimumCast: row.minimumCast ?? null,
    maximumCast: row.maximumCast ?? null,
    vocalDifficulty: row.vocalDifficulty ?? null,
    royaltyEstimate: row.royaltyEstimate ?? null,
    brandStrength: row.brandStrength ?? null,
    staffingTier: row.staffingTier ?? null,
    contentTags: row.contentTags ? [...row.contentTags] : [],
  };
}

function venueFieldsOf(row: Partial<VenueFields>): VenueFields {
  return {
    marketingName: row.marketingName ?? null,
    chapters: row.chapters ?? null,
    seatingCapacity: row.seatingCapacity ?? null,
    locationNotes: row.locationNotes ?? null,
    address: row.address ?? null,
    seatingChartUrl: row.seatingChartUrl ?? null,
    type: row.type ?? null,
    contactName: row.contactName ?? null,
  };
}

function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

function sameMasterFields(a: MasterShowFields, b: MasterShowFields): boolean {
  return (
    a.licensor === b.licensor &&
    a.minimumCast === b.minimumCast &&
    a.maximumCast === b.maximumCast &&
    a.vocalDifficulty === b.vocalDifficulty &&
    a.royaltyEstimate === b.royaltyEstimate &&
    a.brandStrength === b.brandStrength &&
    a.staffingTier === b.staffingTier &&
    sameTags(a.contentTags, b.contentTags)
  );
}

function sameVenueFields(a: VenueFields, b: VenueFields): boolean {
  return (
    a.marketingName === b.marketingName &&
    a.chapters === b.chapters &&
    a.seatingCapacity === b.seatingCapacity &&
    a.locationNotes === b.locationNotes &&
    a.address === b.address &&
    a.seatingChartUrl === b.seatingChartUrl &&
    a.type === b.type &&
    a.contactName === b.contactName
  );
}

/** Copy a duplicate's value only where the keeper is null or has no tags. */
export function coalesceMasterShowFields(
  keeper: Partial<MasterShowFields>,
  duplicate: Partial<MasterShowFields>
): MasterShowFields {
  const current = masterShowFieldsOf(keeper);
  const incoming = masterShowFieldsOf(duplicate);
  return {
    licensor: current.licensor ?? incoming.licensor,
    minimumCast: current.minimumCast ?? incoming.minimumCast,
    maximumCast: current.maximumCast ?? incoming.maximumCast,
    vocalDifficulty: current.vocalDifficulty ?? incoming.vocalDifficulty,
    royaltyEstimate: current.royaltyEstimate ?? incoming.royaltyEstimate,
    brandStrength: current.brandStrength ?? incoming.brandStrength,
    staffingTier: current.staffingTier ?? incoming.staffingTier,
    contentTags: current.contentTags.length > 0 ? current.contentTags : incoming.contentTags,
  };
}

export function coalesceVenueFields(
  keeper: Partial<VenueFields>,
  duplicate: Partial<VenueFields>
): VenueFields {
  const current = venueFieldsOf(keeper);
  const incoming = venueFieldsOf(duplicate);
  return {
    marketingName: current.marketingName ?? incoming.marketingName,
    chapters: current.chapters ?? incoming.chapters,
    seatingCapacity: current.seatingCapacity ?? incoming.seatingCapacity,
    locationNotes: current.locationNotes ?? incoming.locationNotes,
    address: current.address ?? incoming.address,
    seatingChartUrl: current.seatingChartUrl ?? incoming.seatingChartUrl,
    type: current.type ?? incoming.type,
    contactName: current.contactName ?? incoming.contactName,
  };
}

export function pickKeeper<T extends { id: number }>(
  rows: readonly T[],
  score: (row: T) => readonly number[]
): T {
  if (rows.length === 0) {
    throw new Error("pickKeeper requires at least one row.");
  }
  return [...rows].sort((a, b) => {
    const left = score(a);
    const right = score(b);
    const width = Math.max(left.length, right.length);
    for (let index = 0; index < width; index += 1) {
      const av = left[index] ?? 0;
      const bv = right[index] ?? 0;
      if (av !== bv) return bv - av;
    }
    return a.id - b.id;
  })[0];
}

function pushMap<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function uniqueSorted(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b);
}

function groupBy<T>(
  rows: readonly T[],
  keyOf: (row: T) => string | null
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    pushMap(groups, key, row);
  }
  return groups;
}

export function planDuplicateHygiene(input: DuplicateHygieneInput): DuplicateHygienePlan {
  const roleById = new Map(input.blueprintRoles.map((role) => [role.id, role]));
  const assignmentsByRole = new Map<number, number[]>();
  for (const assignment of input.assignments) {
    if (assignment.roleId == null) continue;
    pushMap(assignmentsByRole, assignment.roleId, assignment.id);
  }
  const scenesByRole = new Map<number, number[]>();
  for (const scene of input.scenes) {
    for (const roleId of scene.blueprintRoleIds) {
      pushMap(scenesByRole, roleId, scene.id);
    }
  }
  const productionsByShow = new Map<number, number[]>();
  for (const production of input.productions) {
    if (production.masterShowId == null) continue;
    pushMap(productionsByShow, production.masterShowId, production.id);
  }

  const roleRedirect = new Map<number, number>();
  const roleOrigin = new Map<number, RoleMergeOrigin>();

  const rolesByShow = new Map<number | null, BlueprintRoleRecord[]>();
  for (const role of input.blueprintRoles) {
    pushMap(rolesByShow, role.masterShowId, role);
  }

  for (const roles of rolesByShow.values()) {
    const byName = groupBy(roles, (role) => duplicateNameKey(role.roleName) || null);
    for (const group of byName.values()) {
      if (group.length < 2) continue;
      const keeper = pickKeeper(group, (role) => [assignmentsByRole.get(role.id)?.length ?? 0]);
      for (const role of group) {
        if (role.id === keeper.id) continue;
        roleRedirect.set(role.id, keeper.id);
        roleOrigin.set(role.id, "same-show");
      }
    }
  }

  function assignmentCount(roleId: number): number {
    let total = assignmentsByRole.get(roleId)?.length ?? 0;
    for (const [fromId, toId] of roleRedirect) {
      if (toId === roleId) total += assignmentsByRole.get(fromId)?.length ?? 0;
    }
    return total;
  }

  function isSurvivor(roleId: number): boolean {
    return !roleRedirect.has(roleId);
  }

  const showGroups = [...groupBy(input.masterShows, (show) => duplicateNameKey(show.title) || null).values()]
    .filter((group) => group.length > 1);

  const showKeeperByMember = new Map<number, number>();
  const masterShowPlans: MasterShowMergeGroup[] = [];

  for (const shows of showGroups) {
    const keeper = pickKeeper(shows, (show) => [
      productionsByShow.get(show.id)?.length ?? 0,
      input.blueprintRoles.filter(
        (role) => role.masterShowId === show.id && isSurvivor(role.id)
      ).length,
    ]);
    for (const show of shows) showKeeperByMember.set(show.id, keeper.id);

    const memberIds = new Set(shows.map((show) => show.id));
    const surviving = input.blueprintRoles.filter(
      (role) =>
        role.masterShowId != null &&
        memberIds.has(role.masterShowId) &&
        isSurvivor(role.id)
    );
    const byName = groupBy(surviving, (role) => duplicateNameKey(role.roleName) || null);
    for (const group of byName.values()) {
      if (group.length < 2) continue;
      const roleKeeper = pickKeeper(group, (role) => [assignmentCount(role.id)]);
      for (const role of group) {
        if (role.id === roleKeeper.id) continue;
        roleRedirect.set(role.id, roleKeeper.id);
        roleOrigin.set(role.id, "show-merge");
      }
    }
  }

  function ultimateRole(roleId: number): number {
    let current = roleId;
    const seen = new Set<number>();
    while (roleRedirect.has(current)) {
      if (!seen.add(current)) break;
      current = roleRedirect.get(current)!;
    }
    return current;
  }

  function finalShowId(showId: number | null): number | null {
    if (showId == null) return null;
    return showKeeperByMember.get(showId) ?? showId;
  }

  const roleMoves = new Map<number, { from: number | null; to: number }>();
  for (const role of input.blueprintRoles) {
    if (ultimateRole(role.id) !== role.id) continue;
    const destination = finalShowId(role.masterShowId);
    if (destination == null || destination === role.masterShowId) continue;
    roleMoves.set(role.id, { from: role.masterShowId, to: destination });
  }

  for (const shows of showGroups) {
    const keeper = shows.find((show) => show.id === showKeeperByMember.get(show.id));
    if (!keeper) continue;
    const keeperRoleCount = input.blueprintRoles.filter((role) => {
      if (ultimateRole(role.id) !== role.id) return false;
      const destination = roleMoves.get(role.id)?.to ?? role.masterShowId;
      return destination === keeper.id;
    }).length;
    const duplicates = shows
      .filter((show) => show.id !== keeper.id)
      .sort((a, b) => a.id - b.id);
    let fields = masterShowFieldsOf(keeper);
    const originalFields = masterShowFieldsOf(keeper);
    for (const duplicate of duplicates) {
      fields = coalesceMasterShowFields(fields, duplicate);
    }
    const duplicatePlans: MasterShowDuplicatePlan[] = duplicates.map((show) => {
      const roles = input.blueprintRoles.filter((role) => role.masterShowId === show.id);
      return {
        id: show.id,
        title: show.title,
        productionIds: uniqueSorted(productionsByShow.get(show.id) ?? []),
        productionCount: productionsByShow.get(show.id)?.length ?? 0,
        roleIdsToMove: roles
          .filter((role) => roleMoves.has(role.id))
          .map((role) => role.id)
          .sort((a, b) => a - b),
        roleIdsToMerge: roles
          .filter((role) => ultimateRole(role.id) !== role.id)
          .map((role) => role.id)
          .sort((a, b) => a - b),
      };
    });
    masterShowPlans.push({
      key: duplicateNameKey(keeper.title),
      keeperId: keeper.id,
      keeperTitle: keeper.title,
      keeperProductionCount: productionsByShow.get(keeper.id)?.length ?? 0,
      keeperRoleCount,
      fieldPatch: sameMasterFields(originalFields, fields)
        ? null
        : { previous: originalFields, next: fields },
      duplicates: duplicatePlans,
    });
  }
  masterShowPlans.sort((a, b) => a.keeperId - b.keeperId);

  const roleMergeGroups = new Map<number, BlueprintRoleMergeGroup>();
  for (const [duplicateId, origin] of roleOrigin) {
    const duplicate = roleById.get(duplicateId);
    if (!duplicate) continue;
    const keeperId = ultimateRole(duplicateId);
    const keeper = roleById.get(keeperId);
    if (!keeper || keeperId === duplicateId) continue;
    let group = roleMergeGroups.get(keeperId);
    if (!group) {
      const destination = roleMoves.get(keeperId)?.to ?? finalShowId(keeper.masterShowId);
      group = {
        key: duplicateNameKey(keeper.roleName),
        keeperId,
        keeperName: keeper.roleName,
        destinationMasterShowId: destination,
        keeperAssignmentCount: assignmentsByRole.get(keeperId)?.length ?? 0,
        duplicates: [],
      };
      roleMergeGroups.set(keeperId, group);
    }
    group.duplicates.push({
      id: duplicate.id,
      roleName: duplicate.roleName,
      masterShowId: duplicate.masterShowId,
      origin,
      assignmentIds: uniqueSorted(assignmentsByRole.get(duplicate.id) ?? []),
      sceneIds: uniqueSorted(scenesByRole.get(duplicate.id) ?? []),
    });
    group.keeperAssignmentCount += assignmentsByRole.get(duplicate.id)?.length ?? 0;
  }
  const blueprintRolePlans = [...roleMergeGroups.values()]
    .map((group) => ({
      ...group,
      duplicates: group.duplicates.sort((a, b) => a.id - b.id),
    }))
    .sort((a, b) => a.keeperId - b.keeperId);

  const productionsByVenue = new Map<number, number[]>();
  const spacesByVenue = new Map<number, number[]>();
  const ratesByVenue = new Map<number, number[]>();
  const seatsByVenue = new Map<number, SeatRecord[]>();
  for (const production of input.productions) {
    if (production.venueId == null) continue;
    pushMap(productionsByVenue, production.venueId, production.id);
  }
  for (const space of input.spaces) {
    if (space.venueId == null) continue;
    pushMap(spacesByVenue, space.venueId, space.id);
  }
  for (const rate of input.rentalRates) {
    if (rate.venueId == null) continue;
    pushMap(ratesByVenue, rate.venueId, rate.id);
  }
  for (const seat of input.seats) {
    if (seat.venueId == null) continue;
    pushMap(seatsByVenue, seat.venueId, seat);
  }

  const venueRedirect = new Map<number, number>();
  const venuePlans: VenueMergeGroup[] = [];
  for (const venues of groupBy(input.venues, (venue) => duplicateNameKey(venue.name) || null).values()) {
    if (venues.length < 2) continue;
    const keeper = pickKeeper(venues, (venue) => [
      productionsByVenue.get(venue.id)?.length ?? 0,
      seatsByVenue.get(venue.id)?.length ?? 0,
    ]);
    const duplicates = venues.filter((venue) => venue.id !== keeper.id).sort((a, b) => a.id - b.id);
    for (const duplicate of duplicates) venueRedirect.set(duplicate.id, keeper.id);
    let fields = venueFieldsOf(keeper);
    const originalFields = venueFieldsOf(keeper);
    for (const duplicate of duplicates) fields = coalesceVenueFields(fields, duplicate);
    venuePlans.push({
      key: duplicateNameKey(keeper.name),
      keeperId: keeper.id,
      keeperName: keeper.name,
      keeperProductionCount: productionsByVenue.get(keeper.id)?.length ?? 0,
      keeperSeatCount: seatsByVenue.get(keeper.id)?.length ?? 0,
      fieldPatch: sameVenueFields(originalFields, fields)
        ? null
        : { previous: originalFields, next: fields },
      duplicates: duplicates.map((venue) => ({
        id: venue.id,
        name: venue.name,
        productionIds: uniqueSorted(productionsByVenue.get(venue.id) ?? []),
        spaceIds: uniqueSorted(spacesByVenue.get(venue.id) ?? []),
        rentalRateIds: uniqueSorted(ratesByVenue.get(venue.id) ?? []),
        seatIds: uniqueSorted((seatsByVenue.get(venue.id) ?? []).map((seat) => seat.id)),
      })),
    });
  }
  venuePlans.sort((a, b) => a.keeperId - b.keeperId);

  function finalVenueId(venueId: number | null): number | null {
    if (venueId == null) return null;
    return venueRedirect.get(venueId) ?? venueId;
  }

  const ticketsBySeat = new Map<number, number[]>();
  for (const ticket of input.tickets) {
    if (ticket.seatId == null) continue;
    pushMap(ticketsBySeat, ticket.seatId, ticket.id);
  }
  const ordersBySeat = new Map<number, number[]>();
  for (const order of input.ticketOrders) {
    for (const seatId of order.seatIds) pushMap(ordersBySeat, seatId, order.id);
  }

  const seatsWithFinalVenue = input.seats.map((seat) => ({
    ...seat,
    finalVenueId: finalVenueId(seat.venueId),
  }));
  const seatPlans: SeatMergeGroup[] = [];
  const seatGroups = groupBy(seatsWithFinalVenue, (seat) =>
    seat.finalVenueId == null
      ? null
      : seatIdentityKey({
          venueId: seat.finalVenueId,
          section: seat.section,
          rowLabel: seat.rowLabel,
          seatNumber: seat.seatNumber,
        })
  );
  for (const [key, seats] of seatGroups) {
    if (seats.length < 2) continue;
    const keeper = pickKeeper(seats, (seat) => [
      ticketsBySeat.get(seat.id)?.length ?? 0,
      new Set(ordersBySeat.get(seat.id) ?? []).size,
    ]);
    const duplicates = seats.filter((seat) => seat.id !== keeper.id).sort((a, b) => a.id - b.id);
    seatPlans.push({
      key,
      venueId: keeper.finalVenueId!,
      keeperId: keeper.id,
      section: keeper.section,
      rowLabel: keeper.rowLabel,
      seatNumber: keeper.seatNumber,
      keeperTicketCount: ticketsBySeat.get(keeper.id)?.length ?? 0,
      keeperOrderCount: new Set(ordersBySeat.get(keeper.id) ?? []).size,
      duplicates: duplicates.map((seat) => ({
        id: seat.id,
        fromVenueId: seat.venueId,
        section: seat.section,
        rowLabel: seat.rowLabel,
        seatNumber: seat.seatNumber,
        ticketIds: uniqueSorted(ticketsBySeat.get(seat.id) ?? []),
        orderIds: uniqueSorted(ordersBySeat.get(seat.id) ?? []),
      })),
    });
  }
  seatPlans.sort((a, b) => a.keeperId - b.keeperId);

  const productionIdsByFinalShow = new Map<number, number[]>();
  for (const production of input.productions) {
    const showId = finalShowId(production.masterShowId);
    if (showId == null) continue;
    pushMap(productionIdsByFinalShow, showId, production.id);
  }
  const auditionById = new Map(input.auditions.map((audition) => [audition.id, audition]));
  const sceneLinksByAssignment = new Map<number, SceneAssignmentRef[]>();
  for (const link of input.sceneAssignments) {
    if (link.assignmentId == null) continue;
    pushMap(sceneLinksByAssignment, link.assignmentId, link);
  }

  const backfills: AssignmentBackfill[] = [];
  const orphans: OrphanAssignment[] = [];

  for (const assignment of input.assignments) {
    const audition =
      assignment.auditionId == null ? undefined : auditionById.get(assignment.auditionId);
    const links = sceneLinksByAssignment.get(assignment.id) ?? [];
    const sceneProductionIds = uniqueSorted(
      links.flatMap((link) => (link.productionId == null ? [] : [link.productionId]))
    );
    const scenePersonIds = uniqueSorted(
      links.flatMap((link) => (link.personId == null ? [] : [link.personId]))
    );
    const resolvedRoleId =
      assignment.roleId == null ? null : ultimateRole(assignment.roleId);
    const resolvedRole = resolvedRoleId == null ? undefined : roleById.get(resolvedRoleId);
    const showId = resolvedRole ? finalShowId(resolvedRole.masterShowId) : null;
    const soleProductionIds =
      showId == null ? [] : uniqueSorted(productionIdsByFinalShow.get(showId) ?? []);

    const productionSources: { id: number; via: ProductionBackfillVia }[] = [];
    if (audition?.productionId != null) {
      productionSources.push({ id: audition.productionId, via: "audition" });
    }
    const sceneProductionsConflict = sceneProductionIds.length > 1;
    if (sceneProductionIds.length === 1) {
      productionSources.push({ id: sceneProductionIds[0], via: "scene-assignments" });
    }
    if (soleProductionIds.length === 1) {
      productionSources.push({ id: soleProductionIds[0], via: "sole-production" });
    }
    const distinctProductionSources = uniqueSorted(productionSources.map((source) => source.id));
    const productionConflict =
      sceneProductionsConflict || distinctProductionSources.length > 1;

    let nextProductionId = assignment.productionId;
    let productionVia: ProductionBackfillVia | null = null;
    if (assignment.productionId == null && !productionConflict && distinctProductionSources.length === 1) {
      nextProductionId = distinctProductionSources[0];
      productionVia =
        PRODUCTION_VIA_PRIORITY.find((via) =>
          productionSources.some((source) => source.via === via && source.id === nextProductionId)
        ) ?? null;
    }

    const personSources: { id: number; via: PersonBackfillVia }[] = [];
    if (audition?.performerId != null) {
      personSources.push({ id: audition.performerId, via: "audition" });
    }
    const scenePeopleConflict = scenePersonIds.length > 1;
    if (scenePersonIds.length === 1) {
      personSources.push({ id: scenePersonIds[0], via: "scene-assignments" });
    }
    const distinctPersonSources = uniqueSorted(personSources.map((source) => source.id));
    const personConflict = scenePeopleConflict || distinctPersonSources.length > 1;
    let nextPersonId = assignment.personId;
    let personVia: PersonBackfillVia | null = null;
    if (assignment.personId == null && !personConflict && distinctPersonSources.length === 1) {
      nextPersonId = distinctPersonSources[0];
      personVia = personSources.find((source) => source.id === nextPersonId)?.via ?? null;
    }

    if (nextProductionId !== assignment.productionId || nextPersonId !== assignment.personId) {
      backfills.push({
        id: assignment.id,
        productionId: assignment.productionId,
        nextProductionId,
        personId: assignment.personId,
        nextPersonId,
        roleId: assignment.roleId,
        auditionId: assignment.auditionId,
        productionVia,
        personVia,
      });
    }

    let reason: OrphanReason | null = null;
    if (nextProductionId == null) {
      reason = productionConflict ? "conflicting-production" : "missing-production";
    } else if (nextPersonId == null) {
      reason = personConflict ? "conflicting-person" : "open-slot";
    }
    if (!reason) continue;
    orphans.push({
      id: assignment.id,
      productionId: assignment.productionId,
      personId: assignment.personId,
      roleId: assignment.roleId,
      auditionId: assignment.auditionId,
      resolvedProductionId: nextProductionId,
      resolvedPersonId: nextPersonId,
      reason,
      sceneAssignmentCount: links.length,
      deletable: nextProductionId == null && links.length === 0,
    });
  }

  backfills.sort((a, b) => a.id - b.id);
  orphans.sort((a, b) => a.id - b.id);
  const orphanGroups = groupOrphans(orphans);
  const plan: DuplicateHygienePlan = {
    masterShows: masterShowPlans,
    blueprintRoles: blueprintRolePlans,
    venues: venuePlans,
    seats: seatPlans,
    assignmentBackfills: backfills,
    orphans,
    orphanGroups,
    summary: emptySummary(),
  };
  plan.summary = summarizeDuplicateHygiene(plan);
  assertPlanSafe(plan);
  return plan;
}

function groupOrphans(orphans: readonly OrphanAssignment[]): OrphanGroup[] {
  const groups = new Map<string, OrphanGroup>();
  for (const orphan of orphans) {
    const key = `${orphan.reason}|${orphan.deletable ? "delete" : "keep"}`;
    let group = groups.get(key);
    if (!group) {
      group = { reason: orphan.reason, deletable: orphan.deletable, assignments: [] };
      groups.set(key, group);
    }
    group.assignments.push(orphan);
  }
  return [...groups.values()].sort((a, b) => a.reason.localeCompare(b.reason) || Number(a.deletable) - Number(b.deletable));
}

function emptySummary(): DuplicateHygieneSummary {
  return {
    masterShowGroups: 0,
    masterShowDeletes: 0,
    blueprintRoleGroups: 0,
    blueprintRoleDeletes: 0,
    venueGroups: 0,
    venueDeletes: 0,
    seatGroups: 0,
    seatDeletes: 0,
    seatTicketsToRepoint: 0,
    seatOrdersToRewrite: 0,
    assignmentBackfills: 0,
    orphanGroups: 0,
    unrecoverableOrphans: 0,
    deletableOrphans: 0,
    openSlots: 0,
  };
}

export function summarizeDuplicateHygiene(plan: DuplicateHygienePlan): DuplicateHygieneSummary {
  const seatDuplicates = plan.seats.flatMap((group) => group.duplicates);
  return {
    masterShowGroups: plan.masterShows.length,
    masterShowDeletes: plan.masterShows.reduce((sum, group) => sum + group.duplicates.length, 0),
    blueprintRoleGroups: plan.blueprintRoles.length,
    blueprintRoleDeletes: plan.blueprintRoles.reduce(
      (sum, group) => sum + group.duplicates.length,
      0
    ),
    venueGroups: plan.venues.length,
    venueDeletes: plan.venues.reduce((sum, group) => sum + group.duplicates.length, 0),
    seatGroups: plan.seats.length,
    seatDeletes: seatDuplicates.length,
    seatTicketsToRepoint: seatDuplicates.reduce(
      (sum, duplicate) => sum + duplicate.ticketIds.length,
      0
    ),
    seatOrdersToRewrite: new Set(seatDuplicates.flatMap((duplicate) => duplicate.orderIds)).size,
    assignmentBackfills: plan.assignmentBackfills.length,
    orphanGroups: plan.orphanGroups.length,
    unrecoverableOrphans: plan.orphans.filter((orphan) => orphan.resolvedProductionId == null)
      .length,
    deletableOrphans: plan.orphans.filter((orphan) => orphan.deletable).length,
    openSlots: plan.orphans.filter((orphan) => orphan.reason === "open-slot").length,
  };
}

function assertPlanSafe(plan: DuplicateHygienePlan): void {
  const showKeepers = new Set(plan.masterShows.map((group) => group.keeperId));
  const showDeletes = plan.masterShows.flatMap((group) => group.duplicates.map((row) => row.id));
  assertDisjoint(showKeepers, showDeletes, "master show");

  const roleKeepers = new Set(plan.blueprintRoles.map((group) => group.keeperId));
  const roleDeletes = plan.blueprintRoles.flatMap((group) =>
    group.duplicates.map((row) => row.id)
  );
  assertDisjoint(roleKeepers, roleDeletes, "blueprint role");
  assertUnique(roleDeletes, "blueprint role duplicate");

  const movedRoles = plan.masterShows.flatMap((group) =>
    group.duplicates.flatMap((row) => row.roleIdsToMove)
  );
  for (const roleId of movedRoles) {
    if (roleDeletes.includes(roleId)) {
      throw new Error(`Blueprint role ${roleId} is both moved and deleted.`);
    }
  }

  const venueKeepers = new Set(plan.venues.map((group) => group.keeperId));
  const venueDeletes = plan.venues.flatMap((group) => group.duplicates.map((row) => row.id));
  assertDisjoint(venueKeepers, venueDeletes, "venue");

  const seatKeepers = new Set(plan.seats.map((group) => group.keeperId));
  const seatDeletes = plan.seats.flatMap((group) => group.duplicates.map((row) => row.id));
  assertDisjoint(seatKeepers, seatDeletes, "seat");
  assertUnique(seatDeletes, "seat duplicate");
}

function assertDisjoint(keepers: Set<number>, duplicates: readonly number[], label: string): void {
  for (const id of duplicates) {
    if (keepers.has(id)) throw new Error(`${label} ${id} is both keeper and duplicate.`);
  }
  assertUnique(duplicates, label);
}

function assertUnique(ids: readonly number[], label: string): void {
  if (new Set(ids).size !== ids.length) {
    throw new Error(`Duplicate ${label} id in the plan.`);
  }
}
