import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import {
  assembleDigitalPlaybill,
  type DigitalPlaybillInput,
} from "../../app/lib/digital-playbill-helpers.ts";
import {
  buildPrintPlaybillExportUrl,
  buildPrintPlaybillLayout,
  computeSaddleStitchImposition,
  normalizePrintPlaybillOptions,
  padPageCountToMultipleOf4,
  parsePrintPlaybillOptionsFromSearchParams,
  PRINT_PAGE_DIMENSIONS,
  type BioCardBlock,
} from "../../app/lib/print-playbill-helpers.ts";
import {
  fetchRemotePlaybillImage,
  generatePrintPlaybillPdf,
  isAllowedUrlStructure,
  isDisallowedIp,
  matchesImageMagicBytes,
  sanitizePrintPdfText,
} from "../../app/lib/print-playbill-pdf.ts";

function createFullSampleInput(castCount = 6): DigitalPlaybillInput {
  const castAssignments = Array.from({ length: castCount }, (_, idx) => {
    const num = idx + 1;
    const isDoubleCastLead = num <= 2;
    return {
      assignmentId: 100 + num,
      personId: num,
      actorName: `Performer ${String(num).padStart(2, "0")} Example`,
      roleName: isDoubleCastLead
        ? "Harold Hill"
        : num <= 4
          ? `Featured Role ${num}`
          : `Ensemble Member ${num}`,
      roleType: isDoubleCastLead ? "Lead" : num <= 4 ? "Supporting" : "Ensemble",
      castTrack: isDoubleCastLead ? (num === 1 ? "Cast A" : "Cast B") : "All",
      billingOrder: isDoubleCastLead ? 1 : num,
      headshotUrl: num % 2 === 1 ? `https://cdn.example.org/p${num}.jpg` : null,
      programBio:
        num % 3 === 0
          ? null
          : `Performer ${num} is thrilled to join the cast! They have appeared in multiple regional productions and love singing, dancing, and collaborating with friends backstage.`,
      congratsAd:
        num === 1 ? "Break a leg on opening night! Love, Your Family" : null,
    };
  });

  return {
    productionId: 77,
    tenantSlug: "cytfred",
    organizationName: "CYT Fredericksburg",
    organizationLogoUrl: "https://cdn.example.org/logo.png",
    accentColor: "#f59e0b",
    title: "The Music Man Jr.",
    seasonName: "2026-2027 Season",
    sessionLabel: "Fall 2026",
    productionType: "Main Stage",
    venueName: "Riverside Center",
    venueAddress: "95 Riverside Pkwy, Fredericksburg, VA",
    openingNight: "Nov 12, 2026",
    closingNight: "Nov 15, 2026",
    showImageUrl: "https://cdn.example.org/music-man.jpg",
    performances: [
      {
        id: 1,
        label: "Opening Night",
        performanceDate: "2026-11-12 19:00",
        doorsOpenAt: "18:30",
      },
    ],
    castAssignments,
    crewMembers: [
      {
        id: 201,
        personId: 500,
        name: "Sarah Jenkins",
        roleName: "Director",
        department: "Direction",
      },
      {
        id: 202,
        personId: 501,
        name: "Elena Vance",
        roleName: "Music Director",
        department: "Music Direction",
      },
      {
        id: 203,
        personId: 502,
        name: "Marcus Reed",
        roleName: "Lighting Designer",
        department: "Design & Technical",
      },
    ],
    scenes: [
      {
        id: 301,
        sceneName: "Rock Island",
        act: "1",
        sceneType: "Song",
        location: "Train Car",
        sortOrder: 1,
      },
      {
        id: 302,
        sceneName: "Ya Got Trouble",
        act: "1",
        sceneType: "Musical Number",
        location: "Main Street",
        sortOrder: 2,
      },
      {
        id: 303,
        sceneName: "The Footbridge",
        act: "2",
        sceneType: "Scene",
        location: "Footbridge",
        sortOrder: 1,
      },
      {
        id: 304,
        sceneName: "Seventy-Six Trombones (Finale)",
        act: "2",
        sceneType: "Musical Number",
        location: "Town Square",
        sortOrder: 2,
      },
    ],
  };
}

