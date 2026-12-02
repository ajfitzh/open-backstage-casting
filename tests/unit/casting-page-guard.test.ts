import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const pageSource = readFileSync(
  new URL(
    "../../app/[tenant]/(main)/production/[id]/casting/page.tsx",
    import.meta.url
  ),
  "utf8"
);

describe("Casting Dashboard page authorization", () => {
  it("requires manage_casting before loading casting data", () => {
    const guardIndex = pageSource.indexOf(
      "const guard = await requirePermission("
    );

    const permissionIndex = pageSource.indexOf(
      '"manage_casting"',
      guardIndex
    );

    const dataReadIndexes = [
      pageSource.indexOf(
        "BaserowClient.getRolesForShow"
      ),
      pageSource.indexOf(
        "BaserowClient.getScenesForShow"
      ),
      pageSource.indexOf(
        "BaserowClient.getRosterForShow"
      ),
      pageSource.indexOf(
        "BaserowClient.getAssignmentsForShow"
      ),
    ];

    assert.ok(guardIndex >= 0);
    assert.ok(permissionIndex > guardIndex);

    for (const dataReadIndex of dataReadIndexes) {
      assert.ok(dataReadIndex > permissionIndex);
    }
  });

  it("redirects unauthenticated users and restricts unauthorized roles", () => {
    assert.ok(
      pageSource.includes(
        'guard.error.startsWith("Unauthorized")'
      )
    );

    assert.ok(
      pageSource.includes('redirect("/login")')
    );

    assert.ok(
      pageSource.includes(
        "Casting Access Restricted"
      )
    );
  });
});
