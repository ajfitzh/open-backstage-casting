import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface AuditionSlateInput {
  auditionNumber: unknown;
  fullName?: unknown;
  firstName?: unknown;
  lastName?: unknown;
}

const US_LETTER_WIDTH = 612;
const US_LETTER_HEIGHT = 792;
const MAX_FIRST_NAME_LENGTH = 28;
const MAX_NUMBER_LENGTH = 16;

function stripControlAndUnsupportedChars(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202F\uFEFF]/g, " ")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toCleanString(value: unknown): string {
  if (typeof value === "string") {
    return stripControlAndUnsupportedChars(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return stripControlAndUnsupportedChars(String(value));
  }
  return "";
}

function extractInitial(token: string): string {
  const match = token.match(/[A-Za-z0-9]/);
  return match ? `${match[0].toUpperCase()}.` : "";
}

function clampFirstName(firstName: string): string {
  const cleaned = firstName.trim();
  if (cleaned.length <= MAX_FIRST_NAME_LENGTH) {
    return cleaned;
  }
  return `${cleaned.slice(0, MAX_FIRST_NAME_LENGTH).trimEnd()}...`;
}

export function normalizeAuditionSlateNumber(value: unknown): string {
  const raw =
    typeof value === "object" && value !== null && "auditionNumber" in value
      ? toCleanString((value as { auditionNumber?: unknown }).auditionNumber)
      : toCleanString(value);

  if (!raw) return "";

  const withoutHash = raw.replace(/^#+\s*/, "").trim();
  if (!withoutHash) return "";

  const safe = withoutHash.replace(/[^A-Za-z0-9._-]/g, "").slice(0, MAX_NUMBER_LENGTH);
  return safe;
}

export function formatAuditionSlateName(
  input: AuditionSlateInput | unknown,
  lastNameArg?: unknown
): string {
  if (typeof input === "string" || typeof input === "number") {
    const explicitLast = toCleanString(lastNameArg);
    if (explicitLast) {
      const firstTokens = toCleanString(input).split(" ").filter(Boolean);
      const lastTokens = explicitLast.split(" ").filter(Boolean);
      if (firstTokens.length === 0) return "";
      const first = clampFirstName(firstTokens[0]);
      const lastInitial = lastTokens.length > 0 ? extractInitial(lastTokens[lastTokens.length - 1]) : "";
      return lastInitial ? `${first} ${lastInitial}` : first;
    }
    const tokens = toCleanString(input).split(" ").filter(Boolean);
    if (tokens.length === 0) return "";
    const first = clampFirstName(tokens[0]);
    if (tokens.length === 1) return first;
    const lastInitial = extractInitial(tokens[tokens.length - 1]);
    return lastInitial ? `${first} ${lastInitial}` : first;
  }

  if (typeof input === "object" && input !== null) {
    const obj = input as {
      fullName?: unknown;
      firstName?: unknown;
      lastName?: unknown;
      name?: unknown;
    };
    const firstRaw = toCleanString(obj.firstName);
    const lastRaw = toCleanString(obj.lastName);
    const fullRaw = toCleanString(obj.fullName ?? obj.name);

    if (firstRaw && lastRaw) {
      const firstTokens = firstRaw.split(" ").filter(Boolean);
      const lastTokens = lastRaw.split(" ").filter(Boolean);
      if (firstTokens.length === 0) return "";
      const first = clampFirstName(firstTokens[0]);
      const lastInitial = lastTokens.length > 0 ? extractInitial(lastTokens[lastTokens.length - 1]) : "";
      return lastInitial ? `${first} ${lastInitial}` : first;
    }

    if (fullRaw) {
      return formatAuditionSlateName(fullRaw);
    }

    if (firstRaw) {
      const firstTokens = firstRaw.split(" ").filter(Boolean);
      return firstTokens.length > 0 ? clampFirstName(firstTokens[0]) : "";
    }
  }

  return "";
}

export function createAuditionSlateFilename(auditionNumber: unknown): string {
  const normalized = normalizeAuditionSlateNumber(auditionNumber);
  if (!normalized) {
    throw new Error("Audition number is required to generate an audition slate filename.");
  }

  const raw =
    typeof auditionNumber === "object" &&
    auditionNumber !== null &&
    "auditionNumber" in auditionNumber
      ? toCleanString(
          (auditionNumber as { auditionNumber?: unknown }).auditionNumber
        )
      : toCleanString(auditionNumber);

  const safeSegment = raw
    .replace(/^#+\s*/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_NUMBER_LENGTH)
    .replace(/-+$/g, "");

  if (!safeSegment) {
    throw new Error("Audition number is required to generate an audition slate filename.");
  }

  return `audition-slate-${safeSegment}.pdf`;
}

export async function buildAuditionSlatePdf(input: AuditionSlateInput): Promise<Uint8Array> {
  const numberText = normalizeAuditionSlateNumber(input?.auditionNumber);
  if (!numberText) {
    throw new Error("Audition number is required to generate an audition slate PDF.");
  }

  const displayName = formatAuditionSlateName({
    fullName: input?.fullName,
    firstName: input?.firstName,
    lastName: input?.lastName,
  });

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`AUDITION SLATE #${numberText}`);
  pdfDoc.setCreator("StageSuite");
  pdfDoc.setProducer("StageSuite");

  const page = pdfDoc.addPage([US_LETTER_WIDTH, US_LETTER_HEIGHT]);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const margin = 48;
  const contentWidth = US_LETTER_WIDTH - margin * 2;

  page.drawRectangle({
    x: margin,
    y: margin,
    width: contentWidth,
    height: US_LETTER_HEIGHT - margin * 2,
    borderColor: rgb(0.12, 0.14, 0.18),
    borderWidth: 3,
  });

  const headingText = "AUDITION";
  const headingSize = 28;
  const headingWidth = boldFont.widthOfTextAtSize(headingText, headingSize);
  page.drawText(headingText, {
    x: (US_LETTER_WIDTH - headingWidth) / 2,
    y: US_LETTER_HEIGHT - 120,
    size: headingSize,
    font: boldFont,
    color: rgb(0.25, 0.28, 0.34),
  });

  const maxNumberWidth = contentWidth - 48;
  let numberFontSize = 240;
  while (
    numberFontSize > 48 &&
    boldFont.widthOfTextAtSize(numberText, numberFontSize) > maxNumberWidth
  ) {
    numberFontSize -= 8;
  }

  const numberWidth = boldFont.widthOfTextAtSize(numberText, numberFontSize);
  const numberHeight = boldFont.heightAtSize(numberFontSize, { descender: false });
  const numberY = (US_LETTER_HEIGHT - numberHeight) / 2 + 20;

  page.drawText(numberText, {
    x: (US_LETTER_WIDTH - numberWidth) / 2,
    y: numberY,
    size: numberFontSize,
    font: boldFont,
    color: rgb(0.05, 0.06, 0.08),
  });

  if (displayName) {
    const maxNameWidth = contentWidth - 64;
    let nameFontSize = 48;
    while (
      nameFontSize > 18 &&
      regularFont.widthOfTextAtSize(displayName, nameFontSize) > maxNameWidth
    ) {
      nameFontSize -= 2;
    }

    const nameWidth = regularFont.widthOfTextAtSize(
      displayName,
      nameFontSize,
    );

    page.drawText(displayName, {
      x: (US_LETTER_WIDTH - nameWidth) / 2,
      y: margin + 72,
      size: nameFontSize,
      font: regularFont,
      color: rgb(0.05, 0.06, 0.08),
    });
  }

  return pdfDoc.save();
}
