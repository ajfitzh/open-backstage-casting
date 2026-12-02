import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const layout = readFileSync(
  "app/layout.tsx",
  "utf8"
);
const globalError = readFileSync(
  "app/global-error.tsx",
  "utf8"
);
const globalStyles = readFileSync(
  "app/globals.css",
  "utf8"
);

describe("offline application fonts", () => {
  it("does not require next/font/google at runtime", () => {
    assert.doesNotMatch(
      layout,
      /next\/font\/google/
    );
    assert.doesNotMatch(
      globalError,
      /next\/font\/google/
    );
  });

  it("retains deterministic sans and mono fallback stacks", () => {
    assert.match(
      globalStyles,
      /--font-inter:\s*Inter,\s*ui-sans-serif,\s*system-ui/
    );
    assert.match(
      globalStyles,
      /--font-jetbrains-mono:\s*"JetBrains Mono",\s*ui-monospace/
    );
    assert.match(
      globalStyles,
      /--font-sans:\s*var\(--font-inter\)/
    );
    assert.match(
      globalStyles,
      /--font-mono:\s*var\(--font-jetbrains-mono\)/
    );
  });
});
