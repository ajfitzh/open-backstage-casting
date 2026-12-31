import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema/index.ts";

describe("user_identities schema and migration", () => {
  it("defines the linked identity table without altering people email columns", () => {
    assert.equal(getTableName(schema.userIdentities), "user_identities");
    const cols = getTableColumns(schema.userIdentities);
    for (const name of [
      "id",
      "organizationId",
      "personId",
      "provider",
      "providerSubject",
      "linkedEmail",
      "createdAt",
      "lastUsedAt",
    ]) {
      assert.ok(name in cols, `Missing expected column ${name}`);
    }
    const peopleCols = getTableColumns(schema.people);
    assert.ok("email" in peopleCols);
    assert.ok("secondaryEmail" in peopleCols);
  });

  it("scopes uniqueness to the organization", () => {
    const config = getTableConfig(schema.userIdentities);
    const indexNames = config.indexes.map((idx) => idx.config.name);
    assert.ok(indexNames.includes("user_identities_org_provider_subject_uidx"));
    assert.ok(indexNames.includes("user_identities_org_provider_linked_email_uidx"));
    assert.ok(indexNames.includes("user_identities_org_person_provider_uidx"));
  });

  it("registers 0025_user_identities in the drizzle journal", () => {
    const journal = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
    ) as { entries: Array<{ idx: number; tag: string }> };
    const entry = journal.entries.find((item) => item.tag === "0025_user_identities");
    assert.ok(entry);
    assert.equal(entry?.idx, 24);

    const sql = readFileSync(
      new URL("../../drizzle/0025_user_identities.sql", import.meta.url),
      "utf8"
    );
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "user_identities"/);
    assert.match(sql, /user_identities_org_provider_subject_uidx/);
    assert.match(sql, /lower\("linked_email"\)/);
    assert.doesNotMatch(sql, /ALTER TABLE "people"/);
  });
});
