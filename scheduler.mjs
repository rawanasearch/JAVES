// Proactive automation for the device agent: jobs that run on their own schedule, with no chat
// message needed to trigger them. Lives here (not in the Next.js app) because this agent process
// is the one part of JARVIS meant to stay running continuously on the user's own machine.
//
// Two job kinds:
//  - "digest"       : once a day at a given local HH:MM, builds a short status text and notifies.
//  - "sensor_watch"  : every N seconds, asks the connected robot for STATUS and feeds any numeric
//                      fields into the safety layer's anomaly detector (lib/safetyClient.mjs),
//                      so drift gets caught even if nobody is actively pushing sensor readings in.
//
// Notifications always get a durable local row (table "notifications") regardless of anything else,
// so this is useful with zero external services. If NOTIFY_PHONE is set AND that exact number is
// already an opted-in WhatsApp contact (see lib/whatsapp.ts), it also tries to send it there - this
// file keeps its own tiny, read-only-safe copy of that same gate rather than importing the Next.js
// app's TypeScript module (this process is plain Node, run directly, not through Next's build).
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

const WORKSPACE = process.env.WORKSPACE || join(homedir(), ".jarvis");
const SCHED_DB = process.env.SCHED_DB || join(WORKSPACE, "scheduler.sqlite");
const MEMORY_DB = process.env.MEMORY_DB || join(WORKSPACE, "memory.sqlite");
const WHATSAPP_DB = process.env.WHATSAPP_DB || join(WORKSPACE, "whatsapp.sqlite");

function open(path) {
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return new DatabaseSync(path);
}

let db;
function sdb() {
  if (db) return db;
  db = open(SCHED_DB);
  db.exec(`CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, time_hhmm TEXT, interval_s INTEGER,
    enabled INTEGER NOT NULL DEFAULT 1, last_run REAL, config TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, t REAL, text TEXT, whatsapp INTEGER)`);
  return db;
}

export function scheduleAdd({ kind, time_hhmm, interval_s, config }) {
  if (kind === "digest" && !/^\d{2}:\d{2}$/.test(time_hhmm || "")) throw new Error('digest jobs need time_hhmm like "07:00"');
  if (kind === "sensor_watch" && !(Number(interval_s) > 0)) throw new Error("sensor_watch jobs need interval_s > 0");
  if (!["digest", "sensor_watch"].includes(kind)) throw new Error('kind must be "digest" or "sensor_watch"');
  const r = sdb().prepare("INSERT INTO jobs (kind, time_hhmm, interval_s, enabled, last_run, config) VALUES (?, ?, ?, 1, NULL, ?)")
    .run(kind, time_hhmm || null, interval_s || null, JSON.stringify(config || {}));
  return Number(r.lastInsertRowid);
}

export function scheduleList() {
  return sdb().prepare("SELECT id, kind, time_hhmm, interval_s, enabled, last_run FROM jobs ORDER BY id").all();
}

export function scheduleRemove(id) {
  return Number(sdb().prepare("DELETE FROM jobs WHERE id = ?").run(Number(id)).changes ?? 0);
}

export function scheduleSetEnabled(id, enabled) {
  sdb().prepare("UPDATE jobs SET enabled = ? WHERE id = ?").run(enabled ? 1 : 0, Number(id));
}

function normPhone(p) { return String(p || "").replace(/[^\d+]/g, "").replace(/^00/, "+"); }

