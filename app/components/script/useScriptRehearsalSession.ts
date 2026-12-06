"use client";

import type {
  ShowScriptDocument,
} from "@/src/types/script";
import { useScriptSpeech } from "./useScriptSpeech";
import { useScriptTimelineSession } from "./useScriptTimelineSession";
import { useScriptRehearsalReadout } from "./useScriptRehearsalReadout";

interface UseScriptRehearsalSessionInput {
  script: ShowScriptDocument | null;
  assignedCharacterIds: readonly string[];
}

export function useScriptRehearsalSession({
  script,
  assignedCharacterIds,
}: UseScriptRehearsalSessionInput) {
  const speech = useScriptSpeech();

  const timeline = useScriptTimelineSession({
    script,
    assignedCharacterIds,
    cancelSpeech: speech.cancel,
  });

  const readout = useScriptRehearsalReadout({
    timeline:
      timeline.state.rehearsalTimeline,
    activeIndex:
      timeline.state.safeActiveTimelineIndex,
    eligibilityOptions:
      timeline.state.eligibilityOptions,
    characterNameById:
      timeline.state.characterNameById,
    speakLine: speech.speak,
    setActiveIndex:
      timeline.actions.setActiveTimelineIndex,
  });

  const {
    characterNameById: _characterNameById,
    eligibilityOptions: _eligibilityOptions,
    ...publicTimelineState
  } = timeline.state;

  const {
    setActiveTimelineIndex:
      _setActiveTimelineIndex,
    ...publicTimelineActions
  } = timeline.actions;

  return {
    state: {
      ...publicTimelineState,
      autoAdvance: readout.autoAdvance,
      speechSpeaking: speech.speaking,
      speechSupported: speech.supported,
      speechVoices: speech.voices,
    },
    actions: {
      ...publicTimelineActions,
      syncActiveTimelineIndex:
        timeline.actions.setActiveTimelineIndex,
      cancelSpeech: speech.cancel,
      speakLine: speech.speak,
      handleReadLine:
        readout.handleReadLine,
      setAutoAdvance:
        readout.setAutoAdvance,
    },
  };
}
