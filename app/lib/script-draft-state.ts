import type {
  ShowScriptDocument,
} from "../../src/types/script.ts";
import {
  generateNextScriptElementId,
  insertScriptElementInDocument,
  updateScriptElementInDocument,
  type InsertScriptElementOptions,
  type NewScriptElement,
  type ScriptElementEditablePatch,
} from "./script-document-editing.ts";

export const MAX_SCRIPT_DRAFT_HISTORY = 50;

export interface ScriptBlockKey {
  sceneId: string;
  elementId: string;
}

export interface ScriptDraftState {
  baseDocument: ShowScriptDocument;
  draftDocument: ShowScriptDocument;
  history: readonly ShowScriptDocument[];
  editingBlock: ScriptBlockKey | null;
}

export function createScriptDraftState(
  document: ShowScriptDocument
): ScriptDraftState {
  return {
    baseDocument: document,
    draftDocument: document,
    history: [],
    editingBlock: null,
  };
}

function appendHistory(
  history: readonly ShowScriptDocument[],
  document: ShowScriptDocument
): readonly ShowScriptDocument[] {
  const next = [...history, document];

  return next.length >
    MAX_SCRIPT_DRAFT_HISTORY
    ? next.slice(
        next.length -
          MAX_SCRIPT_DRAFT_HISTORY
      )
    : next;
}

function applyDraftDocument(
  state: ScriptDraftState,
  document: ShowScriptDocument,
  editingBlock: ScriptBlockKey | null =
    state.editingBlock
): ScriptDraftState {
  if (document === state.draftDocument) {
    return state;
  }

  return {
    ...state,
    draftDocument: document,
    history: appendHistory(
      state.history,
      state.draftDocument
    ),
    editingBlock,
  };
}

export function isScriptDraftDirty(
  state: ScriptDraftState
): boolean {
  return (
    state.draftDocument !==
    state.baseDocument
  );
}

export function setScriptDraftEditingBlock(
  state: ScriptDraftState,
  editingBlock: ScriptBlockKey | null
): ScriptDraftState {
  if (
    state.editingBlock?.sceneId ===
      editingBlock?.sceneId &&
    state.editingBlock?.elementId ===
      editingBlock?.elementId
  ) {
    return state;
  }

  return {
    ...state,
    editingBlock,
  };
}

export function updateScriptDraftElement(
  state: ScriptDraftState,
  sceneId: string,
  elementId: string,
  patch: ScriptElementEditablePatch
): ScriptDraftState {
  const updated =
    updateScriptElementInDocument(
      state.draftDocument,
      sceneId,
      elementId,
      patch
    );

  return applyDraftDocument(
    state,
    updated,
    {
      sceneId,
      elementId,
    }
  );
}

export function insertScriptDraftElement(
  state: ScriptDraftState,
  sceneId: string,
  input: NewScriptElement,
  options: InsertScriptElementOptions = {}
): ScriptDraftState {
  const elementId =
    input.id?.trim() ||
    generateNextScriptElementId(
      state.draftDocument,
      sceneId
    );

  const updated =
    insertScriptElementInDocument(
      state.draftDocument,
      sceneId,
      {
        ...input,
        id: elementId,
      },
      options
    );

  return applyDraftDocument(
    state,
    updated,
    {
      sceneId,
      elementId,
    }
  );
}

export function undoScriptDraft(
  state: ScriptDraftState
): ScriptDraftState {
  if (state.history.length === 0) {
    return state;
  }

  const previous =
    state.history[
      state.history.length - 1
    ];

  return {
    ...state,
    draftDocument: previous,
    history: state.history.slice(0, -1),
    editingBlock: null,
  };
}

export function resetScriptDraft(
  state: ScriptDraftState
): ScriptDraftState {
  if (
    !isScriptDraftDirty(state) &&
    state.history.length === 0 &&
    state.editingBlock === null
  ) {
    return state;
  }

  return {
    baseDocument: state.baseDocument,
    draftDocument: state.baseDocument,
    history: [],
    editingBlock: null,
  };
}

export function acceptScriptDraftAsBase(
  state: ScriptDraftState
): ScriptDraftState {
  return {
    baseDocument: state.draftDocument,
    draftDocument: state.draftDocument,
    history: [],
    editingBlock: null,
  };
}

export function replaceScriptDraftSource(
  document: ShowScriptDocument
): ScriptDraftState {
  return createScriptDraftState(document);
}
