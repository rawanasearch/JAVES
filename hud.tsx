"use client";
import { useEffect, useRef, useState } from "react";
import { startGestures } from "./gesture";
import HoloHud from "./holo";
const WAKE = /\b(?:hey|hi|ok|okay)?\s*(?:tony|toni)\b|ටෝනි/i;
function beep() { try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 880; g.gain.value = 0.08; o.start(); o.stop(a.currentTime + 0.12); } catch {} }
async function grab(kind: "screen" | "camera"): Promise<string> {
  const md: any = navigator.mediaDevices;
  if (!md) throw new Error("Camera/screen need https or localhost");
  if (kind === "screen" && !md.getDisplayMedia) throw new Error("Screen capture is not supported on this device (use a PC browser)");
  const stream: MediaStream = kind === "screen" ? await md.getDisplayMedia({ video: true }) : await md.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
  try {
    const v = document.createElement("video"); v.srcObject = stream; v.muted = true; await v.play(); await new Promise((r) => setTimeout(r, 500));
    const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), cv = document.createElement("canvas");
    cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
    cv.getContext("2d")!.drawImage(v, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.8).split(",")[1];
  } finally { stream.getTracks().forEach((t) => t.stop()); }
}
function scrollMain(dy: number) {
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2) as HTMLElement | null;
  while (el && el !== document.body) { const o = getComputedStyle(el).overflowY; if ((o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight) { el.scrollBy({ top: dy, behavior: "smooth" }); return; } el = el.parentElement; }
  window.scrollBy({ top: dy, behavior: "smooth" });
}
export default function Hud() {
  const [gest, setGest] = useState(false), [gs, setGs] = useState("");
  const [wake, setWake] = useState(false), [msg, setMsg] = useState(""), rec = useRef<any>(null), on = useRef(false);
  const say = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 5000); };
  async function capture(kind: "screen" | "camera", prompt?: string) {
    try { const data = await grab(kind); window.dispatchEvent(new CustomEvent("jshot", { detail: { att: { name: kind + ".jpg", mime: "image/jpeg", data }, prompt } })); }
    catch (e: any) { say(`${kind}: ${e?.message || "cancelled"}`); }
  }
  useEffect(() => { const h = (e: any) => capture(e.detail.kind, e.detail.prompt); window.addEventListener("jcapture", h); return () => window.removeEventListener("jcapture", h); }, []);
  useEffect(() => {
    if (!wake) return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { say("Voice wake needs Chrome or Edge"); setWake(false); return; }
    on.current = true; let armed = 0;
    const route = (cmd: string) => {
      if (/\bscreen\b|තිරය/i.test(cmd)) capture("screen", cmd);
      else if (/camera|look at this|what am i holding|කැමරා/i.test(cmd)) capture("camera", cmd);
      else window.dispatchEvent(new CustomEvent("jwake", { detail: cmd }));
    };
    const start = () => {
      if (!on.current) return;
      const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = navigator.language || "en-US";
      r.onresult = (e: any) => {
        if (speechSynthesis.speaking) { try { speechSynthesis.cancel(); } catch {} } // barge-in: start talking over Tony to interrupt it
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (!e.results[i].isFinal) continue;
          const t: string = e.results[i][0].transcript.trim(), m = WAKE.exec(t); let cmd = "";
          if (m) cmd = t.slice(m.index + m[0].length).replace(/^[,.\s]+/, ""); else if (Date.now() < armed) cmd = t; else continue;
          beep(); if (!cmd) { armed = Date.now() + 7000; continue; }
          armed = 0; route(cmd);
        }
      };
      r.onend = () => { if (on.current) setTimeout(start, 400); };
      r.onerror = (e: any) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { on.current = false; setWake(false); say("Microphone blocked"); } };
      rec.current = r; try { r.start(); } catch {}
    };
    start();
    return () => { on.current = false; try { rec.current?.stop(); } catch {} };
  }, [wake]);
  useEffect(() => {
    if (!gest) return;
    let stop = () => {}, dead = false;
    startGestures((g) => {
      if (g === "fist") { try { speechSynthesis.cancel(); } catch {} }
      else if (g === "peace") capture("camera");
      else if (g === "palm") setWake((w) => !w);
      else scrollMain(g === "swipe_up" ? 400 : -400);
    }, setGs).then((s) => { if (dead) s(); else stop = s; }).catch((e) => { say("Gesture: " + (e?.message || "failed")); setGest(false); });
    return () => { dead = true; stop(); setGs(""); };
  }, [gest]);
  const b = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 14 } as const;
  return (
    <div style={{ position: "fixed", left: 8, bottom: 76, zIndex: 50, display: "flex", gap: 6, alignItems: "center", opacity: 0.85 }}>
      <button style={{ ...b, outline: wake ? "2px solid #22d3ee" : "none" }} title='Say "Hey Tony ..." (page must stay open)' onClick={() => setWake((w) => !w)}>🎙️</button>
      <button style={b} title="Look at my screen" onClick={() => capture("screen")}>🖥️</button>
      <button style={b} title="Look through the camera" onClick={() => capture("camera")}>📸</button>
      <button style={{ ...b, outline: gest ? "2px solid #22d3ee" : "none" }} title="Hand gestures: palm hold = voice wake on/off, fist = stop talking, peace = look through camera, palm swipe up/down = scroll" onClick={() => setGest((x) => !x)}>🖐️</button>
      {msg && <span style={{ fontSize: 12, background: "#111827", padding: "2px 6px", borderRadius: 6 }}>{msg}</span>}
      {gest && <HoloHud status={gs} />}
    </div>
  );
}
