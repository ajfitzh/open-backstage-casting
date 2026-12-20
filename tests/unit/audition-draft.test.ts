import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseAuditionDraftPayload } from "../../app/lib/audition-draft.ts";

describe("TASK-068 audition draft payload", () => {
  it("parses valid draft payloads and trims strings", () => {
    const parsed = parseAuditionDraftPayload({
      productionId: 5,
      song: "  Part of Your World ",
      monologue: "  Sample ",
    });
    assert.deepEqual(parsed, {
      ok: true,
      data: {
        productionId: 5,
        song: "Part of Your World",
        monologue: "Sample",
        vocalRange: undefined,
        voiceType: undefined,
      },
    });
  });

  it("rejects missing or invalid productionId", () => {
    assert.equal(parseAuditionDraftPayload({}).ok, false);
    assert.equal(parseAuditionDraftPayload({ productionId: 0 }).ok, false);
    assert.equal(parseAuditionDraftPayload(null).ok, false);
  });
});
