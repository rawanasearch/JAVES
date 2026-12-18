// Local long-term memory / RAG: zero API key, zero cloud, works even with no internet at all.
// This is the default, always-on memory layer (unlike lib/rag.ts, which is an OPTIONAL cloud
// alternative that needs a Gemini key + a Supabase project, for people who want memory synced
// across several devices). Everything here lives in one local SQLite file on this machine.
//
// Embeddings: tries a real local model once (@xenova/transformers, "Xenova/all-MiniLM-L6-v2",
// ~90MB, downloaded from Hugging Face the first time and then cached and used fully offline).
// If that package isn't installed, or there's no internet yet to fetch the model, every call
// degrades to a small deterministic hashed bag-of-words embedding instead of failing - lower
// quality recall, but it never requires a key and never blocks chat on a missing dependency.
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

const DB_PATH = process.env.MEMORY_DB || join(process.env.WORKSPACE || join(homedir(), ".jarvis"), "memory.sqlite");
const DIM = 256; // fallback embedding width; the real model's vectors are stored at their own width and never mixed with fallback ones

let db: DatabaseSync | null = null;
function openDb(): DatabaseSync {
  if (db) return db;
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(`CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, text TEXT NOT NULL,
    vector TEXT NOT NULL, method TEXT NOT NULL, t REAL NOT NULL
  )`);
  return db;
}

export function chunk(text: string, size = 800, overlap = 100): string[] {
  const t = text.replace(/\r/g, "").trim(), out: string[] = [];
  if (!t) return out;
  for (let i = 0; i < t.length; i += size - overlap) { out.push(t.slice(i, i + size)); if (i + size >= t.length) break; }
  return out;
}

// ---- Real local embedder (lazy-loaded once per process; never throws past this function) ----
type Embedder = (texts: string[]) => Promise<number[][]>;
let realEmbedder: Embedder | null | undefined; // undefined = not tried yet, null = tried and unavailable
async function getRealEmbedder(): Promise<Embedder | null> {
  if (realEmbedder !== undefined) return realEmbedder;
  try {
    const pkg = "@xenova/transformers"; // indirected so bundlers don't try to statically resolve this optional dep
    const { pipeline } = await import(/* webpackIgnore: true */ pkg);
    const extractor = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
    realEmbedder = async (texts: string[]) => {
      const out: number[][] = [];
      for (const t of texts) {
        const r: any = await extractor(t, { pooling: "mean", normalize: true });
        out.push(Array.from(r.data as Float32Array));
      }
      return out;
    };
  } catch {
    realEmbedder = null; // package not installed, or no internet yet to fetch the model - fall back below
  }
  return realEmbedder;
}

// ---- Offline fallback embedder: deterministic hashed bag-of-words, L2-normalized. No deps, no download. ----
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function fallbackEmbed(texts: string[]): number[][] {
  return texts.map((t) => {
    const v = new Array(DIM).fill(0);
    const words = t.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) || [];
    for (const w of words) { const h = fnv1a(w); v[h % DIM] += 1; v[(h >>> 8) % DIM] += 0.5; }
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    return v.map((x) => x / norm);
  });
}

async function embedAll(texts: string[]): Promise<{ vectors: number[][]; method: string }> {
  const real = await getRealEmbedder();
  if (real) { try { return { vectors: await real(texts), method: "minilm-l6-v2" }; } catch { /* fall through */ } }
  return { vectors: fallbackEmbed(texts), method: "fallback-hash" };
}

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return -1; // never compare vectors from different embedding methods
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / ((Math.sqrt(na) * Math.sqrt(nb)) || 1e-9);
}

export async function ingest(source: string, text: string): Promise<{ chunks: number; method: string }> {
  const parts = chunk(text);
  if (!parts.length) return { chunks: 0, method: "none" };
  const { vectors, method } = await embedAll(parts);
  const d = openDb();
  const ins = d.prepare("INSERT INTO chunks (source, text, vector, method, t) VALUES (?, ?, ?, ?, ?)");
  const now = Date.now();
  d.exec("BEGIN");
  try { for (let i = 0; i < parts.length; i++) ins.run(source, parts[i], JSON.stringify(vectors[i]), method, now); d.exec("COMMIT"); }
  catch (e) { d.exec("ROLLBACK"); throw e; }
  return { chunks: parts.length, method };
}

export interface MemoryHit { source: string; text: string; score: number }

export async function search(query: string, k = 5, minScore = 0.35): Promise<MemoryHit[]> {
  const q = query.trim(); if (!q) return [];
  const d = openDb();
  const rows = d.prepare("SELECT source, text, vector, method FROM chunks").all() as any[];
  if (!rows.length) return [];
  const { vectors: [qv], method: qMethod } = await embedAll([q]);
  const scored = rows
    .filter((r) => r.method === qMethod) // only ever compare same-method vectors (see cosine())
    .map((r) => ({ source: r.source as string, text: r.text as string, score: cosine(qv, JSON.parse(r.vector)) }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
  return scored;
}

export async function ragContextLocal(query: string): Promise<string> {
  const hits = await search(query);
  if (!hits.length) return "";
  return hits.map((h) => `[${h.source}]\n${h.text}`).join("\n---\n").slice(0, 6000);
}

export function stats(): { count: number; sources: { source: string; chunks: number }[]; methods: string[] } {
  const d = openDb();
  const count = (d.prepare("SELECT COUNT(*) AS n FROM chunks").get() as any)?.n ?? 0;
  const sources = d.prepare("SELECT source, COUNT(*) AS chunks FROM chunks GROUP BY source ORDER BY MAX(t) DESC").all() as any[];
  const methods = (d.prepare("SELECT DISTINCT method FROM chunks").all() as any[]).map((r) => r.method);
  return { count, sources, methods };
}

export function forgetSource(source: string): number {
  const d = openDb();
  const r = d.prepare("DELETE FROM chunks WHERE source = ?").run(source);
  return Number(r.changes ?? 0);
}

export function clearAll(): number {
  const d = openDb();
  const n = (d.prepare("SELECT COUNT(*) AS n FROM chunks").get() as any)?.n ?? 0;
  d.exec("DELETE FROM chunks");
  return n;
}
