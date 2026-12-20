import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWriteRateLimitKey,
  canSwitchToWorkspace,
  parseSyncResolution,
} from "../../app/lib/batch10.ts";

test("canSwitchToWorkspace enforces authorized tenant list", () => {
  const workspaces = [
    { slug: "cytfred", name: "CYT Fredericksburg", role: "staff" },
    { slug: "demo", name: "Demo", role: "parent" },
  ];
  assert.equal(canSwitchToWorkspace(workspaces, "CYTFRED"), true);
  assert.equal(canSwitchToWorkspace(workspaces, "other"), false);
  assert.equal(canSwitchToWorkspace(workspaces, "  "), false);
});

test("parseSyncResolution validates allowed resolution modes", () => {
  assert.deepEqual(parseSyncResolution({ resolution: "accept_server" }), {
    ok: true,
    resolution: "accept_server",
  });
  assert.equal(parseSyncResolution({ resolution: "overwrite" }).ok, false);
  assert.equal(parseSyncResolution(null).ok, false);
});

test("buildWriteRateLimitKey normalizes tenant, actor, and route", () => {
  assert.equal(
    buildWriteRateLimitKey({
      tenant: "CYTFred",
      actorEmail: "User@Example.COM",
      routeKey: "POST /api/v1/tickets/scan",
    }),
    "rl:cytfred:user@example.com:post /api/v1/tickets/scan"
  );
});
