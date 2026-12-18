// Robot bridge: your own ESP32 board, paired by a secret token only you can read off its Serial Monitor (see firmware/).
// Two transports, auto-selected: USB serial (PC, Web Serial, Chrome/Edge only) or Wi-Fi (phone or PC, same local network, no PC agent needed).
// This only ever talks to a board you flashed yourself and whose token you typed in; it never scans, guesses tokens, or reaches other people's devices.
let port: any = null, writer: any = null;
const lines: string[] = [];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

async function sendSerial(cmd: string): Promise<string> {
  if (!port || !writer) return "Not connected. Ask me to connect first (USB) or set the Wi-Fi IP + token in Settings -> My robot.";
  lines.length = 0;
  await writer.write(new TextEncoder().encode(cmd + "\n"));
  await new Promise((r) => setTimeout(r, 450));
  return `> ${cmd}\n${lines.join("\n") || "(no reply from the board)"}`;
}

// ---- Wi-Fi transport (set from Settings -> My robot; also usable from the Android app without a PC) ----
let netHost = "", netToken = "";
export function setRobotNet(host: string, tok: string) { netHost = host.trim().replace(/^https?:\/\//, "").replace(/\/+$/, ""); netToken = tok.trim(); }
export function robotNetReady() { return !!netHost && !!netToken; }

async function sendNet(cmd: string): Promise<string> {
  if (!netHost || !netToken) return "No Wi-Fi robot paired. Settings -> My robot: enter the board's IP (or jarvisbot.local) and the token it printed on Serial.";
  try {
    const res = await fetch(`http://${netHost}/cmd`, { method: "POST", headers: { "content-type": "text/plain", "x-jarvis-token": netToken }, body: cmd, signal: AbortSignal.timeout(4000) });
    const t = await res.text();
    if (res.status === 401) return "Wrong token - check Settings -> My robot against what the board's Serial Monitor printed.";
    if (res.status === 429) return "Too many wrong tokens recently; the board is cooling off for ~30s.";
    return t || `(empty reply, HTTP ${res.status})`;
  } catch (e) {
    return `Could not reach ${netHost} (${(e as Error).message}). Check it's on the same Wi-Fi, and that this page can call plain http:// (it can when JARVIS itself runs over http, or inside the Android app).`;
  }
}

const send = (cmd: string) => (netHost ? sendNet(cmd) : sendSerial(cmd));

export async function robot(a: any): Promise<string> {
  const id = Math.trunc(Number(a?.id ?? 0));
  switch (a?.do) {
    case "wifi_pair": {
      const host = String(a.host || a.ip || "").trim(), tok = String(a.token || "").trim();
      if (!host || tok.length < 8) return "Need both the board's IP/hostname and its token (from Serial Monitor on first boot).";
      setRobotNet(host, tok);
      return sendNet("STATUS");
    }
    case "wifi_forget": setRobotNet("", ""); return "Forgot the Wi-Fi robot pairing.";
    case "connect": {
      const s = (navigator as any).serial;
      if (!s) return "Web Serial is not supported here. Use Chrome or Edge on a PC, or pair over Wi-Fi instead (Settings -> My robot).";
      port = await s.requestPort(); await port.open({ baudRate: 115200 }); writer = port.writable.getWriter();
      (async () => { const rd = port.readable.getReader(), dec = new TextDecoder(); let b = "";
        for (;;) { const { done, value } = await rd.read(); if (done) break; b += dec.decode(value, { stream: true });
          const p = b.split("\n"); b = p.pop() || ""; for (const l of p) if (l.trim()) { lines.push(l.trim()); if (lines.length > 30) lines.shift(); } } })().catch(() => {});
      return "Connected to the board over USB.";
    }
    case "estop": return send("ESTOP");
    case "status": return send("STATUS");
    case "reset": return send("RESET");
    case "servo": {
      if (!(id >= 0 && id <= 7)) return "Servo id must be 0-7";
      const want = Number(a.angle); if (!Number.isFinite(want)) return "angle must be a number";
      const ang = clamp(Math.round(want), 10, 170);
      return (ang !== want ? `(clamped ${want} -> ${ang}, mechanical stops)\n` : "") + await send(`SERVO ${id} ${ang}`);
    }
    case "relay": {
      if (!(id >= 0 && id <= 3)) return "Relay id must be 0-3";
      return send(`RELAY ${id} ${a.state === "on" ? 1 : 0}`);
    }
    case "sequence": {
      // Simple time-parameterized motion: a list of waypoints, each held for holdMs before the next.
      // Every step still goes through the normal single-step clamp/send path - this only adds timing,
      // never bypasses a safety check. {"do":"sequence","steps":[{"do":"servo","id":0,"angle":90,"holdMs":500}, ...]}
      const steps = Array.isArray(a.steps) ? a.steps : [];
      if (!steps.length) return "sequence needs a non-empty steps array";
      if (steps.length > 200) return "sequence is limited to 200 steps at a time";
      const log: string[] = [];
      for (const [i, step] of steps.entries()) {
        if (step?.do !== "servo" && step?.do !== "relay") { log.push(`step ${i}: skipped (only "servo" or "relay" allowed in a sequence)`); continue; }
        log.push(`step ${i}: ` + (await robot(step)));
        const hold = Math.max(0, Math.min(10000, Math.trunc(Number(step.holdMs) || 0)));
        if (hold) await new Promise((r) => setTimeout(r, hold));
      }
      return log.join("\n");
    }
    default: return "Unknown robot action";
  }
}
