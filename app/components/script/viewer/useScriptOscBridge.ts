"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScriptCueFlag } from "@/app/lib/script-cue-helpers";
import {
  DEFAULT_OSC_BRIDGE_SETTINGS,
  OSC_BRIDGE_STORAGE_KEY,
  buildOscPingFrame,
  buildOscRelayFrame,
  normalizeOscBridgeSettings,
  validateLocalBridgeWsUrl,
  type OscBridgeSettings,
} from "@/app/lib/osc-bridge-helpers";
import type { OscBridgeConnectionStatus } from "../ScriptOscBridgePopover";

interface UseScriptOscBridgeParams {
  isStaff: boolean;
  callerModeEnabled: boolean;
}

export function useScriptOscBridge({
  isStaff,
  callerModeEnabled,
}: UseScriptOscBridgeParams) {
  const [oscSettings, setOscSettings] = useState<OscBridgeSettings>(() => {
    if (!isStaff || typeof window === "undefined") {
      return DEFAULT_OSC_BRIDGE_SETTINGS;
    }
    try {
      const raw = window.localStorage.getItem(OSC_BRIDGE_STORAGE_KEY);
      if (raw) {
        return normalizeOscBridgeSettings(JSON.parse(raw));
      }
    } catch {
      // Ignore malformed localStorage
    }
    return DEFAULT_OSC_BRIDGE_SETTINGS;
  });

  const [oscWsState, setOscWsState] = useState<{
    url: string;
    status: OscBridgeConnectionStatus;
  } | null>(null);
  const [oscPopoverOpen, setOscPopoverOpen] = useState(false);
  const [oscLastAck, setOscLastAck] = useState<string | null>(null);
  const oscWsRef = useRef<WebSocket | null>(null);

  const oscBridgeActive = isStaff && callerModeEnabled && oscSettings.enabled;
  const oscUrlCheck = useMemo(
    () => validateLocalBridgeWsUrl(oscSettings.wsUrl),
    [oscSettings.wsUrl]
  );

  const oscStatus: OscBridgeConnectionStatus = !oscBridgeActive
    ? "disconnected"
    : !oscUrlCheck.valid || !oscUrlCheck.normalizedUrl
      ? "error"
      : oscWsState?.url === oscUrlCheck.normalizedUrl
        ? oscWsState.status
        : "connecting";

  useEffect(() => {
    if (!oscBridgeActive) {
      if (oscWsRef.current) {
        oscWsRef.current.close();
        oscWsRef.current = null;
      }
      return;
    }

    if (!oscUrlCheck.valid || !oscUrlCheck.normalizedUrl) {
      return;
    }

    const normalizedUrl = oscUrlCheck.normalizedUrl;
    let cancelled = false;
    const ws = new WebSocket(normalizedUrl);
    oscWsRef.current = ws;

    ws.onopen = () => {
      if (cancelled) return;
      setOscWsState({ url: normalizedUrl, status: "connected" });
      setOscLastAck(`Connected to ${normalizedUrl}`);
    };

    ws.onmessage = (event) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === "pong") {
          setOscLastAck(`Pong received (${new Date().toLocaleTimeString()})`);
        } else if (msg.type === "ack") {
          setOscLastAck(
            msg.ok
              ? `Sent ${String(msg.target || "").toUpperCase()} ${msg.address} -> ${msg.host}:${msg.port}`
              : `OSC error: ${msg.error || "delivery failed"}`
          );
        } else if (msg.type === "error") {
          setOscLastAck(`Bridge error: ${msg.error || "unknown error"}`);
        }
      } catch {
        // Ignore non-JSON frames
      }
    };

    ws.onerror = () => {
      if (cancelled) return;
      setOscWsState({ url: normalizedUrl, status: "error" });
      setOscLastAck(
        `Unable to reach ${normalizedUrl} (is npm run booth:osc-bridge running?)`
      );
    };

    ws.onclose = () => {
      if (cancelled) return;
      if (oscWsRef.current === ws) {
        oscWsRef.current = null;
      }
      setOscWsState((prev) => ({
        url: normalizedUrl,
        status:
          prev?.url === normalizedUrl && prev.status === "error"
            ? "error"
            : "disconnected",
      }));
    };

    return () => {
      cancelled = true;
      ws.close();
      if (oscWsRef.current === ws) {
        oscWsRef.current = null;
      }
    };
  }, [oscBridgeActive, oscUrlCheck.valid, oscUrlCheck.normalizedUrl]);

  const handleSaveOscSettings = useCallback((next: OscBridgeSettings) => {
    setOscSettings(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(OSC_BRIDGE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    }
    setOscPopoverOpen(false);
  }, []);

  const handleTestOscPing = useCallback(() => {
    const ws = oscWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(buildOscPingFrame(oscSettings)));
  }, [oscSettings]);

  const dispatchOscCue = useCallback(
    (cue: ScriptCueFlag) => {
      const ws = oscWsRef.current;
      if (!oscSettings.enabled || !ws || ws.readyState !== WebSocket.OPEN) return;
      const frame = buildOscRelayFrame(cue, oscSettings);
      if (!frame) return;
      ws.send(JSON.stringify(frame));
    },
    [oscSettings]
  );

  return {
    oscSettings,
    oscStatus,
    oscPopoverOpen,
    setOscPopoverOpen,
    oscLastAck,
    handleSaveOscSettings,
    handleTestOscPing,
    dispatchOscCue,
  };
}
