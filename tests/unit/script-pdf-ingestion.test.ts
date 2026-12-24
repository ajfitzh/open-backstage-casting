import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import {
  assembleShowScriptDocument,
  buildBlockingSyncPlanFromScript,
  buildGeminiBatchPrompt,
  buildSlidingPageBatches,
  createGeminiScriptBatchParser,
  extractPdfPagesForIngestion,
  formatRomanNumeral,
  ingestScriptPdf,
  isLikelyFrontMatterPage,
  normalizeSpeakerNames,
  reconstructPageTextFromItems,
  slugifyCharacterId,
  type ExtractedScriptPdfPage,
  type IngestedBatchResponse,
} from "../../app/lib/script-pdf-ingestion.ts";

function page(
  overrides: Partial<ExtractedScriptPdfPage> & Pick<ExtractedScriptPdfPage, "pageNumber">
): ExtractedScriptPdfPage {
  return {
    text: "ACT ONE\nSCENE 1\nJACK\nHello.",
    nonWhitespaceCharCount: 24,
    extractionMode: "text",
    isFrontMatterCandidate: false,
    ...overrides,
  };
}

describe("script PDF ingestion helpers", () => {
  it("reconstructs left-to-right lines from pdf.js text items", () => {
    assert.equal(reconstructPageTextFromItems([]), "");
    assert.equal(
      reconstructPageTextFromItems([
        { str: "WORLD", transform: [1, 0, 0, 1, 80, 700] },
        { str: "HELLO", transform: [1, 0, 0, 1, 10, 701] },
        { str: "NEXT", transform: [1, 0, 0, 1, 12, 680] },
        { str: "   ", hasEOL: false },
        { notText: true } as { str?: string },
      ]),
      "HELLO WORLD\nNEXT"
    );
  });

  it("flags early copyright and title pages as front matter", () => {
    assert.equal(isLikelyFrontMatterPage("", 1, 40), false);
    assert.equal(
      isLikelyFrontMatterPage("Copyright 2024 Music Theatre International. All rights reserved.", 1, 40),
      true
    );
    assert.equal(isLikelyFrontMatterPage("Newsies", 1, 40), true);
    assert.equal(
      isLikelyFrontMatterPage(
        "ACT ONE\nSCENE 1\nAT RISE: lights up.\nJACK\nHello.\nMore.\nMore.\nMore.\nMore.\nMore.\nMore.",
        2,
        40
      ),
      false
    );
    assert.equal(isLikelyFrontMatterPage("Cast of Characters", 12, 40), false);
  });

  it("builds sliding batches and keeps scanned pages in smaller groups", () => {
    const pages = [
      page({ pageNumber: 1, isFrontMatterCandidate: true }),
      page({ pageNumber: 2 }),
      page({ pageNumber: 3 }),
      page({ pageNumber: 4, extractionMode: "pdf_inline" }),
      page({ pageNumber: 5 }),
    ];
    const batches = buildSlidingPageBatches(pages, { textBatchSize: 2, scannedBatchSize: 2 });
    assert.equal(batches[0]?.map((p) => p.pageNumber).join(","), "2,3");
    assert.ok(batches.some((batch) => batch.some((p) => p.extractionMode === "pdf_inline")));
    assert.equal(reconstructPageTextFromItems([{ str: "   ", hasEOL: true }]), "");
    assert.equal(
      reconstructPageTextFromItems([{ str: "SOLO", transform: [1, 0, 0, 1, Number.NaN, Number.NaN] }]),
      "SOLO"
    );

    const onlyFrontMatter = buildSlidingPageBatches(
      [page({ pageNumber: 1, isFrontMatterCandidate: true })],
      { skipFrontMatterPages: true }
    );
    assert.equal(onlyFrontMatter[0]?.[0]?.pageNumber, 1);
  });

  it("normalizes speaker names, slugs, and roman numerals", () => {
    assert.equal(slugifyCharacterId("Jack & Crutchie"), "jack-and-crutchie");
    assert.equal(slugifyCharacterId("???"), "character");
    assert.deepEqual(normalizeSpeakerNames(null), []);
    assert.deepEqual(normalizeSpeakerNames("  "), []);
    assert.deepEqual(normalizeSpeakerNames("NEWSIES"), ["NEWSIES"]);
    assert.deepEqual(normalizeSpeakerNames("JACK & DAVEY (CONT'D)"), ["JACK", "DAVEY"]);
    assert.deepEqual(normalizeSpeakerNames("JACK / CRUTCHIE"), ["JACK", "CRUTCHIE"]);
    assert.equal(formatRomanNumeral(1), "I");
    assert.equal(formatRomanNumeral(4), "IV");
    assert.equal(formatRomanNumeral(9), "IX");
    assert.equal(formatRomanNumeral(14), "XIV");
    assert.equal(formatRomanNumeral(0), "0");
    assert.equal(formatRomanNumeral(21), "21");
  });

  it("includes continuity context in the Gemini batch prompt", () => {
    const prompt = buildGeminiBatchPrompt({
      pages: [page({ pageNumber: 3 })],
      batchIndex: 1,
      totalBatches: 4,
      totalPages: 12,
      showTitleHint: "Newsies",
      context: {
        activeAct: 1,
        activeSceneNumber: 2,
        activeSceneTitle: "The Square",
        activeSceneSetting: "Newsboys lodging",
        knownCharacters: ["JACK", "DAVEY"],
        tailElements: [{ type: "dialogue", character: "JACK", text: "Hold the line", pageNumber: 2 }],
      },
    });
    assert.match(prompt, /Production title hint: "Newsies"/);
    assert.match(prompt, /Batch 2 of 4/);
    assert.match(prompt, /Known Characters So Far: JACK, DAVEY/);
    assert.match(prompt, /Hold the line/);
  });
});

