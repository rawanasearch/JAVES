"use client";
import { useEffect, useRef } from "react";
const COL = (c: any, d = "#22d3ee") => (typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c) ? c : d);
const PAL = ["#22d3ee", "#a78bfa", "#34d399", "#f59e0b", "#f472b6", "#60a5fa", "#f87171"];
const box = { background: "#020617", borderRadius: 8, width: "100%", maxWidth: 340, height: "auto", aspectRatio: "340/260" } as const;

// ```sim  {"kind":"nbody","bodies":[{"m":100,"x":0,"y":0,"vx":0,"vy":0},{"m":1,"x":3,"y":0,"vx":0,"vy":5.8}],"G":1}  or  {"kind":"doubleslit","wavelength":0.5,"slitSep":4}
export function Sim({ code }: { code: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  let d: any = null; try { d = JSON.parse(code); } catch {}
  useEffect(() => {
    let o: any; try { o = JSON.parse(code); } catch { return; }
    const cv = ref.current!, g = cv.getContext("2d")!, W = 340, H = 260; cv.width = W * 2; cv.height = H * 2; g.scale(2, 2);
    g.fillStyle = "#020617"; g.fillRect(0, 0, W, H);
    if (o.kind === "doubleslit") {
      const lam = Math.max(0.1, +o.wavelength || 0.5), sep = Math.max(0.5, +o.slitSep || 4), a = 1, L = 20, vals: number[] = [];
      for (let x = 0; x < W; x++) {
        const y = ((x - W / 2) / W) * 20, s = Math.sin(Math.atan2(y, L)), u = (Math.PI * a * s) / lam, env = u === 0 ? 1 : (Math.sin(u) / u) ** 2, I = Math.cos((Math.PI * sep * s) / lam) ** 2 * env;
        vals.push(I); g.fillStyle = `rgba(103,232,249,${I})`; g.fillRect(x, 20, 1, 60);
      }
      g.strokeStyle = "#22d3ee"; g.beginPath(); vals.forEach((v, x) => (x ? g.lineTo(x, 200 - v * 100) : g.moveTo(x, 200 - v * 100))); g.stroke();
      g.fillStyle = "#94a3b8"; g.font = "10px sans-serif"; g.fillText(`double slit: wavelength ${lam}, slit separation ${sep} (arbitrary units)`, 8, 245);
      return;
    }
    const G0 = +o.G || 1, B = (o.bodies || []).slice(0, 12).map((b: any) => ({ m: +b.m || 1, x: +b.x || 0, y: +b.y || 0, vx: +b.vx || 0, vy: +b.vy || 0, c: COL(b.c) }));
    let raf = 0;
    const draw = () => {
      for (let s = 0; s < 6; s++) {
        for (const a of B) { let ax = 0, ay = 0; for (const b of B) if (a !== b) { const dx = b.x - a.x, dy = b.y - a.y, r2 = dx * dx + dy * dy + 0.05, f = (G0 * b.m) / (r2 * Math.sqrt(r2)); ax += f * dx; ay += f * dy; } a.vx += ax * 0.004; a.vy += ay * 0.004; }
        for (const a of B) { a.x += a.vx * 0.004; a.y += a.vy * 0.004; }
      }
      g.fillStyle = "rgba(2,6,23,0.12)"; g.fillRect(0, 0, W, H);
      for (const a of B) { g.fillStyle = a.c; g.beginPath(); g.arc(W / 2 + a.x * 30, H / 2 - a.y * 30, 1.5 + Math.cbrt(a.m), 0, 6.3); g.fill(); }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [code]);
  if (!d) return <pre className="code"><code>{code}</code></pre>;
  return <div className="code p-2"><canvas ref={ref} style={box} /></div>;
}

// ```graph  {"nodes":[{"id":"JARVIS","group":1},{"id":"Memory","group":2}],"links":[{"s":"JARVIS","t":"Memory"}]}
export function Graph({ code }: { code: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  let d: any = null; try { d = JSON.parse(code); } catch {}
  useEffect(() => {
    let o: any; try { o = JSON.parse(code); } catch { return; }
    const cv = ref.current!, g = cv.getContext("2d")!, W = 340, H = 260; cv.width = W * 2; cv.height = H * 2; g.scale(2, 2);
    const N = (o.nodes || []).slice(0, 80).map((n: any, i: number) => ({ id: String(n.id), label: String(n.label ?? n.id).slice(0, 18), c: PAL[(Math.abs(+n.group) || 0) % PAL.length], x: W / 2 + Math.cos(i) * 60, y: H / 2 + Math.sin(i * 1.7) * 60, vx: 0, vy: 0 }));
    const idx = new Map<string, any>(N.map((n: any) => [n.id, n]));
    const E = (o.links || []).map((l: any) => [idx.get(String(l.s ?? l.source)), idx.get(String(l.t ?? l.target))]).filter((e: any) => e[0] && e[1]);
    let raf = 0, tick = 0;
    const draw = () => {
      if (tick++ < 400) {
        for (const a of N) { a.vx += (W / 2 - a.x) * 0.004; a.vy += (H / 2 - a.y) * 0.004; for (const b of N) if (a !== b) { const dx = a.x - b.x, dy = a.y - b.y, r2 = dx * dx + dy * dy + 30; a.vx += (dx / r2) * 25; a.vy += (dy / r2) * 25; } }
        for (const [a, b] of E) { const dx = b.x - a.x, dy = b.y - a.y, k = 0.02; a.vx += dx * k; a.vy += dy * k; b.vx -= dx * k; b.vy -= dy * k; }
        for (const a of N) { a.vx *= 0.8; a.vy *= 0.8; a.x = Math.min(W - 10, Math.max(10, a.x + a.vx)); a.y = Math.min(H - 10, Math.max(10, a.y + a.vy)); }
      }
      g.clearRect(0, 0, W, H); g.fillStyle = "#020617"; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(148,163,184,.45)"; g.beginPath(); for (const [a, b] of E) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } g.stroke();
      g.font = "8px sans-serif";
      for (const a of N) { g.fillStyle = a.c; g.beginPath(); g.arc(a.x, a.y, 4, 0, 6.3); g.fill(); g.fillStyle = "#cbd5e1"; g.fillText(a.label, a.x + 6, a.y + 3); }
      if (tick < 420) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [code]);
  if (!d) return <pre className="code"><code>{code}</code></pre>;
  return <div className="code p-2"><canvas ref={ref} style={box} /></div>;
}
