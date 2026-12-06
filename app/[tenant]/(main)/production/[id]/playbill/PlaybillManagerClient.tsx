"use client";

import { useMemo, useState, useTransition } from "react";
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Printer,
  Save,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { saveDigitalPlaybillConfigAction } from "@/app/actions/digital-playbill";
import {
  assembleDigitalPlaybill,
  buildPlaybillPublicPath,
  type CastGroupingMode,
  type DigitalPlaybillConfig,
  type DigitalPlaybillInput,
  type DigitalPlaybillVisibility,
} from "@/app/lib/digital-playbill-helpers";
import {
  buildPrintPlaybillExportUrl,
  buildPrintPlaybillLayout,
  DEFAULT_PRINT_PLAYBILL_OPTIONS,
  PRINT_MARGIN_PRESETS,
  type PrintMarginPreset,
  type PrintPaperSize,
  type PrintPlaybillFormat,
  type PrintPlaybillOptions,
} from "@/app/lib/print-playbill-helpers";
import DigitalPlaybillView from "@/app/components/playbill/DigitalPlaybillView";

interface PlaybillManagerClientProps {
  tenant: string;
  productionId: number;
  input: DigitalPlaybillInput;
  initialConfig: DigitalPlaybillConfig;
}

const VISIBILITY_OPTIONS: Array<{
  key: keyof DigitalPlaybillVisibility;
  label: string;
  description: string;
}> = [
  {
    key: "showDirectorsNote",
    label: "Director's Note",
    description: "Display your welcome message above the program tabs.",
  },
  {
    key: "showCastList",
    label: "Cast List",
    description: "Show roles and cast assignments (with double-casting tracks).",
  },
  {
    key: "showCastBios",
    label: "Cast Bios",
    description: "Show performer bios and congrats ads.",
  },
  {
    key: "showHeadshots",
    label: "Performer Headshots",
    description: "Show photos when available (falls back to monogram initials).",
  },
  {
    key: "showMusicalNumbers",
    label: "Songs & Scenes",
    description: "Show the Act-by-Act musical numbers and scene synopsis.",
  },
  {
    key: "showCreativeTeam",
    label: "Creative & Production Team",
    description: "Show directors, designers, stage management, and crew credits.",
  },
  {
    key: "showAcknowledgments",
    label: "Sponsors & Acknowledgments",
    description: "Show special thanks and sponsor badges at the bottom.",
  },
];

