#!/usr/bin/env node
/**
 * Staged — Local OSC / MIDI Companion Relay Bridge (Zero-Dependency)
 *
 * Listens on ws://127.0.0.1:<port> (default 4789), receives JSON cue-trigger
 * frames from Staged's Show Caller Mode, encodes valid OSC 1.0 binary packets,
 * and dispatches them via UDP to QLab (default 127.0.0.1:53000) or
 * ETCnomad / EOS (default 127.0.0.1:8000).
 *
 * Usage:
 *   npm run booth:osc-bridge
 *   node scripts/osc-bridge-relay.mjs --port 4789 --token my-secret
 */

import http from "node:http";
import crypto from "node:crypto";
import dgram from "node:dgram";

const WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const textEncoder = new TextEncoder();

function parseArgs(argv) {
  const config = {
    port: 4789,
    token: "",
    qlabHost: "127.0.0.1",
    qlabPort: 53000,
    eosHost: "127.0.0.1",
    eosPort: 8000,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (!next) continue;
    if (flag === "--port") {
      const p = Number(next);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) config.port = p;
      i += 1;
    } else if (flag === "--token") {
      config.token = String(next).trim();
      i += 1;
    } else if (flag === "--qlab-host") {
      config.qlabHost = String(next).trim();
      i += 1;
    } else if (flag === "--qlab-port") {
      const p = Number(next);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) config.qlabPort = p;
      i += 1;
    } else if (flag === "--eos-host") {
      config.eosHost = String(next).trim();
      i += 1;
    } else if (flag === "--eos-port") {
      const p = Number(next);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) config.eosPort = p;
      i += 1;
    }
  }
  return config;
}

function encodeOscString(value) {
  const bytes = textEncoder.encode(String(value));
  const paddedLength = Math.ceil((bytes.length + 1) / 4) * 4;
  const out = new Uint8Array(paddedLength);
  out.set(bytes, 0);
  return out;
}

function encodeOscPacket(address, args = []) {
  const trimmed = String(address || "").trim();
  if (!trimmed.startsWith("/")) {
    throw new Error(`Invalid OSC address: "${address}"`);
  }
  const addressBuf = encodeOscString(trimmed);
  const typeTagBuf = encodeOscString("," + args.map((a) => a.type).join(""));
  const argBuffers = [];

  for (const arg of args) {
    if (arg.type === "i") {
      const buf = new Uint8Array(4);
      new DataView(buf.buffer).setInt32(0, Math.trunc(Number(arg.value) || 0), false);
      argBuffers.push(buf);
    } else if (arg.type === "f") {
      const buf = new Uint8Array(4);
      new DataView(buf.buffer).setFloat32(0, Number(arg.value) || 0, false);
      argBuffers.push(buf);
    } else if (arg.type === "s") {
      argBuffers.push(encodeOscString(arg.value ?? ""));
    }
  }

  const total =
    addressBuf.length +
    typeTagBuf.length +
    argBuffers.reduce((acc, b) => acc + b.length, 0);
  const packet = Buffer.allocUnsafe(total);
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

function encodeWsFrame(payloadText, opcode = 0x1) {
  const payload = Buffer.from(payloadText, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendJson(socket, obj) {
  if (socket.destroyed || !socket.writable) return;
  socket.write(encodeWsFrame(JSON.stringify(obj), 0x1));
}

const config = parseArgs(process.argv.slice(2));
const udpSocket = dgram.createSocket("udp4");

function handleClientMessage(socket, rawText) {
  let msg;
  try {
    msg = JSON.parse(rawText);
  } catch {
    sendJson(socket, { type: "error", ok: false, error: "Invalid JSON payload." });
    return;
  }

  if (config.token && msg.token !== config.token) {
    sendJson(socket, { type: "error", ok: false, error: "Unauthorized: invalid bridge token." });
    return;
  }

  if (msg.type === "ping") {
    sendJson(socket, {
      type: "pong",
      ok: true,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (msg.type === "trigger") {
    const target = msg.target === "eos" ? "eos" : "qlab";
    const host =
      typeof msg.host === "string" && msg.host.trim()
        ? msg.host.trim()
        : target === "eos"
        ? config.eosHost
        : config.qlabHost;
    const portNum = Number(msg.port);
    const port =
      Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535
        ? portNum
        : target === "eos"
        ? config.eosPort
        : config.qlabPort;

    try {
      const packet = encodeOscPacket(msg.address, Array.isArray(msg.args) ? msg.args : []);
      udpSocket.send(packet, port, host, (err) => {
        if (err) {
          console.error(`[OSC-ERR] ${target} -> ${host}:${port} ${msg.address}:`, err.message);
          sendJson(socket, {
            type: "ack",
            ok: false,
            cueId: msg.cueId ?? null,
            error: err.message,
          });
          return;
        }
        console.log(
          `[OSC-TX] ${target.toUpperCase()} -> ${host}:${port} ${msg.address} (${packet.length}B)`
        );
        sendJson(socket, {
          type: "ack",
          ok: true,
          cueId: msg.cueId ?? null,
          target,
          host,
          port,
          address: msg.address,
          bytes: packet.length,
        });
      });
    } catch (err) {
      sendJson(socket, {
        type: "ack",
        ok: false,
        cueId: msg.cueId ?? null,
        error: err instanceof Error ? err.message : "Failed to encode OSC packet.",
      });
    }
    return;
  }

  sendJson(socket, { type: "error", ok: false, error: `Unknown frame type: ${msg.type}` });
}

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      service: "staged-osc-bridge-relay",
      status: "ready",
      wsUrl: `ws://127.0.0.1:${config.port}`,
    })
  );
});

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key || typeof key !== "string") {
    socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    socket.destroy();
    return;
  }

  const acceptKey = crypto
    .createHash("sha1")
    .update(key + WS_MAGIC_GUID)
    .digest("base64");

  socket.write(
    [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${acceptKey}`,
      "\r\n",
    ].join("\r\n")
  );

  let buffer = Buffer.alloc(0);

  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);

    while (buffer.length >= 2) {
      const firstByte = buffer[0];
      const secondByte = buffer[1];
      const opcode = firstByte & 0x0f;
      const isMasked = (secondByte & 0x80) !== 0;
      let payloadLen = secondByte & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = isMasked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      const maskKey = isMasked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;

      const payload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
      buffer = buffer.subarray(offset + payloadLen);

      if (maskKey) {
        for (let i = 0; i < payload.length; i += 1) {
          payload[i] ^= maskKey[i % 4];
        }
      }

      if (opcode === 0x8) {
        socket.end();
        return;
      }
      if (opcode === 0x9) {
        socket.write(encodeWsFrame(payload.toString("utf8"), 0xA));
        continue;
      }
      if (opcode === 0x1) {
        handleClientMessage(socket, payload.toString("utf8"));
      }
    }
  });

  socket.on("error", () => {
    socket.destroy();
  });
});

server.listen(config.port, "127.0.0.1", () => {
  console.log(`Staged OSC Bridge Relay listening on ws://127.0.0.1:${config.port}`);
  console.log(`  QLab default target : ${config.qlabHost}:${config.qlabPort}`);
  console.log(`  EOS  default target : ${config.eosHost}:${config.eosPort}`);
  console.log(`  Shared token auth   : ${config.token ? "ENABLED" : "OFF"}`);
});