describe("assembleShowScriptDocument and blocking sync plan", () => {
  const batches: IngestedBatchResponse[] = [
    {
      detectedShowTitle: "Detected Newsies",
      elements: [
        {
          pageNumber: 1,
          isFrontMatter: true,
          act: 1,
          sceneNumber: 1,
          type: "stage_direction",
          text: "Copyright notice",
        },
        {
          pageNumber: 2,
          act: 1,
          sceneNumber: 1,
          sceneTitle: "The Square",
          sceneSetting: "Newsboys lodging house",
          type: "scene_heading",
          text: "SCENE 1",
        },
        {
          pageNumber: 2,
          act: 1,
          sceneNumber: 1,
          type: "musical_cue",
          songTitle: "Carrying the Banner",
          text: "",
        },
        {
          pageNumber: 2,
          act: 1,
          sceneNumber: 1,
          type: "musical_cue",
          songTitle: "Carrying the Banner",
          text: "[SONG: Carrying the Banner]",
        },
        {
          pageNumber: 2,
          act: 1,
          sceneNumber: 1,
          type: "musical_cue",
          songTitle: "Santa Fe",
          text: "Underscore sneaks in",
        },
        {
          pageNumber: 2,
          act: 1,
          sceneNumber: 1,
          type: "stage_direction",
          text: "Lights up on the square.",
        },
        {
          pageNumber: 2,
          act: 1,
          sceneNumber: 1,
          type: "dialogue",
          character: "JACK",
          parenthetical: "(grinning)",
          text: "We just gotta wait",
        },
        {
          pageNumber: 3,
          act: 1,
          sceneNumber: 1,
          type: "dialogue",
          character: "JACK",
          text: "for the right headline.",
        },
        {
          pageNumber: 3,
          act: 1,
          sceneNumber: 1,
          type: "lyric",
          character: "NEWSIES",
          text: "CARRYING THE BANNER",
        },
        {
          pageNumber: 4,
          act: 1,
          sceneNumber: 2,
          sceneTitle: "Jacobi's Deli",
          type: "dialogue",
          character: "DAVEY & LES",
          text: "Two papers, please.",
        },
        {
          pageNumber: 4,
          act: 1,
          sceneNumber: 2,
          type: "dialogue",
          character: "",
          text: "   ",
        },
      ],
    },
  ];

  it("assembles a validated script document from Gemini batches", () => {
    const { document, summary } = assembleShowScriptDocument({
      productionId: 151,
      showTitle: "",
      fallbackDriveUrl: "https://example.test/script",
      batches,
      totalPages: 4,
      scannedPagesCount: 0,
      frontMatterPagesSkipped: 1,
    });

    assert.equal(document.showTitle, "Detected Newsies");
    assert.equal(document.productionId, "151");
    assert.equal(document.fallbackDriveUrl, "https://example.test/script");
    assert.equal(summary.frontMatterPagesSkipped, 1);
    assert.ok(summary.dialogueCount >= 2);
    assert.ok(summary.lyricsCount >= 1);
    assert.ok(summary.musicalCuesCount >= 3);
    assert.ok(document.characters.some((ch) => ch.scriptName === "JACK"));
    assert.ok(document.characters.some((ch) => ch.scriptName === "DAVEY"));
    const firstScene = document.scenes[0];
    assert.equal(firstScene?.title, "The Square");
    const merged = firstScene?.elements.find((el) => el.text.includes("right headline"));
    assert.ok(merged);
    assert.match(merged?.text ?? "", /We just gotta wait for the right headline/);
  });

  it("throws when batches contain no playable script elements", () => {
    assert.throws(
      () =>
        assembleShowScriptDocument({
          productionId: "empty",
          showTitle: "Empty",
          batches: [
            {
              elements: [
                {
                  pageNumber: 1,
                  isFrontMatter: true,
                  act: 1,
                  sceneNumber: 1,
                  type: "dialogue",
                  character: "JACK",
                  text: "Nope",
                },
              ],
            },
          ],
          totalPages: 1,
        }),
      /No playable dialogue/
    );
  });

  it("plans blocking scenes, lyric roles, and ensemble roles from a script document", () => {
    const { document } = assembleShowScriptDocument({
      productionId: "plan-1",
      showTitle: "Newsies",
      batches,
      totalPages: 4,
    });
    const jack = document.characters.find((ch) => ch.scriptName === "JACK");
    assert.ok(jack);
    for (let i = 0; i < 15; i += 1) {
      document.scenes[0]?.elements.push({
        id: `extra-${i}`,
        type: "dialogue",
        text: `Lead line ${i}.`,
        characterIds: [jack.id],
        pageNumber: 5,
      });
    }
    document.scenes[0]?.elements.push({
      id: "front-matter-el",
      type: "stage_direction",
      text: "Ignore me",
      presentation: { frontMatter: true },
    });
    document.scenes[0]?.elements.push({
      id: "transition-el",
      type: "transition",
      text: "Blackout.",
      pageNumber: 6,
    });

    const plan = buildBlockingSyncPlanFromScript(document);
    assert.ok(plan.scenes.length >= 2);
    assert.equal(plan.scenes[0]?.sceneType, "Musical Number");
    assert.ok(plan.scenes[0]?.defaultBlockingData.beats.length >= 2);
    assert.equal(plan.roles.find((role) => role.roleName === "NEWSIES")?.roleType, "Ensemble");
    assert.equal(plan.roles.find((role) => role.roleName === "JACK")?.roleType, "Lead");
    assert.ok(plan.scenes[0]?.lines.some((line) => line.lineType === "lyric"));
    assert.ok(plan.scenes[0]?.pages);
  });
});

