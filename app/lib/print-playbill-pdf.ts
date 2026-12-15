// app/lib/print-playbill-pdf.ts
// Print-Ready PDF Playbill Generator (Milestone F2).
// Renders Milestone F1's AssembledDigitalPlaybill via PrintPlaybillLayout using
// pdf-lib and qrcode (already installed in package.json) into either:
//   - Sequential standard pages (5.5"x8.5" Half-Letter or 8.5"x11" US Letter), or
//   - Saddle-stitch imposed 2-up US Letter Landscape (11"x8.5") booklets.

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import QRCode from "qrcode";
import type { AssembledDigitalPlaybill } from "./digital-playbill-helpers.ts";
import {
  buildPrintPlaybillLayout,
  PRINT_PAGE_DIMENSIONS,
  type BackCoverBlock,
  type BioCardBlock,
  type CastRoleRowBlock,
  type CoverBlock,
  type CrewMemberRowBlock,
  type ParagraphBlock,
  type PrintPlaybillLayout,
  type PrintPlaybillOptions,
  type PrintPlaybillPage,
  type ProgramEntryBlock,
  type SectionHeadingBlock,
  type SignatureBlock,
  type SponsorListBlock,
  type SubheadingBlock,
} from "./print-playbill-helpers.ts";
import { parseSpacesMediaRef } from "./spaces-media.ts";
import { readPrivateSpacesBinary } from "./spaces-private.ts";

export interface EmbeddedImageAsset {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
}

export interface GeneratePrintPlaybillPdfInput {
  playbill: AssembledDigitalPlaybill;
  options?: Partial<PrintPlaybillOptions> | null;
  posterImage?: EmbeddedImageAsset | null;
  headshotImages?: ReadonlyMap<string, EmbeddedImageAsset>;
  qrCodePngBytes?: Uint8Array | null;
}

export interface GeneratePrintPlaybillPdfResult {
  pdfBytes: Uint8Array;
  layout: PrintPlaybillLayout;
}

interface PdfFontSet {
  serif: PDFFont;
  serifBold: PDFFont;
  serifItalic: PDFFont;
  sans: PDFFont;
  sansBold: PDFFont;
}

interface PdfPalette {
  ink: RGB;
  muted: RGB;
  accent: RGB;
  rule: RGB;
  softFill: RGB;
}

/**
 * Standard PDF Type-1 fonts use WinAnsi encoding. Normalize curly quotes,
 * dashes, ellipses, musical symbols, and strip unsupported glyphs so pdf-lib
 * never throws on patron/actor text.
 */
export function sanitizePrintPdfText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00B7/g, " | ")
    .replace(/[\u266A\u266B]/g, "*")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "")
    .trim();
}

function parseHexToRgb(hex: string, fallback: RGB): RGB {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return rgb(r, g, b);
    }
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return rgb(r, g, b);
    }
  }
  return fallback;
}

function buildPalette(accentHex: string, inkSavingBw: boolean): PdfPalette {
  if (inkSavingBw) {
    return {
      ink: rgb(0.05, 0.05, 0.05),
      muted: rgb(0.32, 0.32, 0.32),
      accent: rgb(0.1, 0.1, 0.1),
      rule: rgb(0.65, 0.65, 0.65),
      softFill: rgb(0.97, 0.97, 0.97),
    };
  }
  // Darken very bright amber/yellow accents slightly for legibility on white print paper
  const rawAccent = parseHexToRgb(accentHex, rgb(0.15, 0.25, 0.55));
  const luminance =
    0.299 * rawAccent.red + 0.587 * rawAccent.green + 0.114 * rawAccent.blue;
  const printAccent =
    luminance > 0.65
      ? rgb(rawAccent.red * 0.68, rawAccent.green * 0.62, rawAccent.blue * 0.55)
      : rawAccent;

  return {
    ink: rgb(0.09, 0.09, 0.11),
    muted: rgb(0.4, 0.4, 0.45),
    accent: printAccent,
    rule: rgb(0.76, 0.76, 0.8),
    softFill: rgb(0.97, 0.97, 0.985),
  };
}

