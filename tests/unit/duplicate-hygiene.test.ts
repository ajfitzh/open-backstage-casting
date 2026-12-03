import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ASSIGNMENT_REFERENCE_COLUMNS,
  BLUEPRINT_ROLE_REFERENCE_COLUMNS,
  MASTER_SHOW_REFERENCE_COLUMNS,
  SEAT_REFERENCE_COLUMNS,
  VENUE_REFERENCE_COLUMNS,
  buildCanonicalIndex,
  classifyAssignmentInsert,
  coalesceMasterShowFields,
  coalesceVenueFields,
  dedupeIncomingSeats,
  duplicateNameKey,
  planBatchCanonical,
  planDuplicateHygiene,
  rememberCanonicalId,
  rewriteIdList,
  seatIdentityKey,
  unexpectedReferenceColumns,
  type DuplicateHygieneInput,
  type DuplicateHygienePlan,
} from "../../app/lib/duplicate-hygiene.ts";

function plan(input: Partial<DuplicateHygieneInput>) {
  return planDuplicateHygiene({
    masterShows: [],
    productions: [],
    blueprintRoles: [],
    assignments: [],
    scenes: [],
    venues: [],
    spaces: [],
    rentalRates: [],
    seats: [],
    tickets: [],
    ticketOrders: [],
    auditions: [],
    sceneAssignments: [],
    ...input,
  });
}

describe("duplicate name and seat keys", () => {
  it("folds case and whitespace and keeps punctuation", () => {
    assert.equal(duplicateNameKey("  A   Christmas\tCarol "), "a christmas carol");
    assert.equal(duplicateNameKey("IGUANA"), duplicateNameKey("iguana"));
    assert.equal(duplicateNameKey("A Christmas Carol!"), "a christmas carol!");
    assert.notEqual(duplicateNameKey("Annie"), duplicateNameKey("Annie Jr."));
    assert.equal(duplicateNameKey("   "), "");
    assert.equal(duplicateNameKey(null), "");
  });

  it("identifies a seat by venue, section, row, and number", () => {
    assert.equal(
      seatIdentityKey({ venueId: 9, section: " Orchestra ", rowLabel: "a", seatNumber: 1 }),
      seatIdentityKey({ venueId: 9, section: "orchestra", rowLabel: "A", seatNumber: 1 })
    );
    assert.notEqual(
      seatIdentityKey({ venueId: 9, section: "A", rowLabel: "1", seatNumber: 1 }),
      seatIdentityKey({ venueId: 9, section: "A", rowLabel: "1", seatNumber: 2 })
    );
    assert.equal(
      seatIdentityKey({ venueId: null, section: "A", rowLabel: "1", seatNumber: 1 }),
      null
    );
    assert.equal(
      seatIdentityKey({ venueId: 9, section: "  ", rowLabel: null, seatNumber: null }),
      null
    );
  });
});

