"use client";
import { useEffect, useState } from "react";
// System Inspector: a safe, read-only "about this device" terminal panel, built entirely from what the
// browser itself exposes (no elevated access, no new permissions, nothing outside the browser sandbox).
type Row = [string, string];

export default function SysInfo() {
  const [open, setOpen] = useState(false), [rows, setRows] = useState<Row[]>([]);
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;

  async function gather() {
    const n = navigator as any; const out: Row[] = [];
    out.push(["OS / platform", n.userAgentData?.platform || n.platform || "unknown"]);
    out.push(["Browser", n.userAgentData ? n.userAgentData.brands.map((b: any) => `${b.brand} ${b.version}`).join(", ") : n.userAgent.slice(0, 60)]);
    out.push(["CPU cores", String(n.hardwareConcurrency || "unknown")]);
    if (n.deviceMemory) out.push(["RAM (approx.)", `${n.deviceMemory} GB+`]);
    out.push(["Screen", `${screen.width}x${screen.height} @${devicePixelRatio}x`]);
    out.push(["Color scheme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"]);
    out.push(["Timezone", Intl.DateTimeFormat().resolvedOptions().timeZone]);
    out.push(["Language", n.language]);
    out.push(["Online", n.onLine ? "yes" : "no"]);
    const c = n.connection || n.mozConnection || n.webkitConnection;
    if (c) out.push(["Network", `${c.effectiveType || "?"}${c.downlink ? `, ~${c.downlink} Mbps` : ""}${c.saveData ? ", data saver on" : ""}`]);
    if (n.getBattery) try { const b = await n.getBattery(); out.push(["Battery", `${Math.round(b.level * 100)}%${b.charging ? " (charging)" : ""}`]); } catch {}
    try { const cv = document.createElement("canvas"); const gl = (cv.getContext("webgl2") || cv.getContext("webgl")) as WebGLRenderingContext | null;
      if (gl) { const d = gl.getExtension("WEBGL_debug_renderer_info"); out.push(["GPU (renderer)", d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)).slice(0, 60) : "available (name hidden by browser)"]); }
    } catch {}
    if (n.storage?.estimate) try { const e = await n.storage.estimate(); out.push(["Browser storage", `${((e.usage || 0) / 1048576).toFixed(1)} MB used / ${((e.quota || 0) / 1073741824).toFixed(1)} GB available`]); } catch {}
    out.push(["Install state", matchMedia("(display-mode: standalone)").matches || n.standalone ? "installed app" : "browser tab"]);
    out.push(["Page load", `${Math.round(performance.now())} ms since load`]);
    setRows(out);
  }

  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 476, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="System Inspector (read-only device info)" aria-label="System Inspector" onClick={() => { setOpen((o) => !o); if (!rows.length) gather(); }}>💻</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 516, width: "min(380px,calc(100% - 16px))", maxHeight: "65vh", overflowY: "auto", zIndex: 50, padding: 10, borderRadius: 12, fontFamily: "var(--f-mono)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}><b style={{ fontSize: 13, color: "#22d3ee" }}>&gt; system_inspector --status</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 6 }}>Read-only; only what this browser tab can already see. No files, commands or elevated access.</div>
          {rows.map(([k, v]) => <div key={k} style={{ fontSize: 12, display: "flex", gap: 6 }}><span style={{ color: "#4ade80", minWidth: 118 }}>{k}:</span><span style={{ opacity: 0.9 }}>{v}</span></div>)}
          <button style={{ ...btn, marginTop: 8 }} onClick={gather}>Refresh</button>
        </div>
      )}
    </>
  );
}
