import type { ScriptCueFlag } from "./script-cue-helpers.ts";

export type OscTargetKind = "qlab" | "eos";

export type OscArg =
  | { type: "i"; value: number }
  | { type: "f"; value: number }
  | { type: "s"; value: string };

export interface OscCommand {
  target: OscTargetKind;
  address: string;
  args: OscArg[];
}

export interface OscBridgeSettings {
  enabled: boolean;
  wsUrl: string;
  token: string;
  qlabHost: string;
  qlabPort: number;
  eosHost: string;
  eosPort: number;
  eosCueList: number;
}

export interface OscRelayTriggerFrame {
  type: "trigger";
  token?: string;
  target: OscTargetKind;
  host: string;
  port: number;
  address: string;
  args: OscArg[];
  cueId: string;
  label: string;
}

export interface OscRelayPingFrame {
  type: "ping";
  token?: string;
}

export const OSC_BRIDGE_STORAGE_KEY = "staged:osc-bridge-settings";

export const DEFAULT_OSC_BRIDGE_SETTINGS: OscBridgeSettings = {
  enabled: false,
  wsUrl: "ws://127.0.0.1:4789",
  token: "",
  qlabHost: "127.0.0.1",
  qlabPort: 53000,
  eosHost: "127.0.0.1",
  eosPort: 8000,
  eosCueList: 1,
};

const textEncoder = new TextEncoder();

/**
 * Strictly validates that a companion relay WebSocket URL points only to localhost
 * (`ws://127.0.0.1:<port>` or `ws://localhost:<port>`). Never allows remote hosts.
 */
export function validateLocalBridgeWsUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl: string | null;
  error?: string;
} {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: null, error: "Bridge WebSocket URL is required." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: null, error: "Invalid WebSocket URL format." };
  }

  if (parsed.protocol !== "ws:") {
    return {
      valid: false,
      normalizedUrl: null,
      error: "Local bridge URL must use the ws:// protocol.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost") {
    return {
      valid: false,
      normalizedUrl: null,
      error: "Local bridge URL must target 127.0.0.1 or localhost only.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalizedUrl: null,
      error: "Credentials must not be embedded in the WebSocket URL.",
    };
  }

  const portNum = parsed.port ? Number(parsed.port) : 80;
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return {
      valid: false,
      normalizedUrl: null,
      error: "Bridge port must be an integer between 1 and 65535.",
    };
  }

  return {
    valid: true,
    normalizedUrl: `ws://${host}:${portNum}${parsed.pathname === "/" ? "" : parsed.pathname}`,
  };
}

export function normalizeOscBridgeSettings(
  raw: Partial<OscBridgeSettings> | null | undefined
): OscBridgeSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_OSC_BRIDGE_SETTINGS };
  const clampPort = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : fallback;
  };
  const cueList = Number(raw.eosCueList);
  return {
    enabled: Boolean(raw.enabled),
    wsUrl:
      typeof raw.wsUrl === "string" && raw.wsUrl.trim()
        ? raw.wsUrl.trim()
        : DEFAULT_OSC_BRIDGE_SETTINGS.wsUrl,
    token: typeof raw.token === "string" ? raw.token.trim() : "",
    qlabHost:
      typeof raw.qlabHost === "string" && raw.qlabHost.trim()
        ? raw.qlabHost.trim()
        : DEFAULT_OSC_BRIDGE_SETTINGS.qlabHost,
    qlabPort: clampPort(raw.qlabPort, DEFAULT_OSC_BRIDGE_SETTINGS.qlabPort),
    eosHost:
      typeof raw.eosHost === "string" && raw.eosHost.trim()
        ? raw.eosHost.trim()
        : DEFAULT_OSC_BRIDGE_SETTINGS.eosHost,
    eosPort: clampPort(raw.eosPort, DEFAULT_OSC_BRIDGE_SETTINGS.eosPort),
    eosCueList:
      Number.isInteger(cueList) && cueList >= 1 && cueList <= 999
        ? cueList
        : DEFAULT_OSC_BRIDGE_SETTINGS.eosCueList,
  };
}

function sanitizeOscCueSegment(cueNumber: string): string {
  return cueNumber.trim().replace(/[^a-zA-Z0-9._-]/g, "");
}