describe("import duplicate guards", () => {
  it("reuses the lowest existing id and aliases a second row in the same batch", () => {
    const index = buildCanonicalIndex([
      { id: 30, key: "a christmas carol" },
      { id: 18, key: "a christmas carol" },
      { id: 4, key: "" },
    ]);
    assert.equal(index.get("a christmas carol"), 18);

    const batch = planBatchCanonical(index, [
      { key: "a christmas carol", baserowId: 100 },
      { key: "oliver", baserowId: 101 },
      { key: "oliver", baserowId: 102 },
      { key: "", baserowId: 103 },
      { key: "", baserowId: 104 },
    ]);
    assert.deepEqual(
      batch.reuse.map((row) => row.item.baserowId),
      [100]
    );
    assert.equal(batch.reuse[0].id, 18);
    assert.deepEqual(
      batch.insert.map((row) => row.baserowId),
      [101, 103, 104]
    );
    assert.deepEqual(
      batch.aliasOfInsert.map((row) => row.baserowId),
      [102]
    );

    rememberCanonicalId(index, "oliver", 40);
    rememberCanonicalId(index, "oliver", 41);
    assert.equal(index.get("oliver"), 40);

    const owned = planBatchCanonical(index, [
      { key: "a christmas carol", baserowId: 18, selfId: 18 },
      { key: "a christmas carol", baserowId: 99, selfId: null },
    ]);
    assert.deepEqual(
      owned.insert.map((row) => row.baserowId),
      [18]
    );
    assert.equal(owned.reuse[0]?.id, 18);
    assert.equal(owned.reuse[0]?.item.baserowId, 99);
  });

  it("skips imported assignments that lack a production or a person", () => {
    assert.equal(
      classifyAssignmentInsert({ productionId: null, personId: 5, purpose: "import" }),
      "skip-orphan"
    );
    assert.equal(
      classifyAssignmentInsert({ productionId: 3, personId: null, purpose: "import" }),
      "skip-orphan"
    );
    assert.equal(
      classifyAssignmentInsert({ productionId: 3, personId: null, purpose: "open-slot" }),
      "insert"
    );
    assert.equal(
      classifyAssignmentInsert({ productionId: null, personId: null, purpose: "open-slot" }),
      "skip-orphan"
    );
  });

  it("keeps the first seat when a draft repeats section, row, and number", () => {
    const kept = dedupeIncomingSeats([
      { section: "Orchestra", rowLabel: "A", seatNumber: 1, status: "available" },
      { section: " orchestra ", rowLabel: "a", seatNumber: 1, status: "blocked" },
      { section: "Orchestra", rowLabel: "A", seatNumber: 2, status: "available" },
    ]);
    assert.deepEqual(
      kept.map((seat) => seat.seatNumber),
      [1, 2]
    );
    assert.equal(kept[0].status, "available");
  });

  it("rewrites an id list without leaving both copies", () => {
    assert.deepEqual(rewriteIdList([84, 85, 90, 85], 85, 84), [84, 90]);
    assert.deepEqual(rewriteIdList([100, 50], 100, 50), [50]);
  });
});

describe("reference catalog", () => {
  it("names the foreign keys the repair is allowed to repoint", () => {
    assert.deepEqual(
      MASTER_SHOW_REFERENCE_COLUMNS.map((column) => column.column),
      ["master_show_id", "master_show_id"]
    );
    assert.equal(
      BLUEPRINT_ROLE_REFERENCE_COLUMNS.find((column) => column.kind === "int-array")?.column,
      "blueprint_role_ids"
    );
    assert.equal(SEAT_REFERENCE_COLUMNS.some((column) => column.column === "seat_id"), true);
    assert.equal(
      VENUE_REFERENCE_COLUMNS.some((column) => column.table === "performances"),
      false
    );
    assert.deepEqual(ASSIGNMENT_REFERENCE_COLUMNS, [
      { table: "scene_assignments", column: "assignment_id", kind: "fk" },
    ]);
  });

  it("reports live foreign keys that are not in the known list", () => {
    const extra = unexpectedReferenceColumns(MASTER_SHOW_REFERENCE_COLUMNS, [
      { table: "productions", column: "master_show_id" },
      { table: "holds", column: "master_show_id" },
      { table: "holds", column: "master_show_id" },
    ]);
    assert.deepEqual(extra, [{ table: "holds", column: "master_show_id", kind: "fk" }]);
  });
});

