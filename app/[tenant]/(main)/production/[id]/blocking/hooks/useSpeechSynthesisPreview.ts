"use client";

import { useCallback, useEffect, useRef } from "react";
import { charIndexToWordIndex } from "@/app/lib/dialogue-clock";

export interface UseSpeechSynthesisPreviewParams {
  enabled: boolean;
  isPlaying: boolean;
  text: string | null;
  lineKey: string | null;
  rate?: number;
  onWordBoundary?: (wordIndex: number) => void;
}

/**
 * Optional browser TTS preview wired to `window.speechSynthesis`.
 * Speaks the active dialogue line during playback, drives word index via
 * `onboundary` when supported, and cancels immediately on pause, restart, or unmount.
 */
export function useSpeechSynthesisPreview({
  enabled,
  isPlaying,
  text,
  lineKey,
  rate = 1,
  onWordBoundary,
}: UseSpeechSynthesisPreviewParams) {
  const lastSpokenKeyRef = useRef<string | null>(null);

  const cancel = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    lastSpokenKeyRef.current = null;
  }, []);

  useEffect(() => {
    if (!enabled || !isPlaying || !text?.trim() || !lineKey) {
      cancel();
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    if (lastSpokenKeyRef.current === lineKey) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = Math.max(0.5, Math.min(2, rate));
    utterance.onboundary = (event) => {
      if (event.name === "word" && onWordBoundary) {
        onWordBoundary(charIndexToWordIndex(text, event.charIndex));
      }
    };
    lastSpokenKeyRef.current = lineKey;
    window.speechSynthesis.speak(utterance);
  }, [enabled, isPlaying, text, lineKey, rate, onWordBoundary, cancel]);

  useEffect(() => cancel, [cancel]);

  return { cancel };
}
