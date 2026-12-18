import { detectProvider } from "@/lib/keys";
// Server-side gate for every costly API route: login check (Supabase) + per-user rate limit.
// NOTE: the rate limiter is in-memory (per server instance). On serverless hosts use Redis/Upstash for strict limits.
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const hits = new Map<string, number[]>();
const tokens = new Map<string, { id: string; exp: number }>();
const RURL = process.env.UPSTASH_REDIS_REST_URL, RTOK = process.env.UPSTASH_REDIS_REST_TOKEN;
// Shared limiter for serverless hosts. Returns true/false when Redis answered, null to fall back to memory.
async function redisLimit(key: string, perMin: number): Promise<boolean | null> {
  if (!RURL || !RTOK) return null;
  try {
    const bucket = Math.floor(Date.now() / 60_000), rk = `rl:${key}:${bucket}`;
    const r = await fetch(`${RURL}/pipeline`, { method: "POST", headers: { authorization: `Bearer ${RTOK}`, "content-type": "application/json" },
      body: JSON.stringify([["INCR", rk], ["EXPIRE", rk, 70]]), signal: AbortSignal.timeout(2500) });
    if (!r.ok) return null;
    const n = (await r.json())?.[0]?.result;
    return typeof n === "number" ? n <= perMin : null;
  } catch { return null; }
}
type Opts = { bucket: string; perMin: number; needUser?: boolean };
export async function guard(req: Request, o: Opts): Promise<{ ok: boolean; id: string; res?: Response }> {
  const fail = (status: number, error: string) => ({ ok: false, id: "", res: Response.json({ error }, { status }) });
  const strict = process.env.REQUIRE_AUTH === "1";
  let id = "";
  if (URL_ && ANON) {
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (tok) {
      const c = tokens.get(tok);
      if (c && c.exp > Date.now()) id = c.id;
      else {
        try {
          const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: ANON, authorization: `Bearer ${tok}` } });
          if (r.ok) { id = (await r.json()).id || ""; if (id) { if (tokens.size > 5000) tokens.clear(); tokens.set(tok, { id, exp: Date.now() + 60_000 }); } }
        } catch {}
      }
    }
    if (!id && (strict || o.needUser)) return fail(401, "Please sign in");
  } else if (strict) return fail(500, "REQUIRE_AUTH=1 needs Supabase to be configured (NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY)");
  const who = id || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const k = `${o.bucket}:${who}`, now = Date.now();
  const rl = await redisLimit(k, o.perMin);
  if (rl === false) return fail(429, "Too many requests — please wait a minute");
  if (rl === true) return { ok: true, id: who };
  const arr = (hits.get(k) || []).filter((t) => now - t < 60_000);
  if (arr.length >= o.perMin) return fail(429, "Too many requests — please wait a minute");
  arr.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(k, arr);
  return { ok: true, id: who };
}
export const ownKey = (keys: unknown, p: string): string => {
  const o = keys && typeof keys === "object" ? (keys as Record<string, unknown>) : {};
  const ok = (v: unknown) => (typeof v === "string" && /^[\x21-\x7e]{8,300}$/.test(v) ? v : "");
  // A key typed in a service's own box wins; otherwise the single "universal" key counts if it belongs to that service.
  return ok(o[p]) || (detectProvider(ok(o.universal)) === p ? ok(o.universal) : "");
};
