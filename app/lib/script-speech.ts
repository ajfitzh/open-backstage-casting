export interface ScriptSpeechVoice {
  readonly voiceURI: string;
  readonly name: string;
  readonly lang: string;
  readonly default?: boolean;
  readonly localService?: boolean;
}

export interface ScriptSpeechUtterance {
  readonly text: string;
  rate?: number;
  pitch?: number;
  voice?: ScriptSpeechVoice | null;
  onend: ((event?: unknown) => void) | null;
  onerror: ((event?: unknown) => void) | null;
}

export interface ScriptSpeechSynthesisAdapter {
  cancel: () => void;
  speak: (utterance: ScriptSpeechUtterance) => void;
}

export type ScriptSpeechUtteranceFactory = (
  text: string
) => ScriptSpeechUtterance;

export interface ScriptSpeechSpeakOptions {
  rate?: number;
  pitch?: number;
  voice?: ScriptSpeechVoice | null;
  onEnd?: () => void;
  onError?: (error: unknown) => void;
}

export type ScriptSpeechStateListener = (speaking: boolean) => void;

/**
 * Small stateful controller around browser speech synthesis.
 *
 * Browser dependencies are injected so cancellation and stale-callback behavior
 * can be tested in Node without relying on installed system voices.
 */
export class ScriptSpeechController {
  private readonly synthesis: ScriptSpeechSynthesisAdapter | null;
  private readonly createUtterance: ScriptSpeechUtteranceFactory | null;
  private readonly onStateChange: ScriptSpeechStateListener | undefined;
  private generation = 0;
  private activeUtterance: ScriptSpeechUtterance | null = null;
  private speaking = false;
  private disposed = false;

  constructor(
    synthesis: ScriptSpeechSynthesisAdapter | null,
    createUtterance: ScriptSpeechUtteranceFactory | null,
    onStateChange?: ScriptSpeechStateListener
  ) {
    this.synthesis = synthesis;
    this.createUtterance = createUtterance;
    this.onStateChange = onStateChange;
  }

  get supported(): boolean {
    return Boolean(this.synthesis && this.createUtterance && !this.disposed);
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  private updateSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    this.onStateChange?.(next);
  }

  /**
   * Cancels any previous utterance before attempting to start the new one.
   * Returns false when speech is unsupported, disposed, blank, or fails to start.
   */
  speak(
    rawText: string,
    options: ScriptSpeechSpeakOptions = {}
  ): boolean {
    this.cancel();

    const text = typeof rawText === "string" ? rawText.trim() : "";
    if (!text || !this.supported || !this.synthesis || !this.createUtterance) {
      return false;
    }

    const requestGeneration = this.generation;
    let utterance: ScriptSpeechUtterance;

    try {
      utterance = this.createUtterance(text);
    } catch (error) {
      options.onError?.(error);
      return false;
    }

    if (
      typeof options.rate === "number" &&
      Number.isFinite(options.rate) &&
      options.rate > 0
    ) {
      utterance.rate = options.rate;
    }
    if (
      typeof options.pitch === "number" &&
      Number.isFinite(options.pitch) &&
      options.pitch > 0
    ) {
      utterance.pitch = options.pitch;
    }
    if (options.voice !== undefined) {
      utterance.voice = options.voice;
    }

    this.activeUtterance = utterance;

    utterance.onend = () => {
      if (
        this.disposed ||
        requestGeneration !== this.generation ||
        this.activeUtterance !== utterance
      ) {
        return;
      }

      this.activeUtterance = null;
      this.updateSpeaking(false);
      options.onEnd?.();
    };

    utterance.onerror = (error) => {
      if (
        this.disposed ||
        requestGeneration !== this.generation ||
        this.activeUtterance !== utterance
      ) {
        return;
      }

      this.activeUtterance = null;
      this.updateSpeaking(false);
      options.onError?.(error);
    };

    try {
      this.updateSpeaking(true);
      this.synthesis.speak(utterance);
      return true;
    } catch (error) {
      if (
        requestGeneration === this.generation &&
        this.activeUtterance === utterance
      ) {
        this.generation += 1;
        this.activeUtterance = null;
        this.updateSpeaking(false);
      }
      options.onError?.(error);
      return false;
    }
  }

  /**
   * Invalidates callbacks from the active utterance before invoking the browser
   * cancellation API.
   */
  cancel(): void {
    if (this.disposed) return;

    this.generation += 1;
    this.activeUtterance = null;

    try {
      this.synthesis?.cancel();
    } catch {
      // Browser speech cancellation is best-effort.
    }

    this.updateSpeaking(false);
  }

  /**
   * Permanently invalidates this controller. It intentionally avoids notifying
   * React state during component cleanup.
   */
  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.generation += 1;
    this.activeUtterance = null;
    this.speaking = false;

    try {
      this.synthesis?.cancel();
    } catch {
      // Browser speech cancellation is best-effort.
    }
  }
}