describe("master show and blueprint role merges", () => {
  it("keeps the show with more productions, then more roles, then the lowest id", () => {
    const byProductions = plan({
      masterShows: [
        { id: 18, title: "A Christmas Carol" },
        { id: 30, title: "a  christmas   carol" },
      ],
      productions: [
        { id: 1, masterShowId: 18, venueId: null },
        { id: 2, masterShowId: 30, venueId: null },
        { id: 3, masterShowId: 30, venueId: null },
      ],
    });
    assert.equal(byProductions.masterShows[0].keeperId, 30);
    assert.deepEqual(byProductions.masterShows[0].duplicates[0].productionIds, [1]);

    const byRoles = plan({
      masterShows: [
        { id: 5, title: "Oliver" },
        { id: 3, title: "OLIVER" },
      ],
      productions: [
        { id: 1, masterShowId: 5, venueId: null },
        { id: 2, masterShowId: 3, venueId: null },
      ],
      blueprintRoles: [
        { id: 1, masterShowId: 5, roleName: "Nancy" },
        { id: 2, masterShowId: 5, roleName: "Fagin" },
        { id: 3, masterShowId: 3, roleName: "Oliver" },
      ],
    });
    assert.equal(byRoles.masterShows[0].keeperId, 5);

    const byId = plan({
      masterShows: [
        { id: 30, title: "Oliver" },
        { id: 18, title: "oliver" },
      ],
    });
    assert.equal(byId.masterShows[0].keeperId, 18);
  });

  it("does not merge blank titles or titles that differ by punctuation", () => {
    const result = plan({
      masterShows: [
        { id: 1, title: "Annie" },
        { id: 2, title: "Annie Jr." },
        { id: 3, title: "   " },
        { id: 4, title: "" },
      ],
    });
    assert.equal(result.masterShows.length, 0);
  });

  it("merges iguana into the role with more assignments and flattens to the final keeper", () => {
    const result = plan({
      masterShows: [
        { id: 18, title: "A Christmas Carol", licensor: "MTI" },
        { id: 30, title: "A Christmas Carol" },
      ],
      productions: [
        { id: 1, masterShowId: 18, venueId: null },
        { id: 2, masterShowId: 30, venueId: null },
        { id: 3, masterShowId: 30, venueId: null },
      ],
      blueprintRoles: [
        { id: 84, masterShowId: 18, roleName: "Iguana" },
        { id: 85, masterShowId: 18, roleName: "iguana" },
        { id: 11, masterShowId: 18, roleName: "Tiny Tim" },
        { id: 90, masterShowId: 30, roleName: "Iguana" },
      ],
      assignments: [
        { id: 1, productionId: 2, personId: 7, roleId: 90, auditionId: null },
        { id: 2, productionId: 2, personId: 8, roleId: 90, auditionId: null },
        { id: 3, productionId: 3, personId: 9, roleId: 90, auditionId: null },
      ],
      scenes: [{ id: 50, blueprintRoleIds: [85, 11] }],
    });

    assert.equal(result.masterShows[0].keeperId, 30);
    assert.equal(result.masterShows[0].fieldPatch?.next.licensor, "MTI");
    assert.equal(result.masterShows[0].fieldPatch?.previous.licensor, null);
    const dropped = result.masterShows[0].duplicates[0];
    assert.equal(dropped.id, 18);
    assert.deepEqual(dropped.roleIdsToMove, [11]);
    assert.deepEqual(dropped.roleIdsToMerge, [84, 85]);

    assert.equal(result.blueprintRoles.length, 1);
    assert.equal(result.blueprintRoles[0].keeperId, 90);
    assert.equal(result.blueprintRoles[0].destinationMasterShowId, 30);
    assert.equal(result.blueprintRoles[0].keeperAssignmentCount, 3);
    assert.deepEqual(
      result.blueprintRoles[0].duplicates.map((role) => [role.id, role.origin]),
      [
        [84, "show-merge"],
        [85, "same-show"],
      ]
    );
    assert.deepEqual(
      result.blueprintRoles[0].duplicates.find((role) => role.id === 85)?.sceneIds,
      [50]
    );
  });

  it("keeps a non-null keeper value when the duplicate disagrees", () => {
    assert.equal(
      coalesceMasterShowFields(
        { licensor: "MTI", contentTags: ["holiday"] },
        { licensor: "Other", staffingTier: "large", contentTags: ["other"] }
      ).licensor,
      "MTI"
    );
    assert.deepEqual(
      coalesceMasterShowFields({ contentTags: ["holiday"] }, { contentTags: ["other"] }).contentTags,
      ["holiday"]
    );
    assert.equal(
      coalesceVenueFields({ address: "1 Main" }, { address: "2 Main", type: "Theater" }).address,
      "1 Main"
    );
    assert.equal(
      coalesceVenueFields({ address: null }, { address: "2 Main" }).address,
      "2 Main"
    );
  });

  it("prefers the blueprint role with more assignments, then the lowest id", () => {
    const moreAssignments = plan({
      blueprintRoles: [
        { id: 84, masterShowId: 1, roleName: "Iguana" },
        { id: 85, masterShowId: 1, roleName: " iguana " },
      ],
      assignments: [
        { id: 1, productionId: 1, personId: 1, roleId: 85, auditionId: null },
        { id: 2, productionId: 1, personId: 2, roleId: 85, auditionId: null },
      ],
    });
    assert.equal(moreAssignments.blueprintRoles[0].keeperId, 85);
    assert.deepEqual(moreAssignments.blueprintRoles[0].duplicates[0].assignmentIds, []);

    const lowestId = plan({
      blueprintRoles: [
        { id: 85, masterShowId: 1, roleName: "Iguana" },
        { id: 84, masterShowId: 1, roleName: "iguana" },
      ],
    });
    assert.equal(lowestId.blueprintRoles[0].keeperId, 84);
  });
});

