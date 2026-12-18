"use client";
import { useEffect, useState } from "react";
const H = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("jarvis:" + s)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const get = () => { try { return localStorage.getItem("jv_pin") || ""; } catch { return ""; } };
export default function Lock() {
  const [st, setSt] = useState<"load" | "open" | "locked">("load");
  const [pin, setPin] = useState(""); const [msg, setMsg] = useState(""); const [bad, setBad] = useState(0); const [until, setUntil] = useState(0);
  useEffect(() => { setSt(get() ? "locked" : "open"); }, []);
  useEffect(() => {
    if (st !== "locked") return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => { const n = (p + e.key).slice(0, 8); if (n.length >= 4) unlock(n); return n; });
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let t = 0;
    const f = () => { if (document.hidden) t = Date.now(); else if (t && Date.now() - t > 60000 && get()) setSt("locked"); };
    document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f);
  }, []);
  async function unlock(p = pin) {
    if (Date.now() < until) return setMsg("Wait a moment...");
    if ((await H(p)) === get()) { setSt("open"); setPin(""); setMsg(""); setBad(0); return; }
    const n = bad + 1; setBad(n); setPin(""); setMsg("Wrong PIN"); if (n >= 5) { setUntil(Date.now() + 30000); setBad(0); setMsg("Too many tries. Wait 30 s."); }
  }
  async function setNew() {
    if (!/^\d{4,8}$/.test(pin)) return setMsg("PIN: 4-8 digits");
    localStorage.setItem("jv_pin", await H(pin)); setPin(""); setMsg("PIN saved. App locks after 1 min in background."); 
  }
  if (st !== "open") {
    const denied = /wrong/i.test(msg) || /too many/i.test(msg);
    const cells = Array.from({ length: 96 });
    const lit = Math.round((pin.length / 8) * cells.length);
    const press = (d: string) => {
      if (d === "del") return setPin((p) => p.slice(0, -1));
      const next = (pin + d).slice(0, 8);
      setPin(next);
      if (next.length >= 4) unlock(next); // pass the just-built value directly - no stale-closure wait
    };
    return (
      <div style={{ position: "fixed", inset: 0, zIndex: 99999, background: "#030712", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, color: "#22d3ee", fontFamily: "ui-monospace, monospace" }}>
        <div style={{ fontSize: 12, letterSpacing: "0.3em", opacity: 0.6 }}>J.A.R.V.I.S</div>
        <div style={{ fontSize: 15, letterSpacing: "0.12em", marginBottom: 8, color: denied ? "#f87171" : "#22d3ee", textShadow: "0 0 10px currentColor", minHeight: 20 }}>
          {denied ? (msg.includes("Too many") ? "LOCKED OUT \u2014 WAIT 30s" : "ACCESS DENIED") : msg.includes("saved") ? "PIN SAVED" : "ENTER ACCESS CODE"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 9px)", gap: 3, marginBottom: 20, width: 132 }}>
          {cells.map((_, i) => {
            const on = denied ? true : i < lit;
            const c = denied ? "#f87171" : "#22d3ee";
            return <div key={i} style={{ width: 9, height: 14, borderRadius: 2, background: on ? c : "rgba(34,211,238,0.12)", boxShadow: on ? `0 0 6px ${c}` : "none" }} />;
          })}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 52px)", gap: 12 }}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d, i) => d === "" ? <div key={i} /> : (
            <button key={i} onClick={() => press(d)}
              style={{ width: 52, height: 52, borderRadius: "50%", border: "1px solid rgba(34,211,238,0.35)", background: "rgba(34,211,238,0.06)", color: "#22d3ee", fontSize: 19, fontFamily: "inherit" }}>
              {d === "del" ? "\u232b" : d}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11, opacity: 0.6, marginTop: 10 }}>{msg && !denied ? msg : "\u00a0"}</div>
      </div>
    );
  }
  return (
    <details data-jarvis-lock style={{ position: "fixed", left: 8, bottom: 8, zIndex: 50, fontSize: 12 }}>
      <summary style={{ cursor: "pointer", opacity: 0.5 }}>🔒</summary>
      <div style={{ background: "#111827", padding: 8, borderRadius: 8, display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 260 }}>
        <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="New PIN (4-8 digits)" style={{ padding: 4, background: "#030712" }} />
        <button onClick={setNew}>Set PIN</button>
        {get() && <><button onClick={() => setSt("locked")}>Lock now</button><button onClick={() => { localStorage.removeItem("jv_pin"); setMsg("PIN removed"); }}>Remove PIN</button></>}
        <span>{msg}</span>
      </div>
    </details>
  );
}