describe("script PDF ingestion remainder", () => {
  it("covers remaining front-matter, speaker, and roman-numeral branches", () => {
    assert.equal(isLikelyFrontMatterPage("A quiet title page", 2, 40), true);
    assert.equal(
      isLikelyFrontMatterPage("ACT ONE\nSCENE 1\nJACK\nHello there friends.", 1, 40),
      false
    );
    assert.deepEqual(normalizeSpeakerNames("(whispering)"), []);
    assert.deepEqual(normalizeSpeakerNames("JACK, DAVEY AND LES"), ["JACK", "DAVEY", "LES"]);
    assert.equal(formatRomanNumeral(10), "X");
    assert.equal(formatRomanNumeral(5), "V");
  });

  it("extracts text and scanned fallback pages from a real PDF", async () => {
    const doc = await PDFDocument.create();
    const textPage = doc.addPage([400, 400]);
    textPage.drawText("ACT ONE SCENE 1 JACK Hello from the page with enough letters.", {
      x: 24,
      y: 360,
      size: 12,
    });
    doc.addPage([400, 400]);
    const bytes = await doc.save();

    const extracted = await extractPdfPagesForIngestion(bytes, { scannedCharThreshold: 50 });
    assert.equal(extracted.totalPages, 2);
    assert.equal(extracted.pages.length, 2);
    assert.ok(extracted.scannedPageNumbers.includes(2));
    assert.equal(extracted.pages[1]?.extractionMode, "pdf_inline");
    assert.ok(extracted.pages[1]?.scannedPdfBase64);
  });

  it("rejects a Gemini parser with no API key and parses a mocked JSON batch", async () => {
    const originalKey = process.env.GEMINI_API_KEY;
    const originalFetch = globalThis.fetch;
    delete process.env.GEMINI_API_KEY;
    try {
      assert.throws(() => createGeminiScriptBatchParser(), /GEMINI_API_KEY is not configured/);
    } finally {
      if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = originalKey;
    }

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  {
                    text: JSON.stringify({
                      detectedShowTitle: "Newsies",
                      elements: [
                        {
                          pageNumber: 1,
                          act: 1,
                          sceneNumber: 1,
                          type: "dialogue",
                          character: "JACK",
                          text: "Hello.",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )) as typeof fetch;

    try {
      const parser = createGeminiScriptBatchParser({ apiKey: "test-gemini-key", model: "gemini-2.5-flash" });
      const parsed = await parser({
        pages: [
          {
            pageNumber: 1,
            text: "JACK\nHello.",
            nonWhitespaceCharCount: 12,
            extractionMode: "text",
            isFrontMatterCandidate: false,
          },
          {
            pageNumber: 2,
            text: "",
            nonWhitespaceCharCount: 0,
            extractionMode: "pdf_inline",
            isFrontMatterCandidate: false,
            scannedPdfBase64: "c2Nhbm5lZA==",
          },
        ],
        batchIndex: 0,
        totalBatches: 1,
        totalPages: 2,
        showTitleHint: "Newsies",
        context: {
          activeAct: 1,
          activeSceneNumber: 1,
          activeSceneTitle: "Scene 1",
          activeSceneSetting: "",
          knownCharacters: [],
          tailElements: [],
        },
      });
      assert.equal(parsed.detectedShowTitle, "Newsies");
      assert.equal(parsed.elements[0]?.character, "JACK");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("assembles musical-cue variants and page-boundary speech continuations", () => {
    const { document } = assembleShowScriptDocument({
      productionId: 9,
      showTitle: "Cue Show",
      batches: [
        {
          elements: [
            {
              pageNumber: 1,
              act: 1,
              sceneNumber: 1,
              type: "scene_heading",
              text: "SCENE 1",
            },
            {
              pageNumber: 1,
              act: 1,
              sceneNumber: 1,
              type: "musical_cue",
              songTitle: "Santa Fe",
              text: "",
            },
            {
              pageNumber: 1,
              act: 1,
              sceneNumber: 1,
              type: "musical_cue",
              songTitle: "Santa Fe",
              text: "Santa Fe",
            },
            {
              pageNumber: 1,
              act: 1,
              sceneNumber: 1,
              type: "musical_cue",
              songTitle: "Santa Fe",
              text: "Underscore sneaks in",
            },
            {
              pageNumber: 1,
              act: 1,
              sceneNumber: 1,
              type: "musical_cue",
              songTitle: "Santa Fe",
              text: "[CUE: Santa Fe vamp]",
            },
            {
              pageNumber: 1,
              act: 1,
              sceneNumber: 1,
              type: "musical_cue",
              text: "",
            },
            {
              pageNumber: 2,
              act: 1,
              sceneNumber: 1,
              type: "dialogue",
              character: "JACK",
              text: "We just gotta wait",
            },
            {
              pageNumber: 3,
              act: 1,
              sceneNumber: 1,
              type: "dialogue",
              character: "JACK",
              text: "for the right headline.",
            },
            {
              pageNumber: 4,
              act: 1,
              sceneNumber: 1,
              type: "dialogue",
              character: "JACK",
              parenthetical: "(grinning)",
              text: "A new beat.",
            },
          ],
        },
      ],
      totalPages: 4,
    });

    const texts = document.scenes[0]?.elements.map((el) => el.text) ?? [];
    assert.ok(texts.some((text) => text.includes("[SONG: Santa Fe]")));
    assert.ok(texts.some((text) => text.includes("Underscore sneaks in")));
    assert.ok(texts.some((text) => text.includes("[CUE: Santa Fe vamp]")));
    assert.ok(texts.some((text) => text.includes("[MUSICAL CUE]")));
    assert.ok(texts.some((text) => text.includes("We just gotta wait for the right headline.")));
  });

  it("runs ingestScriptPdf with stubbed extraction and parser callbacks", async () => {
    const progress: string[] = [];
    const result = await ingestScriptPdf(new Uint8Array([1, 2, 3]), {
      productionId: 12,
      showTitleHint: "Stub Show",
      extractPages: async () => ({
        totalPages: 2,
        scannedPageNumbers: [],
        frontMatterPageNumbers: [],
        pages: [
          {
            pageNumber: 1,
            text: "ACT ONE\nJACK\nHello.",
            nonWhitespaceCharCount: 20,
            extractionMode: "text",
            isFrontMatterCandidate: false,
          },
          {
            pageNumber: 2,
            text: "",
            nonWhitespaceCharCount: 0,
            extractionMode: "pdf_inline",
            isFrontMatterCandidate: false,
            scannedPdfBase64: "c2Nhbg==",
          },
        ],
      }),
      batchParser: async (input) => ({
        detectedShowTitle: "Stub Show",
        elements: input.pages.map((page) => ({
          pageNumber: page.pageNumber,
          act: 1,
          sceneNumber: 1,
          type: "dialogue" as const,
          character: "JACK",
          text: page.pageNumber === 1 ? "Hello." : "Scanned line.",
        })),
      }),
      onProgress: async (event) => {
        progress.push(event.stage);
      },
    });

    assert.equal(result.document.showTitle, "Stub Show");
    assert.ok(result.summary.dialogueCount >= 1);
    assert.ok(progress.includes("extracting"));
    assert.ok(progress.includes("assembling"));

    await assert.rejects(
      () =>
        ingestScriptPdf(new Uint8Array(), {
          productionId: 12,
          extractPages: async () => ({
            totalPages: 0,
            pages: [],
            scannedPageNumbers: [],
            frontMatterPageNumbers: [],
          }),
        }),
      /0 pages/
    );
  });
});