function wrapTextToWidth(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const clean = sanitizePrintPdfText(text);
  if (!clean) return [];

  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines;
}

function drawCenteredText(
  page: PDFPage,
  text: string,
  centerX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: RGB
): void {
  const clean = sanitizePrintPdfText(text);
  if (!clean) return;
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, {
    x: centerX - w / 2,
    y,
    size,
    font,
    color,
  });
}

function getPageHorizontalBounds(
  pageNumber: number,
  layout: PrintPlaybillLayout
): { leftX: number; rightX: number; contentWidth: number; centerX: number } {
  const { widthPt } = layout.pageSize;
  const { outerPt, innerGutterPt } = layout.margins;
  const isBooklet = layout.options.format === "saddle-stitch-booklet";

  // In a folded booklet, odd pages (1, 3, 5...) sit on the right panel (spine on left),
  // while even pages (2, 4, 6...) sit on the left panel (spine on right).
  const leftX = isBooklet
    ? pageNumber % 2 === 1
      ? innerGutterPt
      : outerPt
    : outerPt;
  const rightMargin = isBooklet
    ? pageNumber % 2 === 1
      ? outerPt
      : innerGutterPt
    : outerPt;

  const rightX = widthPt - rightMargin;
  const contentWidth = Math.max(120, rightX - leftX);
  const centerX = leftX + contentWidth / 2;

  return { leftX, rightX, contentWidth, centerX };
}

async function tryEmbedImage(
  doc: PDFDocument,
  asset: EmbeddedImageAsset | null | undefined
): Promise<PDFImage | null> {
  if (!asset || asset.bytes.byteLength === 0) return null;
  try {
    return asset.mime === "image/png"
      ? await doc.embedPng(asset.bytes)
      : await doc.embedJpg(asset.bytes);
  } catch {
    return null;
  }
}

function inferPlaybillImageMime(
  contentType: string,
  urlOrKey: string
): "image/jpeg" | "image/png" | null {
  const lowerCt = contentType.toLowerCase();
  if (lowerCt.includes("png")) return "image/png";
  if (lowerCt.includes("jpeg") || lowerCt.includes("jpg")) return "image/jpeg";
  const lowerPath = urlOrKey.toLowerCase();
  if (lowerPath.endsWith(".png")) return "image/png";
  if (lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) return "image/jpeg";
  return null;
}

/**
 * Safe remote image fetcher for cover posters and performer headshots.
 * Reads DigitalOcean Spaces objects (both `/api/media/...` and Spaces URLs) directly
 * server-side via authenticated `GetObjectCommand`, and falls back to HTTP(S) fetch
 * for external URLs. Enforces a short timeout and size cap, and returns null on any
 * network/format error so PDF generation never fails.
 */
export async function fetchRemotePlaybillImage(
  url: string | null | undefined,
  timeoutMs = 3500
): Promise<EmbeddedImageAsset | null> {
  if (!url) return null;

  const spacesKey = parseSpacesMediaRef(url);
  if (spacesKey) {
    try {
      const obj = await readPrivateSpacesBinary(spacesKey, {
        timeoutMs,
        maxBytes: 5 * 1024 * 1024,
      });
      if (!obj) return null;
      const mime = inferPlaybillImageMime(obj.contentType, spacesKey);
      if (!mime) return null;
      return { bytes: obj.bytes, mime };
    } catch {
      return null;
    }
  }

  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);
    if (!res.ok) return null;

    const mime = inferPlaybillImageMime(res.headers.get("content-type") || "", url);
    if (!mime) return null;

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 5 * 1024 * 1024) return null;
    return { bytes: buf, mime };
  } catch {
    return null;
  }
}

