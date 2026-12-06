import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ScriptSpeechController,
  type ScriptSpeechSynthesisAdapter,
  type ScriptSpeechUtterance,
} from "../../app/lib/script-speech.ts";

class FakeUtterance implements ScriptSpeechUtterance {
  readonly text: string;
  onend: ((event?: unknown) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

class FakeSynthesis implements ScriptSpeechSynthesisAdapter {
  cancelCount = 0;
  speakCount = 0;
  utterances: FakeUtterance[] = [];
  throwOnSpeak = false;

  cancel(): void {
    this.cancelCount += 1;
  }

  speak(utterance: ScriptSpeechUtterance): void {
    this.speakCount += 1;

    if (this.throwOnSpeak) {
      throw new Error("Synthetic speak failure");
    }

    this.utterances.push(utterance as FakeUtterance);
  }
}

describe("ScriptSpeechController", () => {
  it("reports unsupported when browser adapters are unavailable", () => {
    const controller = new ScriptSpeechController(null, null);

    assert.equal(controller.supported, false);
    assert.equal(controller.isSpeaking, false);
    assert.equal(controller.speak("Hello"), false);
  });

  it("cancels before speaking each new utterance", () => {
    const synthesis = new FakeSynthesis();
    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );

    assert.equal(controller.speak("First line"), true);
    assert.equal(synthesis.cancelCount, 1);
    assert.equal(synthesis.speakCount, 1);
    assert.equal(synthesis.utterances[0].text, "First line");

    assert.equal(controller.speak("Second line"), true);
    assert.equal(synthesis.cancelCount, 2);
    assert.equal(synthesis.speakCount, 2);
    assert.equal(synthesis.utterances[1].text, "Second line");
  });

  it("ignores stale completion callbacks after a newer utterance starts", () => {
    const synthesis = new FakeSynthesis();
    const ended: string[] = [];

    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );

    controller.speak("First", {
      onEnd: () => ended.push("first"),
    });
    const first = synthesis.utterances[0];

    controller.speak("Second", {
      onEnd: () => ended.push("second"),
    });
    const second = synthesis.utterances[1];

    first.onend?.();
    assert.deepEqual(ended, []);
    assert.equal(controller.isSpeaking, true);

    second.onend?.();
    assert.deepEqual(ended, ["second"]);
    assert.equal(controller.isSpeaking, false);
  });

  it("does not auto-complete after explicit cancellation", () => {
    const synthesis = new FakeSynthesis();
    let ended = 0;
    const states: boolean[] = [];

    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text),
      (speaking) => states.push(speaking)
    );

    controller.speak("Cancelable line", {
      onEnd: () => {
        ended += 1;
      },
    });

    const utterance = synthesis.utterances[0];
    controller.cancel();
    utterance.onend?.();

    assert.equal(ended, 0);
    assert.equal(controller.isSpeaking, false);
    assert.deepEqual(states, [true, false]);
  });

  it("runs onEnd only for a successful active utterance", () => {
    const synthesis = new FakeSynthesis();
    let ended = 0;

    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );

    controller.speak("Complete this line", {
      onEnd: () => {
        ended += 1;
      },
    });

    synthesis.utterances[0].onend?.();

    assert.equal(ended, 1);
    assert.equal(controller.isSpeaking, false);

    synthesis.utterances[0].onend?.();
    assert.equal(ended, 1);
  });

  it("reports an active utterance error without invoking onEnd", () => {
    const synthesis = new FakeSynthesis();
    let ended = 0;
    let receivedError: unknown = null;

    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );

    controller.speak("Error line", {
      onEnd: () => {
        ended += 1;
      },
      onError: (error) => {
        receivedError = error;
      },
    });

    const syntheticError = { error: "interrupted" };
    synthesis.utterances[0].onerror?.(syntheticError);

    assert.equal(ended, 0);
    assert.equal(receivedError, syntheticError);
    assert.equal(controller.isSpeaking, false);
  });

  it("handles browser speak exceptions and resets speaking state", () => {
    const synthesis = new FakeSynthesis();
    synthesis.throwOnSpeak = true;

    let receivedError: unknown = null;
    const states: boolean[] = [];

    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text),
      (speaking) => states.push(speaking)
    );

    const started = controller.speak("Failure line", {
      onError: (error) => {
        receivedError = error;
      },
    });

    assert.equal(started, false);
    assert.ok(receivedError instanceof Error);
    assert.equal(controller.isSpeaking, false);
    assert.deepEqual(states, [true, false]);
  });

  it("rejects blank text after cancelling any active speech", () => {
    const synthesis = new FakeSynthesis();
    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );

    assert.equal(controller.speak("   "), false);
    assert.equal(synthesis.cancelCount, 1);
    assert.equal(synthesis.speakCount, 0);
  });

  it("invalidates callbacks and support state when disposed", () => {
    const synthesis = new FakeSynthesis();
    let ended = 0;

    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );

    controller.speak("Dispose line", {
      onEnd: () => {
        ended += 1;
      },
    });

    const utterance = synthesis.utterances[0];
    controller.dispose();
    utterance.onend?.();

    assert.equal(ended, 0);
    assert.equal(controller.supported, false);
    assert.equal(controller.isSpeaking, false);
    assert.equal(controller.speak("Another line"), false);
  });

  it("applies optional rate, pitch, and voice settings to the created utterance", () => {
    const synthesis = new FakeSynthesis();
    const controller = new ScriptSpeechController(
      synthesis,
      (text) => new FakeUtterance(text)
    );
    const voice = {
      voiceURI: "voice-alex",
      name: "Alex",
      lang: "en-US",
    };

    const started = controller.speak("Cue line", {
      rate: 1.25,
      pitch: 0.96,
      voice,
    });

    assert.equal(started, true);
    const utterance = synthesis.utterances[0] as ScriptSpeechUtterance;
    assert.equal(utterance.rate, 1.25);
    assert.equal(utterance.pitch, 0.96);
    assert.deepEqual(utterance.voice, voice);
  });
});