describe("Print-Ready PDF Playbill Export (Milestone F2)", () => {
  it("pads page counts cleanly to multiples of 4", () => {
    assert.equal(padPageCountToMultipleOf4(0), 4);
    assert.equal(padPageCountToMultipleOf4(-3), 4);
    assert.equal(padPageCountToMultipleOf4(1), 4);
    assert.equal(padPageCountToMultipleOf4(2), 4);
    assert.equal(padPageCountToMultipleOf4(3), 4);
    assert.equal(padPageCountToMultipleOf4(4), 4);
    assert.equal(padPageCountToMultipleOf4(5), 8);
    assert.equal(padPageCountToMultipleOf4(6), 8);
    assert.equal(padPageCountToMultipleOf4(8), 8);
    assert.equal(padPageCountToMultipleOf4(9), 12);
    assert.equal(padPageCountToMultipleOf4(12), 12);
    assert.equal(padPageCountToMultipleOf4(13), 16);
    assert.equal(padPageCountToMultipleOf4(16), 16);
  });

  it("computes exact saddle-stitch imposition sheets for 4, 8, 12, and 16 pages", () => {
    const four = computeSaddleStitchImposition(4);
    assert.equal(four.paddedPageCount, 4);
    assert.equal(four.blankPagesAdded, 0);
    assert.equal(four.sheetCount, 1);
    assert.deepEqual(four.sheets, [
      { sheetIndex: 1, front: [4, 1], back: [2, 3] },
    ]);

    const eight = computeSaddleStitchImposition(8);
    assert.equal(eight.paddedPageCount, 8);
    assert.equal(eight.sheetCount, 2);
    assert.deepEqual(eight.sheets, [
      { sheetIndex: 1, front: [8, 1], back: [2, 7] },
      { sheetIndex: 2, front: [6, 3], back: [4, 5] },
    ]);

    const twelve = computeSaddleStitchImposition(12);
    assert.equal(twelve.paddedPageCount, 12);
    assert.equal(twelve.sheetCount, 3);
    assert.deepEqual(twelve.sheets, [
      { sheetIndex: 1, front: [12, 1], back: [2, 11] },
      { sheetIndex: 2, front: [10, 3], back: [4, 9] },
      { sheetIndex: 3, front: [8, 5], back: [6, 7] },
    ]);

    const sixteen = computeSaddleStitchImposition(16);
    assert.equal(sixteen.paddedPageCount, 16);
    assert.equal(sixteen.sheetCount, 4);
    assert.deepEqual(sixteen.sheets, [
      { sheetIndex: 1, front: [16, 1], back: [2, 15] },
      { sheetIndex: 2, front: [14, 3], back: [4, 13] },
      { sheetIndex: 3, front: [12, 5], back: [6, 11] },
      { sheetIndex: 4, front: [10, 7], back: [8, 9] },
    ]);

    // Verify every page 1..16 appears exactly once
    const seen = sixteen.sheets
      .flatMap((s) => [...s.front, ...s.back])
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    assert.deepEqual(
      seen,
      Array.from({ length: 16 }, (_, i) => i + 1)
    );
  });

  it("handles non-multiple-of-4 imposition counts with blank null panels", () => {
    const one = computeSaddleStitchImposition(1);
    assert.equal(one.paddedPageCount, 4);
    assert.equal(one.blankPagesAdded, 3);
    assert.deepEqual(one.sheets, [
      { sheetIndex: 1, front: [null, 1], back: [null, null] },
    ]);

    const five = computeSaddleStitchImposition(5);
    assert.equal(five.paddedPageCount, 8);
    assert.equal(five.blankPagesAdded, 3);
    assert.deepEqual(five.sheets, [
      { sheetIndex: 1, front: [null, 1], back: [2, null] },
      { sheetIndex: 2, front: [null, 3], back: [4, 5] },
    ]);

    const ten = computeSaddleStitchImposition(10);
    assert.equal(ten.paddedPageCount, 12);
    assert.equal(ten.blankPagesAdded, 2);
    assert.deepEqual(ten.sheets, [
      { sheetIndex: 1, front: [null, 1], back: [2, null] },
      { sheetIndex: 2, front: [10, 3], back: [4, 9] },
      { sheetIndex: 3, front: [8, 5], back: [6, 7] },
    ]);
  });

  it("paginates all F1 sections cleanly without orphaned headings or split bios", () => {
    const playbill = assembleDigitalPlaybill(createFullSampleInput(8), {
      directorsNote:
        "Welcome to River City!\n\nOur cast has worked tirelessly to bring this classic musical to life.",
      directorsNoteAuthor: "Sarah Jenkins, Director",
      acknowledgments: "Special thanks to our parent volunteers and theater staff.",
      sponsors: ["Fredericksburg Arts Council", "Main Street Bakery", "River City Coffee"],
      runtimeNote: "Approx. 90 minutes",
      intermissionNote: "One 15-minute intermission",
    });

    const layout = buildPrintPlaybillLayout(playbill, {
      format: "saddle-stitch-booklet",
      includeHeadshots: true,
      includeQrCode: true,
      publicPlaybillUrl: "https://staged.example.org/cytfred/playbill/77",
      marginPreset: "standard",
    });

    assert.equal(layout.totalPageCount % 4, 0);
    assert.ok(layout.imposition);
    assert.equal(layout.sheetCount, layout.totalPageCount / 4);

    // Front cover is page 1; back cover lands on the final physical page
    assert.equal(layout.pages[0].section, "cover");
    assert.equal(layout.pages[0].pageNumber, 1);
    const lastPage = layout.pages[layout.pages.length - 1];
    assert.equal(lastPage.section, "back-cover");
    assert.equal(lastPage.pageNumber, layout.totalPageCount);

    // Every major F1 section is present
    const sections = new Set(layout.pages.map((p) => p.section));
    for (const expected of [
      "cover",
      "directors-note",
      "cast",
      "program",
      "bios",
      "crew",
      "acknowledgments",
      "back-cover",
    ] as const) {
      assert.ok(sections.has(expected), `Expected section "${expected}" to be paginated`);
    }

    // No page ends with an orphaned heading or subheading
    for (const page of layout.pages) {
      if (page.blocks.length === 0) continue;
      const lastBlock = page.blocks[page.blocks.length - 1];
      assert.notEqual(
        lastBlock.kind,
        "section-heading",
        `Page ${page.pageNumber} must not end with an orphaned section heading`
      );
      assert.notEqual(
        lastBlock.kind,
        "subheading",
        `Page ${page.pageNumber} must not end with an orphaned subheading`
      );
    }

    // Every performer bio appears exactly once (never split) and fallback bio is used when missing
    const bioCards = layout.pages.flatMap((p) =>
      p.blocks.filter((b): b is BioCardBlock => b.kind === "bio-card")
    );
    assert.equal(bioCards.length, playbill.biosSection.entries.length);
    const uniquePersonKeys = new Set(bioCards.map((b) => b.personKey));
    assert.equal(uniquePersonKeys.size, bioCards.length);
    const fallbackCard = bioCards.find((b) => b.isFallbackBio);
    assert.ok(fallbackCard, "Expected at least one graceful fallback bio card");
    assert.match(fallbackCard.bioText, /is thrilled to appear as/);
  });

  it("supports ink-saving B&W, headshot stripping, QR toggle, and margin presets", () => {
    const playbill = assembleDigitalPlaybill(createFullSampleInput(16), {
      directorsNote: "Welcome everyone!",
    });

    const bwNoHeadshots = buildPrintPlaybillLayout(playbill, {
      format: "standard",
      paperSize: "half-letter",
      includeHeadshots: false,
      inkSavingBw: true,
      includeQrCode: false,
      marginPreset: "tight",
    });

    assert.equal(bwNoHeadshots.imposition, null);
    assert.equal(bwNoHeadshots.blankPagesAdded, 0);
    assert.equal(bwNoHeadshots.qrUrl, null);
    assert.equal(
      bwNoHeadshots.pages.some((p) => p.section === "back-cover"),
      false
    );

    const coverBlock = bwNoHeadshots.pages[0].blocks[0];
    assert.equal(coverBlock.kind, "cover");
    if (coverBlock.kind === "cover") {
      assert.equal(coverBlock.showImageUrl, null);
      assert.equal(coverBlock.accentColor, "#111111");
    }

    const bioCards = bwNoHeadshots.pages.flatMap((p) =>
      p.blocks.filter((b): b is BioCardBlock => b.kind === "bio-card")
    );
    assert.equal(bioCards.length, 16);
    for (const card of bioCards) {
      assert.equal(card.headshotUrl, null);
      assert.ok(card.initials.length >= 1);
    }

    // Wide margins should require at least as many (typically more) pages than tight margins
    const wideLayout = buildPrintPlaybillLayout(playbill, {
      format: "standard",
      paperSize: "half-letter",
      includeHeadshots: false,
      includeQrCode: false,
      marginPreset: "wide",
    });
    assert.ok(
      wideLayout.totalPageCount >= bwNoHeadshots.totalPageCount,
      "Wide margins should require >= pages than tight margins"
    );

    // Query string round-trip
    const exportUrl = buildPrintPlaybillExportUrl(
      "cytfred",
      77,
      bwNoHeadshots.options,
      "inline"
    );
    const parsedUrl = new URL(`https://example.org${exportUrl}`);
    const reparsed = parsePrintPlaybillOptionsFromSearchParams(
      parsedUrl.searchParams,
      "https://example.org/cytfred/playbill/77"
    );
    assert.equal(reparsed.format, "standard");
    assert.equal(reparsed.paperSize, "half-letter");
    assert.equal(reparsed.marginPreset, "tight");
    assert.equal(reparsed.includeHeadshots, false);
    assert.equal(reparsed.inkSavingBw, true);
    assert.equal(reparsed.includeQrCode, false);

    // Malformed options safely fall back to defaults
    const normalizedDefault = normalizePrintPlaybillOptions({
      format: "invalid" as unknown as "standard",
      marginPreset: "giant" as unknown as "wide",
      publicPlaybillUrl: "javascript:alert(1)",
    });
    assert.equal(normalizedDefault.format, "saddle-stitch-booklet");
    assert.equal(normalizedDefault.marginPreset, "standard");
    assert.equal(normalizedDefault.publicPlaybillUrl, null);
  });

  it("handles minimal 1-page content and large 50+ cast bios cleanly", () => {
    // Minimal 1-page playbill (all optional sections empty, QR disabled)
    const minimalPlaybill = assembleDigitalPlaybill({
      productionId: 10,
      tenantSlug: "demo",
      organizationName: "Studio Theater",
      title: "One-Act Showcase",
      castAssignments: [],
      crewMembers: [],
      scenes: [],
    });

    const minStandard = buildPrintPlaybillLayout(minimalPlaybill, {
      format: "standard",
      includeQrCode: false,
    });
    assert.equal(minStandard.contentPageCount, 1);
    assert.equal(minStandard.totalPageCount, 1);
    assert.equal(minStandard.pages.length, 1);
    assert.equal(minStandard.pages[0].section, "cover");

    const minBooklet = buildPrintPlaybillLayout(minimalPlaybill, {
      format: "saddle-stitch-booklet",
      includeQrCode: false,
    });
    assert.equal(minBooklet.contentPageCount, 1);
    assert.equal(minBooklet.totalPageCount, 4);
    assert.equal(minBooklet.blankPagesAdded, 3);
    assert.equal(minBooklet.sheetCount, 1);

    // Large 55-performer cast
    const largePlaybill = assembleDigitalPlaybill(createFullSampleInput(55), {
      directorsNote: "Welcome to our 55-member youth ensemble!",
      sponsors: ["Sponsor A", "Sponsor B", "Sponsor C", "Sponsor D"],
    });
    const largeBooklet = buildPrintPlaybillLayout(largePlaybill, {
      format: "saddle-stitch-booklet",
      includeHeadshots: true,
      includeQrCode: true,
      marginPreset: "standard",
    });

    assert.equal(largeBooklet.totalPageCount % 4, 0);
    assert.ok(largeBooklet.totalPageCount >= 12);
    assert.equal(
      largeBooklet.pages[largeBooklet.pages.length - 1].section,
      "back-cover"
    );

    const allBioCards = largeBooklet.pages.flatMap((p) =>
      p.blocks.filter((b): b is BioCardBlock => b.kind === "bio-card")
    );
    assert.equal(allBioCards.length, 55);
    assert.equal(new Set(allBioCards.map((b) => b.personKey)).size, 55);

    for (const page of largeBooklet.pages) {
      if (page.blocks.length === 0) continue;
      const last = page.blocks[page.blocks.length - 1];
      assert.notEqual(last.kind, "section-heading");
      assert.notEqual(last.kind, "subheading");
    }
  });

  it("generates valid print-ready PDFs for standard half-letter, letter, and saddle-stitch booklet", async () => {
    assert.equal(
      sanitizePrintPdfText("“Seventy-Six Trombones” — Act 1 ♪ 🎭"),
      '"Seventy-Six Trombones" - Act 1 *'
    );

    const playbill = assembleDigitalPlaybill(createFullSampleInput(10), {
      directorsNote: "Welcome to our performance!\n\nEnjoy the show.",
      directorsNoteAuthor: "Sarah Jenkins",
      acknowledgments: "Thank you to our volunteers.",
      sponsors: ["Arts Council", "Local Bakery"],
    });

    // 1. Standard Half-Letter PDF
    const standardResult = await generatePrintPlaybillPdf({
      playbill,
      options: {
        format: "standard",
        paperSize: "half-letter",
        includeHeadshots: false,
        includeQrCode: true,
        publicPlaybillUrl: "https://staged.example.org/cytfred/playbill/77",
      },
    });
    const standardDoc = await PDFDocument.load(standardResult.pdfBytes);
    assert.equal(standardDoc.getPageCount(), standardResult.layout.totalPageCount);
    assert.equal(
      Math.round(standardDoc.getPage(0).getWidth()),
      PRINT_PAGE_DIMENSIONS["half-letter"].widthPt
    );
    assert.equal(
      Math.round(standardDoc.getPage(0).getHeight()),
      PRINT_PAGE_DIMENSIONS["half-letter"].heightPt
    );

    // 2. Standard US Letter PDF (ink-saving B&W)
    const letterResult = await generatePrintPlaybillPdf({
      playbill,
      options: {
        format: "standard",
        paperSize: "letter",
        includeHeadshots: false,
        inkSavingBw: true,
        includeQrCode: false,
      },
    });
    const letterDoc = await PDFDocument.load(letterResult.pdfBytes);
    assert.equal(letterDoc.getPageCount(), letterResult.layout.totalPageCount);
    assert.equal(
      Math.round(letterDoc.getPage(0).getWidth()),
      PRINT_PAGE_DIMENSIONS.letter.widthPt
    );
    assert.equal(
      Math.round(letterDoc.getPage(0).getHeight()),
      PRINT_PAGE_DIMENSIONS.letter.heightPt
    );

    // 3. Saddle-Stitch Booklet PDF (11" x 8.5" Landscape, 2 sides per sheet)
    const bookletResult = await generatePrintPlaybillPdf({
      playbill,
      options: {
        format: "saddle-stitch-booklet",
        includeHeadshots: false,
        includeQrCode: true,
        showCropMarks: true,
        publicPlaybillUrl: "https://staged.example.org/cytfred/playbill/77",
      },
    });
    const bookletDoc = await PDFDocument.load(bookletResult.pdfBytes);
    assert.equal(bookletResult.layout.totalPageCount % 4, 0);
    assert.equal(bookletDoc.getPageCount(), bookletResult.layout.sheetCount * 2);
    assert.equal(
      Math.round(bookletDoc.getPage(0).getWidth()),
      PRINT_PAGE_DIMENSIONS["letter-landscape"].widthPt
    );
    assert.equal(
      Math.round(bookletDoc.getPage(0).getHeight()),
      PRINT_PAGE_DIMENSIONS["letter-landscape"].heightPt
    );
  });

  it("enforces requirePermission guard and Drizzle-projected repo on the director export route", () => {
    const routeSource = readFileSync(
      new URL("../../app/api/playbill/export/route.ts", import.meta.url),
      "utf8"
    );
    assert.match(routeSource, /from\s+["']@\/app\/lib\/auth-guard["']/);
    const guardIdx = routeSource.indexOf("requirePermission(");
    const loadIdx = routeSource.indexOf("getPublicDigitalPlaybillPg(");
    assert.ok(guardIdx > 0, "Export route must call requirePermission");
    assert.ok(loadIdx > 0, "Export route must load via getPublicDigitalPlaybillPg");
    assert.ok(
      guardIdx < loadIdx,
      "requirePermission must execute before loading production data"
    );
  });

  it("hardens remote playbill image fetching with strict SSRF controls, magic bytes, and stream bounding", async () => {
    // 1. IP and Host checks
    assert.equal(isDisallowedIp("127.0.0.1"), true);
    assert.equal(isDisallowedIp("10.0.0.1"), true);
    assert.equal(isDisallowedIp("172.16.0.1"), true);
    assert.equal(isDisallowedIp("192.168.1.1"), true);
    assert.equal(isDisallowedIp("169.254.169.254"), true); // AWS metadata
    assert.equal(isDisallowedIp("::1"), true);
    assert.equal(isDisallowedIp("::ffff:127.0.0.1"), true);
    assert.equal(isDisallowedIp("fe80::1"), true);
    assert.equal(isDisallowedIp("93.184.216.34"), false); // Public IP

    // 2. URL structure validation
    assert.equal(isAllowedUrlStructure(new URL("http://localhost/test.jpg")), false);
    assert.equal(isAllowedUrlStructure(new URL("http://internal.local/test.jpg")), false);
    assert.equal(isAllowedUrlStructure(new URL("http://user:pass@example.com/test.jpg")), false);
    assert.equal(isAllowedUrlStructure(new URL("http://example.com:8080/test.jpg")), false);
    assert.equal(isAllowedUrlStructure(new URL("https://example.com/test.jpg")), true);

    // 3. Magic bytes
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpgHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    const fakeText = new TextEncoder().encode("<html>not an image</html>");
    assert.equal(matchesImageMagicBytes(pngHeader, "image/png"), true);
    assert.equal(matchesImageMagicBytes(jpgHeader, "image/jpeg"), true);
    assert.equal(matchesImageMagicBytes(fakeText, "image/png"), false);
    assert.equal(matchesImageMagicBytes(fakeText, "image/jpeg"), false);

    // 4. Safe remote fetcher rejects private destinations and non-images
    const privateResult = await fetchRemotePlaybillImage("http://127.0.0.1:80/secret.png");
    assert.equal(privateResult, null);

    const metadataResult = await fetchRemotePlaybillImage("http://169.254.169.254/latest/meta-data");
    assert.equal(metadataResult, null);

    // 5. Safe fetcher with simulated lookup and fetch
    const mockLookup = async () => [{ address: "93.184.216.34", family: 4 }];
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const mockFetch = async () =>
      new Response(validPng, {
        status: 200,
        headers: { "content-type": "image/png" },
      });

    const successResult = await fetchRemotePlaybillImage("https://cdn.example.org/photo.png", {
      lookupFn: mockLookup,
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    assert.ok(successResult);
    assert.equal(successResult.mime, "image/png");
    assert.deepEqual(successResult.bytes, validPng);

    // 6. Safe fetcher rejects redirect to private IP
    let callNum = 0;
    const redirectFetch = async () => {
      callNum++;
      if (callNum === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1/evil.png" },
        });
      }
      return new Response(validPng, { status: 200 });
    };
    const redirectResult = await fetchRemotePlaybillImage("https://cdn.example.org/redirect", {
      lookupFn: mockLookup,
      fetchFn: redirectFetch as unknown as typeof fetch,
    });
    assert.equal(redirectResult, null);
  });
});
