// Cast size is the number of distinct people assigned to a production.
// Role rows are not people: one actor in three roles is still one person,
// and an unfilled role (person_id IS NULL) is not a person.
//
// historical_cast_size is a fallback for legacy productions that were never
// given an imported roster. Once any assignment has a person_id, the live
// distinct count replaces that stored figure.

export interface CastAssignmentRef {
  productionId: number | null | undefined;
  personId: number | null | undefined;
}

export interface HistoricalCastSizeSource {
  id: number;
  title: string;
  historicalCastSize: number | null;
  distinctAssignedPeople: number;
}

export interface HistoricalCastSizeChange {
  id: number;
  title: string;
  before: number | null;
  after: number;
}

export interface HistoricalCastSizeBackfillSummary {
  scanned: number;
  withFilledAssignments: number;
  untouchedNoRoster: number;
  alreadyDistinct: number;
  wouldUpdate: number;
}

function positiveInt(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.floor(value);
}

/** COUNT(DISTINCT person_id) for one list of assignment person ids. Nulls are ignored. */
export function countDistinctPersonIds(
  personIds: Iterable<number | null | undefined>
): number {
  const seen = new Set<number>();
  for (const id of personIds) {
    const personId = positiveInt(id);
    if (personId === null) continue;
    seen.add(personId);
  }
  return seen.size;
}

/**
 * Distinct assigned people per production.
 * Productions that only have unfilled roles are absent from the map (count 0).
 */
export function distinctCastSizeByProduction(
  assignments: Iterable<CastAssignmentRef>
): Map<number, number> {
  const people = new Map<number, Set<number>>();
  for (const row of assignments) {
    const productionId = positiveInt(row.productionId);
    const personId = positiveInt(row.personId);
    if (productionId === null || personId === null) continue;
    const set = people.get(productionId) ?? new Set<number>();
    set.add(personId);
    people.set(productionId, set);
  }

  const counts = new Map<number, number>();
  for (const [productionId, set] of people) counts.set(productionId, set.size);
  return counts;
}

/**
 * Live distinct cast when at least one person is assigned.
 * Otherwise the stored historical figure, or null when that is missing too.
 */
export function resolveProductionCastSize(
  distinctAssignedPeople: number,
  historicalCastSize: number | null | undefined
): number | null {
  const live = positiveInt(distinctAssignedPeople);
  if (live !== null) return live;
  return positiveInt(historicalCastSize);
}

/**
 * Productions with a filled roster whose stored historical_cast_size is not
 * the distinct person count. Productions with zero filled assignments are
 * omitted so a legacy figure is not wiped out.
 */
export function planHistoricalCastSizeBackfill(
  productions: HistoricalCastSizeSource[]
): HistoricalCastSizeChange[] {
  const changes: HistoricalCastSizeChange[] = [];
  for (const prod of productions) {
    const distinct = positiveInt(prod.distinctAssignedPeople);
    if (distinct === null) continue;
    if (prod.historicalCastSize === distinct) continue;
    changes.push({
      id: prod.id,
      title: prod.title,
      before: prod.historicalCastSize,
      after: distinct,
    });
  }
  changes.sort((a, b) => a.id - b.id);
  return changes;
}

export function summarizeHistoricalCastSizeBackfill(
  productions: HistoricalCastSizeSource[]
): HistoricalCastSizeBackfillSummary {
  let withFilledAssignments = 0;
  let alreadyDistinct = 0;
  for (const prod of productions) {
    const distinct = positiveInt(prod.distinctAssignedPeople);
    if (distinct === null) continue;
    withFilledAssignments += 1;
    if (prod.historicalCastSize === distinct) alreadyDistinct += 1;
  }

  return {
    scanned: productions.length,
    withFilledAssignments,
    untouchedNoRoster: productions.length - withFilledAssignments,
    alreadyDistinct,
    wouldUpdate: withFilledAssignments - alreadyDistinct,
  };
}
