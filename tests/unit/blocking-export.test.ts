import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildAiBlockingPrompt,
  buildQLabAppleScript,
  buildTechCueSheetCsv,
  extractAudioFilename,
  formatLitZonesSummary,
  getActiveMicsForBeat,
  getActiveMicsForPositions,
  parseAndValidateBlockingJson,
  serializeSceneBlockingJson,
  stripJsonCodeFences,
} from "../../app/lib/blocking-export.ts";

describe("blocking-export helpers", () => {
  const castById = new Map([
    ["101", { name: "Charlie Brown", roleName: "Charlie Brown" }],
    ["102", { name: "Lucy Van Pelt", roleName: "Lucy" }],
    ["103", { name: "Linus Van Pelt", roleName: "Linus" }],
  ]);

  const sampleScenes = [
    {
      id: 1,
      name: "Skating Pond",
      act: "Act 1",
      blockingData: {
        shareWithCast: true,
        setPieces: [],
        micAssignments: { "101": 1, "102": 3, "103": 4 },
        beats: [
          {
            id: "beat-1",
            order: 1,
            label: "Opening Skate",
            pageRef: "3",
            cueLine: "I think there must be something wrong with me, Linus.",
            lightingCue: "LQ 1",
            soundCueNumber: "SQ-1",
            soundCueTitle: "Christmas Time Is Here",
            audioUrl: "https://cdn.example.com/cytfred/blocking-audio/1700-christmas-time.mp3?v=1",
            lightingZones: { USC: "#38bdf8", CS: "#fbbf24", DSC: "off" },
            positions: {
              "101": { x: 40, y: 50 },
              "103": { x: 60, y: 50 },
            },
          },
        ],
      },
    },
  ];

  it("extracts clean filenames from cloud audio URLs", () => {
    assert.equal(
      extractAudioFilename("https://bucket.nyc3.digitaloceanspaces.com/cytfred/blocking-audio/123-intro%20track.mp3?sig=abc"),
      "123-intro track.mp3"
    );
    assert.equal(extractAudioFilename(""), "");
  });

  it("computes sorted active mics for actors placed on stage", () => {
    const active = getActiveMicsForBeat(
      sampleScenes[0].blockingData.beats[0],
      sampleScenes[0].blockingData.micAssignments,
      castById
    );
    assert.equal(active.length, 2);
    assert.equal(active[0].channel, 1);
    assert.equal(active[0].shortLabel, "Charlie Brown");
    assert.equal(active[1].channel, 4);
    assert.equal(active[1].shortLabel, "Linus");
  });

  it("formats lit zones summary cleanly", () => {
    const summary = formatLitZonesSummary(sampleScenes[0].blockingData.beats[0].lightingZones);
    assert.equal(summary, "USC (Cool), CS (Warm)");
  });

  it("computes active mics from resolved script-line positions", () => {
    const active =
      getActiveMicsForPositions(
        {
          "102": {
            x: 48,
            y: 84,
          },
        },
        {
          "101": 1,
          "102": 4,
        },
        castById
      );

    assert.equal(active.length, 1);
    assert.equal(active[0].channel, 4);
    assert.equal(active[0].personId, "102");
    assert.equal(active[0].shortLabel, "Lucy");
  });

  it("builds RFC-4180 Tech Cue Sheet CSV with all required columns", () => {
    const csv = buildTechCueSheetCsv(sampleScenes, castById);
    const lines = csv.split("\r\n");
    assert.equal(lines.length, 2);
    assert.equal(
      lines[0],
      "Scene,Beat #,Beat Label,Page,Cue Line,Sound Cue #,Audio File,Lighting Cue,Lit Zones,Active Mics"
    );
    assert.ok(lines[1].includes("Act 1 - Skating Pond"));
    assert.ok(lines[1].includes("SQ-1"));
    assert.ok(lines[1].includes("1700-christmas-time.mp3"));
    assert.ok(lines[1].includes("USC (Cool), CS (Warm)"));
    assert.ok(lines[1].includes("Ch 1 Charlie Brown • Ch 4 Linus"));
  });

  it("builds offline QLab AppleScript targeting ~/Desktop/ShowAudio/", () => {
    const script = buildQLabAppleScript("A Charlie Brown Christmas", sampleScenes);
    assert.ok(script.includes('set audioFolder to (POSIX path of (path to desktop)) & "ShowAudio/"'));
    assert.ok(script.includes('set q number of newCue to "SQ-1"'));
    assert.ok(script.includes('set q name of newCue to "[SQ-1] Opening Skate"'));
    assert.ok(script.includes('set file target of newCue to (audioFolder & "1700-christmas-time.mp3")'));
  });

  it("builds a complete AI blocking prompt with stage rules, cast IDs, and set pieces", () => {
    const prompt = buildAiBlockingPrompt({
      productionTitle: "A Charlie Brown Christmas",
      sceneName: "Skating Pond",
      act: "Act 1",
      cast: [
        { personId: 101, name: "Charlie Brown", roleName: "Charlie Brown" },
        { personId: 102, name: "Lucy Van Pelt", roleName: "Lucy" },
      ],
      existingSetPieces: [
        {
          id: "piece-1",
          label: "Snow Wall",
          shape: "rect",
          x: 50,
          y: 12,
          w: 30,
          h: 4,
        },
      ],
    });

    assert.ok(prompt.includes("Act 1 — Skating Pond"));
    assert.ok(prompt.includes("x: 0..100"));
    assert.ok(prompt.includes("y: 0..100"));
    assert.ok(prompt.includes("y around 18"));
    assert.ok(prompt.includes("y around 50"));
    assert.ok(prompt.includes("y around 82"));
    assert.ok(prompt.includes("- 101: Charlie Brown (Charlie Brown)"));
    assert.ok(prompt.includes("- 102: Lucy Van Pelt (Lucy)"));
    assert.ok(prompt.includes("Snow Wall"));
    assert.ok(prompt.includes("Output ONLY raw valid JSON matching SceneBlockingData"));
  });

  it("strips markdown json code fences and clamps coordinates on import", () => {
    const fenced = [
      "```json",
      JSON.stringify({
        setPieces: [
          { id: "p1", label: "Bench", shape: "rect", x: 120, y: 80, w: 12, h: 5 },
        ],
        beats: [
          {
            id: "b1",
            order: 1,
            label: "Entrance",
            positions: {
              "101": { x: -10, y: 75 },
              "102": { x: 50, y: 32 },
            },
          },
          {
            id: "b2",
            order: 2,
            label: "Cross DSC",
            positions: {
              "101": { x: 50, y: 52 },
            },
          },
        ],
      }),
      "```",
    ].join("\n");

    assert.ok(stripJsonCodeFences(fenced).startsWith("{"));

    const result = parseAndValidateBlockingJson(fenced, sampleScenes[0].blockingData);
    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.summary.beatCount, 2);
    assert.equal(result.summary.setPieceCount, 1);
    assert.equal(result.summary.uniqueActorsPlaced, 2);
    assert.equal(result.data.setPieces[0].x, 100);
    assert.equal(result.data.setPieces[0].y, 80);
    assert.equal(result.data.beats[0].positions["101"].x, 0);
    assert.equal(result.data.beats[0].positions["101"].y, 75);
    // Preserves existing micAssignments from baseData
    assert.equal(result.data.micAssignments?.["101"], 1);
  });

  it("rejects malformed JSON, empty beats, or missing setPieces", () => {
    const badSyntax = parseAndValidateBlockingJson("{not valid json");
    assert.equal(badSyntax.ok, false);

    const emptyBeats = parseAndValidateBlockingJson(
      JSON.stringify({ setPieces: [], beats: [] })
    );
    assert.equal(emptyBeats.ok, false);

    const missingSetPieces = parseAndValidateBlockingJson(
      JSON.stringify({
        beats: [{ id: "b1", order: 1, label: "One", positions: {} }],
      })
    );
    assert.equal(missingSetPieces.ok, false);

    const badPosition = parseAndValidateBlockingJson(
      JSON.stringify({
        setPieces: [],
        beats: [
          {
            id: "b1",
            order: 1,
            label: "One",
            positions: { "101": { x: "fifty", y: 20 } },
          },
        ],
      })
    );
    assert.equal(badPosition.ok, false);
  });

  it("serializes scene blocking data to formatted JSON", () => {
    const serialized = serializeSceneBlockingJson(sampleScenes[0].blockingData);
    const reparsed = parseAndValidateBlockingJson(serialized);
    assert.equal(reparsed.ok, true);
  });
});