describe("venue and seat merges", () => {
  it("keeps the venue with more productions, then seats, then the lowest id", () => {
    const result = plan({
      venues: [
        { id: 25, name: "New Life Community Church", seatingCapacity: 0 },
        { id: 9, name: "new life community church", address: "100 Church St" },
      ],
      productions: [{ id: 4, masterShowId: null, venueId: 9 }],
      seats: [
        { id: 1, venueId: 9, section: "Main", rowLabel: "A", seatNumber: 1 },
      ],
      spaces: [{ id: 3, venueId: 25 }],
    });
    assert.equal(result.venues[0].keeperId, 9);
    assert.equal(result.venues[0].keeperProductionCount, 1);
    assert.equal(result.venues[0].fieldPatch?.next.seatingCapacity, 0);
    assert.equal(result.venues[0].fieldPatch?.next.address, "100 Church St");
    assert.deepEqual(result.venues[0].duplicates[0].spaceIds, [3]);
    assert.deepEqual(result.venues[0].duplicates[0].productionIds, []);
    assert.deepEqual(result.venues[0].duplicates[0].seatIds, []);
  });

  it("repoints seats onto the keeper venue and then merges the colliding seat", () => {
    const result = plan({
      venues: [
        { id: 9, name: "New Life Community Church" },
        { id: 25, name: "New Life Community Church" },
      ],
      productions: [{ id: 4, masterShowId: null, venueId: 9 }],
      seats: [
        { id: 100, venueId: 9, section: "Main", rowLabel: "A", seatNumber: 1 },
        { id: 50, venueId: 25, section: "main", rowLabel: "a", seatNumber: 1 },
        { id: 60, venueId: 25, section: "Main", rowLabel: "B", seatNumber: 1 },
      ],
      tickets: [
        { id: 7, seatId: 100 },
        { id: 8, seatId: 50 },
      ],
      ticketOrders: [{ id: 70, seatIds: [100, 50] }],
    });
    assert.equal(result.venues[0].keeperId, 9);
    assert.equal(result.seats.length, 1);
    assert.equal(result.seats[0].venueId, 9);
    assert.equal(result.seats[0].keeperId, 50);
    assert.equal(result.summary.seatTicketsToRepoint, 1);
    assert.deepEqual(result.seats[0].duplicates[0].ticketIds, [7]);
    assert.deepEqual(result.seats[0].duplicates[0].orderIds, [70]);
    assert.deepEqual(result.venues[0].duplicates[0].seatIds, [50, 60]);
  });

  it("lets a referenced seat beat a lower id and skips seats with no identity", () => {
    const result = plan({
      seats: [
        { id: 10, venueId: 1, section: "A", rowLabel: "1", seatNumber: 1 },
        { id: 20, venueId: 1, section: "A", rowLabel: "1", seatNumber: 1 },
        { id: 30, venueId: 1, section: null, rowLabel: null, seatNumber: null },
        { id: 31, venueId: 1, section: null, rowLabel: null, seatNumber: null },
        { id: 40, venueId: null, section: "A", rowLabel: "1", seatNumber: 1 },
        { id: 41, venueId: null, section: "A", rowLabel: "1", seatNumber: 1 },
      ],
      tickets: [{ id: 1, seatId: 20 }],
    });
    assert.equal(result.seats.length, 1);
    assert.equal(result.seats[0].keeperId, 20);
    assert.equal(result.seats[0].duplicates[0].id, 10);
  });
});

