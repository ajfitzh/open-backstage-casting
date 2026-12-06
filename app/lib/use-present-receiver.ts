"use client";

import { useEffect, useMemo, useState } from "react";
import type { PortableServicePack, PresentationSlideFrame } from "./worship-presenter-helpers";
import {
  createInitialPresentLiveState,
  getPresentChannelName,
  isParentAlertActive,
  presentLiveReducer,
  type PresentChannelMessage,
  type PresentLiveState,
  type PresentSenderRole,
} from "./present-sync-helpers";
import { loadServicePackOffline, saveServicePackOffline } from "./present-offline-cache";

export function usePresentReceiver(params: {
  tenant: string;
  serviceId: string;
  role: Exclude<PresentSenderRole, "operator">;
}) {
  const { tenant, serviceId, role } = params;
  const [pack, setPack] = useState<PortableServicePack | null>(null);
  const [liveState, setLiveState] = useState<PresentLiveState>(() =>
    createInitialPresentLiveState({
      tenantSlug: tenant,
      serviceId: serviceId || "default",
      nowMs: 0,
    })
  );
  const [connected, setConnected] = useState(
    () => typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Tick every second so clock and alert expiration stay accurate offline
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Load cached Service Pack from IndexedDB immediately (zero network required)
  useEffect(() => {
    let cancelled = false;
    void loadServicePackOffline(tenant, serviceId === "default" ? undefined : serviceId).then(
      (cached) => {
        if (cancelled || !cached) return;
        setPack(cached);
        setLiveState((prev) =>
          prev.updatedAt > 0
            ? prev
            : createInitialPresentLiveState({
                tenantSlug: tenant,
                serviceId: cached.service.id,
                serviceTitle: cached.service.title,
                frames: cached.frames,
                nowMs: 0,
              })
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, [tenant, serviceId]);

  // Subscribe to BroadcastChannel for <16ms live updates
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }

    const channelName = getPresentChannelName(tenant, serviceId || "default");
    const channel = new BroadcastChannel(channelName);

    channel.onmessage = (event: MessageEvent<PresentChannelMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      setConnected(true);

      if (msg.type === "PACK_SYNC" && msg.pack) {
        setPack(msg.pack);
        void saveServicePackOffline(msg.pack);
      } else if (msg.type === "STATE_SYNC" && msg.state) {
        setLiveState((prev) =>
          presentLiveReducer(prev, {
            type: "APPLY_REMOTE_STATE",
            state: msg.state,
          })
        );
      }
    };

    // Request immediate state + pack snapshot from Operator Console
    channel.postMessage({
      type: "REQUEST_SYNC",
      sender: role,
    } satisfies PresentChannelMessage);

    return () => {
      channel.close();
      setConnected(false);
    };
  }, [tenant, serviceId, role]);

  const frames: PresentationSlideFrame[] = useMemo(() => pack?.frames || [], [pack]);
  const currentFrame = frames[liveState.activeFrameIndex] || null;
  const nextFrame = frames[liveState.activeFrameIndex + 1] || null;
  const alertActive = isParentAlertActive(liveState.alert, nowMs);

  return {
    pack,
    frames,
    liveState,
    currentFrame,
    nextFrame,
    alertActive,
    connected,
    nowMs,
  };
}
