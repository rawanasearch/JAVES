"use client";
import { useEffect, useRef, useState } from "react";
// Scheduled reminders: fires a browser notification (and can ping Tony) at a set time, once or repeating daily/weekly.
// Honest limit: this only fires while the app/tab is open (or installed and kept running in the background by your OS/browser) —
// a web app cannot reliably wake itself up from fully closed, there is no server pushing it.
type Item = { id: string; text: string; at: number; repeat: "" | "daily" | "weekly"; ask: boolean; done?: boolean };
const KEY = "jarvis-reminders";

export default function Reminders() {
  const [open, setOpen] = useState(false), [items, setItems] = useState<Item[]>([]), [text, setText] = useState(""), [time, setTime] = useState(""), [repeat, setRepeat] = useState<Item["repeat"]>(""), [ask, setAsk] = useState(false), [perm, setPerm] = useState("default");
  const fired = useRef(new Set<string>());
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  useEffect(() => { try { setItems(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch {}; if ("Notification" in window) setPerm(Notification.permission); }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {} }, [items]);
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setItems((cur) => cur.map((it) => {
        if (it.done || it.at > now || fired.current.has(it.id + it.at)) return it;
        fired.current.add(it.id + it.at);
        try { if (Notification.permission === "granted") new Notification("Tony reminder", { body: it.text }); } catch {}
        if (it.ask) window.dispatchEvent(new CustomEvent("jwake", { detail: it.text }));
        if (!it.repeat) return { ...it, done: true };
        const next = new Date(it.at); next.setDate(next.getDate() + (it.repeat === "weekly" ? 7 : 1));
        return { ...it, at: next.getTime() };
      }));
    }, 20000);
    return () => clearInterval(id);
  }, []);
  function add() {
    if (!text.trim() || !time) return;
    const at = new Date(time).getTime(); if (!at || at < Date.now() - 60000) return;
    setItems((it) => [...it, { id: Math.random().toString(36).slice(2), text: text.trim(), at, repeat, ask }]);
    setText(""); setTime("");
  }
  const remove = (id: string) => setItems((it) => it.filter((x) => x.id !== id));
  const upcoming = items.filter((i) => !i.done || i.repeat).sort((a, b) => a.at - b.at);
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 716, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Reminders / scheduled tasks" aria-label="Reminders" onClick={() => setOpen((o) => !o)}>⏰{upcoming.length > 0 ? ` ${upcoming.length}` : ""}</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 756, width: "min(380px,calc(100% - 16px))", maxHeight: "65vh", overflowY: "auto", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Reminders</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, color: "#f87171" }}>⚠️ Only fires while this app is open in a tab or kept running in the background — a web page cannot reliably wake up a closed browser/phone. For a true "fires even if closed" alarm, use the phone's native Alarm tool (ask Tony: "set an alarm for 7am").</div>
          {perm !== "granted" && <button style={btn} onClick={() => Notification.requestPermission().then(setPerm)}>Enable notifications</button>}
          <input className="inp" placeholder="Remind me to…" value={text} onChange={(e) => setText(e.target.value)} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input className="inp" type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} />
            <select className="inp" value={repeat} onChange={(e) => setRepeat(e.target.value as Item["repeat"])}><option value="">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
          </div>
          <label style={{ fontSize: 11, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={ask} onChange={(e) => setAsk(e.target.checked)} />Also ask Tony to do something at that time (not just notify)</label>
          <button style={btn} onClick={add}>Add reminder</button>
          {upcoming.map((it) => (
            <div key={it.id} style={{ fontSize: 12, display: "flex", justifyContent: "space-between", gap: 6, borderTop: "1px solid #ffffff22", paddingTop: 4 }}>
              <span>{it.text} — {new Date(it.at).toLocaleString()}{it.repeat ? ` (${it.repeat})` : ""}</span>
              <button style={btn} onClick={() => remove(it.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
