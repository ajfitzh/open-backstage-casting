import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFamilyProfileStudentHref,
  buildKidBlockingHref,
  buildWebcalUrl,
  CALENDAR_COPY_INSTRUCTIONS,
  CAST_BIO_HELPER_CAPTION,
  CONGRATS_AD_HELPER_CAPTION,
  formatPhoneNumberInput,
  getCameraPermissionGuidance,
  isPreviewableImageType,
  normalizeDateOfBirthInput,
  parseLegacyEmergencyContact,
  parseTargetStudentIdFromLocation,
  QR_PASS_SUBTITLE,
  resolveAttachmentContentDisposition,
  resolveBlockingFocusForViewer,
  validateAuditionPerformanceStep,
  validateDateOfBirth,
  validateEmergencyContactPhone,
} from "../../app/lib/parent-qa-helpers.ts";

describe("parent-qa-helpers", () => {
  describe("Kid-specific blocking focus (#5)", () => {
    const cast = [
      { personId: 101, name: "Sam Fitz" },
      { personId: 205, name: "Alex Rivera" },
    ];
    const householdMembers = [
      { id: 101, name: "Sam Fitz", firstName: "Sam" },
      { id: 102, name: "Maya Fitz", firstName: "Maya" },
    ];

    it("builds kid-specific blocking links with studentId query param", () => {
      assert.equal(buildKidBlockingHref(42, 101), "/production/42/blocking?studentId=101");
      assert.equal(buildKidBlockingHref(42, null), "/production/42/blocking");
    });

    it("highlights only the requested cast child when cast in the show", () => {
      const res = resolveBlockingFocusForViewer({
        requestedStudentId: 101,
        cast,
        householdMembers,
      });
      assert.deepEqual(res.highlightedPersonIds, [101]);
      assert.equal(res.focusBanner, null);
      assert.equal(res.focusedStudentName, "Sam");
    });

    it("does not silently redirect Maya to Sam: shows explicit fallback banner when Maya is not cast", () => {
      const res = resolveBlockingFocusForViewer({
        requestedStudentId: 102,
        cast,
        householdMembers,
      });
      assert.deepEqual(res.highlightedPersonIds, [101]);
      assert.equal(res.focusedStudentName, null);
      assert.deepEqual(res.focusBanner, {
        tone: "warning",
        message: "Maya isn't cast in this show yet — showing Sam's blocking.",
      });
    });

    it("shows general blocking notice when neither the requested child nor any sibling is cast", () => {
      const res = resolveBlockingFocusForViewer({
        requestedStudentId: 102,
        cast: [{ personId: 205, name: "Alex Rivera" }],
        householdMembers,
      });
      assert.deepEqual(res.highlightedPersonIds, []);
      assert.deepEqual(res.focusBanner, {
        tone: "info",
        message: "Maya isn't cast in this show yet — viewing general show blocking.",
      });
    });

    it("preserves household-wide highlighting when no specific studentId is requested", () => {
      const res = resolveBlockingFocusForViewer({
        requestedStudentId: null,
        cast,
        householdMembers,
      });
      assert.deepEqual(res.highlightedPersonIds, [101]);
      assert.equal(res.focusBanner, null);
    });
  });

  describe("Family profile auto-scroll target (#10)", () => {
    it("builds deep-link URLs with query param and #student-<id> hash", () => {
      assert.equal(
        buildFamilyProfileStudentHref(101),
        "/settings/family?student=101#student-101"
      );
    });

    it("parses target student ID from hash or query string", () => {
      assert.equal(parseTargetStudentIdFromLocation("#student-101", ""), "101");
      assert.equal(parseTargetStudentIdFromLocation("student-42", ""), "42");
      assert.equal(parseTargetStudentIdFromLocation("", "?student=101"), "101");
      assert.equal(parseTargetStudentIdFromLocation("", "?studentId=88"), "88");
      assert.equal(
        parseTargetStudentIdFromLocation("#student-101", "?student=999"),
        "101"
      );
      assert.equal(parseTargetStudentIdFromLocation("#other", "?tab=family"), null);
    });
  });

  describe("Inline photo preview & Content-Disposition (#13)", () => {
    it("identifies safe raster photos as inline-previewable and rejects SVGs/PDFs", () => {
      assert.equal(isPreviewableImageType("image/jpeg", "photo.jpg"), true);
      assert.equal(isPreviewableImageType("image/png; charset=utf-8", "headshot.png"), true);
      assert.equal(isPreviewableImageType("image/webp", "cast.webp"), true);
      assert.equal(isPreviewableImageType("", "headshot.JPG"), true);
      assert.equal(isPreviewableImageType("image/svg+xml", "icon.svg"), false);
      assert.equal(isPreviewableImageType("application/pdf", "waiver.pdf"), false);
    });

    it("returns Content-Disposition: inline for photos unless download is forced", () => {
      assert.equal(
        resolveAttachmentContentDisposition({
          contentType: "image/jpeg",
          fileName: "sam-headshot.jpg",
          forceDownload: false,
        }),
        'inline; filename="sam-headshot.jpg"'
      );
      assert.equal(
        resolveAttachmentContentDisposition({
          contentType: "image/jpeg",
          fileName: "sam-headshot.jpg",
          forceDownload: true,
        }),
        'attachment; filename="sam-headshot.jpg"'
      );
      assert.equal(
        resolveAttachmentContentDisposition({
          contentType: "application/pdf",
          fileName: "callsheet.pdf",
          forceDownload: false,
        }),
        'attachment; filename="callsheet.pdf"'
      );
      assert.equal(
        resolveAttachmentContentDisposition({
          contentType: "image/svg+xml",
          fileName: "vector.svg",
          forceDownload: false,
        }),
        'attachment; filename="vector.svg"'
      );
    });
  });

  describe("QR Pass copy (#2), .ics subscription (#3), and Bio/Ad captions (#4)", () => {
    it("converts https/http calendar feed paths into webcal:// subscription URLs", () => {
      assert.equal(
        buildWebcalUrl(
          "https://cytfred.open-backstage.org",
          "/api/calendar?tenant=cytfred&productionId=9&token=abc"
        ),
        "webcal://cytfred.open-backstage.org/api/calendar?tenant=cytfred&productionId=9&token=abc"
      );
      assert.equal(
        buildWebcalUrl("http://localhost:3000", "/api/calendar?tenant=demo"),
        "webcal://localhost:3000/api/calendar?tenant=demo"
      );
    });

    it("exposes clear parent-facing helper copy constants", () => {
      assert.match(QR_PASS_SUBTITLE, /drop-off and pick-up/i);
      assert.match(CALENDAR_COPY_INSTRUCTIONS, /Apple Calendar/i);
      assert.match(CALENDAR_COPY_INSTRUCTIONS, /Google Calendar/i);
      assert.match(CAST_BIO_HELPER_CAPTION, /printed program/i);
      assert.match(CONGRATS_AD_HELPER_CAPTION, /show playbill/i);
    });
  });

  describe("iPad/Safari camera permission guidance (#6, #7, #8)", () => {
    it("maps NotAllowedError to browser settings guidance with native fallback copy", () => {
      const guidance = getCameraPermissionGuidance({ name: "NotAllowedError" });
      assert.equal(guidance.code, "denied");
      assert.match(guidance.title, /blocked/i);
      assert.match(guidance.message, /Take Photo or Choose from Library/i);
    });

    it("maps NotFoundError to missing camera guidance with native fallback copy", () => {
      const guidance = getCameraPermissionGuidance({ name: "NotFoundError" });
      assert.equal(guidance.code, "not_found");
      assert.match(guidance.message, /Take Photo or Choose from Library/i);
    });

    it("maps unsupported browsers cleanly", () => {
      const guidance = getCameraPermissionGuidance({ name: "UnsupportedError" });
      assert.equal(guidance.code, "unsupported");
      assert.match(guidance.message, /Take Photo or Choose from Library/i);
    });
  });

  describe("Audition backing track fallback (#6)", () => {
    it("allows registering without an MP3 when trackDeferred is checked", () => {
      const errors = validateAuditionPerformanceStep({
        usePresetSong: false,
        songTitle: "",
        musicFileName: "",
        trackDeferred: true,
      });
      assert.deepEqual(errors, {});
    });

    it("allows built-in Happy Birthday / House Accompaniment presets with no uploaded file", () => {
      const errors = validateAuditionPerformanceStep({
        usePresetSong: true,
        songTitle: "Happy Birthday (House Accompaniment)",
        musicFileName: "",
        trackDeferred: false,
      });
      assert.deepEqual(errors, {});
    });

    it("prompts for track, link, preset, or deferred checkbox when custom mode is blank", () => {
      const errors = validateAuditionPerformanceStep({
        usePresetSong: false,
        songTitle: "On My Own",
        musicFileName: "",
        trackDeferred: false,
      });
      assert.ok(errors.musicFile);
      assert.match(errors.musicFile, /upload my track later/i);
    });
  });

  describe("Date of Birth normalization & validation (#8, #11)", () => {
    it("normalizes ISO, US dates, and Not Set sentinel", () => {
      assert.equal(normalizeDateOfBirthInput("2012-05-14"), "2012-05-14");
      assert.equal(normalizeDateOfBirthInput("2012-05-14T00:00:00Z"), "2012-05-14");
      assert.equal(normalizeDateOfBirthInput("5/4/2012"), "2012-05-04");
      assert.equal(normalizeDateOfBirthInput("Not Set"), "");
      assert.equal(normalizeDateOfBirthInput(""), "");
    });

    it("rejects future dates and invalid calendar dates while permitting empty/valid DoBs", () => {
      const fixedNow = new Date("2026-06-01T00:00:00Z");
      assert.deepEqual(validateDateOfBirth("", fixedNow), { ok: true, value: "" });
      assert.deepEqual(validateDateOfBirth("2011-09-22", fixedNow), {
        ok: true,
        value: "2011-09-22",
      });
      assert.equal(validateDateOfBirth("2099-01-01", fixedNow).ok, false);
      assert.equal(validateDateOfBirth("2015-02-30", fixedNow).ok, false);
    });
  });

  describe("Split emergency contact name & phone (#9)", () => {
    it("formats US phone numbers progressively and validates 10-digit numbers", () => {
      assert.equal(formatPhoneNumberInput("5551234567"), "(555) 123-4567");
      assert.equal(formatPhoneNumberInput("15551234567"), "(555) 123-4567");
      assert.equal(formatPhoneNumberInput("555123"), "(555) 123");
      assert.deepEqual(validateEmergencyContactPhone("5551234567"), {
        ok: true,
        formatted: "(555) 123-4567",
      });
      assert.deepEqual(validateEmergencyContactPhone(""), { ok: true, formatted: "" });
      assert.equal(validateEmergencyContactPhone("555-12").ok, false);
    });

    it("parses legacy combined emergency contact strings cleanly while preserving split columns", () => {
      assert.deepEqual(parseLegacyEmergencyContact("Jane Doe - (555) 123-4567", null), {
        name: "Jane Doe",
        phone: "(555) 123-4567",
      });
      assert.deepEqual(parseLegacyEmergencyContact("Mom • 540-555-0199", ""), {
        name: "Mom",
        phone: "(540) 555-0199",
      });
      assert.deepEqual(parseLegacyEmergencyContact("Jane Doe", "5559876543"), {
        name: "Jane Doe",
        phone: "(555) 987-6543",
      });
      assert.deepEqual(parseLegacyEmergencyContact("Uncle Bob", ""), {
        name: "Uncle Bob",
        phone: "",
      });
    });
  });
});
