"use client";
import { useEffect, useRef } from "react";
// Iron-Man-style holographic ring: purely visual, drawn around the existing gesture status text
// coming from app/gesture.ts / app/hud.tsx. No camera/model logic lives here.
const LABELS: Record<string, string> = {
  palm: "PALM \u00b7 toggle voice wake", fist: "FIST \u00b7 stop speaking", peace: "PEACE \u00b7 camera look",
  swipe_up: "SWIPE UP \u00b7 scroll", swipe_down: "SWIPE DOWN \u00b7 scroll",
  "hand seen": "TRACKING", "no hand": "NO HAND", ready: "READY", "loading hand model...": "CALIBRATING",
};

export default function HoloHud({ status }: { status: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    // Read the app's chosen accent colour from the CSS variable page.tsx already sets on <html>,
    // so this component needs no prop plumbing through layout.tsx. "#22d3ee" if unset (e.g. SSR).
    const accent = (getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#22d3ee");
    const dpr = Math.min(devicePixelRatio || 1, 2), size = 116;
    c.width = size * dpr; c.height = size * dpr;
    const x = c.getContext("2d")!; x.scale(dpr, dpr);
    let raf = 0, alive = true;
    const active = !!status && status !== "no hand" && status !== "ready";
    const draw = (t: number) => {
      if (!alive) return; raf = requestAnimationFrame(draw);
      x.clearRect(0, 0, size, size);
      const cx = size / 2, cy = size / 2, r = 44, spin = t / (active ? 900 : 2400);
      x.save(); x.translate(cx, cy);
      for (let ring = 0; ring < 2; ring++) {
        x.save(); x.rotate(spin * (ring ? -1 : 1) + ring * 1.3);
        x.strokeStyle = accent; x.globalAlpha = ring ? 0.35 : 0.8; x.lineWidth = ring ? 1.5 : 2.5;
        const gap = 0.9, segs = 10;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / segs - gap / r;
          x.beginPath(); x.arc(0, 0, r - ring * 12, a0, a1); x.stroke();
        }
        x.restore();
      }
      const pulse = 5 + Math.sin(t / (active ? 140 : 500)) * (active ? 4 : 1.5);
      const grad = x.createRadialGradient(0, 0, 0, 0, 0, 20);
      grad.addColorStop(0, accent); grad.addColorStop(1, "transparent");
      x.globalAlpha = 0.9; x.fillStyle = grad; x.beginPath(); x.arc(0, 0, pulse + 14, 0, 7); x.fill();
      x.globalAlpha = 1; x.fillStyle = accent; x.beginPath(); x.arc(0, 0, pulse, 0, 7); x.fill();
      x.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [status]);
  return (
    <div style={{ position: "fixed", left: "50%", bottom: 150, transform: "translateX(-50%)", zIndex: 55, display: "flex", flexDirection: "column", alignItems: "center", pointerEvents: "none" }}>
      <canvas ref={cv} style={{ width: 116, height: 116 }} />
      <div style={{ marginTop: -8, fontFamily: "ui-monospace, monospace", fontSize: 11, letterSpacing: "0.12em", color: "var(--accent, #22d3ee)", textShadow: "0 0 8px var(--accent, #22d3ee)", background: "rgba(0,0,0,.55)", padding: "2px 10px", borderRadius: 999 }}>
        {LABELS[status] || status?.toUpperCase() || "STANDBY"}
      </div>
    </div>
  );
}
