"use client";

import {
  useCallback,
  useState,
} from "react";
import { hapticLight } from "@/app/lib/haptics";
import {
  findNextEligibleTimelineIndex,
  getScriptElementSpeechText,
  isTimelineEntryEligible,
  type RehearsalEligibilityOptions,
  type ScriptTimelineEntry,
} from "@/app/lib/script-rehearsal";
import type {
  ScriptSpeechSpeakOptions,
} from "@/app/lib/script-speech";

interface UseScriptRehearsalReadoutInput {
  timeline: readonly ScriptTimelineEntry[];
  activeIndex: number;
  eligibilityOptions: RehearsalEligibilityOptions;
  characterNameById: Readonly<
    Record<string, string>
  >;
  speakLine: (
    text: string,
    options?: ScriptSpeechSpeakOptions
  ) => boolean;
  setActiveIndex: (index: number) => void;
}

export function useScriptRehearsalReadout({
  timeline,
  activeIndex,
  eligibilityOptions,
  characterNameById,
  speakLine,
  setActiveIndex,
}: UseScriptRehearsalReadoutInput) {
  const [autoAdvance, setAutoAdvance] =
    useState(false);

  const handleReadLine = useCallback(() => {
    if (activeIndex < 0) return;

    let readIndex = activeIndex;
    let entry = timeline[readIndex];

    if (!entry) return;

    if (
      !isTimelineEntryEligible(
        entry,
        eligibilityOptions
      )
    ) {
      const nextEligibleIndex =
        findNextEligibleTimelineIndex(
          timeline,
          readIndex,
          eligibilityOptions
        );

      if (nextEligibleIndex === null) {
        return;
      }

      readIndex = nextEligibleIndex;
      entry = timeline[readIndex];
      setActiveIndex(readIndex);
    }

    const speechText =
      getScriptElementSpeechText(
        entry.element,
        characterNameById
      );

    if (!speechText) return;

    hapticLight();

    speakLine(speechText, {
      onEnd: () => {
        if (!autoAdvance) return;

        const nextEligibleIndex =
          findNextEligibleTimelineIndex(
            timeline,
            readIndex,
            eligibilityOptions
          );

        if (nextEligibleIndex !== null) {
          setActiveIndex(nextEligibleIndex);
        }
      },
    });
  }, [
    activeIndex,
    autoAdvance,
    characterNameById,
    eligibilityOptions,
    setActiveIndex,
    speakLine,
    timeline,
  ]);

  return {
    autoAdvance,
    handleReadLine,
    setAutoAdvance,
  };
}
