import test from "node:test";
import assert from "node:assert/strict";
import { canAccessShowScript } from "../../app/lib/permissions.ts";
import {
  buildCastAttributionMap,
  buildShowSlug,
  extractProductionIdFromSlug,
  findAssignedCharacterIdsForUser,
  formatTransposeSemitones,
  getBpmRange,
  getMyLinesEntries,
  resolveMusicXmlAsset,
  resolveScriptForProduction,
  sanitizeMusicAssetId,
} from "../../app/lib/script-loader.ts";
import { parseMidiBase64 } from "../../app/lib/midi-player.ts";
import type { ScriptCharacter, ScriptScene } from "../../src/types/script.ts";

test("canAccessShowScript hides script from unauthenticated visitors and non-cast parents", () => {
  assert.equal(
    canAccessShowScript({ isAuthenticated: false, globalRole: "Admin" }),
    false
  );
  assert.equal(
    canAccessShowScript({
      isAuthenticated: true,
      globalRole: "Parent/Guardian",
      isCastForProduction: false,
    }),
    false
  );
  assert.equal(
    canAccessShowScript({
      isAuthenticated: true,
      globalRole: "Parent/Guardian",
      isCastForProduction: true,
    }),
    true
  );
  assert.equal(
    canAccessShowScript({
      isAuthenticated: true,
      globalRole: "Staff",
    }),
    true
  );
  assert.equal(
    canAccessShowScript({
      isAuthenticated: true,
      globalRole: "Admin",
    }),
    true
  );
  assert.equal(
    canAccessShowScript({
      isAuthenticated: true,
      globalRole: "Parent/Guardian",
      isOnShowTeam: true,
    }),
    true
  );
});

test("buildShowSlug & extractProductionIdFromSlug round-trip cleanly", () => {
  const slug = buildShowSlug({ id: 115, title: "A Charlie Brown Christmas" });
  assert.equal(slug, "a-charlie-brown-christmas-115");
  assert.equal(extractProductionIdFromSlug(slug), 115);
  assert.equal(extractProductionIdFromSlug("115"), 115);
  assert.equal(extractProductionIdFromSlug("charlie-brown-christmas"), null);
});

test("resolveScriptForProduction wires Charlie Brown template and leaves other shows pending", async () => {
  const noSpaces = { readSpacesFile: async () => null };
  const cb = await resolveScriptForProduction(
    { id: 99, title: "A Charlie Brown Christmas" },
    null,
    null,
    noSpaces
  );
  assert.ok(cb.script);
  assert.ok(cb.script.scenes.length >= 4);
  assert.ok(cb.script.characters.length >= 7);
  assert.ok(["licensed", "pending", "public_domain"].includes(cb.script.licenseStatus));

  const other = await resolveScriptForProduction(
    { id: 100, title: "The Little Mermaid" },
    null,
    null,
    noSpaces
  );
  assert.equal(other.script, null);
  assert.equal(other.fallbackDriveUrl, "");
  assert.equal(other.source, "none");
});

test("buildCastAttributionMap joins by blueprintRoleId and case-insensitive character name, including unison/unassigned", () => {
  const characters: ScriptCharacter[] = [
    { id: "charlie-brown", scriptName: "CHARLIE BROWN", badgeColor: "#eab308", blueprintRoleId: 42 },
    { id: "lucy", scriptName: "LUCY", badgeColor: "#ec4899" },
    { id: "snoopy", scriptName: "SNOOPY", badgeColor: "#94a3b8" },
    { id: "ensemble", scriptName: "ENSEMBLE", badgeColor: "#10b981" },
  ];

  const assignments = [
    { roleId: 42, assignment: "Charlie Brown (Lead)", personId: 101, personName: "Leo Carter" },
    { roleId: 99, assignment: "Lucy", personId: 102, personName: "Maya Lin" },
    { roleId: 100, assignment: "Winter Ensemble", personId: 103, personName: "Samira Patel" },
    { roleId: 101, assignment: "Ensemble", personId: 104, personName: "Noah Brooks" },
  ];

  const roster = [
    { id: 101, name: "Leo Carter", headshotSubmitted: true, avatar: "https://cdn.example.com/leo.jpg" },
  ];

  const map = buildCastAttributionMap(characters, assignments, roster);

  assert.equal(map["charlie-brown"].actors.length, 1);
  assert.equal(map["charlie-brown"].actors[0].actorName, "Leo Carter");
  assert.equal(map["charlie-brown"].actors[0].avatar, "https://cdn.example.com/leo.jpg");

  assert.equal(map["lucy"].actors.length, 1);
  assert.equal(map["lucy"].actors[0].actorName, "Maya Lin");

  // Unassigned role returns empty actors array
  assert.equal(map["snoopy"].actors.length, 0);

  // Ensemble matches multiple cast members cleanly
  assert.equal(map["ensemble"].actors.length, 2);

  // Auto-select assigned character for logged-in user
  assert.deepEqual(findAssignedCharacterIdsForUser(map, [102]), ["lucy"]);
});

