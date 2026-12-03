import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import {
  buildAuditionSlatePdf,
  createAuditionSlateFilename,
  formatAuditionSlateName,
  normalizeAuditionSlateNumber,
} from "../../app/lib/audition-slate-pdf.ts";

function extractAllReadablePdfText(pdfBytes: Uint8Array): string {
  const rawLatin1 = Buffer.from(pdfBytes).toString("latin1");
  const chunks: string[] = [rawLatin1];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(rawLatin1)) !== null) {
    const body = Buffer.from(match[1], "latin1");
    try {
      chunks.push(inflateSync(body).toString("latin1"));
    } catch {
      // Ignore non-deflate streams
    }
  }
  return chunks.join("\n");
}

describe("audition-slate-pdf", () => {
  it("normalizes and limits performer names for privacy", () => {
    assert.equal(formatAuditionSlateName({ fullName: "Sam Tester" }), "Sam T.");
    assert.equal(formatAuditionSlateName("Sam Tester"), "Sam T.");
    assert.equal(formatAuditionSlateName({ fullName: "Mary Jane van Buren" }), "Mary B.");
    assert.equal(formatAuditionSlateName({ firstName: "Mary Jane", lastName: "van Buren" }), "Mary B.");
    assert.equal(formatAuditionSlateName({ fullName: "Cher" }), "Cher");
    assert.equal(formatAuditionSlateName({ firstName: "Cher" }), "Cher");
    assert.equal(formatAuditionSlateName({ fullName: "  \t\n Sam\u0000\u0007   Tester \r\n " }), "Sam T.");
    assert.equal(formatAuditionSlateName({ fullName: "Zoë 🌟   Álvarez-Gómez" }), "Zoe A.");
    const longResult = formatAuditionSlateName({
      firstName: "AlexandrinaMaximilianaChristopherson",
      lastName: "Tester",
    });
    assert.ok(longResult.endsWith(" T."));
    assert.ok(!longResult.includes("Tester"));
    assert.ok(longResult.length <= 34);
  });

  it("normalizes audition numbers and rejects empty values", () => {
    assert.equal(normalizeAuditionSlateNumber("#101"), "101");
    assert.equal(normalizeAuditionSlateNumber("  # 42A "), "42A");
    assert.equal(normalizeAuditionSlateNumber(108), "108");
    assert.equal(normalizeAuditionSlateNumber("101\u0000\u0007 🌟"), "101");
    assert.equal(normalizeAuditionSlateNumber(""), "");
    assert.equal(normalizeAuditionSlateNumber("   #   "), "");
    assert.equal(normalizeAuditionSlateNumber(null), "");
    assert.equal(normalizeAuditionSlateNumber(undefined), "");
  });

  it("creates safe filenames and rejects missing numbers", () => {
    assert.equal(createAuditionSlateFilename("#101"), "audition-slate-101.pdf");
    assert.equal(createAuditionSlateFilename("  A-12 / 3 "), "audition-slate-a-12-3.pdf");
    assert.throws(() => createAuditionSlateFilename(""), /Audition number is required/i);
    assert.throws(() => createAuditionSlateFilename("   #  "), /Audition number is required/i);
  });

  it("rejects missing audition number when building PDF", async () => {
    await assert.rejects(
      () => buildAuditionSlatePdf({ auditionNumber: "", fullName: "Sam Tester" }),
      /Audition number is required/i
    );
    await assert.rejects(
      () => buildAuditionSlatePdf({ auditionNumber: "  #  ", fullName: "Sam Tester" }),
      /Audition number is required/i
    );
    await assert.rejects(
      () => buildAuditionSlatePdf({ auditionNumber: null, fullName: "Sam Tester" }),
      /Audition number is required/i
    );
  });

  it("generates a valid single-page US Letter portrait PDF", async () => {
    const pdfBytes = await buildAuditionSlatePdf({
      auditionNumber: "#101",
      fullName: "Sam Tester",
    });
    assert.ok(pdfBytes instanceof Uint8Array);
    assert.ok(pdfBytes.byteLength > 200);
    const signature = Buffer.from(pdfBytes.subarray(0, 5)).toString("ascii");
    assert.equal(signature, "%PDF-");

    const doc = await PDFDocument.load(pdfBytes);
    assert.equal(doc.getPageCount(), 1);
    const { width, height } = doc.getPage(0).getSize();
    assert.equal(width, 612);
    assert.equal(height, 792);
  });

  it("handles long names and control chars and never includes full last name", async () => {
    const secretLastName = "Featherstonehaugh";
    const firstName = "AlexandrinaMaximilianaChristopherson\u0007 🌟";
    const lastName = `${secretLastName}\n\r\t`;

    const displayName = formatAuditionSlateName({
      auditionNumber: "204\u0000",
      firstName,
      lastName,
    });

    assert.match(displayName, / F\.$/);
    assert.ok(!displayName.toLowerCase().includes(secretLastName.toLowerCase()));

    const pdfBytes = await buildAuditionSlatePdf({
      auditionNumber: "204\u0000",
      firstName,
      lastName,
    });

    const doc = await PDFDocument.load(pdfBytes);
    assert.equal(doc.getPageCount(), 1);
    assert.equal(doc.getTitle(), "AUDITION SLATE #204");

    const readableMetadata = [
      doc.getTitle(),
      doc.getAuthor(),
      doc.getSubject(),
      doc.getCreator(),
      doc.getProducer(),
    ]
      .filter(Boolean)
      .join(" ");

    assert.ok(
      !readableMetadata.toLowerCase().includes(secretLastName.toLowerCase())
    );

    const readablePdfText = extractAllReadablePdfText(pdfBytes);
    assert.ok(
      !readablePdfText.toLowerCase().includes(secretLastName.toLowerCase())
    );
  });
});