export default function PlaybillManagerClient({
  tenant,
  productionId,
  input,
  initialConfig,
}: PlaybillManagerClientProps) {
  const [config, setConfig] = useState<DigitalPlaybillConfig>(initialConfig);
  const [sponsorsText, setSponsorsText] = useState(
    initialConfig.sponsors.join("\n")
  );
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [printOptions, setPrintOptions] = useState<PrintPlaybillOptions>(() => ({
    ...DEFAULT_PRINT_PLAYBILL_OPTIONS,
    includeHeadshots: initialConfig.visibility.showHeadshots,
  }));
  const [isPending, startTransition] = useTransition();

  const publicPath = buildPlaybillPublicPath(productionId);

  const draftConfig = useMemo<DigitalPlaybillConfig>(
    () => ({
      ...config,
      sponsors: sponsorsText
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    }),
    [config, sponsorsText]
  );

  const previewPlaybill = useMemo(
    () => assembleDigitalPlaybill(input, draftConfig),
    [input, draftConfig]
  );

  const printLayout = useMemo(
    () => buildPrintPlaybillLayout(previewPlaybill, printOptions),
    [previewPlaybill, printOptions]
  );

  const downloadPdfUrl = useMemo(
    () => buildPrintPlaybillExportUrl(tenant, productionId, printOptions, "attachment"),
    [tenant, productionId, printOptions]
  );

  const previewPdfUrl = useMemo(
    () => buildPrintPlaybillExportUrl(tenant, productionId, printOptions, "inline"),
    [tenant, productionId, printOptions]
  );

  const handleToggleVisibility = (key: keyof DigitalPlaybillVisibility) => {
    setConfig((prev) => ({
      ...prev,
      visibility: {
        ...prev.visibility,
        [key]: !prev.visibility[key],
      },
    }));
  };

  const handleCopyPublicUrl = async () => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "";
    const fullUrl = origin ? `${origin}${publicPath}` : publicPath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMessage({
        type: "error",
        text: `Copy failed. Share this URL directly: ${fullUrl}`,
      });
    }
  };

  const handleSave = () => {
    setStatusMessage(null);
    startTransition(async () => {
      const result = await saveDigitalPlaybillConfigAction({
        tenant,
        productionId,
        config: draftConfig,
      });
      if (result.success && result.config) {
        setConfig(result.config);
        setSponsorsText(result.config.sponsors.join("\n"));
        setStatusMessage({
          type: "success",
          text: "Digital playbill settings saved and published.",
        });
      } else {
        setStatusMessage({
          type: "error",
          text: result.error || "Could not save playbill settings.",
        });
      }
    });
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800 pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-amber-400 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              Digital Playbill Studio
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {input.title}
            </h1>
            <p className="text-sm text-zinc-400 mt-0.5">
              Customize patron-facing sections, notes, and cast ordering with live mobile preview.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPublicUrl}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  URL Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Patron URL
                </>
              )}
            </button>

            <a
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Public Playbill
            </a>

            <a
              href={downloadPdfUrl}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Export Print PDF
            </a>

            <button
              type="button"
              onClick={handleSave}
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-60 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {isPending ? "Saving..." : "Save & Publish"}
            </button>
          </div>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              statusMessage.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-red-500/40 bg-red-500/10 text-red-200"
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Controls & Copy Editors */}
          <div className="lg:col-span-7 space-y-6">
            {/* Public Share Link Bar */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Public Patron Path (No Login Required)
                </p>
                <p className="text-sm font-mono text-amber-300 truncate mt-0.5">
                  {publicPath}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-zinc-400 shrink-0">
                <span>{previewPlaybill.castSection.totalPerformers} Cast</span>
                <span>·</span>
                <span>{previewPlaybill.programSection.totalEntries} Scenes/Songs</span>
                <span>·</span>
                <span>{previewPlaybill.crewSection.totalMembers} Crew</span>
              </div>
            </div>

            {/* Section Visibility Toggles */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-white">
                  Section Visibility
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {VISIBILITY_OPTIONS.map((opt) => {
                  const enabled = config.visibility[opt.key];
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        enabled
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-zinc-800 bg-zinc-950/50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => handleToggleVisibility(opt.key)}
                        className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          {opt.label}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                          {opt.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Cast Grouping Mode */}
              <div className="pt-2 border-t border-zinc-800">
                <label
                  htmlFor="cast-grouping-mode"
                  className="block text-xs font-semibold text-zinc-300 mb-1.5"
                >
                  Cast List Grouping
                </label>
                <select
                  id="cast-grouping-mode"
                  value={config.castGroupingMode}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      castGroupingMode: e.target.value as CastGroupingMode,
                    }))
                  }
                  className="w-full sm:w-80 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                >
                  <option value="tier">
                    Grouped by Tier (Principal / Supporting / Ensemble)
                  </option>
                  <option value="billing">Single List (Order of Billing)</option>
                  <option value="alphabetical">Alphabetical by Role</option>
                </select>
              </div>
            </section>

            {/* Show Info & Director's Note */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white">
                Director&apos;s Note &amp; Show Details
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="runtime-note"
                    className="block text-xs font-medium text-zinc-300 mb-1"
                  >
                    Runtime Note (optional)
                  </label>
                  <input
                    id="runtime-note"
                    type="text"
                    value={config.runtimeNote}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, runtimeNote: e.target.value }))
                    }
                    placeholder="e.g., Approx. 2 hours"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="intermission-note"
                    className="block text-xs font-medium text-zinc-300 mb-1"
                  >
                    Intermission Note (optional)
                  </label>
                  <input
                    id="intermission-note"
                    type="text"
                    value={config.intermissionNote}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        intermissionNote: e.target.value,
                      }))
                    }
                    placeholder="e.g., Includes one 15-minute intermission"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="directors-note"
                  className="block text-xs font-medium text-zinc-300 mb-1"
                >
                  Director&apos;s Note
                </label>
                <textarea
                  id="directors-note"
                  rows={5}
                  value={config.directorsNote}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, directorsNote: e.target.value }))
                  }
                  placeholder="Welcome patrons to tonight's performance..."
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="directors-note-author"
                  className="block text-xs font-medium text-zinc-300 mb-1"
                >
                  Note Signature / Author
                </label>
                <input
                  id="directors-note-author"
                  type="text"
                  value={config.directorsNoteAuthor}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      directorsNoteAuthor: e.target.value,
                    }))
                  }
                  placeholder="e.g., Jane Smith, Director"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </section>

            {/* Acknowledgments & Sponsors */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white">
                Acknowledgments &amp; Sponsors
              </h2>

              <div>
                <label
                  htmlFor="acknowledgments"
                  className="block text-xs font-medium text-zinc-300 mb-1"
                >
                  Special Thanks / Acknowledgments
                </label>
                <textarea
                  id="acknowledgments"
                  rows={4}
                  value={config.acknowledgments}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      acknowledgments: e.target.value,
                    }))
                  }
                  placeholder="Thank you to our parent volunteers, venue partners, and donors..."
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sponsors-list"
                  className="block text-xs font-medium text-zinc-300 mb-1"
                >
                  Sponsors (one per line)
                </label>
                <textarea
                  id="sponsors-list"
                  rows={3}
                  value={sponsorsText}
                  onChange={(e) => setSponsorsText(e.target.value)}
                  placeholder={"Local Arts Council\nMain Street Bakery\nCommunity Foundation"}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </section>

            {/* Print-Ready PDF Export (Milestone F2) */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Printer className="w-4 h-4 text-amber-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Print-Ready PDF Playbill Export
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
                  <BookOpen className="w-3 h-3 text-amber-400" />
                  {printLayout.totalPageCount}{" "}
                  {printLayout.totalPageCount === 1 ? "page" : "pages"}
                  {printLayout.options.format === "saddle-stitch-booklet"
                    ? ` · ${printLayout.sheetCount} ${
                        printLayout.sheetCount === 1 ? "sheet" : "sheets"
                      }`
                    : ""}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="print-format"
                    className="block text-xs font-medium text-zinc-300 mb-1"
                  >
                    Print Format
                  </label>
                  <select
                    id="print-format"
                    value={printOptions.format}
                    onChange={(e) => {
                      const nextFormat = e.target.value as PrintPlaybillFormat;
                      setPrintOptions((prev) => ({
                        ...prev,
                        format: nextFormat,
                        paperSize:
                          nextFormat === "saddle-stitch-booklet"
                            ? "half-letter"
                            : prev.paperSize,
                      }));
                    }}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="saddle-stitch-booklet">
                      Saddle-Stitch Booklet (2-up 11&quot; × 8.5&quot; folded)
                    </option>
                    <option value="standard">
                      Standard Sequential Pages (5.5&quot; × 8.5&quot; / Letter)
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="print-margin-preset"
                    className="block text-xs font-medium text-zinc-300 mb-1"
                  >
                    Trim &amp; Margin Preset
                  </label>
                  <select
                    id="print-margin-preset"
                    value={printOptions.marginPreset}
                    onChange={(e) =>
                      setPrintOptions((prev) => ({
                        ...prev,
                        marginPreset: e.target.value as PrintMarginPreset,
                      }))
                    }
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                  >
                    {(Object.keys(PRINT_MARGIN_PRESETS) as PrintMarginPreset[]).map(
                      (presetKey) => (
                        <option key={presetKey} value={presetKey}>
                          {PRINT_MARGIN_PRESETS[presetKey].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                {printOptions.format === "standard" && (
                  <div>
                    <label
                      htmlFor="print-paper-size"
                      className="block text-xs font-medium text-zinc-300 mb-1"
                    >
                      Paper Size
                    </label>
                    <select
                      id="print-paper-size"
                      value={printOptions.paperSize}
                      onChange={(e) =>
                        setPrintOptions((prev) => ({
                          ...prev,
                          paperSize: e.target.value as PrintPaperSize,
                        }))
                      }
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                    >
                      <option value="half-letter">
                        Half-Letter (5.5&quot; × 8.5&quot;)
                      </option>
                      <option value="letter">US Letter (8.5&quot; × 11&quot;)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printOptions.includeHeadshots}
                    onChange={(e) =>
                      setPrintOptions((prev) => ({
                        ...prev,
                        includeHeadshots: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                  />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Include Headshots
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Uncheck to save ink and show crisp monogram initials.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printOptions.inkSavingBw}
                    onChange={(e) =>
                      setPrintOptions((prev) => ({
                        ...prev,
                        inkSavingBw: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                  />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Ink-Saving B&amp;W Copy
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      High-contrast grayscale optimized for B&amp;W copiers.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printOptions.includeQrCode}
                    onChange={(e) =>
                      setPrintOptions((prev) => ({
                        ...prev,
                        includeQrCode: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                  />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Live Mobile Playbill QR Code
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Prints a scannable QR &amp; link on the back cover.
                    </p>
                  </div>
                </label>

                {printOptions.format === "saddle-stitch-booklet" && (
                  <label className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={printOptions.showCropMarks}
                      onChange={(e) =>
                        setPrintOptions((prev) => ({
                          ...prev,
                          showCropMarks: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                    />
                    <div>
                      <p className="text-xs font-semibold text-white">
                        Fold &amp; Trim Guides
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Adds subtle spine fold and corner trim tick marks.
                      </p>
                    </div>
                  </label>
                )}
              </div>

              {/* Imposition & Print Summary */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2">
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {printLayout.printingInstructions}
                </p>
                {printLayout.imposition && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {printLayout.imposition.sheets.map((sheet) => (
                      <span
                        key={sheet.sheetIndex}
                        className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-mono text-zinc-400"
                      >
                        Sheet {sheet.sheetIndex}: F[{sheet.front[0] ?? "–"},
                        {sheet.front[1] ?? "–"}] / B[{sheet.back[0] ?? "–"},
                        {sheet.back[1] ?? "–"}]
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-zinc-500">
                  Tip: Click &ldquo;Save &amp; Publish&rdquo; before exporting so recent text or visibility edits appear in your PDF.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={downloadPdfUrl}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Print PDF
                </a>
                <a
                  href={previewPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Preview PDF in Browser
                </a>
              </div>
            </section>
          </div>

          {/* Right Column: Live Mobile Preview */}
          <div className="lg:col-span-5 lg:sticky lg:top-6">
            <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-3 shadow-2xl">
              <div className="flex items-center justify-between px-2 pb-2.5 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
                  <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                  Live Mobile Preview
                </span>
                <span className="text-[11px] text-zinc-500">Patron View</span>
              </div>
              <div className="h-[720px] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 custom-scrollbar">
                <DigitalPlaybillView playbill={previewPlaybill} embedded />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
