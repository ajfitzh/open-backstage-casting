import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parsePerformanceId,
  projectShow,
  projectWalletTicket,
} from "../../app/lib/box-office.ts";

describe("TASK-102/106 box office helpers", () => {
  it("parses valid performance IDs and projects shows", () => {
    assert.equal(parsePerformanceId("9"), 9);
    assert.equal(parsePerformanceId("0"), null);
    assert.equal(parsePerformanceId("abc"), null);
    assert.deepEqual(projectShow({ id: 2, title: "Newsies" }), {
      id: 2,
      title: "Newsies",
    });
  });

  it("hides QR code on revoked or refunded wallet tickets", () => {
    assert.equal(
      projectWalletTicket({
        id: 1,
        orderId: 10,
        seatLabel: "A1",
        status: "valid",
        qrToken: "qr-abc",
      }).qrCode,
      "qr-abc"
    );
    assert.equal(
      projectWalletTicket({
        id: 2,
        orderId: 10,
        seatLabel: "A2",
        status: "revoked",
        qrToken: "qr-secret",
      }).qrCode,
      null
    );
  });
});