async function tryWhatsApp(text) {
  const phone = normPhone(process.env.NOTIFY_PHONE || "");
  if (!phone) return false;
  if (!process.env.WABA_TOKEN || !process.env.WABA_PHONE_ID) return false;
  try {
    const wdb = open(WHATSAPP_DB);
    wdb.exec(`CREATE TABLE IF NOT EXISTS contacts (phone TEXT PRIMARY KEY, name TEXT, note TEXT, added_at REAL)`);
    const contact = wdb.prepare("SELECT name FROM contacts WHERE phone = ?").get(phone);
    if (!contact) return false; // NOTIFY_PHONE must be opted-in just like any other contact - same gate, no bypass
    const graph = (process.env.WABA_GRAPH_URL || "https://graph.facebook.com/v21.0").replace(/\/+$/, "");
    const r = await fetch(`${graph}/${process.env.WABA_PHONE_ID}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${process.env.WABA_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "text", text: { body: text.slice(0, 4096) } }),
      signal: AbortSignal.timeout(10000),
    });
    return r.ok;
  } catch { return false; }
}

export async function notify(text) {
  const whatsapp = await tryWhatsApp(text);
  sdb().prepare("INSERT INTO notifications (t, text, whatsapp) VALUES (?, ?, ?)").run(Date.now(), text.slice(0, 4000), whatsapp ? 1 : 0);
  return { stored: true, whatsapp };
}

export function recentNotifications(limit = 20) {
  return sdb().prepare("SELECT t, text, whatsapp FROM notifications ORDER BY t DESC LIMIT ?").all(limit).reverse();
}

function memoryHighlight() {
  try {
    const mdb = open(MEMORY_DB);
    const rows = mdb.prepare("SELECT source, COUNT(*) AS n FROM chunks GROUP BY source ORDER BY MAX(t) DESC LIMIT 3").all();
    return rows.length ? `Memory: ${rows.map((r) => `${r.source} (${r.n})`).join(", ")}` : "Memory: empty";
  } catch { return "Memory: unavailable"; }
}

async function defaultDigest({ systemInfo }) {
  const now = new Date();
  const parts = [`JARVIS morning check-in \u2014 ${now.toDateString()}`, memoryHighlight()];
  if (systemInfo) { try { const si = JSON.parse(await systemInfo()); parts.push(`Host: ${si.platform}, free RAM ${si.freeMemMB}MB, uptime ${si.uptimeMin}min`); } catch {} }
  return parts.join("\n");
}

// Checks every job once and runs whichever are due. Exported directly (not just via startScheduler's
// internal interval) so it can also be triggered on demand - a manual "run now" button, or a test,
// doesn't have to wait out the real interval.
// deps: { systemInfo: () => Promise<string>, robotStatus: () => Promise<string>, sensor: (name, value, critical) => Promise<any> }
export async function runDueJobs(deps = {}) {
  const now = new Date(), hhmm = now.toTimeString().slice(0, 5), today = now.toDateString();
  for (const job of scheduleList()) {
    if (!job.enabled) continue;
    try {
      if (job.kind === "digest" && job.time_hhmm === hhmm && (!job.last_run || new Date(job.last_run).toDateString() !== today)) {
        const text = await defaultDigest(deps);
        await notify(text);
        sdb().prepare("UPDATE jobs SET last_run = ? WHERE id = ?").run(Date.now(), job.id);
      } else if (job.kind === "sensor_watch" && deps.robotStatus && deps.sensor) {
        const dueMs = (job.last_run || 0) + Number(job.interval_s) * 1000;
        if (Date.now() >= dueMs) {
          const status = await deps.robotStatus().catch(() => "");
          for (const m of String(status).matchAll(/(\w+)=(-?\d+(?:\.\d+)?)/g)) await deps.sensor(m[1], Number(m[2]), false);
          sdb().prepare("UPDATE jobs SET last_run = ? WHERE id = ?").run(Date.now(), job.id);
        }
      }
    } catch (e) { await notify(`Scheduler job #${job.id} (${job.kind}) failed: ${e.message}`); }
  }
}

export function startScheduler(deps = {}) {
  let stopped = false;
  const tick = () => { if (!stopped) runDueJobs(deps); };
  const h = setInterval(tick, 30_000);
  tick(); // also run once immediately at boot, so a job due "now" doesn't wait up to 30s
  return () => { stopped = true; clearInterval(h); };
}