describe("orphaned assignments", () => {
  it("backfills production_id from the audition and person_id from the performer", () => {
    const result = plan({
      assignments: [
        { id: 10, productionId: null, personId: null, roleId: null, auditionId: 4 },
      ],
      auditions: [{ id: 4, productionId: 12, performerId: 8 }],
    });
    assert.equal(result.assignmentBackfills.length, 1);
    assert.equal(result.assignmentBackfills[0].nextProductionId, 12);
    assert.equal(result.assignmentBackfills[0].productionVia, "audition");
    assert.equal(result.assignmentBackfills[0].nextPersonId, 8);
    assert.equal(result.assignmentBackfills[0].personVia, "audition");
    assert.equal(result.orphans.length, 0);
  });

  it("backfills from the only production of the role's show after merges", () => {
    const recovered = plan({
      masterShows: [
        { id: 18, title: "A Christmas Carol" },
        { id: 30, title: "A Christmas Carol" },
      ],
      productions: [{ id: 12, masterShowId: 18, venueId: null }],
      blueprintRoles: [{ id: 90, masterShowId: 30, roleName: "Scrooge" }],
      assignments: [{ id: 5, productionId: null, personId: 8, roleId: 90, auditionId: null }],
    });
    assert.equal(recovered.masterShows[0].keeperId, 18);
    assert.equal(recovered.assignmentBackfills[0].nextProductionId, 12);
    assert.equal(recovered.assignmentBackfills[0].productionVia, "sole-production");

    const ambiguous = plan({
      masterShows: [
        { id: 18, title: "A Christmas Carol" },
        { id: 30, title: "A Christmas Carol" },
      ],
      productions: [
        { id: 1, masterShowId: 18, venueId: null },
        { id: 2, masterShowId: 30, venueId: null },
        { id: 3, masterShowId: 30, venueId: null },
      ],
      blueprintRoles: [{ id: 90, masterShowId: 18, roleName: "Scrooge" }],
      assignments: [{ id: 5, productionId: null, personId: 8, roleId: 90, auditionId: null }],
    });
    assert.equal(ambiguous.assignmentBackfills.length, 0);
    assert.equal(ambiguous.orphans[0].reason, "missing-production");
    assert.equal(ambiguous.orphans[0].deletable, true);
  });

  it("does not backfill when the audition and the sole production disagree", () => {
    const result = plan({
      masterShows: [{ id: 1, title: "Oliver" }],
      productions: [{ id: 12, masterShowId: 1, venueId: null }],
      blueprintRoles: [{ id: 3, masterShowId: 1, roleName: "Nancy" }],
      assignments: [{ id: 5, productionId: null, personId: 8, roleId: 3, auditionId: 4 }],
      auditions: [{ id: 4, productionId: 99, performerId: 8 }],
    });
    assert.equal(result.assignmentBackfills.length, 0);
    assert.equal(result.orphans[0].reason, "conflicting-production");
    assert.equal(result.orphans[0].deletable, true);
  });

  it("uses a single linked scene assignment and refuses a split one", () => {
    const agreed = plan({
      assignments: [{ id: 5, productionId: null, personId: null, roleId: null, auditionId: null }],
      sceneAssignments: [
        { id: 1, assignmentId: 5, productionId: 12, personId: 8 },
        { id: 2, assignmentId: 5, productionId: 12, personId: 8 },
      ],
    });
    assert.equal(agreed.assignmentBackfills[0].nextProductionId, 12);
    assert.equal(agreed.assignmentBackfills[0].productionVia, "scene-assignments");
    assert.equal(agreed.assignmentBackfills[0].nextPersonId, 8);
    assert.equal(agreed.orphans.length, 0);

    const split = plan({
      assignments: [{ id: 5, productionId: null, personId: 8, roleId: null, auditionId: null }],
      sceneAssignments: [
        { id: 1, assignmentId: 5, productionId: 12, personId: 8 },
        { id: 2, assignmentId: 5, productionId: 13, personId: 8 },
      ],
    });
    assert.equal(split.assignmentBackfills.length, 0);
    assert.equal(split.orphans[0].reason, "conflicting-production");
    assert.equal(split.orphans[0].deletable, false);
    assert.equal(split.orphans[0].sceneAssignmentCount, 2);
  });

  it("reports open casting slots and does not mark them deletable", () => {
    const result = plan({
      assignments: [
        { id: 1, productionId: 4, personId: null, roleId: 9, auditionId: null },
        { id: 2, productionId: null, personId: 6, roleId: null, auditionId: null },
      ],
    });
    assert.equal(result.summary.openSlots, 1);
    assert.equal(result.orphans.find((row) => row.id === 1)?.deletable, false);
    assert.equal(result.orphans.find((row) => row.id === 1)?.reason, "open-slot");
    assert.equal(result.orphans.find((row) => row.id === 2)?.reason, "missing-production");
    assert.equal(result.orphans.find((row) => row.id === 2)?.deletable, true);
    assert.equal(result.summary.deletableOrphans, 1);
    assert.equal(result.orphanGroups.length, 2);
  });
});

