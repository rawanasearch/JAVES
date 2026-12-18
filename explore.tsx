"use client";
import { useState } from "react";
// "Rabbit hole": a random Wikipedia topic (no API key) you can have Tony teach and quiz you on, or save to your workspace notes.
type Card = { title: string; extract: string; img?: string; url?: string };
export default function Explore() {
  const [open, setOpen] = useState(false), [c, setC] = useState<Card | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function next() {
    setBusy(true); setErr("");
    try {
      const r = await fetch("https://en.wikipedia.org/api/rest_v1/page/random/summary", { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      setC({ title: String(j.title || ""), extract: String(j.extract || "").slice(0, 700), img: j.thumbnail?.source, url: j.content_urls?.desktop?.page });
    } catch { setErr("Could not load a topic (needs internet)."); }
    setBusy(false);
  }
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 156, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Rabbit hole: learn something random" aria-label="Rabbit hole" onClick={() => { setOpen((o) => !o); if (!c) next(); }}>🎲</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 196, width: "min(360px,calc(100% - 16px))", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Rabbit hole</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          {err && <div style={{ fontSize: 12 }}>{err}</div>}
          {c && !err && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, opacity: busy ? 0.5 : 1 }}>
              {c.img && /^https:\/\//.test(c.img) && <img src={c.img} alt="" style={{ maxHeight: 120, objectFit: "cover", borderRadius: 8 }} />}
              <div style={{ fontWeight: 600 }}>{c.title}</div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>{c.extract}</div>
            </div>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={btn} disabled={busy} onClick={next}>Another</button>
            {c && <button style={btn} onClick={() => { window.dispatchEvent(new CustomEvent("jwake", { detail: `Teach me about "${c.title}" in simple terms with one surprising fact, then ask me 3 quiz questions, one at a time.` })); setOpen(false); }}>Teach me</button>}
            {c && <button style={btn} onClick={() => window.dispatchEvent(new CustomEvent("jnote", { detail: `\n\n## ${c.title}\n${c.extract}\n${c.url || ""}` }))}>Save to notes</button>}
          </div>
        </div>
      )}
    </>
  );
}
