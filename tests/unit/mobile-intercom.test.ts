import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildIntercomRoomName,
  parseMobileIntercomRequest,
} from "../../app/lib/mobile-intercom.ts";

describe("TASK-065 mobile intercom helpers", () => {
  it("parses valid requests and defaults channel to crew", () => {
    assert.deepEqual(parseMobileIntercomRequest({ eventId: 15 }), {
      ok: true,
      data: { eventId: 15, channel: "crew" },
    });
    assert.deepEqual(
      parseMobileIntercomRequest({ eventId: 15, channel: "stage_management" }),
      { ok: true, data: { eventId: 15, channel: "stage_management" } }
    );
  });

  it("rejects invalid eventId and disallowed channels", () => {
    assert.equal(parseMobileIntercomRequest({ eventId: 0 }).ok, false);
    assert.equal(parseMobileIntercomRequest({ eventId: 15, channel: "feed-stage" }).ok, false);
    assert.equal(parseMobileIntercomRequest(null).ok, false);
  });

  it("builds tenant/production/channel-scoped room names separate from TV feed", () => {
    const room = buildIntercomRoomName("CYTFred", 7, "crew");
    assert.equal(room, "cytfred-intercom-7-crew");
    assert.equal(room.includes("feed-stage"), false);
  });
});
