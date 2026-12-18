"use client";
import { useState } from "react";
// Multi-agent orb: splits one goal across up to 5 specialist roles, runs them in parallel (not one-at-a-time), then asks Tony to merge the results.
const ROLES = [
  { id: "research", label: "Researcher", prompt: "You are the Researcher. Gather and state the key facts, numbers and context needed for the goal below. Be concrete; flag anything uncertain. Do not write the final deliverable itself." },
  { id: "plan", label: "Strategist", prompt: "You are the Strategist. Break the goal below into a clear step-by-step plan or structure. Do not write the final deliverable itself." },
  { id: "write", label: "Writer", prompt: "You are the Writer. Draft the actual deliverable the goal below asks for, in full." },
  { id: "critic", label: "Critic", prompt: "You are the Critic. List concrete risks, mistakes or weak points to watch for in the goal below. Be specific, not generic." },
  { id: "finance", label: "Finance/Ops", prompt: "You are Finance/Ops. Note costs, time, tools or resources the goal below realistically needs. Be specific, not generic." },
];
type Res = { id: string; label: string; text: string; ms: number; err?: boolean };

export default function Agents() {
  const [open, setOpen] = useState(false), [goal, setGoal] = useState(""), [sel, setSel] = useState<string[]>(["research", "plan", "write", "critic"]);
  const [busy, setBusy] = useState(false), [results, setResults] = useState<Res[]>([]), [merging, setMerging] = useState(false);
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;

  async function run() {
    if (!goal.trim() || busy) return;
    setBusy(true); setResults(sel.map((id) => ({ id, label: ROLES.find((r) => r.id === id)!.label, text: "", ms: 0 })));
    await Promise.all(sel.map(async (id) => {
      const role = ROLES.find((r) => r.id === id)!, t0 = performance.now();
      try {
        const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "ollama", persona: "general", messages: [{ role: "user", content: `${role.prompt}\n\nGOAL:\n${goal.slice(0, 4000)}` }] }) });
        const text = (await r.text()).replace(/^_[^\n]*_\n\n/, "");
        setResults((rs) => rs.map((x) => x.id === id ? { ...x, text: text.slice(0, 6000), ms: performance.now() - t0 } : x));
      } catch (e: any) {
        setResults((rs) => rs.map((x) => x.id === id ? { ...x, text: String(e?.message || e), ms: performance.now() - t0, err: true } : x));
      }
    }));
    setBusy(false);
  }

  function synthesize() {
    const body = results.map((r) => `### ${r.label}\n${r.text}`).join("\n\n");
    window.dispatchEvent(new CustomEvent("jwake", { detail: `Merge these ${results.length} specialist reports into one coherent answer for the goal: "${goal.slice(0, 300)}". Resolve any contradictions, cut repetition, keep it well organized.\n\n${body.slice(0, 16000)}` }));
    setOpen(false);
  }

  const toggle = (id: string) => setSel((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length < 5 ? [...s, id] : s);
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 316, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Multi-agent orb: split a goal across parallel specialists" aria-label="Multi-agent orb" onClick={() => setOpen((o) => !o)}>🟢</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 356, width: "min(420px,calc(100% - 16px))", maxHeight: "70vh", overflowY: "auto", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Multi-agent orb</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, opacity: 0.7 }}>Pick up to 5 roles; each runs at the same time on your current model (or Ollama if none), then you can merge them into one answer.</div>
          <textarea className="inp" style={{ minHeight: 70 }} placeholder="Goal, e.g. 'Plan a 2-week launch for my app'" value={goal} onChange={(e) => setGoal(e.target.value)} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{ROLES.map((r) => <label key={r.id} style={{ fontSize: 11, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} />{r.label}</label>)}</div>
          <button style={btn} disabled={busy || !sel.length} onClick={run}>{busy ? "Running in parallel…" : "Run agents"}</button>
          {results.map((r) => (
            <div key={r.id} style={{ fontSize: 12, borderTop: "1px solid #ffffff22", paddingTop: 6 }}>
              <b style={{ color: r.err ? "#f87171" : "#22d3ee" }}>{r.label}</b> <span style={{ opacity: 0.5 }}>{r.ms ? `${(r.ms / 1000).toFixed(1)}s` : "…"}</span>
              <div style={{ whiteSpace: "pre-wrap", opacity: 0.9 }}>{r.text || "…"}</div>
            </div>
          ))}
          {results.length > 0 && results.every((r) => r.ms) && <button style={btn} onClick={synthesize}>Merge into one answer</button>}
        </div>
      )}
    </>
  );
}
