import {
  describe,
  it,
} from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  MAX_SCRIPT_DRAFT_HISTORY,
  acceptScriptDraftAsBase,
  createScriptDraftState,
  insertScriptDraftElement,
  isScriptDraftDirty,
  resetScriptDraft,
  setScriptDraftEditingBlock,
  undoScriptDraft,
  updateScriptDraftElement,
} from "../../app/lib/script-draft-state.ts";
import type {
  ShowScriptDocument,
} from "../../src/types/script.ts";

async function loadTemplate(): Promise<ShowScriptDocument> {
  const raw = await readFile(
    path.join(
      process.cwd(),
      "src",
      "data",
      "scripts",
      "charlie-brown-christmas.template.json"
    ),
    "utf8"
  );

  return JSON.parse(
    raw
  ) as ShowScriptDocument;
}

describe("script draft initialization", () => {
  it("starts clean with no history or active editor", async () => {
    const document = await loadTemplate();
    const state =
      createScriptDraftState(document);

    assert.equal(
      state.baseDocument,
      document
    );

    assert.equal(
      state.draftDocument,
      document
    );

    assert.deepEqual(state.history, []);
    assert.equal(state.editingBlock, null);
    assert.equal(
      isScriptDraftDirty(state),
      false
    );
  });

  it("can change the active editor without marking the draft dirty", async () => {
    const document = await loadTemplate();
    const state =
      createScriptDraftState(document);

    const editing =
      setScriptDraftEditingBlock(
        state,
        {
          sceneId: "act1-sc1",
          elementId: "sc1-el003",
        }
      );

    assert.deepEqual(
      editing.editingBlock,
      {
        sceneId: "act1-sc1",
        elementId: "sc1-el003",
      }
    );

    assert.equal(
      isScriptDraftDirty(editing),
      false
    );

    assert.deepEqual(editing.history, []);
  });
});

describe("script draft updates", () => {
  it("updates immutably and records undo history", async () => {
    const document = await loadTemplate();
    const state =
      createScriptDraftState(document);

    const updated =
      updateScriptDraftElement(
        state,
        "act1-sc1",
        "sc1-el003",
        {
          text: "Updated line.",
        }
      );

    assert.equal(
      updated.baseDocument,
      document
    );

    assert.notEqual(
      updated.draftDocument,
      document
    );

    assert.equal(
      updated.history.length,
      1
    );

    assert.equal(
      updated.history[0],
      document
    );

    assert.equal(
      updated.draftDocument
        .scenes[0].elements[2].text,
      "Updated line."
    );

    assert.deepEqual(
      updated.editingBlock,
      {
        sceneId: "act1-sc1",
        elementId: "sc1-el003",
      }
    );

    assert.equal(
      isScriptDraftDirty(updated),
      true
    );
  });

  it("inserts a stable generated block and selects it for editing", async () => {
    const document = await loadTemplate();
    const state =
      createScriptDraftState(document);

    const updated =
      insertScriptDraftElement(
        state,
        "act1-sc1",
        {
          type: "cue",
          text: "New cue.",
        },
        {
          afterElementId:
            "sc1-el002",
        }
      );

    assert.equal(
      updated.draftDocument
        .scenes[0].elements[2].id,
      "sc1-el006"
    );

    assert.deepEqual(
      updated.editingBlock,
      {
        sceneId: "act1-sc1",
        elementId: "sc1-el006",
      }
    );

    assert.equal(
      updated.history.length,
      1
    );
  });

  it("caps retained undo history", async () => {
    const document = await loadTemplate();

    let state =
      createScriptDraftState(document);

    for (
      let index = 0;
      index <
      MAX_SCRIPT_DRAFT_HISTORY + 5;
      index += 1
    ) {
      state = updateScriptDraftElement(
        state,
        "act1-sc1",
        "sc1-el003",
        {
          text: `Updated line ${index}.`,
        }
      );
    }

    assert.equal(
      state.history.length,
      MAX_SCRIPT_DRAFT_HISTORY
    );
  });
});

describe("script draft undo and reset", () => {
  it("undoes edits in reverse order and eventually becomes clean", async () => {
    const document = await loadTemplate();

    const first =
      updateScriptDraftElement(
        createScriptDraftState(document),
        "act1-sc1",
        "sc1-el003",
        {
          text: "First edit.",
        }
      );

    const second =
      updateScriptDraftElement(
        first,
        "act1-sc1",
        "sc1-el003",
        {
          text: "Second edit.",
        }
      );

    const undoOne =
      undoScriptDraft(second);

    assert.equal(
      undoOne.draftDocument
        .scenes[0].elements[2].text,
      "First edit."
    );

    assert.equal(
      isScriptDraftDirty(undoOne),
      true
    );

    const undoTwo =
      undoScriptDraft(undoOne);

    assert.equal(
      undoTwo.draftDocument,
      document
    );

    assert.equal(
      isScriptDraftDirty(undoTwo),
      false
    );

    assert.equal(
      undoTwo.editingBlock,
      null
    );
  });

  it("resets all edits and history to the original document", async () => {
    const document = await loadTemplate();

    const edited =
      insertScriptDraftElement(
        createScriptDraftState(document),
        "act1-sc1",
        {
          type: "cue",
          text: "New cue.",
        }
      );

    const reset =
      resetScriptDraft(edited);

    assert.equal(
      reset.draftDocument,
      document
    );

    assert.equal(
      reset.baseDocument,
      document
    );

    assert.deepEqual(reset.history, []);
    assert.equal(reset.editingBlock, null);
    assert.equal(
      isScriptDraftDirty(reset),
      false
    );
  });

  it("accepts the current draft as the new clean base", async () => {
    const document = await loadTemplate();

    const edited =
      updateScriptDraftElement(
        createScriptDraftState(document),
        "act1-sc1",
        "sc1-el003",
        {
          text: "Accepted edit.",
        }
      );

    const accepted =
      acceptScriptDraftAsBase(edited);

    assert.equal(
      accepted.baseDocument,
      edited.draftDocument
    );

    assert.equal(
      accepted.draftDocument,
      edited.draftDocument
    );

    assert.deepEqual(
      accepted.history,
      []
    );

    assert.equal(
      accepted.editingBlock,
      null
    );

    assert.equal(
      isScriptDraftDirty(accepted),
      false
    );
  });
});
