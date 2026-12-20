import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  mergeNotificationPreferences,
  parseNotificationPreferencesPatch,
} from "../../app/lib/notification-preferences.ts";
import { parseAttachmentPresignRequest } from "../../app/lib/mailbox-attachments.ts";

describe("TASK-099 notification preferences helpers", () => {
  it("parses partial patches and rejects unknown categories", () => {
    assert.deepEqual(
      parseNotificationPreferencesPatch({ mailbox: false, shifts: true }),
      { ok: true, data: { mailbox: false, shifts: true } }
    );
    assert.equal(parseNotificationPreferencesPatch({ billing: true }).ok, false);
    assert.equal(parseNotificationPreferencesPatch({ mailbox: "yes" }).ok, false);
  });

  it("merges patches over defaults", () => {
    assert.deepEqual(
      mergeNotificationPreferences({ mailbox: false }, { shifts: false }),
      { mailbox: false, callBoard: true, conflicts: true, shifts: false }
    );
  });
});

describe("TASK-094 mailbox attachment presign helpers", () => {
  it("validates allowed attachment types and size cap", () => {
    assert.equal(
      parseAttachmentPresignRequest({
        threadId: 3,
        contentType: "application/pdf",
        sizeBytes: 1024,
      }).ok,
      true
    );
    assert.equal(
      parseAttachmentPresignRequest({
        threadId: 3,
        contentType: "application/x-msdownload",
        sizeBytes: 1024,
      }).ok,
      false
    );
  });
});
