import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  STARTER_BIBLE_DATASET,
  lookupScriptureInDataset,
  paginateScriptureText,
  paginateScriptureVerses,
  parseScriptureReference,
  parseVideoPsalmBibleJson,
  resolveCanonicalBookName,
} from "../../app/lib/scripture-helpers.ts";
import {
  DEFAULT_PRESENTER_THEME,
  expandServicePlanToFrames,
  parseVideoPsalmSongbookJson,
  resolveEffectiveSlideStyle,
  sanitizeVideoPsalmJson,
  type ServicePlan,
} from "../../app/lib/worship-presenter-helpers.ts";
import {
  audioCueReducer,
  clampUnitVolume,
  createInitialAudioCueDeckState,
  PresentAudioCueEngine,
} from "../../app/lib/present-audio-engine.ts";

function readSource(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("Milestone H3 — Instant Bible Reference Parser & Auto-Pagination", () => {
  it("parses standard Bible references and edge-case book abbreviations", () => {
    const john = parseScriptureReference("John 3:16");
    assert.deepEqual(john, {
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
      normalizedRef: "John 3:16",
    });

    const rom = parseScriptureReference("Romans 8:28-30 (KJV)");
    assert.equal(rom?.book, "Romans");
    assert.equal(rom?.chapter, 8);
    assert.equal(rom?.startVerse, 28);
    assert.equal(rom?.endVerse, 30);
    assert.equal(rom?.translation, "KJV");

    const ps = parseScriptureReference("Ps 23:1-6");
    assert.equal(ps?.book, "Psalms");
    assert.equal(ps?.startVerse, 1);
    assert.equal(ps?.endVerse, 6);

    const cor = parseScriptureReference("1 Cor 13:4-7");
    assert.equal(cor?.book, "1 Corinthians");
    assert.equal(cor?.chapter, 13);
    assert.equal(cor?.startVerse, 4);
    assert.equal(cor?.endVerse, 7);

    // Whole chapter & alternate abbreviations
    const wholePs = parseScriptureReference("Psalm 23");
    assert.equal(wholePs?.book, "Psalms");
    assert.equal(wholePs?.endVerse, null);
    assert.equal(resolveCanonicalBookName("1st Cor."), "1 Corinthians");
    assert.equal(resolveCanonicalBookName("Phil."), "Philippians");
    assert.equal(parseScriptureReference("NotABook 1:1"), null);
  });

  it("looks up starter KJV passages offline and auto-paginates within char/line budgets", () => {
    const found = lookupScriptureInDataset("Ps 23:1-6", STARTER_BIBLE_DATASET);
    assert.ok(found);
    assert.equal(found.verses.length, 6);
    assert.equal(found.reference.normalizedRef, "Psalms 23:1-6 (KJV)");

    const slides = paginateScriptureVerses(found.reference.normalizedRef, found.verses, {
      maxCharsPerSlide: 160,
      maxLinesPerSlide: 4,
      charsPerLine: 50,
    });

    assert.ok(slides.length >= 3, "Psalm 23:1-6 should paginate into multiple readable slides");
    for (const slide of slides) {
      assert.equal(slide.kind, "scripture");
      assert.ok(slide.lines.length <= 4, `Expected <= 4 lines, got ${slide.lines.length}`);
      const joined = slide.lines.join(" ");
      assert.ok(joined.length <= 165, `Slide exceeded char budget: ${joined.length}`);
      assert.equal(slide.footer, "Psalms 23:1-6 (KJV)");
    }

    // Sentence boundary preference check
    const custom = paginateScriptureText(
      "Test 1:1",
      "First sentence ends cleanly here. Second sentence fits cleanly on slide two.",
      { maxCharsPerSlide: 55, maxLinesPerSlide: 3, charsPerLine: 55 }
    );
    assert.equal(custom.length, 2);
    assert.equal(custom[0].lines.join(" "), "First sentence ends cleanly here.");
    assert.equal(custom[1].lines.join(" "), "Second sentence fits cleanly on slide two.");
  });
});

describe("Milestone H3 — VideoPsalm Drop-In Parity (Songbook, Bible & Cascading Styles)", () => {
  it("sanitizes relaxed VideoPsalm JSON (unquoted keys, raw newlines, missing commas, trailing commas)", () => {
    const relaxed = `\uFEFF{
      Text: "Sunday Hymns"
      Songs: [
        {
          Text: "Amazing Grace",
          Author: "John Newton",
          CCLI: 22025
          Key: "G",
          Sequence: "V1 C1 V2 C1"
          Verses: [
            { Tag: 1, Text: "Amazing grace how sweet the sound
That saved a wretch like me" }
            { Tag: 2, Text: "My chains are gone
I've been set free" }
            { Tag: 1, Text: "'Twas grace that taught my heart to fear", }
          ],
        }
        {
          Text: "Doxology",
          Author: "Thomas Ken",
          Verses: [
            { Tag: "V1", Text: "Praise God from whom all blessings flow" }
          ]
        }
      ]
    }`;

    const sanitized = sanitizeVideoPsalmJson(relaxed);
    assert.doesNotThrow(() => JSON.parse(sanitized));

    const result = parseVideoPsalmSongbookJson(relaxed);
    assert.equal(result.songbookName, "Sunday Hymns");
    assert.equal(result.songs.length, 2);

    const grace = result.songs[0];
    assert.equal(grace.title, "Amazing Grace");
    assert.equal(grace.author, "John Newton");
    assert.equal(grace.ccliNumber, "22025");
    assert.equal(grace.blocks.length, 3);
    assert.deepEqual(grace.blocks[0].lines, [
      "Amazing grace how sweet the sound",
      "That saved a wretch like me",
    ]);
    assert.equal(grace.blocks[1].type, "Chorus");
    // Sequence "V1 C1 V2 C1" expands to 4 items
    assert.equal(grace.defaultArrangement.length, 4);
    assert.equal(grace.defaultArrangement[1], grace.blocks[1].id);
    assert.equal(grace.defaultArrangement[3], grace.blocks[1].id);
  });

  it("parses VideoPsalm relaxed JSON Bible files into BibleDataset for offline lookup", () => {
    const vpBible = `{
      Text: "World English Bible",
      Abbreviation: "WEB",
      Books: [
        {
          Text: "John",
          Chapters: [
            {
              ID: 3,
              Verses: [
                { ID: 16, Text: "For God so loved the world, that he gave his one and only Son." }
              ]
            }
          ]
        }
      ]
    }`;

    const dataset = parseVideoPsalmBibleJson(vpBible);
    assert.equal(dataset.translation, "WEB");
    assert.equal(dataset.name, "World English Bible");
    const found = lookupScriptureInDataset("Jn 3:16", dataset);
    assert.ok(found);
    assert.equal(found.verses[0].text, "For God so loved the world, that he gave his one and only Son.");
    assert.equal(found.reference.normalizedRef, "John 3:16 (WEB)");
  });

  it("resolves hierarchical theme & background overrides (defaultTheme -> service -> item -> slide) and preserves slide_deck image ordering", () => {
    const resolved = resolveEffectiveSlideStyle({
      defaultTheme: DEFAULT_PRESENTER_THEME,
      serviceTheme: { fontSizePx: 54, textColor: "#f8fafc" },
      itemTheme: { textColor: "#fef08a", accentColor: "#f59e0b" },
      slideTheme: { fontSizePx: 64 },
      defaultBackgroundId: "midnight-obsidian",
      serviceBackgroundId: "indigo-aurora",
      itemBackgroundId: "warm-sanctuary",
      slideBackgroundId: "pure-black",
    });

    assert.equal(resolved.theme.fontSizePx, 64); // slide wins
    assert.equal(resolved.theme.textColor, "#fef08a"); // item wins over service
    assert.equal(resolved.theme.accentColor, "#f59e0b"); // item wins over default
    assert.equal(resolved.backgroundId, "pure-black"); // slide wins

    const service: ServicePlan = {
      id: "svc_sermon",
      title: "Sunday Sermon",
      serviceDate: "2026-12-13",
      backgroundId: "indigo-aurora",
      themeOverride: { fontSizePx: 52 },
      items: [
        {
          id: "deck_1",
          kind: "slide_deck",
          title: "Sermon Slides",
          backgroundId: "warm-sanctuary",
          slides: [
            {
              id: "s1",
              title: "Title Slide",
              bodyLines: [],
              imageUrl: "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/s1.png",
            },
            {
              id: "s2",
              title: "Point 1",
              bodyLines: ["Walk by faith"],
              imageUrl: "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/s2.png",
              backgroundId: "pure-black",
              themeOverride: { textColor: "#38bdf8" },
            },
          ],
        },
      ],
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };

    const frames = expandServicePlanToFrames(service, {}, { defaultTheme: DEFAULT_PRESENTER_THEME });
    assert.equal(frames.length, 2);
    assert.equal(frames[0].imageUrl, "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/s1.png");
    assert.equal(frames[0].resolvedBackgroundId, "warm-sanctuary");
    assert.equal(frames[0].resolvedTheme?.fontSizePx, 52);
    assert.equal(frames[1].imageUrl, "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/s2.png");
    assert.equal(frames[1].resolvedBackgroundId, "pure-black");
    assert.equal(frames[1].resolvedTheme?.textColor, "#38bdf8");
  });
});

describe("Milestone H3 — Web Audio Cue State Machine & Upload Guard", () => {
  it("handles pre-decode, play, fade-out, master volume clamping, and stop-all transitions", () => {
    let deck = createInitialAudioCueDeckState();
    assert.equal(clampUnitVolume(1.5), 1);
    assert.equal(clampUnitVolume(-0.2), 0);

    deck = audioCueReducer(deck, {
      type: "ADD_CUE",
      cue: {
        id: "cue_pad",
        label: "Ambient Pad in G",
        url: "https://example.com/pad-g.mp3",
        loop: true,
        volume: 0.8,
        fadeInMs: 1000,
        fadeOutMs: 1200,
        status: "decoding",
      },
    });
    assert.equal(deck.cues.length, 1);
    assert.equal(deck.cues[0].status, "decoding");

    deck = audioCueReducer(deck, {
      type: "SET_STATUS",
      cueId: "cue_pad",
      status: "ready",
      durationSec: 184.5,
    });
    assert.equal(deck.cues[0].status, "ready");
    assert.equal(deck.cues[0].durationSec, 184.5);

    deck = audioCueReducer(deck, {
      type: "SET_STATUS",
      cueId: "cue_pad",
      status: "playing",
    });
    assert.equal(deck.cues[0].status, "playing");

    deck = audioCueReducer(deck, { type: "SET_MASTER_VOLUME", volume: 0.65 });
    assert.equal(deck.masterVolume, 0.65);

    deck = audioCueReducer(deck, { type: "STOP_ALL" });
    assert.equal(deck.cues[0].status, "ready");

    deck = audioCueReducer(deck, {
      type: "ADD_CUE",
      cue: {
        id: "cue_pad",
        label: "Ambient Pad in G",
        url: "https://example.com/pad-g.mp3",
        volume: Number.NaN,
        fadeInMs: -4,
        fadeOutMs: 10,
      },
    });
    assert.equal(deck.cues[0].status, "idle");
    deck = audioCueReducer(deck, { type: "SET_CUE_VOLUME", cueId: "cue_pad", volume: 2 });
    assert.equal(deck.cues[0].volume, 1);
    deck = audioCueReducer(deck, {
      type: "SET_STATUS",
      cueId: "cue_pad",
      status: "error",
      error: "decode failed",
    });
    assert.equal(deck.cues[0].error, "decode failed");
    deck = audioCueReducer(deck, { type: "REMOVE_CUE", cueId: "cue_pad" });
    assert.equal(deck.cues.length, 0);
    assert.equal(clampUnitVolume(Number.NaN), 1);
  });

  it("preloads, plays, fades, and disposes cues through a fake AudioContext", async () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    const originalFetch = globalThis.fetch;

    class FakeParam {
      value = 1;
      setValueAtTime(value: number) {
        this.value = value;
      }
      linearRampToValueAtTime(value: number) {
        this.value = value;
      }
      cancelScheduledValues() {}
      setTargetAtTime(value: number) {
        this.value = value;
      }
    }
    class FakeNode {
      connect() {
        return this;
      }
    }
    class FakeContext {
      currentTime = 0;
      state = "suspended";
      destination = new FakeNode();
      createGain() {
        return Object.assign(new FakeNode(), { gain: new FakeParam() });
      }
      createBufferSource() {
        return Object.assign(new FakeNode(), {
          buffer: null,
          loop: false,
          onended: null as null | (() => void),
          start() {},
          stop() {},
        });
      }
      decodeAudioData() {
        return Promise.resolve({ duration: 1.25 });
      }
      resume() {
        this.state = "running";
        return Promise.resolve();
      }
      close() {
        this.state = "closed";
        return Promise.resolve();
      }
    }

    (globalThis as { window?: unknown }).window = {
      AudioContext: FakeContext,
      setTimeout,
      clearTimeout,
    };
    globalThis.fetch = (async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })) as typeof fetch;

    try {
      const engine = new PresentAudioCueEngine();
      assert.equal(engine.isDecoded("cue"), false);
      const loaded = await engine.preloadCue("cue", "https://example.test/cue.mp3");
      assert.equal(loaded.ok, true);
      assert.equal(engine.isDecoded("cue"), true);
      assert.equal(engine.playCue("cue", { volume: 0.5, fadeInMs: 20, loop: true }), true);
      engine.setMasterVolume(0.4);
      engine.stopCue("cue", 15);
      await new Promise((resolve) => setTimeout(resolve, 50));
      engine.playCue("cue", { volume: 0.5 });
      engine.stopAll(0);
      engine.dispose();

      (globalThis as { window?: unknown }).window = {
        AudioContext: FakeContext,
        setTimeout,
        clearTimeout,
      };
      const failing = new PresentAudioCueEngine();
      globalThis.fetch = (async () => new Response("nope", { status: 404 })) as typeof fetch;
      const fetchFail = await failing.preloadCue("missing", "https://example.test/missing.mp3");
      assert.equal(fetchFail.ok, false);

      const unavailable = new PresentAudioCueEngine();
      delete (globalThis as { window?: unknown }).window;
      const missing = await unavailable.preloadCue("cue", "https://example.test/cue.mp3");
      assert.equal(missing.ok, false);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it("guards the Sermon Slide Deck DO Spaces upload route with requirePermission and private ACL", () => {
    const src = readSource("../../app/api/worship-presenter/slides/upload/route.ts");
    const clientSrc = readSource(
      "../../app/[tenant]/(main)/(staff)/present/plan/WorshipPresenterClient.tsx"
    );
    const actionsSrc = readSource("../../app/actions/worship-presenter.ts");
    assert.ok(src.includes('requirePermission(tenant, "manage_casting")'));
    assert.ok(src.includes("DO_SPACES_BUCKET"));
    assert.ok(src.includes("PutObjectCommand"));
    assert.ok(src.includes('ACL: "private"'));
    assert.ok(!src.includes("public-read"));
    assert.ok(src.includes("encodeMediaKeyToUrl"));
    assert.ok(clientSrc.includes("presignData.uploadUrl"));
    assert.ok(actionsSrc.includes("isSafeMediaOrHttpsUrl"));
  });
});