test("getMyLinesEntries pairs each character line with elements[i - 1] as its cue line", () => {
  const scenes: ScriptScene[] = [
    {
      id: "act1-sc1",
      act: 1,
      sceneNumber: 1,
      title: "Opening",
      elements: [
        { id: "e1", type: "stage_direction", text: "Lights up." },
        { id: "e2", type: "dialogue", characterIds: ["charlie-brown"], text: "Good grief." },
        { id: "e3", type: "dialogue", characterIds: ["linus"], text: "Hang in there." },
        { id: "e4", type: "lyric", characterIds: ["charlie-brown", "ensemble"], text: "Merry Christmas!" },
        {
          id: "e5",
          type: "cue",
          characterIds: ["charlie-brown"],
          text: "A cue retaining an old character assignment.",
        },
      ],
    },
  ];

  const entries = getMyLinesEntries(scenes, "charlie-brown");
  assert.equal(entries.length, 2);
  assert.equal(entries[0].element.id, "e2");
  assert.equal(entries[0].cueElement?.id, "e1");
  assert.equal(entries[1].element.id, "e4");
  assert.equal(entries[1].cueElement?.id, "e3");
  assert.equal(
    entries.some(
      (entry) => entry.element.id === "e5"
    ),
    false
  );
});

test("sanitizeMusicAssetId strictly rejects path traversal and accepts valid slugs", () => {
  assert.equal(sanitizeMusicAssetId("christmas-time-sample"), "christmas-time-sample");
  assert.equal(sanitizeMusicAssetId("Act1-Song-02"), "Act1-Song-02");
  assert.equal(sanitizeMusicAssetId("../secrets"), null);
  assert.equal(sanitizeMusicAssetId("foo/bar"), null);
  assert.equal(sanitizeMusicAssetId("song.musicxml"), null);
  assert.equal(sanitizeMusicAssetId(""), null);
});

test("musicAttachment schema and BPM/transpose helpers behave within bounds", async () => {
  // Force template fallback to verify the committed template's sample musicAttachment
  const cb = await resolveScriptForProduction(
    { id: 99, title: "A Charlie Brown Christmas" },
    null,
    null,
    {
      readLocalFile: async (filePath) => {
        if (filePath.endsWith(".template.json")) {
          const { promises: fs } = await import("node:fs");
          return fs.readFile(filePath, "utf-8");
        }
        return null;
      },
      readSpacesFile: async () => null,
    }
  );
  const firstCue = cb.script?.scenes[0]?.elements[0];
  assert.equal(firstCue?.type, "musical_cue");
  assert.equal(firstCue?.musicAttachment?.assetId, "christmas-time-sample");
  assert.equal(firstCue?.musicAttachment?.defaultBpm, 120);
  assert.equal(firstCue?.musicAttachment?.originalKey, "C Major");

  assert.deepEqual(getBpmRange(120), { min: 60, max: 168, initial: 120 });
  assert.deepEqual(getBpmRange(50), { min: 40, max: 70, initial: 50 });
  assert.deepEqual(getBpmRange(200), { min: 100, max: 220, initial: 200 });

  assert.equal(formatTransposeSemitones(0), "0");
  assert.equal(formatTransposeSemitones(2), "+2");
  assert.equal(formatTransposeSemitones(-3), "-3");
});

