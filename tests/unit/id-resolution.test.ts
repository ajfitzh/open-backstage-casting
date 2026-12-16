import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolveByPkThenBaserowId } from "../../app/lib/db/id-resolution.ts";

function readRepo(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(`../../${relativePath}`, import.meta.url)), "utf8");
}

describe("primary-key-first ID resolution", () => {
  it("prefers primary-key match over a colliding baserowId row and skips the fallback lookup", async () => {
    const pkRow = { id: 42, baserowId: 9001, name: "PK Row" };
    const collidingBaserowRow = { id: 7, baserowId: 42, name: "Legacy Colliding Row" };

    let baserowCalled = false;
    const resolved = await resolveByPkThenBaserowId(
      async () => pkRow,
      async () => {
        baserowCalled = true;
        return collidingBaserowRow;
      }
    );

    assert.deepEqual(resolved, pkRow);
    assert.equal(baserowCalled, false, "baserowId fallback must not be called when PK matches");
  });

  it("falls back to baserowId only when no primary-key match exists", async () => {
    const legacyRow = { id: 7, baserowId: 42, name: "Legacy Row" };

    let baserowCalled = false;
    const resolved = await resolveByPkThenBaserowId(
      async () => null,
      async () => {
        baserowCalled = true;
        return legacyRow;
      }
    );

    assert.deepEqual(resolved, legacyRow);
    assert.equal(baserowCalled, true);
  });

  it("returns null when neither PK nor baserowId matches", async () => {
    const resolved = await resolveByPkThenBaserowId(
      async () => null,
      async () => undefined
    );
    assert.equal(resolved, null);
  });

  it("never deletes rows via baserowId in repository delete paths", () => {
    const deleteChecks: Array<{ file: string; fnName: string }> = [
      { file: "app/lib/db/operations-repo.ts", fnName: "export async function deleteRowPg" },
      { file: "app/lib/db/operations-repo.ts", fnName: "export async function deleteCommitteeVolunteerPg" },
      { file: "app/lib/db/productions-repo.ts", fnName: "export async function deleteAuditionSlotPg" },
      { file: "app/lib/db/productions-repo.ts", fnName: "export async function removeShowTeamMemberPg" },
      { file: "app/lib/db/admin-crud-repo.ts", fnName: "export async function deleteEventPg" },
      { file: "app/lib/db/admin-crud-repo.ts", fnName: "export async function deleteScenePg" },
      { file: "app/lib/db/admin-crud-repo.ts", fnName: "export async function deleteConflictPg" },
      { file: "app/lib/db/wardrobe-academy-repo.ts", fnName: "export async function deleteGarmentPg" },
    ];

    for (const { file, fnName } of deleteChecks) {
      const source = readRepo(file);
      const start = source.indexOf(fnName);
      assert.ok(start > -1, `Missing ${fnName} in ${file}`);
      const fnEnd = source.indexOf("\n}", start + fnName.length);
      const body = fnEnd > -1 ? source.slice(start, fnEnd + 2) : source.slice(start);
      assert.equal(
        body.includes("baserowId"),
        false,
        `${fnName} in ${file} must delete strictly by primary key, never baserowId`
      );
    }
  });

  it("eliminates dual-ID or(eq(...baserowId), eq(...id)) lookups in audited repos, actions, and API routes", () => {
    const dualIdPattern = /or\([^;]{0,160}eq\([^)]*baserowId/;
    const auditedFiles = [
      "app/lib/db/operations-repo.ts",
      "app/lib/db/productions-repo.ts",
      "app/lib/db/audition-panel-repo.ts",
      "app/lib/db/casting-repo.ts",
      "app/lib/db/tickets-repo.ts",
      "app/lib/db/phase2-repo.ts",
      "app/lib/db/phase3-repo.ts",
      "app/lib/db/blocking-repo.ts",
      "app/lib/db/reporting-repo.ts",
      "app/lib/db/show-week-repo.ts",
      "app/lib/db/wardrobe-academy-repo.ts",
      "app/lib/db/admin-crud-repo.ts",
      "app/actions/phase2-ops.ts",
      "app/actions/password-reset.ts",
      "app/actions/cast-publishing.ts",
      "app/actions/callsheet.ts",
      "app/api/playbill/pdf/route.ts",
      "app/api/calendar/route.ts",
      "app/api/intercom/token/route.ts",
      "app/[tenant]/(main)/stage-feed/page.tsx",
    ];

    for (const file of auditedFiles) {
      const source = readRepo(file);
      assert.equal(
        dualIdPattern.test(source),
        false,
        `${file} still contains an or(eq(...baserowId...), ...) dual-ID query`
      );
    }
  });
});
