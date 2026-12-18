// Thin client for safety/safety_api.py. FAIL-CLOSED: if the Safety API is down, slow, or returns
// anything unexpected, every check here resolves "not safe" - a missing safety brain must never be
// silently treated as "no objections". Start it with:  python3 safety/safety_api.py
const BASE = process.env.SAFETY_API_URL || "http://127.0.0.1:8787";
const TOKEN = process.env.SAFETY_API_TOKEN || "";
const TIMEOUT_MS = +(process.env.SAFETY_TIMEOUT_MS || 2000);

async function call(path, body) {
  try {
    const res = await fetch(BASE + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}) },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const j = await res.json().catch(() => ({}));
    return { reachable: true, httpOk: res.ok, ...j };
  } catch (e) {
    return { reachable: false, ok: false, reason: `Safety API unreachable at ${BASE} (${e.message}) - failing closed` };
  }
}

/** Ask the safety brain whether a command is allowed (bounds, rate-limit, e-stop, watchdog). */
export async function validate(cmd) {
  const r = await call("/validate", cmd);
  if (!r.reachable) return { ok: false, reason: r.reason };
  return { ok: !!r.ok, reason: r.reason, command: r.command, id: r.id, angle: r.angle, state: r.state, clamped: r.clamped };
}

/** Call periodically (every ~1-2s while the agent is alive) so the API's watchdog knows we're alive. */
export async function heartbeat() {
  const r = await call("/heartbeat", {});
  return r.reachable && r.ok !== false;
}

/** Report a sensor reading for rolling anomaly detection; critical=true can itself latch an e-stop. */
export async function sensor(name, value, critical = false) {
  return call("/sensor", { name, value, critical });
}

export async function estop(reason) { return call("/estop", { reason }); }
export async function reset() { return call("/reset", {}); }

export async function status() {
  try {
    const res = await fetch(BASE + "/status", { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { reachable: true, ...(await res.json()) };
  } catch (e) {
    return { reachable: false, estopped: true, reason: `Safety API unreachable (${e.message})` };
  }
}

let hbTimer = null;
/** Start/stop the background heartbeat. Call startHeartbeat() once when the agent boots. */
export function startHeartbeat(intervalMs = 1500) {
  stopHeartbeat();
  hbTimer = setInterval(() => { heartbeat().catch(() => {}); }, intervalMs);
  heartbeat().catch(() => {});
}
export function stopHeartbeat() { if (hbTimer) clearInterval(hbTimer); hbTimer = null; }
