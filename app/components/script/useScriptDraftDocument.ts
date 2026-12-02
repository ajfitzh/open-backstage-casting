"use client";

import {
  useCallback,
  useState,
} from "react";
import type {
  ShowScriptDocument,
} from "@/src/types/script";
import {
  acceptScriptDraftAsBase,
  createScriptDraftState,
  insertScriptDraftElement,
  isScriptDraftDirty,
  resetScriptDraft,
  setScriptDraftEditingBlock,
  undoScriptDraft,
  updateScriptDraftElement,
  type ScriptBlockKey,
  type ScriptDraftState,
} from "@/app/lib/script-draft-state";
import type {
  InsertScriptElementOptions,
  NewScriptElement,
  ScriptElementEditablePatch,
} from "@/app/lib/script-document-editing";

interface ScriptDraftContainer {
  source: ShowScriptDocument | null;
  state: ScriptDraftState | null;
}

export interface UseScriptDraftDocumentResult {
  document: ShowScriptDocument | null;
  editingBlock: ScriptBlockKey | null;
  isDirty: boolean;
  canUndo: boolean;
  startEditing: (
    block: ScriptBlockKey
  ) => void;
  stopEditing: () => void;
  updateElement: (
    sceneId: string,
    elementId: string,
    patch: ScriptElementEditablePatch
  ) => void;
  insertElement: (
    sceneId: string,
    input: NewScriptElement,
    options?: InsertScriptElementOptions
  ) => void;
  undo: () => void;
  reset: () => void;
  acceptAsBase: () => void;
}

function createContainer(
  source: ShowScriptDocument | null
): ScriptDraftContainer {
  return {
    source,
    state: source
      ? createScriptDraftState(source)
      : null,
  };
}

export function useScriptDraftDocument(
  source: ShowScriptDocument | null
): UseScriptDraftDocumentResult {
  const [stored, setStored] =
    useState<ScriptDraftContainer>(
      () => createContainer(source)
    );

  let current = stored;

  // Reset local draft state when the server-provided source document changes.
  // Conditional render-time adjustment avoids an extra stale render and does
  // not use an effect to mirror props into state.
  if (stored.source !== source) {
    current = createContainer(source);
    setStored(current);
  }

  const transition = useCallback(
    (
      update: (
        state: ScriptDraftState
      ) => ScriptDraftState
    ) => {
      setStored((previous) => {
        if (!previous.state) {
          return previous;
        }

        const nextState = update(
          previous.state
        );

        if (
          nextState === previous.state
        ) {
          return previous;
        }

        return {
          ...previous,
          state: nextState,
        };
      });
    },
    []
  );

  const startEditing = useCallback(
    (block: ScriptBlockKey) => {
      transition((state) =>
        setScriptDraftEditingBlock(
          state,
          block
        )
      );
    },
    [transition]
  );

  const stopEditing = useCallback(() => {
    transition((state) =>
      setScriptDraftEditingBlock(
        state,
        null
      )
    );
  }, [transition]);

  const updateElement = useCallback(
    (
      sceneId: string,
      elementId: string,
      patch: ScriptElementEditablePatch
    ) => {
      transition((state) =>
        updateScriptDraftElement(
          state,
          sceneId,
          elementId,
          patch
        )
      );
    },
    [transition]
  );

  const insertElement = useCallback(
    (
      sceneId: string,
      input: NewScriptElement,
      options: InsertScriptElementOptions = {}
    ) => {
      transition((state) =>
        insertScriptDraftElement(
          state,
          sceneId,
          input,
          options
        )
      );
    },
    [transition]
  );

  const undo = useCallback(() => {
    transition(undoScriptDraft);
  }, [transition]);

  const reset = useCallback(() => {
    transition(resetScriptDraft);
  }, [transition]);

  const acceptAsBase = useCallback(() => {
    transition(acceptScriptDraftAsBase);
  }, [transition]);

  return {
    document:
      current.state?.draftDocument ??
      source,
    editingBlock:
      current.state?.editingBlock ??
      null,
    isDirty: current.state
      ? isScriptDraftDirty(
          current.state
        )
      : false,
    canUndo:
      (current.state?.history.length ??
        0) > 0,
    startEditing,
    stopEditing,
    updateElement,
    insertElement,
    undo,
    reset,
    acceptAsBase,
  };
}
