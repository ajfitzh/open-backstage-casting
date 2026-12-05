"use client";

import React, { useState } from "react";
import { Radio, Send, Terminal, X } from "lucide-react";
import {
  normalizeOscBridgeSettings,
  validateLocalBridgeWsUrl,
  type OscBridgeSettings,
} from "@/app/lib/osc-bridge-helpers";

export type OscBridgeConnectionStatus = "disconnected" | "connecting" | "connected" | "error";

interface ScriptOscBridgePopoverProps {
  settings: OscBridgeSettings;
  status: OscBridgeConnectionStatus;
  lastAckMessage: string | null;
  onSaveSettings: (next: OscBridgeSettings) => void;
  onTestPing: () => void;
  onClose: () => void;
}

export default function ScriptOscBridgePopover({
  settings,
  status,
  lastAckMessage,
  onSaveSettings,
  onTestPing,
  onClose,
}: ScriptOscBridgePopoverProps) {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [wsUrl, setWsUrl] = useState(settings.wsUrl);
  const [token, setToken] = useState(settings.token);
  const [qlabHost, setQlabHost] = useState(settings.qlabHost);
  const [qlabPort, setQlabPort] = useState(String(settings.qlabPort));
  const [eosHost, setEosHost] = useState(settings.eosHost);
  const [eosPort, setEosPort] = useState(String(settings.eosPort));
  const [eosCueList, setEosCueList] = useState(String(settings.eosCueList));
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const urlCheck = validateLocalBridgeWsUrl(wsUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      setValidationError(urlCheck.error || "Invalid local WebSocket URL.");
      return;
    }
    setValidationError(null);

    const next = normalizeOscBridgeSettings({
      enabled,
      wsUrl: urlCheck.normalizedUrl,
      token,
      qlabHost,
      qlabPort: Number(qlabPort),
      eosHost,
      eosPort: Number(eosPort),
      eosCueList: Number(eosCueList),
    });
    onSaveSettings(next);
  };

  const statusBadge =
    status === "connected"
      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
      : status === "error"
      ? "bg-red-500/15 border-red-400/40 text-red-200"
      : status === "connecting"
      ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
      : "bg-zinc-800 border-white/10 text-zinc-400";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local OSC Companion Bridge Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-3xl bg-zinc-900 border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-zinc-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio size={16} className="text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-black tracking-tight text-white">
                Local OSC Companion Bridge
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                Dispatch live GO cues to QLab &amp; ETCnomad / EOS over localhost
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="osc-bridge-status-badge"
              className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${statusBadge}`}
            >
              {status}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close OSC Bridge settings"
              className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Enable Toggle */}
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-zinc-950/70 border border-white/10 px-4 py-3 cursor-pointer">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-white">
                Bridge Enabled
              </p>
              <p className="text-[11px] text-zinc-400">
                Fire OSC packets automatically whenever GO is pressed
              </p>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-500 rounded"
            />
          </label>

          {/* Local WS URL + Token */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="osc-ws-url"
                className="block text-[10px] font-black uppercase tracking-widest text-zinc-400"
              >
                Local Relay WS URL
              </label>
              <input
                id="osc-ws-url"
                type="text"
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                placeholder="ws://127.0.0.1:4789"
                className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="osc-token"
                className="block text-[10px] font-black uppercase tracking-widest text-zinc-400"
              >
                Shared Token (Optional)
              </label>
              <input
                id="osc-token"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Matches --token flag"
                className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
            </div>
          </div>

          {/* QLab Target */}
          <div className="rounded-2xl bg-zinc-950/60 border border-emerald-500/20 p-3.5 space-y-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
              QLab Target (SQ &amp; PROJECTION → /cue/&lt;#&gt;/start)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                aria-label="QLab Host"
                value={qlabHost}
                onChange={(e) => setQlabHost(e.target.value)}
                placeholder="127.0.0.1"
                className="col-span-2 rounded-xl bg-zinc-900 border border-white/10 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
              <input
                type="number"
                aria-label="QLab Port"
                min={1}
                max={65535}
                value={qlabPort}
                onChange={(e) => setQlabPort(e.target.value)}
                placeholder="53000"
                className="rounded-xl bg-zinc-900 border border-white/10 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
            </div>
          </div>

          {/* EOS Target */}
          <div className="rounded-2xl bg-zinc-950/60 border border-amber-500/20 p-3.5 space-y-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              ETCnomad / EOS Target (LX &amp; SPOT → /eos/cue/{eosCueList || "1"}/&lt;#&gt;/fire)
            </p>
            <div className="grid grid-cols-4 gap-2">
              <input
                type="text"
                aria-label="EOS Host"
                value={eosHost}
                onChange={(e) => setEosHost(e.target.value)}
                placeholder="127.0.0.1"
                className="col-span-2 rounded-xl bg-zinc-900 border border-white/10 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
              <input
                type="number"
                aria-label="EOS Port"
                min={1}
                max={65535}
                value={eosPort}
                onChange={(e) => setEosPort(e.target.value)}
                placeholder="8000"
                className="rounded-xl bg-zinc-900 border border-white/10 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
              <input
                type="number"
                aria-label="EOS Cue List"
                min={1}
                max={999}
                value={eosCueList}
                onChange={(e) => setEosCueList(e.target.value)}
                title="EOS Cue List Number"
                placeholder="List 1"
                className="rounded-xl bg-zinc-900 border border-white/10 px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </div>
          </div>

          {/* CLI helper + last status */}
          <div className="rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-[11px] font-mono text-zinc-400 flex items-center gap-2">
            <Terminal size={13} className="text-zinc-500 shrink-0" />
            <span className="truncate">Run locally: npm run booth:osc-bridge</span>
          </div>

          {lastAckMessage && (
            <p className="rounded-xl bg-zinc-950 border border-white/10 px-3 py-2 text-[11px] font-mono text-zinc-300">
              {lastAckMessage}
            </p>
          )}

          {validationError && (
            <p className="rounded-xl bg-red-500/15 border border-red-500/35 px-3 py-2 text-xs text-red-200">
              {validationError}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onTestPing}
              disabled={status !== "connected"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
            >
              <Send size={12} />
              Test Ping
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 transition-colors"
              >
                Close
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black uppercase tracking-wider text-zinc-950 transition-colors"
              >
                Save Bridge
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