async function buildQrPngBytes(url: string): Promise<Uint8Array | null> {
  try {
    const buf = await QRCode.toBuffer(url, {
      type: "png",
      width: 240,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#111111",
        light: "#FFFFFF",
      },
    });
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function drawCoverPage(
  page: PDFPage,
  block: CoverBlock,
  layout: PrintPlaybillLayout,
  fonts: PdfFontSet,
  palette: PdfPalette,
  posterImg: PDFImage | null
): void {
  const { widthPt, heightPt } = layout.pageSize;
  const { contentWidth, centerX } = getPageHorizontalBounds(1, layout);

  // Double editorial border
  const borderInset = Math.min(20, layout.margins.outerPt * 0.6);
  page.drawRectangle({
    x: borderInset,
    y: borderInset,
    width: widthPt - borderInset * 2,
    height: heightPt - borderInset * 2,
    borderColor: palette.ink,
    borderWidth: 1.4,
  });
  page.drawRectangle({
    x: borderInset + 5,
    y: borderInset + 5,
    width: widthPt - (borderInset + 5) * 2,
    height: heightPt - (borderInset + 5) * 2,
    borderColor: palette.rule,
    borderWidth: 0.6,
  });

  let y = heightPt - borderInset - 44;
  drawCenteredText(
    page,
    block.organizationName.toUpperCase(),
    centerX,
    y,
    fonts.sansBold,
    9.5,
    palette.muted
  );
  y -= 16;
  drawCenteredText(page, "PRESENTS", centerX, y, fonts.serifItalic, 9.5, palette.muted);
  y -= 34;

  const titleFontSize = layout.options.paperSize === "letter" ? 30 : 23;
  const titleLines = wrapTextToWidth(
    block.title,
    fonts.serifBold,
    titleFontSize,
    contentWidth - 12
  );
  for (const line of titleLines.slice(0, 3)) {
    drawCenteredText(page, line, centerX, y, fonts.serifBold, titleFontSize, palette.ink);
    y -= titleFontSize + 5;
  }

  if (block.subtitle) {
    y -= 2;
    drawCenteredText(
      page,
      block.subtitle,
      centerX,
      y,
      fonts.serifItalic,
      10,
      palette.accent
    );
    y -= 20;
  }

  if (posterImg && !layout.options.inkSavingBw) {
    const maxW = Math.min(contentWidth - 20, 240);
    const maxH = Math.max(120, Math.min(250, y - 140));
    const scale = Math.min(maxW / posterImg.width, maxH / posterImg.height, 1);
    const drawW = posterImg.width * scale;
    const drawH = posterImg.height * scale;
    const imgY = Math.max(120, y - drawH - 10);
    page.drawImage(posterImg, {
      x: centerX - drawW / 2,
      y: imgY,
      width: drawW,
      height: drawH,
    });
  } else {
    page.drawLine({
      start: { x: centerX - 75, y: y - 8 },
      end: { x: centerX + 75, y: y - 8 },
      thickness: 1,
      color: palette.accent,
    });
    drawCenteredText(
      page,
      "OFFICIAL PLAYBILL",
      centerX,
      y - 28,
      fonts.sansBold,
      9.5,
      palette.accent
    );
  }

  // Bottom venue & dates metadata
  let bottomY = borderInset + 32;
  const metaNotes = [block.runtimeNote, block.intermissionNote].filter(
    (item): item is string => Boolean(item)
  );
  if (metaNotes.length > 0) {
    drawCenteredText(
      page,
      metaNotes.join("  |  "),
      centerX,
      bottomY,
      fonts.sans,
      8,
      palette.muted
    );
    bottomY += 15;
  }
  if (block.venueAddress) {
    drawCenteredText(
      page,
      block.venueAddress,
      centerX,
      bottomY,
      fonts.serif,
      8.5,
      palette.muted
    );
    bottomY += 14;
  }
  if (block.venueName) {
    drawCenteredText(
      page,
      block.venueName,
      centerX,
      bottomY,
      fonts.serifItalic,
      10,
      palette.ink
    );
    bottomY += 16;
  }
  if (block.dateRangeLabel) {
    drawCenteredText(
      page,
      block.dateRangeLabel,
      centerX,
      bottomY,
      fonts.serifBold,
      11,
      palette.ink
    );
  }
}

function drawBackCoverPage(
  page: PDFPage,
  block: BackCoverBlock,
  pageNumber: number,
  layout: PrintPlaybillLayout,
  fonts: PdfFontSet,
  palette: PdfPalette,
  qrImg: PDFImage | null
): void {
  const { heightPt } = layout.pageSize;
  const { contentWidth, centerX } = getPageHorizontalBounds(pageNumber, layout);

  let y = heightPt * 0.64;

  drawCenteredText(
    page,
    block.footerNote,
    centerX,
    y,
    fonts.serifItalic,
    12,
    palette.ink
  );
  y -= 22;
  drawCenteredText(
    page,
    block.organizationName.toUpperCase(),
    centerX,
    y,
    fonts.sansBold,
    10,
    palette.accent
  );
  y -= 16;
  drawCenteredText(page, block.showTitle, centerX, y, fonts.serif, 9.5, palette.muted);

  if (block.includeQrCode && block.qrUrl) {
    y -= 34;
    if (qrImg) {
      const qrSize = 104;
      const qrX = centerX - qrSize / 2;
      const qrY = y - qrSize;
      page.drawRectangle({
        x: qrX - 6,
        y: qrY - 6,
        width: qrSize + 12,
        height: qrSize + 12,
        borderColor: palette.rule,
        borderWidth: 0.75,
        color: rgb(1, 1, 1),
      });
      page.drawImage(qrImg, {
        x: qrX,
        y: qrY,
        width: qrSize,
        height: qrSize,
      });
      y = qrY - 20;
    }

    const captionLines = wrapTextToWidth(
      block.qrCaption,
      fonts.sansBold,
      8.5,
      contentWidth - 20
    );
    for (const line of captionLines) {
      drawCenteredText(page, line, centerX, y, fonts.sansBold, 8.5, palette.ink);
      y -= 12;
    }

    const urlLines = wrapTextToWidth(
      block.qrUrl,
      fonts.sans,
      7.5,
      contentWidth - 16
    );
    for (const line of urlLines.slice(0, 2)) {
      drawCenteredText(page, line, centerX, y, fonts.sans, 7.5, palette.muted);
      y -= 11;
    }
  }

  drawCenteredText(
    page,
    "Program generated with Open Backstage",
    centerX,
    layout.margins.bottomPt,
    fonts.sans,
    7.5,
    palette.muted
  );
}

function drawInteriorPage(
  page: PDFPage,
  pageSpec: PrintPlaybillPage,
  layout: PrintPlaybillLayout,
  fonts: PdfFontSet,
  palette: PdfPalette,
  embeddedHeadshots: ReadonlyMap<string, PDFImage>
): void {
  const { heightPt } = layout.pageSize;
  const { leftX, rightX, contentWidth, centerX } = getPageHorizontalBounds(
    pageSpec.pageNumber,
    layout
  );

  let y = heightPt - layout.margins.topPt;
  const minY = layout.margins.bottomPt + 12;

  for (const block of pageSpec.blocks) {
    if (y < minY) break;

    switch (block.kind) {
      case "section-heading": {
        const b: SectionHeadingBlock = block;
        drawCenteredText(
          page,
          b.title.toUpperCase(),
          centerX,
          y,
          fonts.serifBold,
          12.5,
          palette.ink
        );
        page.drawLine({
          start: { x: leftX + 24, y: y - 7 },
          end: { x: rightX - 24, y: y - 7 },
          thickness: 0.75,
          color: palette.rule,
        });
        y -= 26;
        break;
      }

      case "subheading": {
        const b: SubheadingBlock = block;
        y -= 4;
        page.drawText(sanitizePrintPdfText(b.title).toUpperCase(), {
          x: leftX,
          y,
          size: 8.5,
          font: fonts.sansBold,
          color: palette.accent,
        });
        page.drawLine({
          start: { x: leftX, y: y - 4 },
          end: { x: rightX, y: y - 4 },
          thickness: 0.5,
          color: palette.rule,
        });
        y -= 16;
        break;
      }

      case "paragraph": {
        const b: ParagraphBlock = block;
        const font = b.italic ? fonts.serifItalic : fonts.serif;
        const lines = wrapTextToWidth(b.text, font, 9.5, contentWidth);
        for (const line of lines) {
          if (y < minY) break;
          if (line) {
            page.drawText(line, {
              x: leftX,
              y,
              size: 9.5,
              font,
              color: palette.ink,
            });
          }
          y -= 13;
        }
        y -= 6;
        break;
      }

      case "signature": {
        const b: SignatureBlock = block;
        const clean = sanitizePrintPdfText(b.text);
        const w = fonts.serifItalic.widthOfTextAtSize(clean, 10);
        page.drawText(clean, {
          x: Math.max(leftX, rightX - w),
          y,
          size: 10,
          font: fonts.serifItalic,
          color: palette.accent,
        });
        y -= 18;
        break;
      }

      case "cast-role": {
        const b: CastRoleRowBlock = block;
        const roleLabel = sanitizePrintPdfText(b.roleName).slice(0, 42);

        if (b.performers.length === 1) {
          const perf = b.performers[0];
          const actorText = sanitizePrintPdfText(
            perf.castTrack ? `${perf.actorName} (${perf.castTrack})` : perf.actorName
          );
          const actorW = fonts.serifBold.widthOfTextAtSize(actorText, 9.5);
          page.drawText(roleLabel, {
            x: leftX,
            y,
            size: 9.5,
            font: fonts.serifItalic,
            color: palette.muted,
          });
          page.drawText(actorText, {
            x: Math.max(leftX + 100, rightX - actorW),
            y,
            size: 9.5,
            font: fonts.serifBold,
            color: palette.ink,
          });
          y -= 15.5;
        } else {
          page.drawText(roleLabel, {
            x: leftX,
            y,
            size: 9.5,
            font: fonts.serifItalic,
            color: palette.muted,
          });
          for (let idx = 0; idx < b.performers.length; idx += 1) {
            const perf = b.performers[idx];
            const actorText = sanitizePrintPdfText(
              perf.castTrack ? `${perf.actorName} (${perf.castTrack})` : perf.actorName
            );
            const actorW = fonts.serifBold.widthOfTextAtSize(actorText, 9);
            page.drawText(actorText, {
              x: Math.max(leftX + 96, rightX - actorW),
              y,
              size: 9,
              font: fonts.serifBold,
              color: palette.ink,
            });
            y -= 13;
          }
          y -= 3;
        }
        break;
      }

      case "program-entry": {
        const b: ProgramEntryBlock = block;
        const prefix = b.isMusicalNumber ? "* " : "";
        const titleText = sanitizePrintPdfText(`${prefix}${b.title}`);
        page.drawText(titleText, {
          x: leftX,
          y,
          size: 9.5,
          font: b.isMusicalNumber ? fonts.serifBold : fonts.serif,
          color: palette.ink,
        });
        if (b.location) {
          const locText = sanitizePrintPdfText(b.location).slice(0, 28);
          const locW = fonts.serifItalic.widthOfTextAtSize(locText, 8.5);
          page.drawText(locText, {
            x: Math.max(leftX + 130, rightX - locW),
            y,
            size: 8.5,
            font: fonts.serifItalic,
            color: palette.muted,
          });
        }
        y -= 15.5;
        break;
      }

      case "bio-card": {
        const b: BioCardBlock = block;
        const cardTopY = y;
        const img = b.headshotUrl ? embeddedHeadshots.get(b.headshotUrl) ?? null : null;
        const showPhotoSlot = Boolean(b.headshotUrl);
        const photoSize = 42;
        const textX = showPhotoSlot ? leftX + photoSize + 10 : leftX;
        const textW = Math.max(110, rightX - textX);

        if (showPhotoSlot) {
          const boxY = cardTopY - photoSize + 8;
          if (img) {
            const scale = Math.min(photoSize / img.width, photoSize / img.height);
            const drawW = img.width * scale;
            const drawH = img.height * scale;
            page.drawImage(img, {
              x: leftX + (photoSize - drawW) / 2,
              y: boxY + (photoSize - drawH) / 2,
              width: drawW,
              height: drawH,
            });
          } else {
            // Crisp monogram initials fallback
            page.drawRectangle({
              x: leftX,
              y: boxY,
              width: photoSize,
              height: photoSize,
              borderColor: palette.rule,
              borderWidth: 0.75,
              color: palette.softFill,
            });
            drawCenteredText(
              page,
              b.initials,
              leftX + photoSize / 2,
              boxY + photoSize / 2 - 4,
              fonts.sansBold,
              11,
              palette.accent
            );
          }
        }

        const nameClean = sanitizePrintPdfText(b.actorName);
        const roleSummary = sanitizePrintPdfText(b.roles.join(" / "));
        const trackSuffix =
          b.castTracks.length > 0 ? ` [${b.castTracks.join(", ")}]` : "";
        const headerLine = `${nameClean} - ${roleSummary}${trackSuffix}`;
        const headerLines = wrapTextToWidth(headerLine, fonts.serifBold, 9.5, textW);

        let cursorY = cardTopY;
        for (const hLine of headerLines.slice(0, 2)) {
          page.drawText(hLine, {
            x: textX,
            y: cursorY,
            size: 9.5,
            font: fonts.serifBold,
            color: palette.ink,
          });
          cursorY -= 12;
        }

        const bioLines = wrapTextToWidth(b.bioText, fonts.serif, 8.8, textW);
        for (const line of bioLines) {
          if (cursorY < minY) break;
          if (line) {
            page.drawText(line, {
              x: textX,
              y: cursorY,
              size: 8.8,
              font: b.isFallbackBio ? fonts.serifItalic : fonts.serif,
              color: b.isFallbackBio ? palette.muted : palette.ink,
            });
          }
          cursorY -= 11.5;
        }

        if (b.congratsAd && cursorY >= minY) {
          const adLines = wrapTextToWidth(
            `"${b.congratsAd}"`,
            fonts.serifItalic,
            8.3,
            textW
          );
          for (const adLine of adLines.slice(0, 3)) {
            if (cursorY < minY) break;
            page.drawText(adLine, {
              x: textX,
              y: cursorY,
              size: 8.3,
              font: fonts.serifItalic,
              color: palette.accent,
            });
            cursorY -= 10.5;
          }
        }

        const photoBottomY = showPhotoSlot ? cardTopY - photoSize + 4 : cursorY;
        y = Math.min(cursorY, photoBottomY) - 8;
        break;
      }

      case "crew-member": {
        const b: CrewMemberRowBlock = block;
        const roleClean = sanitizePrintPdfText(b.roleName).slice(0, 38);
        const nameClean = sanitizePrintPdfText(b.name);
        const nameW = fonts.serifBold.widthOfTextAtSize(nameClean, 9.5);
        page.drawText(roleClean, {
          x: leftX,
          y,
          size: 9.5,
          font: fonts.serifItalic,
          color: palette.muted,
        });
        page.drawText(nameClean, {
          x: Math.max(leftX + 110, rightX - nameW),
          y,
          size: 9.5,
          font: fonts.serifBold,
          color: palette.ink,
        });
        y -= 15;
        break;
      }

      case "sponsor-list": {
        const b: SponsorListBlock = block;
        const colW = (contentWidth - 16) / 2;
        for (let i = 0; i < b.sponsors.length; i += 2) {
          if (y < minY) break;
          const leftSponsor = sanitizePrintPdfText(b.sponsors[i]);
          const rightSponsor = b.sponsors[i + 1]
            ? sanitizePrintPdfText(b.sponsors[i + 1])
            : null;
          page.drawText(`- ${leftSponsor}`, {
            x: leftX,
            y,
            size: 9,
            font: fonts.serifBold,
            color: palette.ink,
          });
          if (rightSponsor) {
            page.drawText(`- ${rightSponsor}`, {
              x: leftX + colW + 16,
              y,
              size: 9,
              font: fonts.serifBold,
              color: palette.ink,
            });
          }
          y -= 15;
        }
        y -= 6;
        break;
      }

      default:
        break;
    }
  }

  if (pageSpec.showPageNumber) {
    drawCenteredText(
      page,
      String(pageSpec.pageNumber),
      centerX,
      Math.max(14, layout.margins.bottomPt - 18),
      fonts.sans,
      8.5,
      palette.muted
    );
  }
}

function drawBookletCropAndFoldMarks(sheetPage: PDFPage): void {
  const { widthPt, heightPt } = PRINT_PAGE_DIMENSIONS["letter-landscape"];
  const midX = widthPt / 2;
  const markColor = rgb(0.55, 0.55, 0.58);

  // Center fold tick marks (top and bottom)
  sheetPage.drawLine({
    start: { x: midX, y: heightPt - 12 },
    end: { x: midX, y: heightPt },
    thickness: 0.5,
    color: markColor,
  });
  sheetPage.drawLine({
    start: { x: midX, y: 0 },
    end: { x: midX, y: 12 },
    thickness: 0.5,
    color: markColor,
  });

  // Subtle corner trim ticks
  const tick = 10;
  const corners: Array<[number, number, number, number]> = [
    [0, tick, 0, 0],
    [widthPt - tick, widthPt, 0, 0],
    [0, tick, heightPt, heightPt],
    [widthPt - tick, widthPt, heightPt, heightPt],
  ];
  for (const [x1, x2, y1, y2] of corners) {
    sheetPage.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness: 0.5,
      color: markColor,
    });
  }
}

