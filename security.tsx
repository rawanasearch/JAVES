"use client";
import { useState } from "react";
// Security Checkup: a password strength meter and a breach check (Have I Been Pwned, k-anonymity:
// only the first 5 hex chars of the SHA-1 hash ever leave this browser, never the real password).
function strength(p: string): { score: number; label: string; tips: string[] } {
  const tips: string[] = []; let score = 0;
  if (p.length >= 12) score += 2; else if (p.length >= 8) score += 1; else tips.push("Use at least 12 characters.");
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score += 1; else tips.push("Mix upper and lower case.");
  if (/\d/.test(p)) score += 1; else tips.push("Add a number.");
  if (/[^A-Za-z0-9]/.test(p)) score += 1; else tips.push("Add a symbol.");
  if (/^(password|123456|qwerty|letmein|iloveyou|admin|welcome)/i.test(p)) { score = 0; tips.unshift("This is one of the most commonly leaked passwords — never use it."); }
  if (new Set(p).size < p.length / 2 && p.length > 4) tips.push("Avoid repeating the same characters.");
  const label = ["Very weak", "Weak", "Fair", "Good", "Strong", "Very strong"][Math.min(score, 5)];
  return { score: Math.min(score, 5), label, tips };
}
async function sha1Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export default function Security() {
  const [open, setOpen] = useState(false), [pw, setPw] = useState(""), [show, setShow] = useState(false);
  const [breach, setBreach] = useState<{ n: number } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  const s = strength(pw);

  async function checkBreach() {
    if (!pw) return;
    setBusy(true); setErr(""); setBreach(null);
    try {
      const hash = await sha1Hex(pw), prefix = hash.slice(0, 5), suffix = hash.slice(5);
      const r = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      const lines = (await r.text()).split("\n");
      const hit = lines.find((l) => l.split(":")[0] === suffix);
      setBreach({ n: hit ? parseInt(hit.split(":")[1]) : 0 });
    } catch { setErr("Could not reach the breach-check service (needs internet)."); }
    setBusy(false);
  }

  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 556, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Security Checkup: password strength + breach check" aria-label="Security Checkup" onClick={() => setOpen((o) => !o)}>🛡️</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 596, width: "min(360px,calc(100% - 16px))", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Security Checkup</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, opacity: 0.7 }}>Checked only in your browser. For the breach check, only a 5-character hash prefix is sent — never your real password (k-anonymity, the same method haveibeenpwned.com uses).</div>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="inp" style={{ flex: 1 }} type={show ? "text" : "password"} placeholder="Type a password to check" value={pw} onChange={(e) => { setPw(e.target.value); setBreach(null); }} />
            <button style={btn} onClick={() => setShow((v) => !v)}>{show ? "Hide" : "Show"}</button>
          </div>
          {pw && (<>
            <div style={{ height: 6, borderRadius: 4, background: "#1f2937", overflow: "hidden" }}><div style={{ height: "100%", width: `${(s.score / 5) * 100}%`, background: ["#f87171", "#f87171", "#facc15", "#facc15", "#4ade80", "#4ade80"][s.score], transition: "width .2s" }} /></div>
            <div style={{ fontSize: 12 }}>Strength: <b>{s.label}</b></div>
            {s.tips.length > 0 && <ul style={{ fontSize: 11, opacity: 0.8, margin: 0, paddingLeft: 16 }}>{s.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>}
            <button style={btn} disabled={busy} onClick={checkBreach}>{busy ? "Checking…" : "Check if it's been leaked"}</button>
            {err && <div style={{ fontSize: 12, color: "#f87171" }}>{err}</div>}
            {breach && (breach.n > 0
              ? <div style={{ fontSize: 12, color: "#f87171" }}>⚠️ Found in {breach.n.toLocaleString()} known data breaches — do not use this password anywhere. Change it, and anywhere else you reused it.</div>
              : <div style={{ fontSize: 12, color: "#4ade80" }}>✅ Not found in known breach lists (not a guarantee the password is strong, just that it hasn't leaked yet).</div>)}
          </>)}
        </div>
      )}
    </>
  );
}
