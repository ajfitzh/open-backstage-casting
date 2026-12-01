"use client";

import { useEffect } from "react";

/**
 * Requests the browser's standard navigation warning while a local-only script
 * draft contains changes that have not been exported.
 *
 * Browsers control the warning text. This guard does not replace a future
 * Capacitor-native lifecycle/export strategy.
 */
export function useScriptDraftLossWarning(
  isDirty: boolean
): void {
  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (
      event: BeforeUnloadEvent
    ) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload
      );
    };
  }, [isDirty]);
}