test("resolveScriptForProduction follows strict fallback order: local -> Spaces -> template", async () => {
  const makeDoc = (title: string) =>
    JSON.stringify({
      schemaVersion: "1.0.0",
      productionId: "cb-2026",
      showTitle: title,
      licenseStatus: "licensed",
      characters: [{ id: "cb", scriptName: "CHARLIE BROWN", badgeColor: "#eab308" }],
      scenes: [{ id: "s1", act: 1, sceneNumber: 1, title: "Sc 1", elements: [] }],
    });

  // 1. Local disk wins over Spaces & template
  const calls1: string[] = [];
  const resLocal = await resolveScriptForProduction(
    { id: 1, title: "A Charlie Brown Christmas" },
    null,
    null,
    {
      readLocalFile: async (p) => {
        calls1.push(`local:${p.split("/").pop()}`);
        return p.endsWith("charlie-brown-christmas.json") ? makeDoc("Local Licensed") : makeDoc("Template");
      },
      readSpacesFile: async (k) => {
        calls1.push(`spaces:${k}`);
        return makeDoc("Spaces Licensed");
      },
    }
  );
  assert.equal(resLocal.source, "local");
  assert.equal(resLocal.isTemplate, false);
  assert.equal(resLocal.script?.showTitle, "Local Licensed");
  assert.deepEqual(calls1, ["local:charlie-brown-christmas.json"]);

  // 2. Private Spaces wins when local licensed file is absent (Vercel/prod)
  const calls2: string[] = [];
  const resSpaces = await resolveScriptForProduction(
    { id: 1, title: "A Charlie Brown Christmas" },
    null,
    null,
    {
      readLocalFile: async (p) => {
        calls2.push(`local:${p.split("/").pop()}`);
        return p.endsWith(".template.json") ? makeDoc("Template") : null;
      },
      readSpacesFile: async (k) => {
        calls2.push(`spaces:${k}`);
        return makeDoc("Spaces Licensed");
      },
    }
  );
  assert.equal(resSpaces.source, "spaces");
  assert.equal(resSpaces.isTemplate, false);
  assert.equal(resSpaces.script?.showTitle, "Spaces Licensed");
  assert.deepEqual(calls2, [
    "local:charlie-brown-christmas.json",
    "spaces:scripts/charlie-brown-christmas.json",
  ]);

  // 3. Template fallback when neither local nor Spaces has the licensed file
  const calls3: string[] = [];
  const resTemplate = await resolveScriptForProduction(
    { id: 1, title: "A Charlie Brown Christmas" },
    null,
    null,
    {
      readLocalFile: async (p) => {
        calls3.push(`local:${p.split("/").pop()}`);
        return p.endsWith(".template.json") ? makeDoc("Template") : null;
      },
      readSpacesFile: async (k) => {
        calls3.push(`spaces:${k}`);
        return null;
      },
    }
  );
  assert.equal(resTemplate.source, "template");
  assert.equal(resTemplate.isTemplate, true);
  assert.equal(resTemplate.script?.showTitle, "Template");
  assert.deepEqual(calls3, [
    "local:charlie-brown-christmas.json",
    "spaces:scripts/charlie-brown-christmas.json",
    "local:charlie-brown-christmas.template.json",
  ]);
});

test("resolveMusicXmlAsset follows strict fallback order: local -> Spaces -> template", async () => {
  // 1. Local disk wins
  const mLocal = await resolveMusicXmlAsset("christmas-time-sample", {
    readLocalFile: async (p) =>
      p.endsWith("christmas-time-sample.musicxml") ? "<score-partwise>LOCAL</score-partwise>" : null,
    readSpacesFile: async () => "<score-partwise>SPACES</score-partwise>",
  });
  assert.deepEqual(mLocal, { xml: "<score-partwise>LOCAL</score-partwise>", source: "local" });

  // 2. Private Spaces wins when local is absent
  const spacesKeys: string[] = [];
  const mSpaces = await resolveMusicXmlAsset("christmas-time-sample", {
    readLocalFile: async (p) =>
      p.endsWith(".template.musicxml") ? "<score-partwise>TEMPLATE</score-partwise>" : null,
    readSpacesFile: async (k) => {
      spacesKeys.push(k);
      return "<score-partwise>SPACES</score-partwise>";
    },
  });
  assert.deepEqual(mSpaces, { xml: "<score-partwise>SPACES</score-partwise>", source: "spaces" });
  assert.deepEqual(spacesKeys, ["scripts/music/christmas-time-sample.musicxml"]);

  // 3. Template fallback when both local & Spaces miss
  const mTemplate = await resolveMusicXmlAsset("christmas-time-sample", {
    readLocalFile: async (p) =>
      p.endsWith(".template.musicxml") ? "<score-partwise>TEMPLATE</score-partwise>" : null,
    readSpacesFile: async () => null,
  });
  assert.deepEqual(mTemplate, { xml: "<score-partwise>TEMPLATE</score-partwise>", source: "template" });

  // 4. Rejects path traversal
  const mInvalid = await resolveMusicXmlAsset("../evil");
  assert.equal(mInvalid, null);
});

test("parseMidiBase64 handles invalid/empty input safely and parses a minimal SMF note", () => {
  assert.deepEqual(parseMidiBase64(""), { notes: [], durationSec: 0, ticksPerBeat: 480 });

  // Minimal valid Format 0 MIDI with 1 quarter-note C4 (note 60) at 480 TPQ
  const smfBytes = Uint8Array.from([
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0x00, 0x00, 0x00, 0x0e,
    0x00, 0x90, 0x3c, 0x64, // delta 0, Note On C4 vel 100
    0x83, 0x60, 0x80, 0x3c, 0x00, // delta 480 (1 beat = 0.5s at 120 BPM), Note Off C4
    0x00, 0xff, 0x2f, 0x00, // End of track
  ]);
  const parsed = parseMidiBase64(Buffer.from(smfBytes).toString("base64"));
  assert.equal(parsed.notes.length, 1);
  assert.equal(parsed.notes[0].note, 60);
  assert.equal(parsed.notes[0].startSec, 0);
  assert.ok(Math.abs(parsed.notes[0].durationSec - 0.5) < 0.01);
});
