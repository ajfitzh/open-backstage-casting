"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ScriptSpeechController,
  type ScriptSpeechSpeakOptions,
  type ScriptSpeechSynthesisAdapter,
  type ScriptSpeechUtterance,
} from "@/app/lib/script-speech";

export interface UseScriptSpeechResult {
  supported: boolean;
  speaking: boolean;
  voices: readonly SpeechSynthesisVoice[];
  speak: (
    text: string,
    options?: ScriptSpeechSpeakOptions
  ) => boolean;
  cancel: () => void;
}

function subscribeToSpeechSupport(): () => void {
  // Browser speech support does not normally change during a page session.
  return () => {};
}

function getBrowserSpeechSupport(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.speechSynthesis) &&
    typeof globalThis.SpeechSynthesisUtterance === "function"
  );
}

function getServerSpeechSupport(): boolean {
  return false;
}

/**
 * React lifecycle wrapper for the browser Web Speech synthesis API.
 *
 * useSyncExternalStore supplies a stable false server snapshot while allowing
 * the hydrated client to feature-detect browser speech support without a
 * synchronous setState call inside an effect.
 */
export function useScriptSpeech(): UseScriptSpeechResult {
  const controllerRef = useRef<ScriptSpeechController | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<readonly SpeechSynthesisVoice[]>([]);

  const supported = useSyncExternalStore(
    subscribeToSpeechSupport,
    getBrowserSpeechSupport,
    getServerSpeechSupport
  );

  useEffect(() => {
    if (!supported) return;

    const synthesis = window.speechSynthesis;

    const refreshVoices = () => {
      try {
        const list =
          typeof synthesis.getVoices === "function"
            ? synthesis.getVoices()
            : [];
        setVoices(list);
      } catch {
        setVoices([]);
      }
    };

    refreshVoices();

    if (typeof synthesis.addEventListener === "function") {
      synthesis.addEventListener("voiceschanged", refreshVoices);
    }

    const synthesisAdapter: ScriptSpeechSynthesisAdapter = {
      cancel: () => {
        synthesis.cancel();
      },
      speak: (utterance: ScriptSpeechUtterance) => {
        synthesis.speak(
          utterance as unknown as SpeechSynthesisUtterance
        );
      },
    };

    const controller = new ScriptSpeechController(
      synthesisAdapter,
      (text) =>
        new globalThis.SpeechSynthesisUtterance(
          text
        ) as unknown as ScriptSpeechUtterance,
      setSpeaking
    );

    controllerRef.current = controller;

    return () => {
      if (typeof synthesis.removeEventListener === "function") {
        synthesis.removeEventListener("voiceschanged", refreshVoices);
      }
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [supported]);

  const speak = useCallback(
    (
      text: string,
      options: ScriptSpeechSpeakOptions = {}
    ): boolean => {
      return controllerRef.current?.speak(text, options) ?? false;
    },
    []
  );

  const cancel = useCallback(() => {
    controllerRef.current?.cancel();
  }, []);

  return {
    supported,
    speaking,
    voices,
    speak,
    cancel,
  };
}
