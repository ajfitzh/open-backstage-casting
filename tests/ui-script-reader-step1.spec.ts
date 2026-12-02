import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

import { QA_ORIGIN } from "./helpers/playwright-origin.ts";
const SCRIPT_URL =
  `${QA_ORIGIN}/shows/charlie-brown-christmas/script`;

interface SpeechMockSnapshot {
  cancelCount: number;
  spoken: string[];
  completionCount: number;
  errorCount: number;
  hasCurrentUtterance: boolean;
}

async function installSpeechMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    interface MockUtteranceLike {
      text: string;
      onend: ((event: Event) => void) | null;
      onerror: ((event: Event) => void) | null;
    }

    class MockSpeechSynthesisUtterance
      implements MockUtteranceLike
    {
      readonly text: string;
      onend: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;

      constructor(text: string) {
        this.text = text;
      }
    }

    const state = {
      cancelCount: 0,
      spoken: [] as string[],
      completionCount: 0,
      errorCount: 0,
      current: null as MockUtteranceLike | null,

      completeCurrent() {
        const utterance = this.current;
        if (!utterance) return;

        this.completionCount += 1;
        utterance.onend?.(new Event("end"));
      },

      errorCurrent() {
        const utterance = this.current;
        if (!utterance) return;

        this.errorCount += 1;
        utterance.onerror?.(new Event("error"));
      },
    };

    const synthesis = {
      cancel() {
        state.cancelCount += 1;
      },

      speak(utterance: MockUtteranceLike) {
        state.spoken.push(utterance.text);
        state.current = utterance;
      },

      pause() {},
      resume() {},

      getVoices() {
        return [];
      },

      speaking: false,
      pending: false,
      paused: false,
      onvoiceschanged: null,
    };

    Object.defineProperty(
      globalThis,
      "SpeechSynthesisUtterance",
      {
        configurable: true,
        writable: true,
        value: MockSpeechSynthesisUtterance,
      }
    );

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: synthesis,
    });

    Object.defineProperty(window, "__stagedSpeechMock", {
      configurable: true,
      value: state,
    });
  });
}

async function loginAsQaUser(
  page: Page,
  emailValue: string,
  passwordValue: string
): Promise<void> {
  await page.goto(`${QA_ORIGIN}/login`, {
    waitUntil: "networkidle",
  });

  const emailInput = page.getByPlaceholder(
    /Email or Username|Email Address/i
  );

  const passwordInput =
    page.getByPlaceholder(/Password/i);

  const submit = page.getByRole("button", {
    name: /Enter Dashboard/i,
  });

  await expect(emailInput).toBeVisible();
  await expect(emailInput).toBeEditable();
  await expect(passwordInput).toBeVisible();
  await expect(passwordInput).toBeEditable();

  await emailInput.click();
  await emailInput.pressSequentially(
    emailValue,
    { delay: 10 }
  );

  await passwordInput.click();
  await passwordInput.pressSequentially(
    passwordValue,
    { delay: 10 }
  );

  await expect(emailInput).toHaveValue(
    emailValue
  );

  await expect(passwordInput).toHaveValue(
    passwordValue
  );

  await expect(submit).toBeEnabled({
    timeout: 15_000,
  });

  await submit.click();

  await page.waitForURL(
    (url) =>
      !url.pathname.includes("/login"),
    { timeout: 20_000 }
  );
}

async function loginAsQaAdmin(
  page: Page
): Promise<void> {
  await loginAsQaUser(
    page,
    "admin@qa.test",
    "test1234"
  );
}

async function openScriptAsQaAdmin(page: Page): Promise<void> {
  await loginAsQaAdmin(page);

  await page.goto(SCRIPT_URL, {
    waitUntil: "domcontentloaded",
  });

  await expect(
    page.getByRole("heading", {
      name: /A Charlie Brown Christmas/i,
    })
  ).toBeVisible();

  const controls = page.getByTestId(
    "script-rehearsal-controls"
  );

  await expect(controls).toBeVisible();

  // This attribute is added by a client ref callback and therefore proves
  // React has attached event handlers before the test begins interacting.
  await expect(
    page.getByTestId("script-viewer-root")
  ).toHaveAttribute(
    "data-hydrated",
    "true",
    { timeout: 15_000 }
  );

  // Confirm controlled interaction state is ready.
  await expect(
    page.getByTestId("script-active-position")
  ).toHaveText("1 / 19");

  await expect(
    page.getByTestId("script-next-line")
  ).toBeEnabled();
}