describe("plan idempotence", () => {
  it("has nothing left to merge or backfill after the plan is applied in memory", () => {
    const input: DuplicateHygieneInput = {
      masterShows: [
        { id: 18, title: "A Christmas Carol", licensor: "MTI" },
        { id: 30, title: "a christmas carol" },
      ],
      productions: [
        { id: 1, masterShowId: 18, venueId: 25 },
        { id: 2, masterShowId: 30, venueId: 9 },
        { id: 3, masterShowId: 30, venueId: 9 },
      ],
      blueprintRoles: [
        { id: 84, masterShowId: 18, roleName: "Iguana" },
        { id: 85, masterShowId: 30, roleName: "iguana" },
        { id: 11, masterShowId: 18, roleName: "Tiny Tim" },
      ],
      assignments: [
        { id: 1, productionId: 1, personId: 7, roleId: 84, auditionId: null },
        { id: 5, productionId: 1, personId: 9, roleId: 84, auditionId: null },
        { id: 2, productionId: null, personId: null, roleId: null, auditionId: 4 },
        { id: 3, productionId: null, personId: 6, roleId: null, auditionId: null },
        { id: 4, productionId: 2, personId: null, roleId: 85, auditionId: null },
      ],
      scenes: [{ id: 50, blueprintRoleIds: [84, 85] }],
      venues: [
        { id: 9, name: "New Life Community Church" },
        { id: 25, name: "New Life Community Church" },
      ],
      spaces: [],
      rentalRates: [],
      seats: [
        { id: 100, venueId: 9, section: "A", rowLabel: "1", seatNumber: 1 },
        { id: 50, venueId: 25, section: "A", rowLabel: "1", seatNumber: 1 },
      ],
      tickets: [{ id: 7, seatId: 50 }],
      ticketOrders: [{ id: 70, seatIds: [100, 50] }],
      auditions: [{ id: 4, productionId: 2, performerId: 8 }],
      sceneAssignments: [],
    };
    const first = plan(input);
    assert.equal(first.masterShows[0].keeperId, 30);
    assert.equal(first.blueprintRoles[0].keeperId, 84);
    assert.ok(first.masterShows[0].duplicates[0].roleIdsToMove.includes(11));
    const second = plan(applyPlan(input, first));
    assert.equal(second.summary.masterShowDeletes, 0);
    assert.equal(second.summary.blueprintRoleDeletes, 0);
    assert.equal(second.summary.venueDeletes, 0);
    assert.equal(second.summary.seatDeletes, 0);
    assert.equal(second.summary.assignmentBackfills, 0);
    assert.equal(second.summary.deletableOrphans, 1);
    assert.equal(second.summary.openSlots, 1);
    assert.equal(second.orphans.find((row) => row.id === 3)?.deletable, true);
  });
});

