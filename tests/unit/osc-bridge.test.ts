import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_OSC_BRIDGE_SETTINGS,
  buildOscPingFrame,
  buildOscRelayFrame,
  buildQlabPanicCommand,
  encodeOscPacket,
  encodeOscString,
  mapScriptCueToOscCommand,
  validateLocalBridgeWsUrl,
} from "../../app/lib/osc-bridge-helpers.ts";

describe("A6: Local OSC / MIDI Companion Relay Bridge", () => {
  it("encodes OSC 1.0 strings with null termination and 4-byte padding", () => {
    // "/go" = 3 bytes + 1 null = 4 bytes
    const s3 = encodeOscString("/go");
    assert.equal(s3.length, 4);
    assert.deepEqual(Array.from(s3), [47, 103, 111, 0]);

    // "/abc" = 4 bytes + 1 null -> padded to 8 bytes
    const s4 = encodeOscString("/abc");
    assert.equal(s4.length, 8);
    assert.deepEqual(Array.from(s4), [47, 97, 98, 99, 0, 0, 0, 0]);
  });

  it("encodes valid OSC 1.0 binary packets with int32, float32, and string args", () => {
    const packet = encodeOscPacket("/eos/cue/1/14/fire", [
      { type: "i", value: 42 },
      { type: "f", value: 1.5 },
      { type: "s", value: "go" },
    ]);

    // Address "/eos/cue/1/14/fire" (18 bytes + 1 null = 19 -> 20 bytes)
    // Type tag ",ifs" (4 bytes + 1 null = 5 -> 8 bytes)
    // int32 (4 bytes) + float32 (4 bytes) + "go" (4 bytes) = 12 bytes
    // Total = 40 bytes (multiple of 4)
    assert.equal(packet.length, 40);
    assert.equal(packet.length % 4, 0);

    const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
    assert.equal(view.getInt32(28, false), 42);
    assert.equal(view.getFloat32(32, false), 1.5);
    assert.deepEqual(Array.from(packet.slice(36, 40)), [103, 111, 0, 0]);

    // Rejects address without leading slash
    assert.throws(() => encodeOscPacket("cue/1/start"));
  });

  it("maps ScriptCueFlags to QLab and ETCnomad/EOS OSC addresses and supports panic", () => {
    const sq = mapScriptCueToOscCommand({ department: "SQ", cueNumber: "12" });
    assert.deepEqual(sq, { target: "qlab", address: "/cue/12/start", args: [] });

    const proj = mapScriptCueToOscCommand({ department: "PROJECTION", cueNumber: "4.5" });
    assert.deepEqual(proj, { target: "qlab", address: "/cue/4.5/start", args: [] });

    const lx = mapScriptCueToOscCommand({ department: "LX", cueNumber: "101" });
    assert.deepEqual(lx, { target: "eos", address: "/eos/cue/1/101/fire", args: [] });

    const spotCustomList = mapScriptCueToOscCommand(
      { department: "SPOT", cueNumber: "22.5" },
      { eosCueList: 3 }
    );
    assert.deepEqual(spotCustomList, {
      target: "eos",
      address: "/eos/cue/3/22.5/fire",
      args: [],
    });

    // Manual departments return null
    assert.equal(mapScriptCueToOscCommand({ department: "FLY", cueNumber: "1" }), null);
    assert.equal(mapScriptCueToOscCommand({ department: "DECK", cueNumber: "2" }), null);

    // Panic command
    assert.deepEqual(buildQlabPanicCommand(), {
      target: "qlab",
      address: "/panic",
      args: [],
    });
  });

  it("strictly validates localhost-only WebSocket bridge URLs", () => {
    const okIp = validateLocalBridgeWsUrl("ws://127.0.0.1:4789");
    assert.equal(okIp.valid, true);
    assert.equal(okIp.normalizedUrl, "ws://127.0.0.1:4789");

    const okHost = validateLocalBridgeWsUrl("ws://localhost:4789");
    assert.equal(okHost.valid, true);
    assert.equal(okHost.normalizedUrl, "ws://localhost:4789");

    assert.equal(validateLocalBridgeWsUrl("wss://127.0.0.1:4789").valid, false);
    assert.equal(validateLocalBridgeWsUrl("ws://evil.example.com:4789").valid, false);
    assert.equal(validateLocalBridgeWsUrl("ws://192.168.1.50:4789").valid, false);
    assert.equal(validateLocalBridgeWsUrl("http://127.0.0.1:4789").valid, false);
    assert.equal(validateLocalBridgeWsUrl("ws://user:pass@127.0.0.1:4789").valid, false);
  });

  it("builds trigger and ping frames with configured QLab/EOS hosts, ports, and token", () => {
    const settings = {
      ...DEFAULT_OSC_BRIDGE_SETTINGS,
      enabled: true,
      token: "booth-secret",
      qlabHost: "192.168.1.20",
      qlabPort: 53000,
      eosHost: "192.168.1.30",
      eosPort: 8000,
      eosCueList: 2,
    };

    const lxFrame = buildOscRelayFrame(
      { id: "cue_1", department: "LX", cueNumber: "14", label: "Blackout" },
      settings
    );
    assert.deepEqual(lxFrame, {
      type: "trigger",
      token: "booth-secret",
      target: "eos",
      host: "192.168.1.30",
      port: 8000,
      address: "/eos/cue/2/14/fire",
      args: [],
      cueId: "cue_1",
      label: "Blackout",
    });

    const sqFrame = buildOscRelayFrame(
      { id: "cue_2", department: "SQ", cueNumber: "7", label: "Thunder" },
      settings
    );
    assert.deepEqual(sqFrame, {
      type: "trigger",
      token: "booth-secret",
      target: "qlab",
      host: "192.168.1.20",
      port: 53000,
      address: "/cue/7/start",
      args: [],
      cueId: "cue_2",
      label: "Thunder",
    });

    assert.deepEqual(buildOscPingFrame(settings), {
      type: "ping",
      token: "booth-secret",
    });
  });
});
