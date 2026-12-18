"use client";
import { useState } from "react";
// Deep Research: one button that asks Tony to run several web searches/page reads on its own (using the
// existing fetch_url/web_search agent tools) and write a long, structured, cited report instead of a short chat reply.
export default function Research() {
  const [open, setOpen] = useState(false), [q, setQ] = useState("");
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  function go() {
    if (!q.trim()) return;
    window.dispatchEvent(new CustomEvent("jwake", {
      detail: `Deep research task: "${q.trim()}".\n` +
        `Use web_search and fetch_url repeatedly (aim for at least 6-10 distinct searches/pages across different sources, not just one search) before answering. ` +
        `Then write a long, well-structured report: an overview, several headed sections covering distinct angles (background, current state, key players/options, numbers where relevant, tradeoffs or controversy, outlook), and a final "Sources" section listing every URL you used. ` +
        `Note where sources disagree instead of picking one silently. Do not pad with filler; every section should rest on something you actually found, not general knowledge alone.`,
    }));
    setOpen(false);
  }
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 636, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Deep Research" aria-label="Deep Research" onClick={() => setOpen((o) => !o)}>📚</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 676, width: "min(360px,calc(100% - 16px))", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Deep Research</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, opacity: 0.7 }}>Runs many searches/page reads before answering, then writes a long cited report. Takes longer than a normal reply; needs the "Let the AI use tools" setting on.</div>
          <textarea className="inp" style={{ minHeight: 60 }} placeholder="What should Tony deep-research?" value={q} onChange={(e) => setQ(e.target.value)} />
          <button style={btn} onClick={go}>Start deep research</button>
        </div>
      )}
    </>
  );
}