function applyPlan(input: DuplicateHygieneInput, result: DuplicateHygienePlan): DuplicateHygieneInput {
  const showRedirect = new Map<number, number>();
  const roleRedirect = new Map<number, number>();
  const venueRedirect = new Map<number, number>();
  const seatRedirect = new Map<number, number>();
  const roleMoves = new Map<number, number>();
  for (const group of result.masterShows) {
    for (const duplicate of group.duplicates) {
      showRedirect.set(duplicate.id, group.keeperId);
      for (const roleId of duplicate.roleIdsToMove) roleMoves.set(roleId, group.keeperId);
    }
  }
  for (const group of result.blueprintRoles) {
    for (const duplicate of group.duplicates) roleRedirect.set(duplicate.id, group.keeperId);
  }
  for (const group of result.venues) {
    for (const duplicate of group.duplicates) venueRedirect.set(duplicate.id, group.keeperId);
  }
  for (const group of result.seats) {
    for (const duplicate of group.duplicates) seatRedirect.set(duplicate.id, group.keeperId);
  }
  const fills = new Map(result.assignmentBackfills.map((row) => [row.id, row]));
  return {
    masterShows: input.masterShows
      .filter((show) => !showRedirect.has(show.id))
      .map((show) => {
        const group = result.masterShows.find((candidate) => candidate.keeperId === show.id);
        return group?.fieldPatch ? { ...show, ...group.fieldPatch.next } : show;
      }),
    productions: input.productions.map((production) => ({
      ...production,
      masterShowId:
        production.masterShowId == null
          ? null
          : showRedirect.get(production.masterShowId) ?? production.masterShowId,
      venueId:
        production.venueId == null
          ? null
          : venueRedirect.get(production.venueId) ?? production.venueId,
    })),
    blueprintRoles: input.blueprintRoles
      .filter((role) => !roleRedirect.has(role.id))
      .map((role) => ({
        ...role,
        masterShowId: roleMoves.get(role.id) ?? role.masterShowId,
      })),
    assignments: input.assignments.map((assignment) => {
      const fill = fills.get(assignment.id);
      return {
        ...assignment,
        roleId:
          assignment.roleId == null
            ? null
            : roleRedirect.get(assignment.roleId) ?? assignment.roleId,
        productionId: fill ? fill.nextProductionId : assignment.productionId,
        personId: fill ? fill.nextPersonId : assignment.personId,
      };
    }),
    scenes: input.scenes.map((scene) => ({
      ...scene,
      blueprintRoleIds: foldIds(scene.blueprintRoleIds, roleRedirect),
    })),
    venues: input.venues
      .filter((venue) => !venueRedirect.has(venue.id))
      .map((venue) => {
        const group = result.venues.find((candidate) => candidate.keeperId === venue.id);
        return group?.fieldPatch ? { ...venue, ...group.fieldPatch.next } : venue;
      }),
    spaces: input.spaces.map((space) => ({
      ...space,
      venueId: space.venueId == null ? null : venueRedirect.get(space.venueId) ?? space.venueId,
    })),
    rentalRates: input.rentalRates.map((rate) => ({
      ...rate,
      venueId: rate.venueId == null ? null : venueRedirect.get(rate.venueId) ?? rate.venueId,
    })),
    seats: input.seats
      .filter((seat) => !seatRedirect.has(seat.id))
      .map((seat) => ({
        ...seat,
        venueId: seat.venueId == null ? null : venueRedirect.get(seat.venueId) ?? seat.venueId,
      })),
    tickets: input.tickets.map((ticket) => ({
      ...ticket,
      seatId: ticket.seatId == null ? null : seatRedirect.get(ticket.seatId) ?? ticket.seatId,
    })),
    ticketOrders: input.ticketOrders.map((order) => ({
      ...order,
      seatIds: foldIds(order.seatIds, seatRedirect),
    })),
    auditions: input.auditions,
    sceneAssignments: input.sceneAssignments,
  };
}

function foldIds(ids: readonly number[], redirect: ReadonlyMap<number, number>): number[] {
  let current = [...ids];
  for (const [fromId, toId] of redirect) current = rewriteIdList(current, fromId, toId);
  return current;
}

describe("repair script contract", () => {
  it("stays dry-run unless --apply is passed and keeps orphan deletes behind --delete-orphans", () => {
    const source = readFileSync(
      new URL("../../scripts/repair-duplicates-and-orphans.ts", import.meta.url),
      "utf8"
    );
    const pkg = readFileSync(new URL("../../package.json", import.meta.url), "utf8");
    assert.match(pkg, /"db:repair-duplicates-and-orphans": "tsx scripts\/repair-duplicates-and-orphans\.ts"/);
    assert.match(source, /--delete-orphans/);
    assert.match(source, /IS NOT DISTINCT FROM/);
    assert.match(source, /planDuplicateHygiene\(/);
    assert.match(source, /deleteOrphans &&/);
    assert.doesNotMatch(source, /process\.env\.DATABASE_URL/);
  });

  it("wires importers and seat saves through the duplicate guards", () => {
    const baserow = readFileSync(new URL("../../scripts/import-baserow.ts", import.meta.url), "utf8");
    const cytfred = readFileSync(
      new URL("../../scripts/import-cytfred-admin.ts", import.meta.url),
      "utf8"
    );
    const legacy = readFileSync(
      new URL("../../scripts/sync-cytfred-legacy.ts", import.meta.url),
      "utf8"
    );
    const seats = readFileSync(new URL("../../app/lib/db/phase3-repo.ts", import.meta.url), "utf8");
    assert.match(baserow, /planBatchCanonical\(/);
    assert.match(baserow, /classifyAssignmentInsert\(/);
    assert.match(cytfred, /duplicateNameKey\(/);
    assert.match(cytfred, /classifyAssignmentInsert\(/);
    assert.match(legacy, /duplicateNameKey\(/);
    assert.match(seats, /dedupeIncomingSeats\(/);
  });
});