async function getSpeechSnapshot(
  page: Page
): Promise<SpeechMockSnapshot> {
  return page.evaluate(() => {
    const mock = (
      window as unknown as {
        __stagedSpeechMock?: {
          cancelCount: number;
          spoken: string[];
          completionCount: number;
          errorCount: number;
          current: unknown;
        };
      }
    ).__stagedSpeechMock;

    if (!mock) {
      throw new Error("Staged speech mock is unavailable.");
    }

    return {
      cancelCount: mock.cancelCount,
      spoken: [...mock.spoken],
      completionCount: mock.completionCount,
      errorCount: mock.errorCount,
      hasCurrentUtterance: Boolean(mock.current),
    };
  });
}

async function completeCurrentSpeech(page: Page): Promise<void> {
  await page.evaluate(() => {
    const mock = (
      window as unknown as {
        __stagedSpeechMock?: {
          completeCurrent: () => void;
        };
      }
    ).__stagedSpeechMock;

    if (!mock) {
      throw new Error("Staged speech mock is unavailable.");
    }

    mock.completeCurrent();
  });
}

test.describe("Staged Step 1 script reader", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await installSpeechMock(page);
  });

  test("supports block selection, line stepping, scene filtering, and follow playback", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    await openScriptAsQaAdmin(page);

    const firstBlock = page.getByTestId(
      "script-block-sc1-el001"
    );
    const secondBlock = page.getByTestId(
      "script-block-sc1-el002"
    );
    const charlieBlock = page.getByTestId(
      "script-block-sc1-el003"
    );

    await expect(firstBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    await expect(
      page.getByTestId("script-active-position")
    ).toHaveText("1 / 19");

    await page.getByTestId("script-next-line").click();

    await expect(secondBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    await expect(
      page.getByTestId("script-active-position")
    ).toHaveText("2 / 19");

    await page.getByTestId("script-prev-line").click();

    await expect(firstBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    await charlieBlock.click();

    await expect(charlieBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    await expect(
      page.getByTestId("script-active-position")
    ).toHaveText("3 / 19");

    const follow = page.getByTestId(
      "script-follow-playback"
    );

    await expect(follow).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await follow.click();

    await expect(follow).toHaveAttribute(
      "aria-pressed",
      "false"
    );

    await follow.click();

    await expect(follow).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page
      .getByRole("button", {
        name: /Act 1, Sc 2: The Advice Booth/i,
      })
      .click();

    await expect(
      page.getByTestId("script-active-position")
    ).toHaveText("1 / 5");

    await page
      .getByRole("button", { name: /All Scenes \(4\)/i })
      .click();

    await expect(
      page.getByTestId("script-active-position")
    ).toHaveText("1 / 19");

    const horizontalOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        window.innerWidth
    );

    expect(horizontalOverflow).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });

  test("supports Read All, Dim My Character, and Hide My Character", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    await openScriptAsQaAdmin(page);

    const charlieBlock = page.getByTestId(
      "script-block-sc1-el003"
    );
    const linusBlock = page.getByTestId(
      "script-block-sc1-el004"
    );

    await page
      .getByTestId("script-character-selector")
      .selectOption("charlie-brown");

    await page
      .getByTestId("script-visibility-mode")
      .selectOption("read_all");

    await expect(charlieBlock).toHaveAttribute(
      "data-visibility",
      "normal"
    );

    await page
      .getByTestId("script-visibility-mode")
      .selectOption("dim_my_character");

    await expect(charlieBlock).toHaveAttribute(
      "data-visibility",
      "dim"
    );

    await expect(linusBlock).toHaveAttribute(
      "data-visibility",
      "normal"
    );

    await page
      .getByTestId("script-visibility-mode")
      .selectOption("hide_my_character");

    await expect(charlieBlock).toHaveAttribute(
      "data-visibility",
      "hidden"
    );

    await expect(
      page.getByTestId(
        "script-hidden-line-sc1-el003"
      )
    ).toBeVisible();

    await expect(charlieBlock).not.toContainText(
      "Everyone looks thrilled"
    );

    await page
      .getByTestId("script-visibility-mode")
      .selectOption("read_all");

    await expect(charlieBlock).toHaveAttribute(
      "data-visibility",
      "normal"
    );

    await expect(charlieBlock).toContainText(
      "Everyone looks thrilled"
    );

    expect(pageErrors).toEqual([]);
  });

  test("cancels speech on stepping and supports deterministic auto-advance", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    await openScriptAsQaAdmin(page);

    const firstBlock = page.getByTestId(
      "script-block-sc1-el001"
    );
    const secondBlock = page.getByTestId(
      "script-block-sc1-el002"
    );
    const thirdBlock = page.getByTestId(
      "script-block-sc1-el003"
    );

    const read = page.getByTestId("script-read-line");

    await expect(read).toBeEnabled();
    await firstBlock.click();
    await read.click();

    let speech = await getSpeechSnapshot(page);

    expect(speech.spoken).toHaveLength(1);
    expect(speech.spoken[0]).toContain("MUSIC CUE");
    expect(speech.cancelCount).toBeGreaterThanOrEqual(1);
    expect(speech.hasCurrentUtterance).toBe(true);

    const cancelsBeforeStep = speech.cancelCount;

    await page.getByTestId("script-next-line").click();

    await expect(secondBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    speech = await getSpeechSnapshot(page);
    expect(speech.cancelCount).toBeGreaterThan(
      cancelsBeforeStep
    );

    // Completing the cancelled utterance must not advance again.
    await completeCurrentSpeech(page);

    await expect(secondBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    const autoAdvance = page.getByTestId(
      "script-auto-advance"
    );

    await autoAdvance.click();

    await expect(autoAdvance).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await firstBlock.click();
    await page.getByTestId("script-read-line").click();
    await completeCurrentSpeech(page);

    await expect(secondBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    // Stop must invalidate completion and prevent stale advance.
    await secondBlock.click();
    await page.getByTestId("script-read-line").click();

    const stop = page.getByTestId(
      "script-stop-reading"
    );

    await expect(stop).toBeVisible();
    await stop.click();
    await completeCurrentSpeech(page);

    await expect(secondBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    // Successful completion from line 2 should advance to line 3.
    await page.getByTestId("script-read-line").click();
    await completeCurrentSpeech(page);

    await expect(thirdBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    expect(pageErrors).toEqual([]);
  });

  test("skips selected-character lines but preserves directions and cues", async ({
    page,
  }) => {
    await openScriptAsQaAdmin(page);

    const directionBeforeCharlie = page.getByTestId(
      "script-block-sc1-el002"
    );
    const charlieBlock = page.getByTestId(
      "script-block-sc1-el003"
    );
    const linusBlock = page.getByTestId(
      "script-block-sc1-el004"
    );
    const directionAfterLinus = page.getByTestId(
      "script-block-sc1-el005"
    );

    await page
      .getByTestId("script-character-selector")
      .selectOption("charlie-brown");

    const skip = page.getByTestId(
      "script-skip-character"
    );

    await skip.click();

    await expect(skip).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await directionBeforeCharlie.click();
    await page.getByTestId("script-next-line").click();

    await expect(charlieBlock).not.toHaveAttribute(
      "data-selected",
      "true"
    );

    await expect(linusBlock).toHaveAttribute(
      "data-selected",
      "true"
    );

    await page.getByTestId("script-next-line").click();

    await expect(directionAfterLinus).toHaveAttribute(
      "data-selected",
      "true"
    );
  });

  test("preserves My Lines, memorize mode, cast attribution, and music-card state", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    await openScriptAsQaAdmin(page);

    const firstDialogue = page.getByTestId(
      "script-line-sc1-el003"
    );

    await firstDialogue.click();

    const popover = page.getByTestId(
      "cast-attribution-popover"
    );

    await expect(popover).toBeVisible();
    await expect(popover).toContainText(
      /CHARLIE BROWN/i
    );

    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    const musicCard = page.getByTestId(
      "music-cue-player-christmas-time-sample"
    );

    const expandMusic = musicCard.getByRole("button", {
      name: /Rehearse Music/i,
    });

    await expandMusic.click();

    await expect(
      musicCard.getByRole("button", {
        name: /Hide Score/i,
      })
    ).toBeVisible();

    await page
      .getByTestId("script-block-sc1-el003")
      .click();

    await expect(
      musicCard.getByRole("button", {
        name: /Hide Score/i,
      })
    ).toBeVisible();

    await page
      .getByRole("tab", { name: /My Lines/i })
      .click();

    await expect(
      page.getByText(/Rehearsal Mode/i)
    ).toBeVisible();

    await expect(
      page.getByText(/Cue Line/i).first()
    ).toBeVisible();

    await page
      .getByRole("button", {
        name: /Hide My Lines/i,
      })
      .click();

    const reveal = page
      .getByRole("button", {
        name: /Tap to Reveal/i,
      })
      .first();

    await expect(reveal).toBeVisible();
    await reveal.click();

    await expect(
      page.getByText(/\[TEMPLATE\]/).first()
    ).toBeVisible();

    // Memorize mode remains enabled, but revealed lines reset when changing
    // characters.
    await page
      .getByRole("button", {
        name: /^LINUS$/,
      })
      .click();

    await page
      .getByRole("button", {
        name: "CHARLIE BROWN",
        exact: true,
      })
      .click();

    await expect(
      page
        .getByRole("button", {
          name: /Tap to Reveal/i,
        })
        .first()
    ).toBeVisible();

    // State remains mounted while switching between the two reader tabs.
    await page
      .getByRole("tab", {
        name: /Full Script/i,
      })
      .click();

    await page
      .getByRole("tab", {
        name: /My Lines/i,
      })
      .click();

    await expect(
      page
        .getByRole("button", {
          name: /Tap to Reveal/i,
        })
        .first()
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
  test("allows staff to edit, undo, reset, and export a local script draft", async ({
    page,
  }) => {
    await openScriptAsQaAdmin(page);

    const toolbar = page.getByTestId(
      "script-draft-toolbar"
    );

    await expect(toolbar).toBeVisible();

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText("No Local Changes");

    await page
      .getByTestId(
        "script-toggle-editing"
      )
      .click();

    await expect(
      page.getByTestId(
        "script-toggle-editing"
      )
    ).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    const editor = page.getByTestId(
      "script-inline-editor-sc1-el003"
    );

    await expect(editor).toBeVisible();

    // Applying an unchanged block must close the editor without creating an
    // undo entry or marking the local draft dirty.
    await editor
      .getByTestId(
        "script-inline-save"
      )
      .click();

    await expect(editor).toHaveCount(0);

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText("No Local Changes");

    await expect(
      page.getByTestId(
        "script-undo-edit"
      )
    ).toBeDisabled();

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    await expect(editor).toBeVisible();

    const editedText =
      "Edited locally for the browser test.";

    await editor
      .getByTestId(
        "script-inline-text"
      )
      .fill(editedText);

    await editor
      .getByTestId(
        "script-inline-save"
      )
      .click();

    const line = page.getByTestId(
      "script-line-sc1-el003"
    );

    await expect(line).toContainText(
      editedText
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText("Local Draft — Export to Save");

    await expect(
      page.getByTestId(
        "script-draft-local-note"
      )
    ).toContainText(
      "stay in this browser"
    );

    const dirtyUnloadState =
      await page.evaluate(() => {
        const event =
          new Event("beforeunload", {
            cancelable: true,
          });

        const dispatched =
          window.dispatchEvent(event);

        return {
          dispatched,
          defaultPrevented:
            event.defaultPrevented,
        };
      });

    expect(
      dirtyUnloadState.defaultPrevented ||
        !dirtyUnloadState.dispatched
    ).toBe(true);

    const downloadPromise =
      page.waitForEvent("download");

    await page
      .getByTestId(
        "script-export-json"
      )
      .click();

    const download =
      await downloadPromise;

    expect(
      download.suggestedFilename()
    ).toMatch(/\.script\.json$/);

    const downloadPath =
      await download.path();

    expect(downloadPath).toBeTruthy();

    const exported = JSON.parse(
      await readFile(
        downloadPath!,
        "utf8"
      )
    );

    const exportedElement =
      exported.scenes
        .flatMap(
          (scene: {
            elements: Array<{
              id: string;
              text: string;
            }>;
          }) => scene.elements
        )
        .find(
          (element: {
            id: string;
          }) =>
            element.id ===
            "sc1-el003"
        );

    expect(exportedElement.text).toBe(
      editedText
    );

    await page
      .getByTestId(
        "script-undo-edit"
      )
      .click();

    await expect(line).not.toContainText(
      editedText
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText("No Local Changes");

    const cleanUnloadState =
      await page.evaluate(() => {
        const event =
          new Event("beforeunload", {
            cancelable: true,
          });

        const dispatched =
          window.dispatchEvent(event);

        return {
          dispatched,
          defaultPrevented:
            event.defaultPrevented,
        };
      });

    expect(
      cleanUnloadState.defaultPrevented ||
        !cleanUnloadState.dispatched
    ).toBe(false);

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    await page
      .getByTestId(
        "script-inline-text"
      )
      .fill("Second local edit.");

    await page
      .getByTestId(
        "script-inline-save"
      )
      .click();

    page.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe(
        "confirm"
      );

      await dialog.accept();
    });

    await page
      .getByTestId(
        "script-reset-draft"
      )
      .click();

    await expect(line).not.toContainText(
      "Second local edit."
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText("No Local Changes");

    await expect(
      page.getByTestId(
        "script-toggle-editing"
      )
    ).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  test("cancels editing with Escape and restores block focus", async ({
    page,
  }) => {
    await openScriptAsQaAdmin(page);

    await page
      .getByTestId(
        "script-toggle-editing"
      )
      .click();

    const editButton = page.getByTestId(
      "script-edit-block-sc1-el003"
    );

    const line = page.getByTestId(
      "script-line-sc1-el003"
    );

    await editButton.click();

    const editor = page.getByTestId(
      "script-inline-editor-sc1-el003"
    );

    const textarea = editor.getByTestId(
      "script-inline-text"
    );

    await expect(editor).toBeVisible();
    await expect(textarea).toBeFocused();

    await textarea.fill(
      "This edit should be cancelled."
    );

    await textarea.press("Escape");

    await expect(editor).toHaveCount(0);
    await expect(editButton).toBeFocused();

    await expect(line).not.toContainText(
      "This edit should be cancelled."
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText("No Local Changes");

    // Focus also returns after a successful Apply Edit.
    await editButton.click();
    await expect(editor).toBeVisible();
    await expect(textarea).toBeFocused();

    await textarea.fill(
      "Applied edit with restored focus."
    );

    await editor
      .getByTestId(
        "script-inline-save"
      )
      .click();

    await expect(editor).toHaveCount(0);
    await expect(editButton).toBeFocused();

    await expect(line).toContainText(
      "Applied edit with restored focus."
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText(
      "Local Draft — Export to Save"
    );
  });

  test("removes non-performance blocks from My Lines after type changes", async ({
    page,
  }) => {
    await openScriptAsQaAdmin(page);

    await page
      .getByTestId(
        "script-toggle-editing"
      )
      .click();

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    const editor = page.getByTestId(
      "script-inline-editor-sc1-el003"
    );

    await expect(editor).toBeVisible();

    await editor
      .getByTestId(
        "script-inline-type"
      )
      .selectOption("cue");

    await editor
      .getByTestId(
        "script-inline-save"
      )
      .click();

    await expect(
      page.getByTestId(
        "script-line-sc1-el003"
      )
    ).toHaveCount(0);

    await page
      .getByRole("tab", {
        name: /My Lines/i,
      })
      .click();

    await expect(
      page.getByTestId(
        "my-line-card-sc1-el003"
      )
    ).toHaveCount(0);

    // Other Charlie Brown performance blocks remain available.
    await expect(
      page.getByTestId(
        "my-line-card-sc3-el005"
      )
    ).toBeVisible();
  });

  test("keeps a dirty draft when Reset is cancelled", async ({
    page,
  }) => {
    await openScriptAsQaAdmin(page);

    await page
      .getByTestId(
        "script-toggle-editing"
      )
      .click();

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    const editor = page.getByTestId(
      "script-inline-editor-sc1-el003"
    );

    await editor
      .getByTestId(
        "script-inline-text"
      )
      .fill(
        "Draft retained after cancelled reset."
      );

    await editor
      .getByTestId(
        "script-inline-save"
      )
      .click();

    const line = page.getByTestId(
      "script-line-sc1-el003"
    );

    await expect(line).toContainText(
      "Draft retained after cancelled reset."
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText(
      "Local Draft — Export to Save"
    );

    page.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe(
        "confirm"
      );

      await dialog.dismiss();
    });

    await page
      .getByTestId(
        "script-reset-draft"
      )
      .click();

    await expect(line).toContainText(
      "Draft retained after cancelled reset."
    );

    await expect(
      page.getByTestId(
        "script-draft-status"
      )
    ).toHaveText(
      "Local Draft — Export to Save"
    );

    await expect(
      page.getByTestId(
        "script-undo-edit"
      )
    ).toBeEnabled();
  });

  test("does not expose script editing controls to a non-staff account", async ({
    page,
  }) => {
    await loginAsQaUser(
      page,
      "parent@qa.test",
      "test1234"
    );

    await page.goto(SCRIPT_URL, {
      waitUntil: "domcontentloaded",
    });

    // The current direct template route is staff-restricted for this QA parent.
    // Regardless of whether access is denied or a future cast fixture grants
    // reader access, editing controls must never be exposed.
    await expect(
      page.getByTestId(
        "script-draft-toolbar"
      )
    ).toHaveCount(0);

    await expect(
      page.locator(
        '[data-testid^="script-edit-block-"]'
      )
    ).toHaveCount(0);

    await expect(
      page.getByTestId(
        "script-inline-save"
      )
    ).toHaveCount(0);
  });

  test("fits staff editing controls at iPad portrait and landscape sizes", async ({
    page,
  }) => {
    await page.setViewportSize({
      width: 768,
      height: 1024,
    });

    await openScriptAsQaAdmin(page);

    const getHorizontalOverflow =
      () =>
        page.evaluate(
          () =>
            document.documentElement
              .scrollWidth -
            window.innerWidth
        );

    expect(
      await getHorizontalOverflow()
    ).toBeLessThanOrEqual(2);

    await page
      .getByTestId(
        "script-toggle-editing"
      )
      .click();

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    const editor = page.getByTestId(
      "script-inline-editor-sc1-el003"
    );

    await expect(editor).toBeVisible();

    expect(
      await getHorizontalOverflow()
    ).toBeLessThanOrEqual(2);

    await expect(
      editor.getByTestId(
        "script-inline-save"
      )
    ).toBeVisible();

    await page.setViewportSize({
      width: 1024,
      height: 768,
    });

    await expect(editor).toBeVisible();

    expect(
      await getHorizontalOverflow()
    ).toBeLessThanOrEqual(2);

    await expect(
      page.getByTestId(
        "script-draft-toolbar"
      )
    ).toBeVisible();
  });

  test("uses the Web Share API for script export when file sharing is supported", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const state = {
        calls: 0,
        filename: "",
        contentType: "",
        size: 0,
      };

      Object.defineProperty(
        navigator,
        "canShare",
        {
          configurable: true,
          value: (data: {
            files?: File[];
          }) =>
            Array.isArray(data.files) &&
            data.files.length === 1,
        }
      );

      Object.defineProperty(
        navigator,
        "share",
        {
          configurable: true,
          value: async (data: {
            files?: File[];
          }) => {
            const file =
              data.files?.[0];

            state.calls += 1;
            state.filename =
              file?.name || "";
            state.contentType =
              file?.type || "";
            state.size =
              file?.size || 0;
          },
        }
      );

      Object.defineProperty(
        window,
        "__stagedShareMock",
        {
          configurable: true,
          value: state,
        }
      );
    });

    await openScriptAsQaAdmin(page);

    await page
      .getByTestId(
        "script-export-json"
      )
      .click();

    await expect(
      page.getByTestId(
        "script-export-notice"
      )
    ).toContainText("share sheet");

    const result = await page.evaluate(
      () => {
        const state = (
          window as unknown as {
            __stagedShareMock?: {
              calls: number;
              filename: string;
              contentType: string;
              size: number;
            };
          }
        ).__stagedShareMock;

        return state;
      }
    );

    expect(result?.calls).toBe(1);

    expect(result?.filename).toMatch(
      /\.script\.json$/
    );

    expect(result?.contentType).toBe(
      "application/json;charset=utf-8"
    );

    expect(result?.size).toBeGreaterThan(
      100
    );
  });

  test("edits and exports complete block metadata", async ({
    page,
  }) => {
    await openScriptAsQaAdmin(page);

    const block = page.getByTestId(
      "script-block-sc1-el003"
    );

    await block.click();

    await page
      .getByTestId(
        "script-read-line"
      )
      .click();

    const speechBeforeEditing =
      await getSpeechSnapshot(page);

    await page
      .getByTestId(
        "script-toggle-editing"
      )
      .click();

    await expect
      .poll(async () => {
        const snapshot =
          await getSpeechSnapshot(page);

        return snapshot.cancelCount;
      })
      .toBeGreaterThan(
        speechBeforeEditing.cancelCount
      );

    await page
      .getByTestId(
        "script-edit-block-sc1-el003"
      )
      .click();

    const editor = page.getByTestId(
      "script-inline-editor-sc1-el003"
    );

    await expect(editor).toBeVisible();

    await editor
      .getByTestId(
        "script-inline-parenthetical"
      )
      .fill("testing metadata");

    await editor
      .getByTestId(
        "script-inline-page"
      )
      .fill("9");

    const charlieButton =
      editor.getByRole("button", {
        name: "CHARLIE BROWN",
        exact: true,
      });

    const linusButton =
      editor.getByRole("button", {
        name: "LINUS",
        exact: true,
      });

    await expect(
      charlieButton
    ).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await charlieButton.click();
    await linusButton.click();

    await expect(
      charlieButton
    ).toHaveAttribute(
      "aria-pressed",
      "false"
    );

    await expect(
      linusButton
    ).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await editor
      .getByTestId(
        "script-inline-front-matter"
      )
      .check();

    await editor
      .getByTestId(
        "script-inline-toc-noise"
      )
      .check();

    await editor
      .getByTestId(
        "script-inline-save"
      )
      .click();

    await expect(editor).toHaveCount(0);

    const line = page.getByTestId(
      "script-line-sc1-el003"
    );

    await expect(line).toContainText(
      "LINUS"
    );

    await expect(line).not.toContainText(
      "CHARLIE BROWN"
    );

    await expect(line).toContainText(
      "testing metadata"
    );

    await expect(block).toContainText(
      "Page 9"
    );

    await expect(block).toHaveAttribute(
      "data-visibility",
      "dim"
    );

    const downloadPromise =
      page.waitForEvent("download");

    await page
      .getByTestId(
        "script-export-json"
      )
      .click();

    const download =
      await downloadPromise;

    const downloadPath =
      await download.path();

    expect(downloadPath).toBeTruthy();

    const exported = JSON.parse(
      await readFile(
        downloadPath!,
        "utf8"
      )
    );

    const exportedElement =
      exported.scenes
        .flatMap(
          (scene: {
            elements: Array<{
              id: string;
            }>;
          }) => scene.elements
        )
        .find(
          (element: {
            id: string;
          }) =>
            element.id ===
            "sc1-el003"
        );

    expect(exportedElement).toBeTruthy();

    expect(exportedElement.id).toBe(
      "sc1-el003"
    );

    expect(
      exportedElement.characterIds
    ).toEqual(["linus"]);

    expect(
      exportedElement.parenthetical
    ).toBe("testing metadata");

    expect(
      exportedElement.pageNumber
    ).toBe(9);

    expect(
      exportedElement.presentation
    ).toMatchObject({
      frontMatter: true,
      tocNoise: true,
    });
  });

});