/**
 * Maps a ScriptCueFlag into a target QLab or ETCnomad/EOS OSC command.
 * - SQ / PROJECTION -> QLab `/cue/{cueNumber}/start`
 * - LX / SPOT       -> ETCnomad / EOS `/eos/cue/{cueList}/{cueNumber}/fire`
 * - FLY / DECK      -> null (manual rail/deck cues)
 */
export function mapScriptCueToOscCommand(
  cue: Pick<ScriptCueFlag, "department" | "cueNumber">,
  options: { eosCueList?: number } = {}
): OscCommand | null {
  const segment = sanitizeOscCueSegment(cue.cueNumber);
  if (!segment) return null;

  if (cue.department === "SQ" || cue.department === "PROJECTION") {
    return {
      target: "qlab",
      address: `/cue/${segment}/start`,
      args: [],
    };
  }

  if (cue.department === "LX" || cue.department === "SPOT") {
    const cueList =
      options.eosCueList && Number.isInteger(options.eosCueList) && options.eosCueList > 0
        ? options.eosCueList
        : 1;
    return {
      target: "eos",
      address: `/eos/cue/${cueList}/${segment}/fire`,
      args: [],
    };
  }

  return null;
}

export function buildQlabPanicCommand(): OscCommand {
  return {
    target: "qlab",
    address: "/panic",
    args: [],
  };
}

/**
 * Encodes a UTF-8 string as an OSC 1.0 null-terminated, 4-byte-padded Uint8Array.
 * Per OSC 1.0 spec, at least one null byte is always appended, then padded with 0x00
 * to the next multiple of 4 bytes.
 */
export function encodeOscString(value: string): Uint8Array {
  const bytes = textEncoder.encode(value);
  const lengthWithNull = bytes.length + 1;
  const paddedLength = Math.ceil(lengthWithNull / 4) * 4;
  const out = new Uint8Array(paddedLength);
  out.set(bytes, 0);
  return out;
}

/**
 * Encodes an OSC 1.0 binary UDP packet (address + type tag string + big-endian args).
 */
export function encodeOscPacket(address: string, args: readonly OscArg[] = []): Uint8Array {
  const trimmedAddress = address.trim();
  if (!trimmedAddress.startsWith("/")) {
    throw new Error(`OSC address must start with '/': received "${address}"`);
  }

  const addressBuf = encodeOscString(trimmedAddress);
  const typeTag = "," + args.map((a) => a.type).join("");
  const typeTagBuf = encodeOscString(typeTag);

  const argBuffers: Uint8Array[] = [];
  for (const arg of args) {
    if (arg.type === "i") {
      const buf = new Uint8Array(4);
      new DataView(buf.buffer).setInt32(0, Math.trunc(arg.value), false);
      argBuffers.push(buf);
    } else if (arg.type === "f") {
      const buf = new Uint8Array(4);
      new DataView(buf.buffer).setFloat32(0, arg.value, false);
      argBuffers.push(buf);
    } else if (arg.type === "s") {
      argBuffers.push(encodeOscString(arg.value));
    }
  }

  const totalLength =
    addressBuf.length +
    typeTagBuf.length +
    argBuffers.reduce((sum, b) => sum + b.length, 0);

  const packet = new Uint8Array(totalLength);
  let offset = 0;
  packet.set(addressBuf, offset);
  offset += addressBuf.length;
  packet.set(typeTagBuf, offset);
  offset += typeTagBuf.length;
  for (const b of argBuffers) {
    packet.set(b, offset);
    offset += b.length;
  }

  return packet;
}

export function buildOscRelayFrame(
  cue: Pick<ScriptCueFlag, "id" | "department" | "cueNumber" | "label">,
  settings: OscBridgeSettings
): OscRelayTriggerFrame | null {
  const command = mapScriptCueToOscCommand(cue, {
    eosCueList: settings.eosCueList,
  });
  if (!command) return null;

  const isQlab = command.target === "qlab";
  return {
    type: "trigger",
    ...(settings.token.trim() ? { token: settings.token.trim() } : {}),
    target: command.target,
    host: isQlab ? settings.qlabHost : settings.eosHost,
    port: isQlab ? settings.qlabPort : settings.eosPort,
    address: command.address,
    args: command.args,
    cueId: cue.id,
    label: cue.label,
  };
}

export function buildOscPingFrame(settings: Pick<OscBridgeSettings, "token">): OscRelayPingFrame {
  return {
    type: "ping",
    ...(settings.token.trim() ? { token: settings.token.trim() } : {}),
  };
}