/**
 * Generates a print-ready PDF from an F1 AssembledDigitalPlaybill using pdf-lib
 * and qrcode. Supports sequential standard pages and 2-up saddle-stitch booklets.
 */
export async function generatePrintPlaybillPdf(
  input: GeneratePrintPlaybillPdfInput
): Promise<GeneratePrintPlaybillPdfResult> {
  const layout = buildPrintPlaybillLayout(input.playbill, input.options);
  const doc = await PDFDocument.create();

  doc.setTitle(`${sanitizePrintPdfText(input.playbill.cover.title)} - Playbill`);
  doc.setAuthor(sanitizePrintPdfText(input.playbill.cover.organizationName));
  doc.setCreator("Open Backstage");

  const fonts: PdfFontSet = {
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    serifBold: await doc.embedFont(StandardFonts.TimesRomanBold),
    serifItalic: await doc.embedFont(StandardFonts.TimesRomanItalic),
    sans: await doc.embedFont(StandardFonts.Helvetica),
    sansBold: await doc.embedFont(StandardFonts.HelveticaBold),
  };

  const palette = buildPalette(
    input.playbill.cover.accentColor,
    layout.options.inkSavingBw
  );

  const posterImg = layout.options.inkSavingBw
    ? null
    : await tryEmbedImage(doc, input.posterImage);

  const embeddedHeadshots = new Map<string, PDFImage>();
  if (layout.options.includeHeadshots && input.headshotImages) {
    for (const [url, asset] of input.headshotImages.entries()) {
      const img = await tryEmbedImage(doc, asset);
      if (img) embeddedHeadshots.set(url, img);
    }
  }

  let qrImg: PDFImage | null = null;
  if (layout.options.includeQrCode && layout.qrUrl) {
    const qrBytes = input.qrCodePngBytes ?? (await buildQrPngBytes(layout.qrUrl));
    if (qrBytes && qrBytes.byteLength > 0) {
      qrImg = await tryEmbedImage(doc, { bytes: qrBytes, mime: "image/png" });
    }
  }

  for (const pageSpec of layout.pages) {
    const page = doc.addPage([layout.pageSize.widthPt, layout.pageSize.heightPt]);

    if (pageSpec.isBlank) {
      continue;
    }

    const firstBlock = pageSpec.blocks[0];
    if (pageSpec.section === "cover" && firstBlock?.kind === "cover") {
      drawCoverPage(page, firstBlock, layout, fonts, palette, posterImg);
    } else if (pageSpec.section === "back-cover" && firstBlock?.kind === "back-cover") {
      drawBackCoverPage(
        page,
        firstBlock,
        pageSpec.pageNumber,
        layout,
        fonts,
        palette,
        qrImg
      );
    } else {
      drawInteriorPage(page, pageSpec, layout, fonts, palette, embeddedHeadshots);
    }
  }

  if (layout.options.format === "standard" || !layout.imposition) {
    const pdfBytes = await doc.save();
    return { pdfBytes, layout };
  }

  // Saddle-stitch booklet imposition onto 11" x 8.5" US Letter Landscape sheets
  const bookletDoc = await PDFDocument.create();
  bookletDoc.setTitle(
    `${sanitizePrintPdfText(input.playbill.cover.title)} - Booklet Playbill`
  );
  bookletDoc.setAuthor(sanitizePrintPdfText(input.playbill.cover.organizationName));
  bookletDoc.setCreator("Open Backstage");

  const sourcePages = doc.getPages();
  const nonBlankEntries: Array<{ pageNumber: number; page: PDFPage }> = [];
  for (let i = 0; i < layout.pages.length; i += 1) {
    const spec = layout.pages[i];
    const sourcePage = sourcePages[i];
    if (spec && !spec.isBlank && sourcePage) {
      nonBlankEntries.push({ pageNumber: spec.pageNumber, page: sourcePage });
    }
  }

  const embeddedList = await bookletDoc.embedPages(
    nonBlankEntries.map((entry) => entry.page)
  );
  const embeddedByPageNumber = new Map(
    nonBlankEntries.map((entry, idx) => [entry.pageNumber, embeddedList[idx]])
  );

  const { widthPt: sheetW, heightPt: sheetH } = PRINT_PAGE_DIMENSIONS["letter-landscape"];
  const { widthPt: panelW, heightPt: panelH } = PRINT_PAGE_DIMENSIONS["half-letter"];

  const drawSide = (pair: [number | null, number | null]) => {
    const sheetPage = bookletDoc.addPage([sheetW, sheetH]);
    const [leftNum, rightNum] = pair;

    const leftEmbedded = leftNum !== null ? embeddedByPageNumber.get(leftNum) : undefined;
    if (leftEmbedded) {
      sheetPage.drawPage(leftEmbedded, {
        x: 0,
        y: 0,
        width: panelW,
        height: panelH,
      });
    }
    const rightEmbedded =
      rightNum !== null ? embeddedByPageNumber.get(rightNum) : undefined;
    if (rightEmbedded) {
      sheetPage.drawPage(rightEmbedded, {
        x: panelW,
        y: 0,
        width: panelW,
        height: panelH,
      });
    }
    if (layout.options.showCropMarks) {
      drawBookletCropAndFoldMarks(sheetPage);
    }
  };

  for (const sheet of layout.imposition.sheets) {
    drawSide(sheet.front);
    drawSide(sheet.back);
  }

  const pdfBytes = await bookletDoc.save();
  return { pdfBytes, layout };
}
