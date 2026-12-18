"use client";
import { useEffect, useRef, useState } from "react";
// Tony face HUD: a scan-line head that is calm when idle, pulses orange while the AI is thinking and ripples while it speaks.
const W = 150, H = 170;
export default function Face() {
  const cv = useRef<HTMLCanvasElement>(null), st = useRef("idle");
  const [on, setOn] = useState(true), [label, setLabel] = useState("idle");
  useEffect(() => { try { setOn(localStorage.getItem("jface") !== "0"); } catch {} }, []);
  useEffect(() => {
    const h = (e: any) => { st.current = String(e.detail || "idle"); };
    addEventListener("jstatus", h); return () => removeEventListener("jstatus", h);
  }, []);
  useEffect(() => {
    if (!on) return;
    const c = cv.current; if (!c) return;
    const dpr = Math.min(devicePixelRatio || 1, 2); c.width = W * dpr; c.height = H * dpr;
    const x = c.getContext("2d")!; x.scale(dpr, dpr);
    let raf = 0, last = "";
    const hw = (t: number) => t < 0.66 ? 46 * Math.sqrt(Math.max(0, 1 - ((t - 0.33) / 0.33) ** 2)) : t < 0.78 ? 17 : 17 + ((t - 0.78) / 0.22) * 56;
    const draw = (ms: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden) return;
      const speaking = typeof speechSynthesis !== "undefined" && speechSynthesis.speaking;
      const s = speaking ? "speaking" : st.current === "thinking" ? "thinking" : "idle";
      if (s !== last) { last = s; setLabel(s); }
      const t = ms / 1000, rgb = s === "thinking" ? "251,146,60" : "34,211,238";
      x.clearRect(0, 0, W, H);
      if (s !== "idle") { const g = x.createRadialGradient(W / 2, H * 0.36, 2, W / 2, H * 0.36, 44); g.addColorStop(0, "rgba(251,146,60,.55)"); g.addColorStop(1, "rgba(251,146,60,0)"); x.fillStyle = g; x.fillRect(0, 0, W, H); }
      for (let y = 4; y < H - 6; y += 4) {
        const w = hw(y / H); if (w < 1) continue;
        const amp = s === "speaking" ? 1.5 + 3.5 * Math.abs(Math.sin(t * 9 + y * 0.3)) : s === "thinking" ? 1.5 + Math.sin(t * 4) : 0.8;
        x.beginPath();
        for (let px = -w; px <= w; px += 3) { const py = y + Math.sin(px * 0.09 + t * (s === "idle" ? 1.2 : 4) + y * 0.15) * amp; px === -w ? x.moveTo(W / 2 + px, py) : x.lineTo(W / 2 + px, py); }
        x.strokeStyle = `rgba(${Math.abs(y / H - 0.36) < 0.12 && s !== "idle" ? "251,146,60" : rgb},${0.35 + 0.5 * (1 - y / H)})`; x.lineWidth = 1; x.stroke();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  const toggle = () => { const v = !on; setOn(v); try { localStorage.setItem("jface", v ? "1" : "0"); } catch {} };
  return (
    <div style={{ position: "fixed", right: 8, top: 56, zIndex: 30, textAlign: "right", pointerEvents: "none" }}>
      <button onClick={toggle} title={on ? "Hide face" : "Show face"} aria-label="Toggle Tony face" style={{ pointerEvents: "auto", padding: "2px 8px", borderRadius: 8, background: "#111827", color: "#22d3ee", fontSize: 12, opacity: 0.85 }}>{on ? "◉" : "◎ JARVIS"}</button>
      {on && <div style={{ opacity: 0.9 }}><canvas ref={cv} style={{ width: W, height: H }} /><div style={{ fontSize: 10, letterSpacing: 2, color: "#22d3ee", fontFamily: "var(--f-mono)" }}>STATUS: {label.toUpperCase()}</div></div>}
    </div>
  );
}
