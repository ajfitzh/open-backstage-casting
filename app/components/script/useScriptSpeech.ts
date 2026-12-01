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

  const supported = useSyncExternalStore(
    subscribeToSpeechSupport,
    getBrowserSpeechSupport,
    getServerSpeechSupport
  );

  useEffect(() => {
    if (!supported) return;

    const synthesisAdapter: ScriptSpeechSynthesisAdapter = {
      cancel: () => {
        window.speechSynthesis.cancel();
      },
      speak: (utterance: ScriptSpeechUtterance) => {
        window.speechSynthesis.speak(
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
    speak,
    cancel,
  };
}
