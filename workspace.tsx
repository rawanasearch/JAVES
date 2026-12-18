"use client";
import { useEffect, useRef, useState } from "react";
// Document / Canvas / Both workspace next to the chat. Everything stays in this browser (localStorage).
type Tab = "doc" | "both" | "canvas";
const KEY = "jarvis-workspace-doc";
export default function Workspace() {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<Tab>("doc"), [doc, setDoc] = useState(""), [ask, setAsk] = useState("");
  const cv = useRef<HTMLCanvasElement>(null), drawing = useRef(false), [color, setColor] = useState("#22d3ee"), [erase, setErase] = useState(false);
  useEffect(() => { try { setDoc(localStorage.getItem(KEY) || ""); } catch {} }, []);
  useEffect(() => { const h = (e: any) => setDoc((d) => (d + String(e.detail || "")).slice(0, 200000)); addEventListener("jnote", h); return () => removeEventListener("jnote", h); }, []);
  useEffect(() => { const id = setTimeout(() => { try { localStorage.setItem(KEY, doc); } catch {} }, 400); return () => clearTimeout(id); }, [doc]);
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.current!.width, y: ((e.clientY - r.top) / r.height) * cv.current!.height }; };
  const down = (e: React.PointerEvent) => { drawing.current = true; const c = cv.current!.getContext("2d")!, p = pos(e); c.beginPath(); c.moveTo(p.x, p.y); (e.target as Element).setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const c = cv.current!.getContext("2d")!, p = pos(e); c.globalCompositeOperation = erase ? "destination-out" : "source-over"; c.strokeStyle = color; c.lineWidth = erase ? 18 : 3; c.lineCap = "round"; c.lineTo(p.x, p.y); c.stroke(); };
  const up = () => { drawing.current = false; };
  const save = (name: string, href: string) => { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); };
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  const showDoc = tab !== "canvas", showCv = tab !== "doc";
  return (
    <>
      <button onClick={() => setOpen((o) => !o)} title="Document / Canvas workspace" aria-label="Workspace" style={{ ...btn, position: "fixed", left: 8, bottom: 116, zIndex: 50, fontSize: 14, opacity: 0.85 }}>📝</button>
      {open && (
        <div className="glass" style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: "min(520px,100%)", zIndex: 45, display: "flex", flexDirection: "column", padding: 8, gap: 8 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {(["doc", "both", "canvas"] as Tab[]).map((t) => <button key={t} style={{ ...btn, outline: tab === t ? "2px solid #22d3ee" : "none" }} onClick={() => setTab(t)}>{t === "doc" ? "Document" : t === "both" ? "Both" : "Canvas"}</button>)}
            <span style={{ flex: 1 }} />
            <button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button>
          </div>
          {showDoc && (
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              <textarea className="inp" style={{ flex: 1, resize: "none", minHeight: 120 }} placeholder="Write notes, drafts, plans… (saved in this browser)" value={doc} onChange={(e) => setDoc(e.target.value)} />
              <div style={{ display: "flex", gap: 6 }}>
                <input className="inp" style={{ flex: 1 }} placeholder="Ask Tony about this document…" value={ask} onChange={(e) => setAsk(e.target.value)} />
                <button style={btn} onClick={() => { if (!doc.trim()) return; window.dispatchEvent(new CustomEvent("jwake", { detail: `${ask.trim() || "Review this document and improve it."}\n\n--- DOCUMENT ---\n${doc.slice(0, 20000)}` })); setOpen(false); }}>Ask</button>
                <button style={btn} onClick={() => navigator.clipboard?.writeText(doc)}>Copy</button>
                <button style={btn} onClick={() => save("document.md", URL.createObjectURL(new Blob([doc], { type: "text/markdown" })))}>.md</button>
              </div>
            </div>
          )}
          {showCv && (
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="color" value={color} onChange={(e) => { setColor(e.target.value); setErase(false); }} aria-label="Pen colour" />
                <button style={{ ...btn, outline: erase ? "2px solid #22d3ee" : "none" }} onClick={() => setErase((v) => !v)}>Eraser</button>
                <button style={btn} onClick={() => cv.current!.getContext("2d")!.clearRect(0, 0, 1000, 700)}>Clear</button>
                <button style={btn} onClick={() => { const t = document.createElement("canvas"); t.width = 1000; t.height = 700; const c = t.getContext("2d")!; c.fillStyle = "#0b1220"; c.fillRect(0, 0, 1000, 700); c.drawImage(cv.current!, 0, 0); save("canvas.png", t.toDataURL("image/png")); }}>PNG</button>
              </div>
              <canvas ref={cv} width={1000} height={700} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ flex: 1, minHeight: 0, width: "100%", objectFit: "contain", background: "#0b1220", borderRadius: 8, touchAction: "none" }} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
