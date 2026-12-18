// Low-level transport to the user's own ESP32 board (firmware/esp32_*.ino). This module only moves
// bytes; it does not decide whether a command is a good idea - that is safetyClient.mjs's job, which
// callers (agent/server.mjs tools) MUST consult first. Every call here still re-clamps bounds and has
// its own hard timeout, so even a bug upstream can't make this layer wait forever or send a wild value.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v)));
const SERVO_MIN = 10, SERVO_MAX = 170;
const SEND_TIMEOUT_MS = +(process.env.ROBOT_SEND_TIMEOUT_MS || 2000);

function cmdFor(a) {
  const id = Math.trunc(Number(a?.id ?? 0));
  switch (a?.do) {
    case "estop": return "ESTOP";
    case "status": return "STATUS";
    case "sensors": return "SENSORS";
    case "reset": return "RESET";
    case "servo": {
      if (!(id >= 0 && id <= 7)) throw new Error("servo id must be 0-7");
      const want = Number(a.angle);
      if (!Number.isFinite(want)) throw new Error("angle must be a number");
      return `SERVO ${id} ${clamp(Math.round(want), SERVO_MIN, SERVO_MAX)}`;
    }
    case "relay": {
      if (!(id >= 0 && id <= 3)) throw new Error("relay id must be 0-3");
      return `RELAY ${id} ${a.state === "on" ? 1 : 0}`;
    }
    default: throw new Error(`Unknown robot action: ${a?.do}`);
  }
}

function withTimeout(promise, ms, label) {
  let t;
  const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms); });
  return Promise.race([promise.finally(() => clearTimeout(t)), timeout]);
}

// ---- Wi-Fi (HTTP) transport: talks to firmware/esp32_http_node.ino. No PC agent required on the
// robot's side, but THIS module runs on the PC (or wherever agent/server.mjs runs) and reaches the
// board over the LAN. ----
export function wifiTransport(host, token) {
  const base = `http://${String(host).trim().replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return {
    kind: "wifi",
    async send(a) {
      const cmd = cmdFor(a);
      const res = await withTimeout(
        fetch(`${base}/cmd`, { method: "POST", headers: { "content-type": "text/plain", "x-jarvis-token": token }, body: cmd }),
        SEND_TIMEOUT_MS, "Wi-Fi send"
      );
      const text = await res.text();
      if (res.status === 401) throw new Error("Wrong robot token");
      if (res.status === 429) throw new Error("Robot is locked out after repeated bad tokens; wait ~30s");
      if (!res.ok) throw new Error(`Robot HTTP ${res.status}: ${text}`);
      return text;
    },
  };
}

// ---- USB-serial transport: talks to firmware/esp32_stark_node.ino from the PC the agent runs on. ----
export async function serialTransport(path, baudRate = 115200) {
  let SerialPortCtor;
  try {
    ({ SerialPort: SerialPortCtor } = await import("serialport"));
  } catch {
    throw new Error('USB-serial needs the "serialport" package: run `npm install serialport` in the agent folder, or use the Wi-Fi transport instead.');
  }
  const port = new SerialPortCtor({ path, baudRate });
  let buf = "";
  const lines = [];
  port.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    const parts = buf.split("\n");
    buf = parts.pop() ?? "";
    for (const l of parts) if (l.trim()) { lines.push(l.trim()); if (lines.length > 30) lines.shift(); }
  });
  await withTimeout(new Promise((res, rej) => port.open((err) => (err ? rej(err) : res()))), SEND_TIMEOUT_MS, "Serial open");
  return {
    kind: "serial",
    async send(a) {
      const cmd = cmdFor(a);
      lines.length = 0;
      await withTimeout(new Promise((res, rej) => port.write(cmd + "\n", (err) => (err ? rej(err) : res()))), SEND_TIMEOUT_MS, "Serial write");
      await new Promise((r) => setTimeout(r, 450)); // let the board reply before we read `lines`
      return lines.join("\n") || "(no reply from the board)";
    },
    async close() { await new Promise((r) => port.close(() => r())); },
  };
}

