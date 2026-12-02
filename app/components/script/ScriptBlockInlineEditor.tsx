"use client";

import {
  useState,
} from "react";
import {
  Check,
  X,
} from "lucide-react";
import type {
  ScriptCharacter,
  ScriptElement,
  ScriptElementPresentation,
  ScriptElementType,
} from "@/src/types/script";
import type {
  ScriptElementEditablePatch,
} from "@/app/lib/script-document-editing";
import ScriptCharacterMultiSelect from "./ScriptCharacterMultiSelect";

interface ScriptBlockInlineEditorProps {
  element: ScriptElement;
  characters: readonly ScriptCharacter[];
  onSave: (
    patch: ScriptElementEditablePatch
  ) => void;
  onCancel: () => void;
}

const EDITABLE_ELEMENT_TYPES: ReadonlyArray<{
  value: ScriptElementType;
  label: string;
}> = [
  {
    value: "dialogue",
    label: "Dialogue",
  },
  {
    value: "lyric",
    label: "Lyric",
  },
  {
    value: "stage_direction",
    label: "Stage Direction",
  },
  {
    value: "musical_cue",
    label: "Musical Cue",
  },
  {
    value: "song",
    label: "Song Header",
  },
  {
    value: "cue",
    label: "Cue",
  },
  {
    value: "vamp",
    label: "Vamp",
  },
  {
    value: "underscore",
    label: "Underscore",
  },
  {
    value: "transition",
    label: "Transition",
  },
];

function parsePageNumber(
  value: string
): number | undefined {
  const trimmed = value.trim();

  if (!trimmed) return undefined;

  const parsed = Number(trimmed);

  return Number.isInteger(parsed) &&
    parsed > 0
    ? parsed
    : undefined;
}

export default function ScriptBlockInlineEditor({
  element,
  characters,
  onSave,
  onCancel,
}: ScriptBlockInlineEditorProps) {
  const [elementType, setElementType] =
    useState<ScriptElementType>(
      element.type
    );

  const [text, setText] = useState(
    element.text
  );

  const [parenthetical, setParenthetical] =
    useState(
      element.parenthetical || ""
    );

  const [pageNumber, setPageNumber] =
    useState(
      element.pageNumber === undefined
        ? ""
        : String(element.pageNumber)
    );

  const [
    selectedCharacterIds,
    setSelectedCharacterIds,
  ] = useState<readonly string[]>(
    element.characterIds || []
  );

  const [frontMatter, setFrontMatter] =
    useState(
      Boolean(
        element.presentation?.frontMatter
      )
    );

  const [tocNoise, setTocNoise] =
    useState(
      Boolean(
        element.presentation?.tocNoise
      )
    );

  const [error, setError] =
    useState<string | null>(null);

  const handleSave = () => {
    if (!text.trim()) {
      setError(
        "Script block text cannot be blank."
      );
      return;
    }

    const parsedPageNumber =
      parsePageNumber(pageNumber);

    if (
      pageNumber.trim() &&
      parsedPageNumber === undefined
    ) {
      setError(
        "Page number must be a positive whole number."
      );
      return;
    }

    const existingPresentation =
      (element.presentation ||
        {}) as ScriptElementPresentation &
        Record<string, unknown>;

    const presentation =
      element.presentation ||
      frontMatter ||
      tocNoise
        ? {
            ...existingPresentation,
            frontMatter,
            tocNoise,
          }
        : undefined;

    onSave({
      type: elementType,

      // Preserve entered authored whitespace while requiring nonblank content.
      text,

      characterIds:
        selectedCharacterIds.length > 0
          ? [...selectedCharacterIds]
          : undefined,

      parenthetical:
        parenthetical.trim()
          ? parenthetical
          : undefined,

      pageNumber: parsedPageNumber,

      presentation,
    });
  };

  return (
    <div
      data-testid={`script-inline-editor-${element.id}`}
      className="rounded-2xl border border-blue-400/50 bg-blue-950/20 p-4 space-y-4 shadow-lg"
      onClick={(event) =>
        event.stopPropagation()
      }
      onKeyDown={(event) => {
        event.stopPropagation();

        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-300">
            Editing Script Block
          </p>

          <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
            {element.id}
          </p>
        </div>

        <button
          type="button"
          data-stop-popover="true"
          data-testid="script-inline-cancel"
          onClick={onCancel}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-300 hover:bg-zinc-800 hover:text-white"
        >
          <X size={14} />
          Cancel
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <label className="space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            Block Type
          </span>

          <select
            data-testid="script-inline-type"
            value={elementType}
            onChange={(event) => {
              setElementType(
                event.target
                  .value as ScriptElementType
              );

              setError(null);
            }}
            className="w-full min-h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-blue-400"
          >
            {EDITABLE_ELEMENT_TYPES.map(
              (option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              )
            )}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            Page
          </span>

          <input
            data-testid="script-inline-page"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={pageNumber}
            onChange={(event) => {
              setPageNumber(
                event.target.value
              );

              setError(null);
            }}
            className="w-full min-h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-400"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
          Script Text
        </span>

        <textarea
          data-testid="script-inline-text"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          rows={4}
          autoFocus
          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm leading-relaxed text-white outline-none focus:border-blue-400 resize-y"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
          Parenthetical or Actor Note
        </span>

        <input
          data-testid="script-inline-parenthetical"
          type="text"
          value={parenthetical}
          onChange={(event) => {
            setParenthetical(
              event.target.value
            );

            setError(null);
          }}
          placeholder="Optional"
          className="w-full min-h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-400"
        />
      </label>

      <ScriptCharacterMultiSelect
        characters={characters}
        selectedCharacterIds={
          selectedCharacterIds
        }
        onChange={
          setSelectedCharacterIds
        }
      />

      <div className="flex flex-wrap gap-4 rounded-xl border border-white/10 bg-zinc-950/60 p-3">
        <label className="inline-flex min-h-10 items-center gap-2 text-xs font-bold text-zinc-300">
          <input
            data-testid="script-inline-front-matter"
            type="checkbox"
            checked={frontMatter}
            onChange={(event) =>
              setFrontMatter(
                event.target.checked
              )
            }
            className="h-4 w-4 accent-blue-500"
          />
          Front Matter
        </label>

        <label className="inline-flex min-h-10 items-center gap-2 text-xs font-bold text-zinc-300">
          <input
            data-testid="script-inline-toc-noise"
            type="checkbox"
            checked={tocNoise}
            onChange={(event) =>
              setTocNoise(
                event.target.checked
              )
            }
            className="h-4 w-4 accent-blue-500"
          />
          Table-of-Contents Noise
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs font-bold text-red-200"
        >
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          data-stop-popover="true"
          data-testid="script-inline-save"
          onClick={handleSave}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white hover:bg-blue-500"
        >
          <Check size={15} />
          Apply Edit
        </button>
      </div>
    </div>
  );
}
