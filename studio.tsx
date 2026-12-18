"use client";
import { useEffect, useRef, useState } from "react";
// Video Studio: (1) Create a captioned slideshow video from a script, (2) record screen/camera, (3) sign in with Google and upload to YOUR YouTube channel.
// Everything runs in the browser. The Google token stays in memory (never sent to this server). Needs your own Google OAuth Client ID (see README v17).
const SCOPE = "https://www.googleapis.com/auth/youtube.upload";
const W = 1280, H = 720;
type Tab = "create" | "record" | "upload";

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []; let line = "";
  for (const w of text.split(/\s+/)) { const t = line ? line + " " + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out;
}
const mime = () => ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) || "";

export default function Studio() {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<Tab>("create"), [msg, setMsg] = useState("");
  // create
  const [script, setScript] = useState(""), [useMic, setUseMic] = useState(false), [audio, setAudio] = useState<File | null>(null), [making, setMaking] = useState(false);
  // result / upload
  const [file, setFile] = useState<Blob | null>(null), [url, setUrl] = useState("");
  const [cid, setCid] = useState(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ""), token = useRef<{ t: string; exp: number } | null>(null), [signed, setSigned] = useState(false);
  const [title, setTitle] = useState(""), [desc, setDesc] = useState(""), [tags, setTags] = useState(""), [priv, setPriv] = useState("private"), [kids, setKids] = useState(false), [pct, setPct] = useState(-1), [link, setLink] = useState("");
  const cv = useRef<HTMLCanvasElement>(null), rec = useRef<MediaRecorder | null>(null), stopFn = useRef<() => void>(() => {});
  useEffect(() => { try { const v = localStorage.getItem("jyt-client"); if (v) setCid(v); } catch {} }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const setResult = (b: Blob) => { setFile(b); setUrl((o) => { if (o) URL.revokeObjectURL(o); return URL.createObjectURL(b); }); };
  function record(stream: MediaStream, onEnd?: () => void) {
    const chunks: Blob[] = [], r = new MediaRecorder(stream, mime() ? { mimeType: mime() } : undefined);
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setResult(new Blob(chunks, { type: "video/webm" })); onEnd?.(); };
    r.start(1000); rec.current = r; stopFn.current = () => { if (r.state !== "inactive") r.stop(); };
  }

  async function makeSlides() {
    const scenes = script.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
    if (!scenes.length) { setMsg("Write a script first: one scene per paragraph, blank line between scenes."); return; }
    if (typeof MediaRecorder === "undefined") { setMsg("This browser cannot record video (use Chrome, Edge or Firefox)."); return; }
    setMaking(true); setMsg("Rendering in real time, keep this tab open…");
    const c = cv.current!, x = c.getContext("2d")!;
    const stream = c.captureStream(30); let ac: AudioContext | null = null, el: HTMLAudioElement | null = null;
    try {
      if (audio || useMic) {
        ac = new AudioContext(); const dest = ac.createMediaStreamDestination();
        if (audio) { el = new Audio(URL.createObjectURL(audio)); ac.createMediaElementSource(el).connect(dest); el.volume = 1; }
        if (useMic) { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); ac.createMediaStreamSource(m).connect(dest); }
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
    } catch (e: any) { setMsg("Audio setup failed: " + (e?.message || e)); setMaking(false); return; }
    const durs = scenes.map((s) => Math.max(3, s.split(/\s+/).length / 2.6)), total = durs.reduce((a, b) => a + b, 0);
    let stopped = false; stopFn.current = () => { stopped = true; };
    record(stream, () => { setMaking(false); setMsg("Done. Preview below, then download or upload."); el?.pause(); ac?.close(); });
    el?.play().catch(() => {});
    const t0 = performance.now();
    const frame = () => {
      const t = (performance.now() - t0) / 1000;
      if (stopped || t >= total) { rec.current?.state === "recording" && rec.current.stop(); return; }
      let acc = 0, i = 0; while (i < durs.length - 1 && t >= acc + durs[i]) { acc += durs[i]; i++; }
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#030712"); g.addColorStop(1, i % 2 ? "#0c4a6e" : "#1e1b4b"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.fillStyle = "#22d3ee"; x.font = "600 26px sans-serif"; x.fillText(`${i + 1} / ${scenes.length}`, 60, 70);
      x.fillStyle = "#fff"; x.font = "600 56px sans-serif"; x.textBaseline = "top";
      const lines = wrap(x, scenes[i], W - 160), lh = 74, y0 = Math.max(110, (H - lines.length * lh) / 2);
      lines.slice(0, 7).forEach((l, k) => x.fillText(l, 80, y0 + k * lh));
      x.fillStyle = "#22d3ee"; x.fillRect(0, H - 8, (W * t) / total, 8); x.textBaseline = "alphabetic";
      requestAnimationFrame(frame);
    };
    frame();
  }

  async function recordScreen(kind: "screen" | "camera") {
    try {
      const md = navigator.mediaDevices as any;
      if (kind === "screen" && !md.getDisplayMedia) throw new Error("Screen recording needs a PC browser");
      const v: MediaStream = kind === "screen" ? await md.getDisplayMedia({ video: true, audio: true }) : await md.getUserMedia({ video: true });
      let mic: MediaStream | null = null; try { mic = await md.getUserMedia({ audio: true }); } catch {}
      const s = new MediaStream([...v.getVideoTracks(), ...(v.getAudioTracks().length ? v.getAudioTracks() : mic ? mic.getAudioTracks() : [])]);
      v.getVideoTracks()[0].onended = () => stopFn.current();
      setMaking(true); setMsg("Recording… press Stop when done."); record(s, () => { setMaking(false); mic?.getTracks().forEach((t) => t.stop()); setMsg("Recording saved. Preview below."); });
    } catch (e: any) { setMsg(e?.message || "Recording cancelled"); }
  }

  function signIn() {
    if (!cid.trim()) { setMsg("Paste your Google OAuth Client ID first (README v17)."); return; }
    try { localStorage.setItem("jyt-client", cid.trim()); } catch {}
    const go = () => {
      const g = (window as any).google;
      g.accounts.oauth2.initTokenClient({ client_id: cid.trim(), scope: SCOPE, callback: (r: any) => {
        if (r.error || !r.access_token) { setMsg("Google sign-in failed: " + (r.error_description || r.error || "no token")); return; }
        token.current = { t: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 }; setSigned(true); setMsg("Signed in. You can upload now.");
      } }).requestAccessToken();
    };
    if ((window as any).google?.accounts?.oauth2) return go();
    const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = go; sc.onerror = () => setMsg("Could not load Google sign-in (needs internet)."); document.head.appendChild(sc);
  }

  async function upload() {
    const tk = token.current;
    if (!file) { setMsg("Create, record or choose a video first."); return; }
    if (!tk || tk.exp < Date.now()) { setSigned(false); setMsg("Sign in with Google first."); return; }
    if (!title.trim()) { setMsg("Add a title."); return; }
    setPct(0); setLink(""); setMsg("Starting upload…");
    try {
      const meta = { snippet: { title: title.slice(0, 100), description: desc.slice(0, 5000), tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 15), categoryId: "22" }, status: { privacyStatus: priv, selfDeclaredMadeForKids: kids } };
      const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", { method: "POST", headers: { authorization: `Bearer ${tk.t}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(file.size), "x-upload-content-type": file.type || "video/webm" }, body: JSON.stringify(meta) });
      if (!init.ok) throw new Error(`YouTube refused (${init.status}): ${(await init.text()).slice(0, 200)}`);
      const loc = init.headers.get("location"); if (!loc) throw new Error("YouTube did not return an upload address (browser could not read it).");
      const j: any = await new Promise((res, rej) => {
        const xr = new XMLHttpRequest(); xr.open("PUT", loc); xr.setRequestHeader("content-type", file.type || "video/webm");
        xr.upload.onprogress = (e) => e.lengthComputable && setPct(Math.round((e.loaded / e.total) * 100));
        xr.onload = () => (xr.status >= 200 && xr.status < 300 ? res(JSON.parse(xr.responseText || "{}")) : rej(new Error(`Upload failed (${xr.status}): ${xr.responseText.slice(0, 200)}`)));
        xr.onerror = () => rej(new Error("Network error during upload")); xr.send(file);
      });
      setPct(100); setLink(j.id ? `https://youtu.be/${j.id}` : ""); setMsg(j.id ? "Uploaded! It can take a few minutes to finish processing." : "Uploaded.");
    } catch (e: any) { setPct(-1); setMsg(e?.message || "Upload failed"); }
  }

  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 196, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Video studio: create, record, upload to YouTube" aria-label="Video studio" onClick={() => setOpen((o) => !o)}>🎬</button>
      {open && (
        <div className="glass" style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: "min(520px,100%)", zIndex: 46, display: "flex", flexDirection: "column", padding: 8, gap: 8, overflowY: "auto" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {(["create", "record", "upload"] as Tab[]).map((t) => <button key={t} style={{ ...btn, outline: tab === t ? "2px solid #22d3ee" : "none" }} onClick={() => setTab(t)}>{t === "create" ? "Create" : t === "record" ? "Record" : "Upload to YouTube"}</button>)}
            <span style={{ flex: 1 }} /><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button>
          </div>
          {msg && <div style={{ fontSize: 12, color: "#22d3ee" }}>{msg}</div>}
          {tab === "create" && (<>
            <textarea className="inp" style={{ minHeight: 160 }} placeholder={"Script: one scene per paragraph, blank line between scenes.\n\nScene 1 text…\n\nScene 2 text…"} value={script} onChange={(e) => setScript(e.target.value)} />
            <button style={btn} onClick={() => { window.dispatchEvent(new CustomEvent("jwake", { detail: `Write a short YouTube video script about: ${script.trim() || "a topic I will tell you next"}. Output ONLY the script as 6-10 scenes of at most 25 words each, one scene per paragraph, blank line between scenes, no headings or numbering.` })); setOpen(false); }}>✨ Ask JARVIS to write the script (copy it back here)</button>
            <label style={{ fontSize: 12 }}>Background music / voice-over file (optional): <input type="file" accept="audio/*" onChange={(e) => setAudio(e.target.files?.[0] || null)} /></label>
            <label style={{ fontSize: 12 }}><input type="checkbox" checked={useMic} onChange={(e) => setUseMic(e.target.checked)} /> Record my microphone while it plays (narrate live)</label>
            <canvas ref={cv} width={W} height={H} style={{ width: "100%", borderRadius: 8, background: "#030712" }} />
            <div style={{ display: "flex", gap: 6 }}><button style={btn} disabled={making} onClick={makeSlides}>Make video</button>{making && <button style={btn} onClick={() => stopFn.current()}>Stop</button>}</div>
          </>)}
          {tab === "record" && (<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={btn} disabled={making} onClick={() => recordScreen("screen")}>🖥️ Record screen</button>
            <button style={btn} disabled={making} onClick={() => recordScreen("camera")}>📷 Record camera</button>
            {making && <button style={btn} onClick={() => stopFn.current()}>■ Stop</button>}
          </div>)}
          {url && <video src={url} controls style={{ width: "100%", borderRadius: 8, background: "#000" }} />}
          {file && <div style={{ display: "flex", gap: 6 }}><a style={btn} href={url} download="jarvis-video.webm">Download</a><span style={{ fontSize: 11, opacity: 0.7, alignSelf: "center" }}>{(file.size / 1048576).toFixed(1)} MB</span></div>}
          {tab === "upload" && (<>
            <label style={{ fontSize: 12 }}>Or choose a video file: <input type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setResult(f); }} /></label>
            <input className="inp" placeholder="Google OAuth Client ID (xxxx.apps.googleusercontent.com)" value={cid} onChange={(e) => setCid(e.target.value)} />
            <button style={btn} onClick={signIn}>{signed ? "✅ Signed in (tap to re-sign)" : "Sign in with Google (YouTube)"}</button>
            <input className="inp" placeholder="Title" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea className="inp" style={{ minHeight: 80 }} placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
            <input className="inp" placeholder="Tags, comma separated" value={tags} onChange={(e) => setTags(e.target.value)} />
            <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
              <select className="inp" value={priv} onChange={(e) => setPriv(e.target.value)}><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select>
              <label><input type="checkbox" checked={kids} onChange={(e) => setKids(e.target.checked)} /> Made for kids</label>
            </div>
            <button style={btn} disabled={pct >= 0 && pct < 100} onClick={upload}>⬆️ Upload{pct >= 0 ? ` ${pct}%` : ""}</button>
            {link && <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: "#22d3ee", fontSize: 13 }}>{link}</a>}
          </>)}
        </div>
      )}
    </>
  );
}
