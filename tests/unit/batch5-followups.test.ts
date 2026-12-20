import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMediaObjectKey,
  parseMediaPresignRequest,
} from "../../app/lib/media-presign.ts";
import { projectApprovedGallery } from "../../app/lib/gallery-projection.ts";

describe("TASK-084 media presign helpers", () => {
  it("validates allowed types and sizes and rejects oversize/disallowed requests", () => {
    const ok = parseMediaPresignRequest({
      purpose: "headshot",
      contentType: "image/jpeg",
      sizeBytes: 2048,
      personId: 5,
    });
    assert.equal(ok.ok, true);

    assert.equal(
      parseMediaPresignRequest({
        purpose: "headshot",
        contentType: "application/pdf",
        sizeBytes: 1024,
        personId: 5,
      }).ok,
      false
    );
    assert.equal(
      parseMediaPresignRequest({
        purpose: "headshot",
        contentType: "image/png",
        sizeBytes: 20 * 1024 * 1024,
        personId: 5,
      }).ok,
      false
    );
  });

  it("builds tenant/purpose/person scoped object keys", () => {
    assert.equal(
      buildMediaObjectKey("CYTFred", "headshot", 5, "abc-123", "jpg"),
      "cytfred/headshot/5/abc-123.jpg"
    );
  });
});

describe("TASK-086 gallery projection", () => {
  it("returns only approved items for the requested production without uploader emails", () => {
    const items = projectApprovedGallery(
      [
        { id: 1, productionId: 7, caption: "Act 1", thumbnailUrl: "https://example.test/1", approved: true, uploaderEmail: "secret@example.test" },
        { id: 2, productionId: 7, caption: "Draft", thumbnailUrl: "https://example.test/2", approved: false },
        { id: 3, productionId: 8, caption: "Other show", thumbnailUrl: "https://example.test/3", approved: true },
      ],
      7
    );
    assert.deepEqual(items, [
      { id: 1, productionId: 7, caption: "Act 1", thumbnailUrl: "https://example.test/1" },
    ]);
  });
});
