"use client";
import { useState } from "react";
// "Plan first" coding task (Jules/Antigravity-style): the AI writes a numbered plan and waits for your
// approval BEFORE touching any file, then executes the whole task end to end (edit, run tests, summarize)
// using the computer-agent tools that already exist — this panel only changes the order (plan, then go).
export default function Jules() {
  const [open, setOpen] = useState(false), [task, setTask] = useState("");
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  function go() {
    if (!task.trim()) return;
    window.dispatchEvent(new CustomEvent("jwake", {
      detail: `Coding task: "${task.trim()}".\n` +
        `First, inspect the project (project_info/tree) and write a short numbered PLAN ONLY: the files you will touch and what you will change in each, plus how you will verify it (tests to run). Do not write, edit or run anything yet. End the plan by asking me to reply "approve" (or tell you what to change about the plan).\n` +
        `Only once I reply approving the plan: carry it out step by step with the workspace tools, run the tests/verification you named, fix anything that fails, and finish with a short summary of every file you changed and the test result — like a pull-request description.`,
    }));
    setOpen(false);
  }
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 796, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Plan-first coding task" aria-label="Plan-first coding task" onClick={() => setOpen((o) => !o)}>📋</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 836, width: "min(380px,calc(100% - 16px))", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Plan-first coding task</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, opacity: 0.7 }}>Tony inspects your workspace and writes a plan first, waits for you to say "approve", then does the whole task and runs tests — review the plan before any file changes. Needs the device/computer agent connected.</div>
          <textarea className="inp" style={{ minHeight: 70 }} placeholder='e.g. "Add dark-mode toggle to the settings page and update the tests"' value={task} onChange={(e) => setTask(e.target.value)} />
          <button style={btn} onClick={go}>Write the plan</button>
        </div>
      )}
    </>
  );
}
