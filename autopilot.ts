// "Works without a typed command": a background poll (called by the client every ~45s while
// Settings -> Autopilot is on) that surfaces things a human should look at, from signals JARVIS
// already has - it never acts on its own initiative: WhatsApp gets a DRAFT only (sendText is a
// separate, explicit human click), reminders and robot alerts are informational until acknowledged.
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { listContacts, recentMessages } from "@/lib/whatsapp";

const DB_PATH = process.env.AUTOPILOT_DB || join(process.env.WORKSPACE || join(homedir(), ".jarvis"), "autopilot.sqlite");
let db: DatabaseSync | null = null;
function openDb(): DatabaseSync {
  if (db) return db;
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(`CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, due_at REAL, done INTEGER DEFAULT 0, created_at REAL)`);
  db.exec(`CREATE TABLE IF NOT EXISTS dismissed (item_id TEXT PRIMARY KEY, t REAL)`); // whatsapp drafts / robot alerts a human already acted on or acknowledged
  return db;
}

export interface AutopilotItem { id: string; kind: "whatsapp" | "reminder" | "robot"; title: string; body: string; meta?: Record<string, unknown> }

// ---- Reminders (their own tiny table - a deliberate human adds these, same spirit as WhatsApp contacts) ----
export function addReminder(text: string, dueAt: number): { id: number } {
  const t = text.trim().slice(0, 500);
  if (!t) throw new Error("Reminder text is required");
  const r = openDb().prepare("INSERT INTO reminders (text, due_at, created_at) VALUES (?, ?, ?)").run(t, dueAt, Date.now());
  return { id: Number(r.lastInsertRowid) };
}
export function listReminders(includeDone = false): { id: number; text: string; due_at: number; done: number }[] {
  const d = openDb();
  return (includeDone ? d.prepare("SELECT * FROM reminders ORDER BY due_at ASC").all() : d.prepare("SELECT * FROM reminders WHERE done = 0 ORDER BY due_at ASC").all()) as any[];
}
export function markReminderDone(id: number): number {
  const r = openDb().prepare("UPDATE reminders SET done = 1 WHERE id = ?").run(id);
  return Number(r.changes ?? 0);
}

function isDismissed(itemId: string): boolean {
  return !!openDb().prepare("SELECT 1 FROM dismissed WHERE item_id = ?").get(itemId);
}
function dismiss(itemId: string) {
  openDb().prepare("INSERT OR REPLACE INTO dismissed (item_id, t) VALUES (?, ?)").run(itemId, Date.now());
}
function clearDismiss(itemId: string) {
  openDb().prepare("DELETE FROM dismissed WHERE item_id = ?").run(itemId);
}

// ---- Signal 1: WhatsApp threads awaiting a reply (incoming message with no later outbound one) ----
// draftReply is injected (not imported directly) so this stays testable without any model/network call;
// the real wiring (app/api/autopilot/route.ts) passes a function that asks the local keyless model, with
// a plain-template fallback if that model isn't reachable - this function only cares about the contract.
export type DraftFn = (incomingText: string, contactName: string) => Promise<string>;
const templateDraft: DraftFn = async (text) => `Thanks for reaching out! I saw your message about "${text.slice(0, 60)}${text.length > 60 ? "…" : ""}" and will get back to you shortly.`;

export async function pendingWhatsApp(draftReply: DraftFn = templateDraft): Promise<AutopilotItem[]> {
  const out: AutopilotItem[] = [];
  for (const c of listContacts()) {
    const msgs = recentMessages(c.phone, 20);
    const last = msgs[msgs.length - 1];
    if (!last || last.direction !== "in") continue; // either no history, or we already replied last
    const id = `wa:${c.phone}:${last.t}`;
    if (isDismissed(id)) continue;
    let draft = "";
    try { draft = await draftReply(last.body, c.name); } catch { draft = await templateDraft(last.body, c.name); }
    out.push({ id, kind: "whatsapp", title: `${c.name} (${c.phone}) is waiting for a reply`, body: last.body, meta: { phone: c.phone, name: c.name, draft } });
  }
  return out;
}

// ---- Signal 2: reminders that are due ----
export function dueReminders(now = Date.now()): AutopilotItem[] {
  return listReminders(false).filter((r) => r.due_at <= now).map((r) => ({ id: `rem:${r.id}`, kind: "reminder" as const, title: "Reminder due", body: r.text, meta: { reminderId: r.id } }));
}

// ---- Signal 3: the robot safety layer's own state (safety/safety_api.py), if it's running ----
export async function robotAlerts(): Promise<AutopilotItem[]> {
  const base = process.env.SAFETY_API_URL || "http://127.0.0.1:8787";
  try {
    const r = await fetch(base + "/status", { signal: AbortSignal.timeout(2000) });
    if (!r.ok) return [];
    const j = await r.json();
    const reasons: string[] = [];
    if (j.estopped) reasons.push(`E-STOP latched: ${j.reason || "unknown reason"}`);
    for (const a of j.recentAnomalies ?? []) reasons.push(typeof a === "string" ? a : JSON.stringify(a));
    return reasons.filter((reason) => {
      const id = `robot:${reason}`;
      return !isDismissed(id);
    }).map((reason) => ({ id: `robot:${reason}`, kind: "robot" as const, title: "Robot safety alert", body: reason }));
  } catch { return []; } // safety API not running right now - nothing to report, not an error worth surfacing
}

export async function poll(draftReply?: DraftFn): Promise<AutopilotItem[]> {
  const [wa, rem, robot] = await Promise.all([pendingWhatsApp(draftReply), Promise.resolve(dueReminders()), robotAlerts()]);
  return [...rem, ...robot, ...wa];
}

// A human (or the UI on their behalf) resolving one item: "dismiss" always just hides it (re-appears
// if the underlying thing changes, e.g. a new message or a new anomaly reason); kind-specific actions
// (sending a WhatsApp reply, marking a reminder done) are separate explicit calls the routes make.
export function resolve(id: string, action: "dismiss" | "undismiss"): void {
  if (action === "dismiss") dismiss(id); else clearDismiss(id);
}
