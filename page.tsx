"use client";
import { robot, setRobotNet } from "@/lib/bridge";
import { trade } from "@/lib/trading";
import { officeText } from "@/lib/office";
import { exportPython, exportModelfile, chatsToJsonl } from "@/lib/exportai";
import { Sim, Graph } from "./viz";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { motion, AnimatePresence } from "framer-motion";
import { AudioLines, Menu, Plus, Search, Pin, Trash2, Pencil, Settings, Mic, Send, Paperclip, Camera, Copy, Check, Play, X, Volume2, Square, BookmarkPlus, Globe, ShieldCheck, FlaskConical, Cpu, Download, Bot, Sparkles, Video, LogOut, Brain, Headphones, Palette, BookOpen } from "lucide-react";
import "highlight.js/styles/github-dark.css";
import { sb, authHeader } from "@/lib/supabase";


// ---- Cursor/Windsurf-style diff preview for file writes (read-only call to the local agent) ----
function lineDiff(a: string[], b: string[]): { t: " " | "-" | "+"; v: string }[] {
  if (a.length * b.length > 4_000_000) return [...a.map((v) => ({ t: "-" as const, v })), ...b.map((v) => ({ t: "+" as const, v }))];
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: { t: " " | "-" | "+"; v: string }[] = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { out.push({ t: " ", v: a[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: "-", v: a[i++] }); else out.push({ t: "+", v: b[j++] }); }
  while (i < n) out.push({ t: "-", v: a[i++] }); while (j < m) out.push({ t: "+", v: b[j++] });
  return out;
}
function DiffView({ url, token, path, content }: { url: string; token: string; path: string; content: string }) {
  const [old, setOld] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`${url.replace(/\/$/, "")}/act`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ tool: "read_file", args: { path } }) })
      .then((r) => r.json()).then((j) => { if (live) setOld(j && j.ok !== false && typeof j.result === "string" ? j.result : ""); }).catch(() => live && setOld(""));
    return () => { live = false; };
  }, [url, token, path]);
  if (old === null) return <div className="text-xs opacity-60">…</div>;
  const rows = lineDiff(old ? old.split("\n") : [], content.split("\n"));
  const changed = rows.filter((r) => r.t !== " ").length;
  const keep = rows.map((r, i) => r.t !== " " || rows.slice(Math.max(0, i - 2), i + 3).some((x) => x.t !== " "));
  return (
    <div className="text-xs max-h-60 overflow-auto rounded p-2" style={{ background: "rgba(0,0,0,.4)", fontFamily: "var(--f-mono)" }}>
      <div className="opacity-70 mb-1">{path} · {old ? `${changed} changed lines` : "new file"}</div>
      {rows.map((r, i) => keep[i] && <div key={i} className="whitespace-pre-wrap break-all" style={{ background: r.t === "+" ? "rgba(52,211,153,.18)" : r.t === "-" ? "rgba(248,113,113,.18)" : "transparent", opacity: r.t === " " ? 0.5 : 1 }}>{r.t} {r.v}</div>)}
    </div>
  );
}

type Att = { name: string; mime: string; data: string; isText?: boolean; group?: string; gen?: boolean };
type Study = { topics: string[]; notes: { t: string; f: string; d: string }[]; last: Record<string, number>; auto: boolean };
type AI = { id: string; name: string; emoji: string; desc: string; prompt: string; model: string; knowledge?: string };
type Msg = { role: "user" | "assistant"; content: string; attachments?: Att[] };
type Chat = { id: string; title: string; pinned: boolean; messages: Msg[]; updated: number };
type S = { model: string; persona: string; lang: "en" | "si"; rate: number; accent: string; tts: boolean; eleven: boolean; search: boolean; verify: boolean; think: boolean; fallback: string; memory: string; research: boolean; rag: boolean; dyn: Record<string, [string, string][]>; agent: boolean; agentUrl: string; agentToken: string; keys: Record<string, string>; variants: Record<string, string>; learn: boolean; talk: boolean; voiceEn: string; voiceSi: string; speechLang: string; study: Study; imgProvider: string; autoApprove: boolean; autoPrev: boolean; classic: boolean; theme: "calm" | "classic" | "hacker"; always: boolean; autopilot: boolean; robotHost: string; robotToken: string };
const DEF: S = { model: "unified", persona: "super", lang: "en", rate: 1, accent: "#22d3ee", tts: false, eleven: false, search: false, verify: false, think: false, fallback: "", memory: "", research: false, rag: false, dyn: {}, agent: false, agentUrl: "http://127.0.0.1:7777", agentToken: "", keys: {}, variants: {}, learn: true, talk: false, voiceEn: "", voiceSi: "", speechLang: "", study: { topics: [], notes: [], last: {}, auto: false }, imgProvider: "auto", autoApprove: false, autoPrev: true, classic: false, theme: "calm", always: true, autopilot: false, robotHost: "", robotToken: "" };
const VARIANTS: Record<string, [string, string][]> = {
  anthropic: [["", "Default (Sonnet 5.5)"], ["claude-opus-5-5", "Claude Opus 5.5"], ["claude-sonnet-5-5", "Claude Sonnet 5.5"], ["claude-haiku-5-5", "Claude Haiku 5.5"], ["claude-3-7-sonnet-latest", "Claude 3.7 Sonnet (legacy)"], ["claude-3-5-sonnet-latest", "Claude 3.5 Sonnet (legacy)"]],
  gemini: [["", "Default (2.5 Flash)"], ["gemini-2.5-flash", "Gemini 2.5 Flash"], ["gemini-2.5-pro", "Gemini 2.5 Pro"]],
  openai: [["", "Default (GPT-4o)"], ["gpt-4o", "GPT-4o"]],
  // Local, zero-key, run on YOUR hardware. Click "Refresh model list" to see what you've already
  // `ollama pull`-ed; these are suggestions by approx RAM/VRAM need, biggest = closest to frontier quality.
  ollama: [
    ["nemotron-mini", "NVIDIA Nemotron-Mini 4B — ~4GB, any PC, fast but basic (default)"],
    ["qwen2.5-coder:14b", "Qwen2.5-Coder 14B — ~10GB, strong at code"],
    ["deepseek-r1:14b", "DeepSeek-R1 14B (distilled) — ~10GB, strong reasoning"],
    ["qwen2.5:32b", "Qwen2.5 32B — ~20GB, noticeably smarter"],
    ["deepseek-r1:32b", "DeepSeek-R1 32B (distilled) — ~20GB, near o1-mini reasoning"],
    ["llama3.3:70b", "Llama 3.3 70B — ~40GB, approaches GPT-4-class"],
    ["qwen2.5:72b", "Qwen2.5 72B — ~40GB, one of the best fully-open models"],
    ["deepseek-r1:70b", "DeepSeek-R1 70B (distilled) — ~40GB, strongest free reasoning"],
  ],
  deepseek: [["", "Default (chat)"], ["deepseek-chat", "DeepSeek Chat"], ["deepseek-reasoner", "DeepSeek Reasoner"]],
};
const vlist = (s: S): [string, string][] => [["", "Default"], ...((s.dyn?.[s.model] as [string, string][] | undefined) ?? (VARIANTS[s.model] || []).filter(([v]) => v))];
const detectKey = (k: string) => (/^sk-or-/i.test(k) ? "openrouter" : /^sk-ant-/i.test(k) ? "anthropic" : /^AIza[\w-]{20,}$/.test(k) ? "gemini" : /^sk-[a-f0-9]{32}$/i.test(k) ? "deepseek" : /^sk-/i.test(k) ? "openai" : "");
const MODELS = [["unified", "🧠 Unified (Claude + GPT + Gemini)"], ["team", "👥 Team (Systems + Materials + Robotics)"], ["anthropic", "Claude"], ["gemini", "Gemini"], ["openai", "GPT"], ["deepseek", "DeepSeek"], ["openrouter", "OpenRouter (1 key = all models)"], ["ollama", "Local AI (no key, offline)"]];
const PERSONAS = [["super", "Super AI (all abilities)"], ["builder", "Project Builder (full apps, end to end)"], ["robotics", "Stark Lab – Robotics & Exoskeleton"], ["hacker", "Ethical Hacking & Red-Team Lab"], ["translator", "Translator & Language tutor (any language)"], ["engineer", "Engineer (all branches)"], ["quantum", "Quantum Physics Expert"], ["security", "Cybersecurity Expert (defensive)"], ["writer", "Writing & Editing"], ["analyst", "Data & Document Analyst"], ["engineering", "JARVIS Engineering & Coding"], ["research", "Research & Analysis"], ["creative", "Creative Studio"], ["general", "General Assistant"]];
const ACCENTS = ["#22d3ee", "#3b82f6", "#a78bfa", "#34d399", "#f472b6"];
const T = {
  en: { new: "New chat", search: "Search chats", tpl: "Prompt templates", saveTpl: "Save input as template", rename: "Rename chat", ph: "Message Tony…", settings: "Settings", model: "AI model", persona: "Persona", lang: "Language", rate: "Voice speed", accent: "Accent colour", tts: "Speak replies aloud", eleven: "Use ElevenLabs voice", nostt: "Speech recognition isn't supported in this browser. Try Chrome.", hello: "At your service. How can I help?", close: "Close", preview: "Live preview", web: "Web search (live knowledge)", ver: "Auto-verify code (run it, auto-fix up to 3×)", ag: "Device control & coding agent", agUrl: "Computer agent URL", agTok: "Agent token (from npm run agent)", approve: "JARVIS wants to run this action", allow: "Allow", deny: "Deny", myAI: "My AIs", aiNew: "Create a new AI", aiGen: "Describe the AI you want and JARVIS will design it", aiGenBtn: "Generate", aiName: "Name", aiDesc: "Description", aiPrompt: "Instructions (system prompt)", aiSave: "Save", aiUse: "Use", aiEdit: "Edit", aiDel: "Delete", cancel: "Cancel", big: "File is too large", signIn: "Sign in", signUp: "Create account", google: "Continue with Google", email: "Email", password: "Password", signOut: "Sign out", keysT: "Your own API keys (kept only on this device)", keysH: "Optional. Leave blank to use the server's keys, if the site owner allows it.", checkMail: "Check your email to confirm your account, then sign in.", authTitle: "Sign in to continue", thinking: "Thinking", learned: "Learned", learn: "Learn from chats & the web (saves short notes to Memory)", talk: "Voice conversation (hands-free)", voiceEn: "English voice", voiceSi: "Sinhala voice", voiceAuto: "Automatic", noSiVoice: "No Sinhala voice was found on this device — install one in your system language settings, or use ElevenLabs.", think: "Think deeply", cardWrite: "Write & edit", cardWrite2: "Emails, essays, posts, fixes", cardTr: "Translate", cardTr2: "සිංහල ⇄ English", cardCode: "Code & debug", cardCode2: "Write, fix, explain", cardAn: "Analyze", cardAn2: "Files, data, images, video", cardWeb: "Search the web", cardWeb2: "Latest facts with sources", cardThink: "Think deeply", cardThink2: "Hard problems, step by step", cardTalk: "Talk to me", cardTalk2: "Hands-free voice chat", cardBuild: "Build my AI", cardBuild2: "Create a custom assistant", cardImg: "Imagine", cardImg2: "Create images from words", cardStudy: "Keep learning", cardStudy2: "Study topics on the web", imaging: "🎨 Creating your image…", studyT: "Keep learning (web study)", studyTopics: "Topics, comma separated", studyNow: "Study now", studyAuto: "Refresh stale topics automatically when the app opens (uses your API keys)", studying: "Studying", studied: "Learned {n} new facts", clearNotes: "Clear study notes", speechLang: "Speech language (speaking & listening)" },
  si: { new: "නව සංවාදය", search: "සංවාද සොයන්න", tpl: "ප්‍රොම්ප්ට් සැකිලි", saveTpl: "සැකිල්ලක් ලෙස සුරකින්න", rename: "සංවාදයේ නම වෙනස් කරන්න", ph: "ටෝනි වෙත පණිවිඩයක් යවන්න…", settings: "සැකසුම්", model: "AI ආකෘතිය", persona: "ප්‍රකාරය", lang: "භාෂාව", rate: "කටහඬ වේගය", accent: "වර්ණය", tts: "පිළිතුරු හඬින් කියවන්න", eleven: "ElevenLabs හඬ භාවිතා කරන්න", nostt: "මෙම බ්‍රවුසරය කථන හඳුනාගැනීමට සහාය නොදක්වයි. Chrome භාවිතා කරන්න.", hello: "ඔබේ සේවයට සූදානම්. මම උදව් කරන්නේ කෙසේද?", close: "වසන්න", preview: "සජීවී පෙරදසුන", web: "වෙබ් සෙවුම (සජීවී දැනුම)", ver: "කේතය ස්වයංක්‍රීයව පරීක්ෂා කරන්න (උපරිම වාර 3ක් නිවැරදි කරයි)", ag: "උපාංග පාලනය සහ coding ඒජන්ට්", agUrl: "පරිගණක ඒජන්ට් URL", agTok: "ඒජන්ට් token (npm run agent වෙතින්)", approve: "JARVIS මෙම ක්‍රියාව සිදු කිරීමට අවසර ඉල්ලයි", allow: "අවසර දෙන්න", deny: "ප්‍රතික්ෂේප කරන්න", myAI: "මගේ AI", aiNew: "නව AI එකක් සාදන්න", aiGen: "ඔබට අවශ්‍ය AI එක විස්තර කරන්න, JARVIS එය සකසයි", aiGenBtn: "සාදන්න", aiName: "නම", aiDesc: "විස්තරය", aiPrompt: "උපදෙස් (system prompt)", aiSave: "සුරකින්න", aiUse: "භාවිතා කරන්න", aiEdit: "සංස්කරණය", aiDel: "මකන්න", cancel: "අවලංගු", big: "ගොනුව විශාල වැඩියි", signIn: "පිවිසෙන්න", signUp: "ගිණුමක් සාදන්න", google: "Google සමඟ ඉදිරියට", email: "ඊමේල්", password: "මුරපදය", signOut: "ඉවත් වන්න", keysT: "ඔබේම API keys (මෙම උපාංගයේ පමණක් තබයි)", keysH: "අත්‍යවශ්‍ය නැත. හිස්ව තැබුවහොත් (අඩවි හිමිකරු ඉඩ දුන්නොත්) සේවාදායකයේ keys භාවිතා වේ.", checkMail: "ඔබේ ගිණුම තහවුරු කිරීමට ඊමේල් පරීක්ෂා කර, පසුව පිවිසෙන්න.", authTitle: "ඉදිරියට යාමට පිවිසෙන්න", thinking: "සිතමින්", learned: "ඉගෙනගත්තා", learn: "සංවාද සහ වෙබ් එකෙන් ඉගෙන ගන්න (කෙටි සටහන් මතකයට සුරකී)", talk: "හඬ සංවාදය (අත් නොවැඩ)", voiceEn: "ඉංග්‍රීසි හඬ", voiceSi: "සිංහල හඬ", voiceAuto: "ස්වයංක්‍රීය", noSiVoice: "මෙම උපාංගයේ සිංහල හඬක් හමු නොවීය — පද්ධති භාෂා සැකසුම් වලින් එකක් ස්ථාපනය කරන්න, නැතහොත් ElevenLabs භාවිතා කරන්න.", think: "ගැඹුරින් සිතන්න", cardWrite: "ලියන්න සහ සංස්කරණය", cardWrite2: "ඊමේල්, රචනා, පෝස්ට්, නිවැරදි කිරීම්", cardTr: "පරිවර්තනය", cardTr2: "සිංහල ⇄ English", cardCode: "කේත සහ දෝෂ නිරාකරණය", cardCode2: "ලියන්න, නිවැරදි කරන්න, පැහැදිලි කරන්න", cardAn: "විශ්ලේෂණය", cardAn2: "ගොනු, දත්ත, රූප, වීඩියෝ", cardWeb: "වෙබ් සෙවුම", cardWeb2: "මූලාශ්‍ර සමඟ නවතම තොරතුරු", cardThink: "ගැඹුරින් සිතන්න", cardThink2: "අමාරු ගැටළු පියවරෙන් පියවර", cardTalk: "මා සමඟ කතා කරන්න", cardTalk2: "අත් නොවැඩ හඬ සංවාදය", cardBuild: "මගේ AI සාදන්න", cardBuild2: "තමන්ගේ සහායකයෙක්", cardImg: "රූප සාදන්න", cardImg2: "වචන වලින් රූප නිර්මාණය", cardStudy: "දැනුම වැඩි කරන්න", cardStudy2: "වෙබ් එකෙන් මාතෘකා ඉගෙන ගන්න", imaging: "🎨 ඔබේ රූපය සාදමින්…", studyT: "දිගටම ඉගෙනීම (වෙබ් අධ්‍යයනය)", studyTopics: "මාතෘකා, කොමා වලින් වෙන් කර", studyNow: "දැන් ඉගෙන ගන්න", studyAuto: "යෙදුම විවෘත කරන විට පැරණි මාතෘකා ස්වයංක්‍රීයව යාවත්කාලීන කරන්න (ඔබේ API keys භාවිතා වේ)", studying: "ඉගෙන ගනිමින්", studied: "නව කරුණු {n}ක් ඉගෙනගත්තා", clearNotes: "අධ්‍යයන සටහන් මකන්න", speechLang: "කථන භාෂාව (කතා කිරීම සහ සවන් දීම)" },
};
const txt = (n: any): string => (typeof n === "string" ? n : Array.isArray(n) ? n.map(txt).join("") : n?.props ? txt(n.props.children) : "");

function mergeChats(a: Chat[], b: Chat[]): Chat[] { const m = new Map<string, Chat>(); for (const c of [...a, ...b]) { const o = m.get(c.id); if (!o || c.updated > o.updated) m.set(c.id, c); } return [...m.values()]; }
const slimChats = (chats: Chat[]) => chats.map((c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, attachments: m.attachments?.map((a) => ({ ...a, data: a.isText || a.gen ? a.data : "" })) })) }));
function AuthScreen({ t, lang, toggle }: { t: any; lang: string; toggle: () => void }) {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const go = async (mode: "in" | "up") => {
    setBusy(true); setMsg("");
    const r = mode === "in" ? await sb!.auth.signInWithPassword({ email, password: pw }) : await sb!.auth.signUp({ email, password: pw });
    if (r.error) setMsg(r.error.message); else if (mode === "up" && !r.data.session) setMsg(t.checkMail);
    setBusy(false);
  };
  return (
    <div className="h-dvh flex items-center justify-center p-4">
      <div className="glass rounded-2xl p-6 w-full max-w-sm space-y-3">
        <h1 className="title text-2xl text-center">J.A.R.V.I.S.</h1>
        <p className="text-center text-sm opacity-70">{t.authTitle}</p>
        <button className="btn w-full" onClick={() => sb!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin } })}>{t.google}</button>
        <input className="inp" type="email" autoComplete="email" placeholder={t.email} value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="inp" type="password" autoComplete="current-password" placeholder={t.password} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go("in")} />
        {msg && <div className="text-xs" style={{ color: "#fca5a5" }}>{msg}</div>}
        <div className="flex gap-2"><button className="btn flex-1" disabled={busy} onClick={() => go("in")}>{t.signIn}</button><button className="btn flex-1" disabled={busy} onClick={() => go("up")}>{t.signUp}</button></div>
        <button className="text-xs opacity-70 w-full" onClick={toggle}>{lang === "en" ? "සිංහල" : "English"}</button>
      </div>
    </div>
  );
}
const THINK_RE = /<think>([\s\S]*?)(<\/think>|$)/i;
const REMEMBER_RE = /<remember>[\s\S]*?(<\/remember>|$)/gi;
function splitMsg(c: string) { const m = THINK_RE.exec(c); return { think: m ? m[1].trim() : "", open: !!m && !m[2], answer: c.replace(THINK_RE, "").replace(REMEMBER_RE, "").trim() }; }
const cleanMsg = (c: string) => c.replace(/<think>[\s\S]*?(<\/think>|$)/gi, "").replace(REMEMBER_RE, "").trim();
const SCRIPTS: [string, RegExp][] = [["si", /[\u0D80-\u0DFF]/g], ["ta", /[\u0B80-\u0BFF]/g], ["hi", /[\u0900-\u097F]/g], ["bn", /[\u0980-\u09FF]/g], ["ar", /[\u0600-\u06FF]/g], ["he", /[\u0590-\u05FF]/g], ["th", /[\u0E00-\u0E7F]/g], ["ko", /[\uAC00-\uD7AF\u1100-\u11FF]/g], ["ja", /[\u3040-\u30FF]/g], ["zh", /[\u4E00-\u9FFF]/g], ["ru", /[\u0400-\u04FF]/g], ["el", /[\u0370-\u03FF]/g]];
const STOP: [string, RegExp][] = [["fr", /\b(le|la|les|des|est|une|et|pour|avec|que|vous|nous|dans)\b/gi], ["es", /\b(el|los|las|una|que|es|por|con|para|del|y|está)\b/gi], ["de", /\b(der|die|das|und|ist|nicht|ein|ich|zu|mit|auf)\b/gi], ["pt", /\b(não|uma|os|as|com|para|você|que|um|em)\b/gi], ["it", /\b(il|di|che|per|una|non|con|sono|gli|della)\b/gi]];
const LANG_FULL: Record<string, string> = { en: "en-US", si: "si-LK", ta: "ta-IN", hi: "hi-IN", bn: "bn-BD", ar: "ar-SA", he: "he-IL", th: "th-TH", ko: "ko-KR", ja: "ja-JP", zh: "zh-CN", ru: "ru-RU", el: "el-GR", fr: "fr-FR", es: "es-ES", de: "de-DE", pt: "pt-BR", it: "it-IT" };
const LANGS: [string, string][] = [["en-US", "English"], ["si-LK", "සිංහල"], ["ta-IN", "தமிழ்"], ["hi-IN", "हिन्दी"], ["bn-BD", "বাংলা"], ["ar-SA", "العربية"], ["zh-CN", "中文"], ["ja-JP", "日本語"], ["ko-KR", "한국어"], ["ru-RU", "Русский"], ["fr-FR", "Français"], ["es-ES", "Español"], ["de-DE", "Deutsch"], ["pt-BR", "Português"], ["it-IT", "Italiano"], ["tr-TR", "Türkçe"], ["id-ID", "Bahasa Indonesia"], ["th-TH", "ไทย"], ["vi-VN", "Tiếng Việt"], ["nl-NL", "Nederlands"], ["el-GR", "Ελληνικά"], ["he-IL", "עברית"]];
function detectLang(t: string): string {
  const letters = (t.match(/\p{L}/gu) || []).length || 1;
  let best = "en", top = 0;
  for (const [c, re] of SCRIPTS) { const n = (t.match(re) || []).length; if (n > top) { top = n; best = c; } }
  if (best === "zh" && /[\u3040-\u30FF]/.test(t)) best = "ja";
  if (top / letters > 0.25) return best;
  if ((t.match(/\p{L}+/gu) || []).length >= 4) { let b = "en", m = 2; for (const [c, re] of STOP) { const n = (t.match(re) || []).length; if (n > m) { m = n; b = c; } } return b; }
  return "en";
}
async function toJpeg(b64: string, mime: string): Promise<string> {
  const bmp = await createImageBitmap(await (await fetch(`data:${mime || "image/png"};base64,${b64}`)).blob());
  const sc = Math.min(1, 1024 / Math.max(bmp.width, bmp.height)), cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.88).split(",")[1];
}
const CARDS: [string, string, string][] = [["write", "✍️", "cardWrite"], ["tr", "🌐", "cardTr"], ["code", "💻", "cardCode"], ["an", "📊", "cardAn"], ["web", "🔎", "cardWeb"], ["think", "🧠", "cardThink"], ["talk", "🎙️", "cardTalk"], ["build", "🤖", "cardBuild"], ["img", "🎨", "cardImg"], ["study", "📚", "cardStudy"]];
const QUICK2: [string, string, string][] = [
  ["→ සිංහල", "→ සිංහල", "Translate the following into natural Sinhala:"],
  ["→ English", "→ English", "Translate the following into natural English:"],
  ["Summarize", "සාරාංශය", "Summarize the following clearly, with the key points first:"],
  ["Polish", "වැඩිදියුණු කරන්න", "Improve the following text: fix grammar and flow, keep my meaning and voice, and list what you changed:"],
  ["Fix grammar", "ව්‍යාකරණ", "Fix the grammar and spelling of the following, changing as little as possible:"],
  ["Explain simply", "සරලව", "Explain the following in simple words, with an example:"],
  ["Analyze", "විශ්ලේෂණය", "Analyze the attached material. State what it is, the key findings with exact figures, and anything unclear:"],
  ["Pros & cons", "වාසි / අවාසි", "Give a balanced pros and cons comparison, then a recommendation, for:"],
];
const ACT = /```action\s*\n([\s\S]*?)```/gi;
function lastAction(t: string): string | null { let m, l: string | null = null; ACT.lastIndex = 0; while ((m = ACT.exec(t))) l = m[1]; return l; }
const AUTO = new Set(["fetch_url", "web_search", "calc", "trade", "mqtt_read", "ha_list", "edith",  "read_file", "list_dir", "search_files", "system_info", "tree", "project_info"]);
const COMPUTER = new Set(["mqtt_publish", "mqtt_read", "ha_list", "ha_call", "network_scan", "edith", "read_file", "write_file", "edit_file", "list_dir", "search_files", "run_command", "open", "open_app", "system_info", "tree", "project_info", "write_files", "run_tests", "multi_edit", "delete_file", "move_file", "undo", "git", "robot_connect", "robot_status", "robot_estop", "robot_reset", "robot_servo", "robot_relay", "robot_sensor"]);
// Workspace file edits that "Auto-approve edits" may skip the Allow prompt for. Commands, delete, open, git etc. always ask.
const EDITS = new Set(["write_file", "edit_file", "multi_edit", "write_files", "move_file", "undo"]);
const CLIENT = new Set(["fetch_url", "web_search", "calc", "open_url", "copy_text", "notify", "vibrate", "speak", "get_location", "share", "set_timer", "android", "robot", "trade"]);
async function clientTool(tool: string, a: any, say: (t: string) => void): Promise<string> {
  switch (tool) {
    case "fetch_url": case "web_search": case "calc": {
      const r = await fetch("/api/tool", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ tool, url: a.url, query: a.query, expression: a.expression }) });
      const j = await r.json().catch(() => ({}));
      return j.error ? `Error: ${j.error}` : String(j.result ?? "");
    }
    case "robot": return robot(a);
    case "trade": return trade(a);
    case "android": { const n = (window as any).JarvisNative; if (!n) return "Android app not installed: this tool only works inside the Tony Android app"; return String(await n.run(JSON.stringify(a))); }
    case "open_url": { const u = String(a.url || ""); if (!/^(https?|tel|sms|mailto|geo):/i.test(u)) return "Blocked: unsupported URL scheme"; if (/^https?:/i.test(u)) window.open(u, "_blank", "noopener"); else location.href = u; return `Opened ${u}`; }
    case "copy_text": await navigator.clipboard.writeText(String(a.text ?? "")); return "Copied to clipboard";
    case "notify": { if (typeof Notification === "undefined") return "Notifications not supported"; if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return "Notification permission denied"; new Notification(String(a.title || "JARVIS"), { body: String(a.body || "") }); return "Notification shown"; }
    case "vibrate": if (!navigator.vibrate) return "Vibration not supported"; navigator.vibrate(Math.min(+a.ms || 200, 2000)); return "Vibrated";
    case "speak": say(String(a.text || "")); return "Speaking";
    case "get_location": return new Promise((r) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => r(`lat ${p.coords.latitude}, lon ${p.coords.longitude} (±${Math.round(p.coords.accuracy)} m)`), (e) => r("Location error: " + e.message), { timeout: 10000 }) : r("Geolocation not supported"));
    case "share": if (!navigator.share) return "Share not supported"; await navigator.share({ text: a.text, url: a.url }); return "Shared";
    case "set_timer": { const sec = Math.min(Math.max(+a.seconds || 0, 1), 86400); setTimeout(() => { say(`Timer: ${a.label || "done"}`); try { new Notification("JARVIS timer", { body: String(a.label || "Time's up") }); } catch {} }, sec * 1000); return `Timer set for ${sec}s (works only while this page stays open)`; }
  }
  return `Unknown tool: ${tool}`;
}
const CODE = /```(python|py|javascript|js|typescript|ts)\n([\s\S]*?)```/i;
const EXT: Record<string, string> = { python: "py", py: "py", javascript: "js", js: "js", typescript: "ts", ts: "ts", tsx: "tsx", jsx: "jsx", html: "html", css: "css", json: "json", bash: "sh", sh: "sh", java: "java", go: "go", rust: "rs", c: "c", cpp: "cpp", sql: "sql", markdown: "md", yaml: "yml", yml: "yml" };
function download(name: string, text: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
const QUICK: [string, string, string][] = [
  ["Review", "සමාලෝචනය", "Review this code for bugs, security issues, readability and performance. List findings by severity, then give the fixed code."],
  ["Debug", "දෝෂ සෙවීම", "Find the root cause of this bug step by step, then give a minimal fix and how to verify it."],
  ["Tests", "පරීක්ෂණ", "Write thorough unit tests (happy path, edge cases, errors) for this code and show how to run them."],
  ["Refactor", "නැවත සැකසීම", "Refactor this code for clarity and maintainability without changing behaviour, and explain the changes."],
  ["Explain", "පැහැදිලි කිරීම", "Explain what this code does, step by step, in simple terms."],
  ["Optimize", "වේගවත් කිරීම", "Optimize this code for performance; state time/space complexity before and after."],
  ["Convert", "පරිවර්තනය", "Convert this code to <TARGET LANGUAGE>, keeping behaviour identical and idiomatic."],
  ["Docs", "ලේඛන", "Add clear docstrings/comments and write a short README section for this code."],
  ["Security", "ආරක්ෂාව", "Audit this code for security vulnerabilities (injection, auth, secrets, unsafe dependencies) and fix them."],
  ["Commit msg", "Commit පණිවිඩය", "Write a conventional commit message for these changes."],
];
const b64 = (f: Blob) => new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res((fr.result as string).split(",")[1]); fr.onerror = () => rej(new Error("Cannot read file")); fr.readAsDataURL(f); });
async function shrinkImage(f: File): Promise<Att> {
  const bmp = await createImageBitmap(f), sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (sc === 1 && f.size < 1.5e6) return { name: f.name, mime: f.type, data: await b64(f) };
  const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
  return { name: f.name, mime: "image/jpeg", data: cv.toDataURL("image/jpeg", 0.85).split(",")[1] };
}
// Videos are sampled into evenly spaced JPEG frames so every vision model can "watch" them (no audio).
async function videoFrames(f: File, n = 8): Promise<Att[]> {
  const url = URL.createObjectURL(f), v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error("This video format can't be read by the browser")); setTimeout(() => rej(new Error("Video took too long to load")), 20000); });
    const dur = isFinite(v.duration) ? v.duration : 0, count = dur > 0 ? n : 1;
    const w = Math.min(v.videoWidth || 640, 768), h = Math.round((w * (v.videoHeight || 360)) / (v.videoWidth || 640));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d")!;
    const group = `${f.name}#${Date.now()}`, out: Att[] = [];
    for (let i = 0; i < count; i++) {
      const tm = dur > 0 ? (dur * (i + 0.5)) / count : 0;
      if (Math.abs(v.currentTime - tm) > 0.01) await new Promise<void>((r) => { const d = () => { v.onseeked = null; r(); }; v.onseeked = d; v.currentTime = tm; setTimeout(d, 4000); });
      g.drawImage(v, 0, 0, w, h);
      out.push({ name: `${f.name} · frame ${i + 1}/${count} (${Math.round(tm)}s)`, mime: "image/jpeg", data: cv.toDataURL("image/jpeg", 0.7).split(",")[1], group });
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
async function runRemote(code: string, lang: string): Promise<{ ok: boolean; text: string; infra?: boolean }> {
  try {
    const r = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ code, lang: /^(js|javascript)$/i.test(lang) ? "js" : /^(ts|typescript)$/i.test(lang) ? "ts" : "python" }) });
    const j = await r.json();
    if (!r.ok) return { ok: false, text: j.error || r.statusText, infra: true };
    const text = [j.stdout && `stdout:\n${j.stdout}`, j.stderr && `stderr:\n${j.stderr}`, j.error && `error: ${j.error}`].filter(Boolean).join("\n") || "(no output)";
    return { ok: !!j.ok, text };
  } catch (e: any) { return { ok: false, text: e.message, infra: true }; }
}

function Radar({ code }: { code: string }) {
  let d: any; try { d = JSON.parse(code); } catch { return <pre className="code"><code>{code}</code></pre>; }
  const devs: any[] = Array.isArray(d.devices) ? d.devices.slice(0, 60) : [];
  return (
    <div className="code p-3">
      <div className="text-xs opacity-70 mb-1">NETWORK RADAR · {String(d.subnet || "")} · {devs.length} online{d.speed ? ` · ↓ ${d.speed} Mbps` : ""}</div>
      <svg viewBox="0 0 300 300" style={{ maxWidth: 340, width: "100%", color: "var(--accent, #22d3ee)" }}>
        {[1, 2, 3].map((i) => <circle key={i} cx="150" cy="150" r={45 * i} fill="none" stroke="currentColor" opacity=".3" />)}
        <line x1="5" y1="150" x2="295" y2="150" stroke="currentColor" opacity=".2" /><line x1="150" y1="5" x2="150" y2="295" stroke="currentColor" opacity=".2" />
        <line x1="150" y1="150" x2="150" y2="10" stroke="currentColor" strokeWidth="2" opacity=".6"><animateTransform attributeName="transform" type="rotate" from="0 150 150" to="360 150 150" dur="4s" repeatCount="indefinite" /></line>
        <circle cx="150" cy="150" r="6" fill="currentColor" />
        {devs.map((v, i) => { const o = +String(v.ip).split(".")[3] || i, a = (o / 255) * Math.PI * 2, r = 135 * Math.min(1, 0.3 + (Number(v.ms) || 3) / 40);
          const x = 150 + r * Math.sin(a), y = 150 - r * Math.cos(a);
          return <g key={i}><circle cx={x} cy={y} r={v.gateway ? 6 : 4} fill={v.gateway ? "#f59e0b" : v.you ? "#fff" : "#34d399"} /><text x={x + 6} y={y + 3} fontSize="8" fill="currentColor">{"." + o}</text></g>; })}
      </svg>
      <div className="text-xs mt-2" style={{ fontFamily: "var(--f-mono)" }}>
        {devs.map((v, i) => <div key={i}>{v.gateway ? "⬢ " : v.you ? "★ " : "● "}{v.ip} {v.name || ""} {v.mac || ""} {v.ms != null ? v.ms + " ms" : ""}</div>)}
      </div>
    </div>
  );
}
function Holo({ code }: { code: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let d: any; try { d = JSON.parse(code); } catch { return; }
    const cv = ref.current!, g = cv.getContext("2d")!, W = 320, H = 260;
    const shapes: any[] = Array.isArray(d.shapes) ? d.shapes.slice(0, 80) : [];
    cv.width = W * 2; cv.height = H * 2; g.scale(2, 2);
    let ry = 0.6, rx = -0.35, zoom = 1, raf = 0, down = false, lx = 0, ly = 0, idle = true;
    const ptrs = new Map<number, [number, number]>(); let pd = 0;
    const circ = (r: number, f: (a: number) => number[]) => Array.from({ length: 24 }, (_, i) => [f((i / 24) * 6.2832), f(((i + 1) / 24) * 6.2832)]);
    const segs = (s: any): number[][][] => {
      const [px, py, pz] = (s.p || [0, 0, 0]).map(Number), z = s.s || [1, 1, 1]; let out: number[][][] = [];
      if (s.t === "box") { const [w, h, dd] = [z[0] / 2, z[1] / 2, z[2] / 2], c = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((e) => [a * w, b * h, e * dd])));
        for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if ([0, 1, 2].filter((k) => c[i][k] !== c[j][k]).length === 1) out.push([c[i], c[j]]); }
      else if (s.t === "sphere") { const r = z[0]; out = [...circ(r, (a) => [r * Math.cos(a), r * Math.sin(a), 0]), ...circ(r, (a) => [r * Math.cos(a), 0, r * Math.sin(a)]), ...circ(r, (a) => [0, r * Math.cos(a), r * Math.sin(a)])] as any; }
      else if (s.t === "cyl") { const r = z[0], h = z[1] / 2; out = [...circ(r, (a) => [r * Math.cos(a), h, r * Math.sin(a)]), ...circ(r, (a) => [r * Math.cos(a), -h, r * Math.sin(a)])] as any;
        for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.2832; out.push([[r * Math.cos(a), h, r * Math.sin(a)], [r * Math.cos(a), -h, r * Math.sin(a)]]); } }
      return out.map(([a, b]) => [[a[0] + px, a[1] + py, a[2] + pz], [b[0] + px, b[1] + py, b[2] + pz]]);
    };
    const all = shapes.map((s) => ({ c: typeof s.c === "string" && /^#[0-9a-f]{3,8}$/i.test(s.c) ? s.c : "#22d3ee", l: segs(s) }));
    const pr = (p: number[]) => { let [x, y, z] = p; const c = Math.cos(ry), s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c];
      const c2 = Math.cos(rx), s2 = Math.sin(rx); [y, z] = [y * c2 - z * s2, y * s2 + z * c2]; const f = 8 / (8 + z); return [W / 2 + x * 40 * zoom * f, H / 2 - y * 40 * zoom * f]; };
    const draw = () => { g.clearRect(0, 0, W, H); if (idle && !down) ry += 0.006;
      for (const sh of all) { g.strokeStyle = sh.c; g.shadowColor = sh.c; g.shadowBlur = 6; g.lineWidth = 1; g.beginPath();
        for (const [a, b] of sh.l) { const A = pr(a), B = pr(b); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); } g.stroke(); }
      raf = requestAnimationFrame(draw); };
    const dn = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); down = true; idle = false; lx = e.clientX; ly = e.clientY; };
    const mv = (e: PointerEvent) => { if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) zoom = Math.min(4, Math.max(0.3, zoom * (dist / pd))); pd = dist; }
      else { ry += (e.clientX - lx) * 0.01; rx += (e.clientY - ly) * 0.01; lx = e.clientX; ly = e.clientY; } };
    const up = (e: PointerEvent) => { ptrs.delete(e.pointerId); pd = 0; if (!ptrs.size) down = false; };
    const wh = (e: WheelEvent) => { e.preventDefault(); zoom = Math.min(4, Math.max(0.3, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); };
    cv.addEventListener("pointerdown", dn); cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("wheel", wh, { passive: false });
    draw();
    return () => { cancelAnimationFrame(raf); cv.removeEventListener("pointerdown", dn); cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up); cv.removeEventListener("wheel", wh); };
  }, [code]);
  let ok = true; try { JSON.parse(code); } catch { ok = false; }
  if (!ok) return <pre className="code"><code>{code}</code></pre>;
  return <div className="code p-2"><canvas ref={ref} style={{ width: "100%", maxWidth: 320, height: "auto", aspectRatio: "320/260", touchAction: "none", background: "#020617", borderRadius: 8 }} /><div className="text-xs opacity-60 mt-1">Drag to rotate · pinch / scroll to zoom</div></div>;
}
function Mermaid({ code }: { code: string }) {
  const [svg, setSvg] = useState(""); const [err, setErr] = useState(false);
  useEffect(() => {
    let off = false;
    const t = setTimeout(async () => { try {
      const w: any = window;
      if (!w.mermaid) await new Promise<void>((ok, bad) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js"; s.onload = () => ok(); s.onerror = () => bad(new Error("offline")); document.head.appendChild(s); });
      w.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "dark" });
      const r = await w.mermaid.render("m" + Math.random().toString(36).slice(2), code);
      if (!off) { setSvg(r.svg); setErr(false); }
    } catch { if (!off) setErr(true); } }, 500);
    return () => { off = true; clearTimeout(t); };
  }, [code]);
  if (err || !svg) return <pre className="code"><code>{code}</code></pre>;
  return <div className="code p-3 overflow-x-auto" dangerouslySetInnerHTML={{ __html: svg }} />;
}
function Pre({ children }: any) {
  const [ok, setOk] = useState(false);
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const code = txt(children).replace(/\n$/, "");
  const lang = /language-(\w+)/.exec(children?.props?.className || "")?.[1] || "";
  if (lang === "mermaid") return <Mermaid code={code} />;
  if (lang === "radar") return <Radar code={code} />;
  if (lang === "holo") return <Holo code={code} />;
  if (lang === "sim") return <Sim code={code} />;
  if (lang === "graph") return <Graph code={code} />;
  const runnable = /^(python|py|javascript|js|typescript|ts)$/i.test(lang);
  return (
    <div className="code">
      <div className="flex justify-between items-center text-xs px-3 py-1.5 bg-white/5">
        <span style={{ fontFamily: "var(--f-mono)" }}>{lang || "code"}</span>
        <span className="flex gap-3">
          {runnable && <button aria-label="Run in sandbox" disabled={busy} onClick={async () => { setBusy(true); setOut(""); const r = await runRemote(code, lang); setOut((r.ok ? "✅ " : "❌ ") + r.text); setBusy(false); }}><FlaskConical size={14} /></button>}
          {["html", "svg"].includes(lang) && <button aria-label="Preview" onClick={() => window.dispatchEvent(new CustomEvent("jprev", { detail: code }))}><Play size={14} /></button>}
          <button aria-label="Download" onClick={() => download(`code.${EXT[lang.toLowerCase()] || "txt"}`, code)}><Download size={14} /></button>
          <button aria-label="Copy" onClick={() => { navigator.clipboard.writeText(code); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? <Check size={14} /> : <Copy size={14} />}</button>
        </span>
      </div>
      <pre>{children}</pre>
      {(busy || out) && <pre className="border-t border-white/10" style={{ whiteSpace: "pre-wrap" }}>{busy ? "Running…" : out}</pre>}
    </div>
  );
}

export default function Page() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [tpls, setTpls] = useState<string[]>([]);
  const [s, setS] = useState<S>(DEF);
  const [id, setId] = useState("");
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<Att[]>([]);
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState(false);
  const [q, setQ] = useState("");
  const [openSet, setOpenSet] = useState(false);
  const [customs, setCustoms] = useState<AI[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [draft, setDraft] = useState<AI | null>(null);
  const [kb, setKb] = useState<{ name: string; chunks: number }[]>([]);
  const [kbMsg, setKbMsg] = useState("");
  const [modelMsg, setModelMsg] = useState("");
  async function kbCall(body: object) {
    const r = await fetch("/api/rag", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ keys: s.keys, ...body }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j;
  }
  async function kbRefresh() { try { setKb((await kbCall({ action: "list" })).sources); setKbMsg(""); } catch (e: any) { setKbMsg(e.message); } }
  async function kbAdd(fl: FileList | null) {
    for (const f of [...(fl || [])]) { try { setKbMsg(`Indexing ${f.name}…`); const j = await kbCall({ action: "ingest", name: f.name, text: await f.text() }); setKbMsg(`${f.name}: ${j.chunks} chunks indexed`); } catch (e: any) { setKbMsg(e.message); } }
    kbRefresh();
  }
  async function refreshModels() {
    try { setModelMsg("Loading…"); const r = await fetch("/api/models", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ provider: s.model, keys: s.keys }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error); setS({ ...s, dyn: { ...s.dyn, [s.model]: j.models } }); setModelMsg(`${j.models.length} models loaded`); } catch (e: any) { setModelMsg(e.message); }
  }
  const [gen, setGen] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const vidRef = useRef<HTMLInputElement>(null);
  const sendRef = useRef<() => void>();
  const micRef = useRef<() => void>();
  const talkRef = useRef(false);
  const awakeUntil = useRef(0), ignoreUntil = useRef(0), speakingRef = useRef(false), voiceCmd = useRef(false), busyRef = useRef(false);
  const [learned, setLearned] = useState("");
  const [studying, setStudying] = useState(false);
  const [studyMsg, setStudyMsg] = useState("");
  const [topicsDraft, setTopicsDraft] = useState("");
  const studyingRef = useRef(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => { if (typeof speechSynthesis === "undefined") return; const load = () => setVoices(speechSynthesis.getVoices()); load(); speechSynthesis.onvoiceschanged = load; return () => { speechSynthesis.onvoiceschanged = null; }; }, []);
  const [user, setUser] = useState<any>(null);
  const [authReady, setAuthReady] = useState(!sb);
  const [synced, setSynced] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");
  const [prev, setPrev] = useState("");
  const [prevCode, setPrevCode] = useState(false);
  const [rec, setRec] = useState(false);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<{ tool: string; args: any; res: (ok: boolean) => void } | null>(null);
  const [installEv, setInstallEv] = useState<any>(null);
  useEffect(() => { const h = (e: Event) => { e.preventDefault(); setInstallEv(e); }; window.addEventListener("beforeinstallprompt", h); return () => window.removeEventListener("beforeinstallprompt", h); }, []);
  const abort = useRef<AbortController>();
  const recRef = useRef<any>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const t = T[s.lang];
  const custom = customs.find((c) => "c:" + c.id === s.persona);
  const [wakeGo, setWakeGo] = useState(false);
  useEffect(() => { window.dispatchEvent(new CustomEvent("jstatus", { detail: busy ? "thinking" : "idle" })); }, [busy]);
  useEffect(() => {
    const w = (e: any) => { setInput(String(e.detail || "")); setWakeGo(true); };
    const sh = (e: any) => { setFiles([e.detail.att]); setInput(e.detail.prompt || "Look at this image. Tell me what you see, anything wrong or important, and what I should do next."); setWakeGo(true); };
    window.addEventListener("jwake", w); window.addEventListener("jshot", sh);
    return () => { window.removeEventListener("jwake", w); window.removeEventListener("jshot", sh); };
  }, []);
  useEffect(() => { if (wakeGo) { setWakeGo(false); send(); } }, [wakeGo]);

  const diskOn = useRef(false);
  useEffect(() => {
    (async () => {
      let d: any = {};
      try { d = JSON.parse(localStorage.getItem("jarvis") || "{}"); } catch {}
      // Local mode: a file on this PC is the source of truth, so history survives clearing the browser.
      try { const r = await fetch("/api/store"); if (r.ok) { const j = await r.json(); if (j.enabled) { diskOn.current = true; if (j.data && (j.data.chats || j.data.s)) d = j.data; } } } catch {}
      try { d.chats && setChats(d.chats); d.tpls && setTpls(d.tpls); d.customs && setCustoms(d.customs); d.s && setS({ ...DEF, ...d.s }); d.id && setId(d.id); } catch {}
      setReady(true);
    })();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const h = (e: any) => setPrev(e.detail);
    window.addEventListener("jprev", h);
    return () => window.removeEventListener("jprev", h);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const slim = chats.map((c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, attachments: m.attachments?.map((a) => ({ ...a, data: a.isText || a.gen ? a.data : "" })) })) }));
    const payload = JSON.stringify({ chats: slim, tpls, s, id, customs });
    try { localStorage.setItem("jarvis", payload); } catch {}
    if (!diskOn.current) return;
    const tm = setTimeout(() => { fetch("/api/store", { method: "POST", headers: { "content-type": "application/json" }, body: payload }).catch(() => {}); }, 800);
    return () => clearTimeout(tm);
  }, [chats, tpls, s, id, customs, ready]);
  useEffect(() => { document.documentElement.style.setProperty("--accent", s.accent); document.documentElement.lang = s.lang; }, [s.accent, s.lang]);
  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); setAuthReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, sess) => setUser(sess?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);
  // On login: pull the cloud copy and MERGE it with what is on this device.
  useEffect(() => {
    if (!sb || !user || !ready) { setSynced(false); return; }
    let dead = false;
    (async () => {
      const { data, error } = await sb!.from("user_settings").select("data").eq("user_id", user.id).maybeSingle();
      if (dead) return;
      if (error) { setSyncMsg(error.message); return; }
      const d = data?.data;
      if (d) {
        setChats((p) => mergeChats(p, d.chats || []));
        setTpls((p) => Array.from(new Set([...p, ...(d.tpls || [])])));
        setCustoms((p) => { const m = new Map(p.map((x) => [x.id, x])); (d.customs || []).forEach((x: AI) => m.set(x.id, x)); return [...m.values()]; });
        if (d.s) setS((p) => ({ ...DEF, ...d.s, agentToken: p.agentToken, agentUrl: p.agentUrl, keys: p.keys }));
      }
      setSynced(true);
    })();
    return () => { dead = true; };
  }, [user?.id, ready]);
  useEffect(() => {
    if (!sb || !user || !synced) return;
    const h = setTimeout(async () => {
      const payload = { chats: slimChats(chats), tpls, customs, s: { ...s, agentToken: "", keys: {} } };
      if (JSON.stringify(payload).length > 4_000_000) { setSyncMsg("Cloud sync paused: too much data. Delete old chats."); return; }
      const { error } = await sb!.from("user_settings").upsert({ user_id: user.id, data: payload });
      setSyncMsg(error ? error.message : "");
    }, 2000);
    return () => clearTimeout(h);
  }, [chats, tpls, customs, s, synced, user?.id]);
  async function signOut() {
    await sb?.auth.signOut();
    setChats([]); setTpls([]); setCustoms([]); setId(""); setSynced(false);
    setS((p) => ({ ...p, keys: {}, agentToken: "" }));
    try { localStorage.removeItem("jarvis"); } catch {}
  }
  const cur = chats.find((c) => c.id === id);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [cur?.messages]);

  const patch = (cid: string, fn: (c: Chat) => Chat) => setChats((p) => p.map((c) => (c.id === cid ? fn(c) : c)));
  const list = chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated);

  function speak(raw: string): Promise<void> {
    const text = raw.replace(/```[\s\S]*?```/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_`>|~]/g, "").replace(/\s+/g, " ").trim();
    if (!text) return Promise.resolve();
    if (s.eleven) {
      return authHeader().then((h) => fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify({ text }) }))
        .then((r) => { if (!r.ok) throw 0; return r.blob(); })
        .then((b) => new Promise<void>((res) => { const a = new Audio(URL.createObjectURL(b)); a.playbackRate = s.rate; a.onended = () => res(); a.onerror = () => res(); a.play().catch(() => res()); }))
        .catch(() => {});
    }
    if (typeof speechSynthesis === "undefined") return Promise.resolve();
    speechSynthesis.cancel();
    const code = s.speechLang || detectLang(text), lang = code.slice(0, 2).toLowerCase(), all = speechSynthesis.getVoices(), want = lang === "si" ? s.voiceSi : lang === "en" ? s.voiceEn : "";
    const v = all.find((x) => x.name === want) || all.find((x) => x.lang.toLowerCase() === code.toLowerCase()) || all.find((x) => x.lang.toLowerCase().startsWith(lang));
    const chunks = (text.match(/[^.!?।\n]+[.!?।]*/g) || [text]).map((c) => c.trim()).filter(Boolean);
    return new Promise<void>((res) => {
      let i = 0;
      const next = () => { if (i >= chunks.length) return res(); const u = new SpeechSynthesisUtterance(chunks[i++]); u.rate = s.rate; u.lang = v?.lang || (code.includes("-") ? code : LANG_FULL[lang] || lang); if (v) u.voice = v; u.onend = next; u.onerror = () => res(); speechSynthesis.speak(u); };
      next();
    });
  }

  async function stream(cid: string, hist: Msg[]): Promise<{ out: string; err: boolean }> {
    const ac = new AbortController(); abort.current = ac;
    let out = "", err = false;
    patch(cid, (c) => ({ ...c, messages: [...hist, { role: "assistant", content: "" } as Msg], updated: Date.now() }));
    const show = (o: string) => patch(cid, (c) => ({ ...c, messages: [...c.messages.slice(0, -1), { role: "assistant", content: o }] }));
    try {
      const r = await fetch("/api/chat", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ keys: s.keys, model: s.model, variant: s.variants?.[s.model] || "", persona: custom ? "general" : s.persona, custom: custom?.prompt, search: s.search, verify: s.verify, think: s.think, learn: s.learn, study: studyText(), research: s.research, rag: s.rag, memory: s.memory || undefined, knowledge: custom?.knowledge, fallback: s.fallback || undefined, agent: s.agent, computer: s.agent && !!s.agentToken, messages: hist.map((m) => ({ ...m, content: m.role === "assistant" ? cleanMsg(m.content) : m.content, attachments: m.attachments?.filter((a) => a.data && !a.gen) })) }) });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.statusText); }
      const rd = r.body.getReader(); const dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); if (done) break; out += dec.decode(value, { stream: true }); show(out); }
    } catch (e: any) { err = true; if (e.name !== "AbortError") { out += `\n\n⚠️ ${e.message}`; show(out); } }
    return { out, err };
  }

  async function perform(call: any): Promise<string> {
    const tool = String(call?.tool || ""), a = call?.args || {};
    const isComputer = COMPUTER.has(tool);
    if (!isComputer && !CLIENT.has(tool)) return `Unknown tool: ${tool}`;
    if (isComputer && !s.agentToken) return "Computer agent is not configured. Run `npm run agent` and paste the URL and token in Settings.";
    if (!AUTO.has(tool) && !(s.autoApprove && EDITS.has(tool)) && !(tool === "git" && ["status", "diff", "log", "show"].includes(a.args?.[0]))) {
      const ok = await new Promise<boolean>((res) => setPending({ tool, args: a, res }));
      setPending(null);
      if (!ok) return "The user denied this action.";
    }
    try {
      if (!isComputer) return await clientTool(tool, a, speak);
      const r = await fetch(`${s.agentUrl.replace(/\/$/, "")}/act`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${s.agentToken}` }, body: JSON.stringify({ tool, args: a }) });
      const j = await r.json();
      return j.error ? `Error: ${j.error}` : String(j.result);
    } catch (e: any) { return `Action failed: ${e.message}`; }
  }

  // Generate → run device actions (≤8 steps) → optionally verify code in a sandbox (≤3 runs) → fix → repeat.
  async function teamConverse(cid: string, hist: Msg[]): Promise<string> {
    const ac = new AbortController(); abort.current = ac;
    patch(cid, (c) => ({ ...c, messages: [...hist, { role: "assistant", content: "_\U0001f465 Team mode: consulting Systems, Materials and Robotics specialists in parallel\u2026_" } as Msg], updated: Date.now() }));
    try {
      const r = await fetch("/api/team", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ keys: s.keys, model: "unified", messages: hist.map((m) => ({ role: m.role, content: m.content })) }) });
      const j = await r.json();
      if (!r.ok || j.error) { const msg = `\u26a0\ufe0f Team mode failed: ${j.error || r.statusText}`; patch(cid, (c) => ({ ...c, messages: [...c.messages.slice(0, -1), { role: "assistant", content: msg }] })); return msg; }
      const specs = (j.specialists || []).map((sp: any) => `<details><summary>\U0001f9ea ${sp.name}${sp.error ? " (failed)" : ""}</summary>\n\n${sp.error ? `_${sp.error}_` : sp.text}\n\n</details>`).join("\n\n");
      const full = `${j.final}\n\n---\n${specs}`;
      patch(cid, (c) => ({ ...c, messages: [...c.messages.slice(0, -1), { role: "assistant", content: full }] }));
      return full;
    } catch (e) {
      const msg = (e as Error).name === "AbortError" ? "" : `\u26a0\ufe0f Team mode error: ${(e as Error).message}`;
      if (msg) patch(cid, (c) => ({ ...c, messages: [...c.messages.slice(0, -1), { role: "assistant", content: msg }] }));
      return msg;
    }
  }

  async function converse(cid: string, hist: Msg[]): Promise<string> {
    if (s.model === "team") return teamConverse(cid, hist);
    let h = hist, out = "", runs = 0, steps = 0;
    const note = (full: string) => patch(cid, (c) => ({ ...c, messages: [...c.messages.slice(0, -1), { role: "assistant", content: full }] }));
    for (;;) {
      const res = await stream(cid, h); out = res.out;
      if (res.err || !out) break;
      const act = s.agent ? lastAction(out) : null;
      if (act) {
        if (++steps > 60) { out += "\n\n⚠️ Paused after 60 steps. Reply \"continue\": I will resume from JARVIS_PLAN.md."; note(out); break; }
        let call: any = null; try { call = JSON.parse(act); } catch {}
        const result = call ? await perform(call) : "Invalid action JSON. Reply with one valid action block.";
        h = [...h, { role: "assistant", content: out }, { role: "user", content: `🔧 Result of ${call?.tool ?? "action"}:\n` + "```\n" + result.slice(0, 6000) + "\n```" }];
        continue;
      }
      const m = s.verify ? CODE.exec(out) : null;
      if (!m) break;
      const r = await runRemote(m[2], m[1]); runs++;
      const body = "```\n" + r.text.slice(0, 2000) + "\n```";
      if (r.ok || r.infra || runs >= 3) {
        const tag = r.ok ? "✅ Auto-verify passed" : r.infra ? "⚠️ Auto-verify unavailable" : `❌ Still failing after ${runs} runs`;
        out = `${out}\n\n---\n${tag}\n${body}`; note(out);
        break;
      }
      h = [...h, { role: "assistant", content: out }, { role: "user", content: `⚙️ Auto-verify run ${runs} failed:\n${body}\nFix the problem and reply with the complete corrected script.` }];
    }
    if (s.learn) {
      const notes = Array.from(out.matchAll(/<remember>([\s\S]*?)<\/remember>/gi)).map((m) => m[1].trim().replace(/\s+/g, " ").slice(0, 300)).filter(Boolean).slice(0, 2);
      if (notes.length) {
        setS((p) => {
          const have = (p.memory || "").split("\n").map((x) => x.trim()).filter(Boolean), norm = (x: string) => x.replace(/^•\s*/, "").toLowerCase();
          const fresh = notes.filter((n) => !have.some((h) => norm(h) === n.toLowerCase())).map((n) => "• " + n);
          let lines = [...have, ...fresh];
          while (lines.join("\n").length > 4000 && lines.length > 1) lines.shift();
          return { ...p, memory: lines.join("\n") };
        });
        setLearned(notes.join(" · ")); setTimeout(() => setLearned(""), 6000);
      }
    }
    if (s.autoPrev !== false) { // Claude-style artifact: open a finished HTML page/app in the side panel automatically
      const hm = /```html\n([\s\S]*?)```/i.exec(out);
      if (hm && hm[1].length > 200 && /<(html|body|canvas|script|div)\b/i.test(hm[1])) { setPrevCode(false); setPrev(hm[1]); }
    }
    return out;
  }

  async function send() {
    const text = input.trim();
    if (busy || (!text && !files.length)) return;
    if (/^\/imagine\s/i.test(text)) return imagine(text.replace(/^\/imagine\s+/i, ""));
    let cid = id;
    const um: Msg = { role: "user", content: text, attachments: files.length ? files : undefined };
    if (!cur) {
      cid = crypto.randomUUID();
      const nid = cid;
      setChats((p) => [{ id: nid, title: (text || files[0].name).slice(0, 40), pinned: false, messages: [], updated: Date.now() }, ...p]);
      setId(cid);
    }
    const hist = [...(cur?.messages || []), um];
    setInput(""); setFiles([]); setBusy(true);
    const out = await converse(cid, hist);
    setBusy(false);
    const byVoice = voiceCmd.current; voiceCmd.current = false;
    if ((s.tts || s.talk || byVoice) && out) {
      speakingRef.current = true; try { await speak(cleanMsg(out)); } finally { speakingRef.current = false; ignoreUntil.current = Date.now() + 700; }
      if (byVoice) awakeUntil.current = Date.now() + 12000; // follow-up without saying the wake word
      if (s.talk) setTimeout(() => micRef.current?.(), 250);
    }
  }

  async function mic() {
    if (rec) { recRef.current?.stop(); return; }
    try { speechSynthesis.cancel(); } catch {}
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { alert(t.nostt); return; }
    const r = new SR(); r.lang = s.speechLang || (s.lang === "si" ? "si-LK" : "en-US"); r.interimResults = true;
    const base = input;
    let heard = "";
    r.onresult = (e: any) => { heard = Array.from(e.results).map((x: any) => x[0].transcript).join(""); setInput((base + " " + heard).trim()); };
    let stream: MediaStream | undefined, raf = 0, ctx: AudioContext | undefined;
    r.onend = () => { setRec(false); cancelAnimationFrame(raf); stream?.getTracks().forEach((k) => k.stop()); ctx?.close(); if (talkRef.current && heard.trim()) setTimeout(() => sendRef.current?.(), 150); };
    recRef.current = r; setRec(true); r.start();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 64;
      ctx.createMediaStreamSource(stream).connect(an);
      const d = new Uint8Array(an.frequencyBinCount);
      const draw = () => {
        const cv = wave.current; if (!cv) return;
        const g = cv.getContext("2d")!; an.getByteFrequencyData(d); g.clearRect(0, 0, cv.width, cv.height);
        const w = cv.width / d.length;
        d.forEach((v, i) => { const h = Math.max(3, (v / 255) * cv.height); g.fillStyle = s.accent; g.shadowColor = s.accent; g.shadowBlur = 8; g.fillRect(i * w + 1, (cv.height - h) / 2, w - 3, h); });
        raf = requestAnimationFrame(draw);
      };
      draw();
    } catch {}
  }

  async function addFiles(fl: FileList | File[]) {
    const out: Att[] = [];
    for (const f of Array.from(fl)) {
      try {
        if (f.type.startsWith("video/")) { if (f.size > 300e6) { alert(`${f.name}: ${t.big}`); continue; } out.push(...(await videoFrames(f))); continue; }
        if (f.size > 20e6) { alert(`${f.name}: ${t.big}`); continue; }
        if (/^image\/(jpeg|png|webp)$/.test(f.type)) { out.push(await shrinkImage(f)); continue; }
        if (/\.(docx|xlsx|pptx)$/i.test(f.name)) { out.push({ name: f.name, mime: "text/plain", data: await officeText(f), isText: true }); continue; }
        if (f.size > 8e6) { alert(`${f.name}: ${t.big}`); continue; }
        const isText = f.type.startsWith("text/") || /\.(ts|tsx|js|jsx|py|json|md|css|html|java|c|cpp|go|rs|sql|sh|yml|yaml|txt|csv)$/i.test(f.name);
        out.push({ name: f.name, mime: f.type || "text/plain", data: isText ? await f.text() : await b64(f), isText });
      } catch (e: any) { alert(`${f.name}: ${e.message}`); }
    }
    setFiles((p) => [...p, ...out]);
  }

  const pickPersona = (v: string) => { const c = customs.find((x) => "c:" + x.id === v); setS({ ...s, persona: v, model: c?.model || s.model }); };
  const personaOptions = () => (<>
    {PERSONAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    {customs.length > 0 && <optgroup label={t.myAI}>{customs.map((c) => <option key={c.id} value={"c:" + c.id}>{c.emoji} {c.name}</option>)}</optgroup>}
  </>);
  function saveAI() {
    if (!draft || !draft.name.trim() || !draft.prompt.trim()) return;
    const ai: AI = { ...draft, id: draft.id || crypto.randomUUID().slice(0, 8), name: draft.name.trim().slice(0, 40), prompt: draft.prompt.trim().slice(0, 8000), knowledge: (draft.knowledge || "").slice(0, 60000) };
    setCustoms((p) => (p.some((x) => x.id === ai.id) ? p.map((x) => (x.id === ai.id ? ai : x)) : [...p, ai]));
    setDraft(null);
  }
  async function generateAI() {
    if (!gen.trim() || genBusy) return;
    setGenBusy(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ keys: s.keys, model: s.model, persona: "general", messages: [{ role: "user", content: `Design a custom AI assistant for this request: "${gen.trim()}"\nReply with ONLY a JSON object (no markdown fences): {"name": short name, "emoji": one emoji, "description": one sentence, "prompt": a detailed system prompt covering role, goals, tone, rules, output format, when to ask for clarification, and that it answers in the user's language (Sinhala or English)}` }] }) });
      const text = await r.text();
      const m = /\{[\s\S]*\}/.exec(text);
      if (!r.ok || !m) throw new Error(text.slice(0, 200));
      const j = JSON.parse(m[0]);
      setDraft((d) => ({ ...d!, name: String(j.name || d!.name).slice(0, 40), emoji: String(j.emoji || "🤖").slice(0, 4), desc: String(j.description || "").slice(0, 200), prompt: String(j.prompt || "").slice(0, 8000) }));
    } catch (e: any) { alert(e.message); }
    setGenBusy(false);
  }

  function studyText() { let out = ""; for (const n of s.study?.notes ?? []) { const line = `• [${n.t}, ${n.d}] ${n.f}\n`; if ((out + line).length > 6000) break; out += line; } return out.trim() || undefined; }
  async function studyNow(only?: string[]) {
    const topics = (only || s.study.topics).slice(0, 5);
    if (!topics.length || studyingRef.current) return;
    studyingRef.current = true; setStudying(true); let added = 0;
    try {
      for (const topic of topics) {
        setStudyMsg(`${t.studying}: ${topic}…`);
        const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ keys: s.keys, model: s.model, variant: s.variants?.[s.model] || "", persona: "super", search: true, fallback: s.fallback || undefined,
          messages: [{ role: "user", content: `Study the topic "${topic}" on the web. Search for the most important and most recent developments, discoveries or changes (prefer the last 3 months) plus well-established facts that stay useful. Reply with ONLY a JSON array of 3 to 5 strings. Each string is one self-contained fact (max 220 characters) that ends with the source name and month, e.g. "… (Nature, Mar 2026)". No markdown, no other text.` }] }) });
        const text = (await r.text()).split(/\n\n\*\*Sources\*\*/)[0];
        const m = /\[\s*"[\s\S]*?"\s*\]/.exec(text);
        if (!r.ok || !m) throw new Error(`${topic}: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
        const facts = (JSON.parse(m[0]) as unknown[]).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 240)).filter(Boolean).slice(0, 5), d = new Date().toISOString().slice(0, 10);
        setS((p) => { const keep = p.study.notes.filter((n) => n.t !== topic || !facts.includes(n.f)); const mine = [...facts.map((f) => ({ t: topic, f, d })), ...keep.filter((n) => n.t === topic)].slice(0, 12); return { ...p, study: { ...p.study, notes: [...mine, ...keep.filter((n) => n.t !== topic)], last: { ...p.study.last, [topic]: Date.now() } } }; });
        added += facts.length;
      }
      setStudyMsg(t.studied.replace("{n}", String(added)));
    } catch (e: any) { setStudyMsg(e.message); }
    studyingRef.current = false; setStudying(false);
  }
  useEffect(() => { if (ready) setTopicsDraft(s.study?.topics.join(", ") ?? ""); }, [ready]);
  useEffect(() => {
    if (!ready || !s.study?.auto || !s.study.topics.length || (sb && !user)) return;
    const stale = s.study.topics.filter((tp) => Date.now() - (s.study.last[tp] || 0) > 86400000).slice(0, 3);
    if (!stale.length) return;
    const h = setTimeout(() => studyNow(stale), 4000);
    return () => clearTimeout(h);
  }, [ready, user?.id]);
  async function imagine(prompt: string) {
    const text = prompt.trim();
    if (!text || busy) return;
    let cid = id;
    if (!cur) { cid = crypto.randomUUID(); const nid = cid; setChats((p) => [{ id: nid, title: text.slice(0, 40), pinned: false, messages: [], updated: Date.now() }, ...p]); setId(cid); }
    const base: Msg[] = [...(cur?.messages || []), { role: "user", content: "🎨 " + text }];
    patch(cid, (c) => ({ ...c, messages: [...base, { role: "assistant", content: t.imaging }], updated: Date.now() }));
    setInput(""); setBusy(true);
    try {
      const r = await fetch("/api/image", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ prompt: text, provider: s.imgProvider === "auto" ? undefined : s.imgProvider, keys: s.keys }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText);
      const small = await toJpeg(j.data, j.mime);
      patch(cid, (c) => ({ ...c, messages: [...base, { role: "assistant", content: j.note ? String(j.note).slice(0, 600) : "🎨 *(image created)*", attachments: [{ name: "imagine.jpg", mime: "image/jpeg", data: small, gen: true }] }] }));
    } catch (e: any) { patch(cid, (c) => ({ ...c, messages: [...base, { role: "assistant", content: `⚠️ ${e.message}` }] })); }
    setBusy(false);
  }
  const [plus, setPlus] = useState(false);
  const [hour, setHour] = useState(12);
  const [eng, setEng] = useState<{ cloud: string[]; gateway: boolean; ollama: boolean; freeCloud: boolean } | null>(null);
  useEffect(() => { setHour(new Date().getHours()); }, []);
  const uiTheme = s.theme || (s.classic ? "classic" : "calm");
  useEffect(() => {
    document.body.classList.toggle("calm", uiTheme === "calm");
    document.body.classList.toggle("hacker", uiTheme === "hacker");
    return () => { document.body.classList.remove("calm", "hacker"); };
  }, [uiTheme]);
  const keysSig = JSON.stringify(s.keys || {});
  useEffect(() => { let off = false; (async () => { try { const r = await fetch("/api/engine", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ keys: s.keys }) }); if (r.ok && !off) setEng(await r.json()); } catch {} })(); return () => { off = true; }; }, [keysSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const greet = (() => { const si = s.lang === "si"; return hour >= 5 && hour < 9 ? (si ? "සුභ උදෑසනක්, පාන්දර කුරුල්ලා" : "Hey, early bird") : hour < 12 && hour >= 9 ? (si ? "සුභ උදෑසනක්" : "Good morning") : hour >= 12 && hour < 17 ? (si ? "සුභ දහවලක්" : "Good afternoon") : hour >= 17 && hour < 22 ? (si ? "සුභ සැන්දෑවක්" : "Good evening") : (si ? "සුභ රාත්‍රියක්" : "Hey, night owl"); })();
  const NAMES: Record<string, string> = { anthropic: "Claude", openai: "GPT", gemini: "Gemini", deepseek: "DeepSeek" };
  const engLabel = !eng ? "Tony" : eng.cloud.length >= 2 ? "Unified · Claude + GPT + Gemini" : eng.cloud.length === 1 ? `${NAMES[eng.cloud[0]] || eng.cloud[0]} · key set` : eng.ollama ? "NVIDIA Nemotron (local) · no key" : eng.freeCloud ? "Free · no key" : "Offline helper";
  const plusItems: [any, string, () => void, boolean][] = [
    [Paperclip, "Add files", () => fileRef.current?.click(), false], [Camera, "Take a photo", () => camRef.current?.click(), false], [Video, "Record video", () => vidRef.current?.click(), false],
    [Globe, t.web, () => setS({ ...s, search: !s.search }), s.search], [Brain, t.think, () => setS({ ...s, think: !s.think }), s.think], [ShieldCheck, t.ver, () => setS({ ...s, verify: !s.verify }), s.verify],
    [Cpu, t.ag, () => setS({ ...s, agent: !s.agent }), s.agent], [Palette, "Imagine (create image)", () => (input.trim() ? imagine(input.replace(/^\/imagine\s+/i, "")) : setInput("/imagine ")), false],
    [Settings, "Tools & panels", () => document.body.classList.toggle("tools"), false],
  ];
  // ---- Always-listening (Tony Stark style): say "Jarvis ..." / "Tony ..." any time, no click needed ----
  busyRef.current = busy;
  const [ear, setEar] = useState<"off" | "idle" | "awake" | "denied" | "nosup">("off");
  const [earMute, setEarMute] = useState(false);
  const [phoneEar, setPhoneEar] = useState<boolean | null>(null); // null = not running inside the Android app
  useEffect(() => { try { const n = (window as any).JarvisNative; if (n?.earOn) setPhoneEar(!!n.earOn()); } catch {} }, []);
  useEffect(() => { setRobotNet(s.robotHost || "", s.robotToken || ""); }, [s.robotHost, s.robotToken]);
  const [robotMsg, setRobotMsg] = useState("");
  const [memSrc, setMemSrc] = useState(""), [memTxt, setMemTxt] = useState(""), [memMsg, setMemMsg] = useState(""), [memStats, setMemStats] = useState<{ count: number; sources: { source: string; chunks: number }[]; methods: string[] } | null>(null);
  const loadMemStats = async () => { try { setMemStats(await (await fetch("/api/memory", { headers: await authHeader() })).json()); } catch {} };
  const [waContacts, setWaContacts] = useState<{ phone: string; name: string; note: string }[]>([]);
  const [waPhone, setWaPhone] = useState(""), [waName, setWaName] = useState(""), [waMsg, setWaMsg] = useState(""), [waSendTo, setWaSendTo] = useState(""), [waSendTxt, setWaSendTxt] = useState("");
  const loadWaContacts = async () => { try { setWaContacts((await (await fetch("/api/whatsapp/contacts", { headers: await authHeader() })).json()).contacts || []); } catch {} };
  useEffect(() => { loadWaContacts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Autopilot: proactive items surfaced with NO typed prompt (Settings -> Autopilot) ----
  const [apItems, setApItems] = useState<{ id: string; kind: string; title: string; body: string; meta?: any }[]>([]);
  const [apBusy, setApBusy] = useState<string>("");
  const [remText, setRemText] = useState(""), [remWhen, setRemWhen] = useState("");
  const pollAutopilot = async () => { try { setApItems((await (await fetch("/api/autopilot", { headers: await authHeader() })).json()).items || []); } catch {} };
  useEffect(() => {
    if (!s.autopilot) { setApItems([]); return; }
    pollAutopilot();
    const iv = setInterval(pollAutopilot, 45000);
    return () => clearInterval(iv);
  }, [s.autopilot]); // eslint-disable-line react-hooks/exhaustive-deps
  const apResolve = async (id: string, action: "dismiss" | "undismiss") => { await fetch("/api/autopilot/resolve", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ id, action }) }); pollAutopilot(); };
  useEffect(() => { loadMemStats(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { (window as any).JarvisNative?.saveConfig?.(JSON.stringify({ keys: s.keys || {}, lang: s.speechLang || (s.lang === "si" ? "si-LK" : "en-US") })); } catch {} }, [keysSig, s.lang, s.speechLang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const SR = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
    if (!s.always) { setEar("off"); return; }
    if (!SR) { setEar("nosup"); return; }
    if (rec || s.talk || earMute) { setEar("off"); return; }
    const WAKE = /(?:^|[^a-z])(?:jarvis|jarviz|jarvice|tony)(?![a-z])|ජාර්විස්|ජාවිස්|ටෝනි/i;
    let dead = false, cur: any = null, timer: any, fails = 0;
    const beep = () => { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.07; o.connect(g); g.connect(c.destination); o.start(); setTimeout(() => { o.stop(); c.close(); }, 110); } catch {} };
    const fire = (cmd: string) => { if (busyRef.current || !cmd.trim()) return; voiceCmd.current = true; awakeUntil.current = 0; setEar("idle"); setInput(cmd.trim()); setTimeout(() => sendRef.current?.(), 200); };
    const stopCur = () => { const o = cur; cur = null; try { o?.abort(); } catch {} };
    const start = () => {
      if (dead || document.hidden) return;
      stopCur();
      const me = new SR(); cur = me;
      me.continuous = true; me.interimResults = true; me.lang = s.speechLang || (s.lang === "si" ? "si-LK" : "en-US");
      me.onstart = () => { fails = 0; setEar(Date.now() < awakeUntil.current ? "awake" : "idle"); };
      me.onresult = (e: any) => {
        if (busyRef.current || speakingRef.current || Date.now() < ignoreUntil.current) return;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i], text = String(res[0]?.transcript || "").trim();
          if (!text) continue;
          const awake = Date.now() < awakeUntil.current, m = WAKE.exec(text);
          if (!res.isFinal) { if (awake && !m) setInput(text); continue; }
          if (m) {
            const cmd = text.slice(m.index + m[0].length).replace(/^[\s,.:;!?-]+/, "").trim();
            if (cmd.length > 1) fire(cmd);
            else { awakeUntil.current = Date.now() + 15000; ignoreUntil.current = Date.now() + 400; setEar("awake"); setInput(""); beep(); }
          } else if (awake) fire(text);
        }
      };
      me.onerror = (e: any) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { dead = true; setEar("denied"); } else if (e.error === "network") fails = 3; };
      me.onend = () => { if (dead || cur !== me) return; fails++; timer = setTimeout(start, fails > 2 ? 5000 : 250); };
      try { me.start(); } catch { timer = setTimeout(start, 2000); }
    };
    const vis = () => { clearTimeout(timer); if (document.hidden) { stopCur(); setEar("off"); } else if (!dead) start(); };
    document.addEventListener("visibilitychange", vis);
    start();
    const tick = setInterval(() => { if (!dead && cur) setEar((p) => (p === "denied" ? p : Date.now() < awakeUntil.current ? "awake" : "idle")); }, 1000);
    return () => { dead = true; clearTimeout(timer); clearInterval(tick); document.removeEventListener("visibilitychange", vis); stopCur(); setEar("off"); };
  }, [s.always, rec, s.talk, s.lang, s.speechLang, earMute]); // eslint-disable-line react-hooks/exhaustive-deps
  sendRef.current = send; micRef.current = mic; talkRef.current = s.talk;
  function cardAct(id: string) {
    const put = (p: string, extra: Partial<S> = {}) => { setS({ ...s, ...extra }); setInput(p); };
    if (id === "write") put(s.lang === "si" ? "මට මෙය ලියා දෙන්න: " : "Help me write: ", { persona: "writer" });
    else if (id === "tr") put("", { persona: "translator" });
    else if (id === "code") put("", { persona: "engineering" });
    else if (id === "an") { setS({ ...s, persona: "analyst" }); fileRef.current?.click(); }
    else if (id === "web") put(s.lang === "si" ? "නවතම තොරතුරු සොයා දෙන්න: " : "What's the latest on: ", { search: true });
    else if (id === "think") put("", { think: true });
    else if (id === "talk") { setS({ ...s, talk: true, tts: true }); setTimeout(() => micRef.current?.(), 100); }
    else if (id === "build") setAiOpen(true);
    else if (id === "img") put("/imagine ");
    else if (id === "study") setOpenSet(true);
  }
  if (sb && !authReady) return <div className="h-dvh" />;
  if (sb && !user) return <AuthScreen t={t} lang={s.lang} toggle={() => setS({ ...s, lang: s.lang === "en" ? "si" : "en" })} />;

  return (
    <div className={`flex h-dvh overflow-hidden${uiTheme === "calm" ? " calm" : uiTheme === "hacker" ? " hacker" : ""}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
      <AnimatePresence>{side && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 z-20 md:hidden" onClick={() => setSide(false)} />}</AnimatePresence>
      <aside className={`glass fixed md:static z-30 h-full w-72 flex flex-col p-3 gap-2 transition-transform ${side ? "" : "-translate-x-full md:translate-x-0"}`}>
        <button className="btn" onClick={() => { setId(""); setSide(false); }}><Plus size={16} />{t.new}</button>
        <button className="btn" onClick={() => { setAiOpen(true); setSide(false); }}><Bot size={16} />{t.myAI}</button>
        <div className="relative"><Search size={14} className="absolute left-2.5 top-3 opacity-60" /><input className="inp" style={{ paddingLeft: "1.8rem" }} placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="flex-1 overflow-y-auto space-y-1">
          {list.map((c) => (
            <div key={c.id} className={`item ${c.id === id ? "on" : ""}`} onClick={() => { setId(c.id); setSide(false); }}>
              {c.pinned && <Pin size={12} style={{ color: "var(--accent)" }} />}
              <span className="flex-1 truncate">{c.title}</span>
              <button aria-label="Pin" onClick={(e) => { e.stopPropagation(); patch(c.id, (x) => ({ ...x, pinned: !x.pinned })); }}><Pin size={14} /></button>
              <button aria-label="Rename" onClick={(e) => { e.stopPropagation(); const n = prompt(t.rename, c.title); if (n) patch(c.id, (x) => ({ ...x, title: n })); }}><Pencil size={14} /></button>
              <button aria-label="Delete" onClick={(e) => { e.stopPropagation(); setChats((p) => p.filter((x) => x.id !== c.id)); if (id === c.id) setId(""); }}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="text-xs opacity-60 px-1">{t.tpl}</div>
        <div className="max-h-28 overflow-y-auto space-y-1">
          {tpls.map((p, i) => (<div key={i} className="item" onClick={() => { setInput(p); setSide(false); }}><span className="flex-1 truncate">{p}</span><button aria-label="Remove" onClick={(e) => { e.stopPropagation(); setTpls(tpls.filter((_, j) => j !== i)); }}><X size={14} /></button></div>))}
        </div>
        <button className="btn" onClick={() => input.trim() && setTpls([...tpls, input.trim()])}><BookmarkPlus size={16} />{t.saveTpl}</button>
        {syncMsg && <div className="text-xs" style={{ color: "#fca5a5" }}>⚠️ {syncMsg}</div>}
        {user && <button className="btn" onClick={signOut}><LogOut size={16} />{t.signOut} · {user.email}</button>}
      </aside>

      <main className="flex-1 flex flex-col min-w-0" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <header className="glass flex items-center gap-2 p-2 border-x-0 border-t-0">
          <button className="md:hidden p-2" aria-label="Menu" onClick={() => setSide(true)}><Menu size={20} /></button>
          {uiTheme !== "calm" ? <>
          <select className="inp" style={{ width: "auto" }} value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })}>{MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="inp" style={{ width: "auto" }} value={s.variants?.[s.model] || ""} onChange={(e) => setS({ ...s, variants: { ...s.variants, [s.model]: e.target.value } })}>{vlist(s).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="inp hidden sm:block" style={{ width: "auto" }} value={s.persona} onChange={(e) => pickPersona(e.target.value)}>{personaOptions()}</select>
          </> : <select className="inp pill-sel" style={{ width: "auto" }} value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })}>{MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
          <div className="flex-1" />
          <span className={`text-xs opacity-60 pr-1${s.classic ? "" : " hidden"}`} title="Rough estimate (≈4 characters per token) of the current chat">~{Math.round(((cur?.messages ?? []).reduce((n, m) => n + m.content.length, 0)) / 4).toLocaleString()} tok</span>
          <button className="btn" style={{ padding: ".35rem .6rem" }} onClick={() => setS({ ...s, lang: s.lang === "en" ? "si" : "en" })}>{s.lang === "en" ? "සිංහල" : "EN"}</button>
          <button className="p-2" aria-label={t.settings} onClick={() => setOpenSet(true)}><Settings size={20} /></button>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div className="max-w-3xl mx-auto space-y-4">
            {!cur?.messages.length && uiTheme === "calm" && (
              <div className="flex flex-col items-center justify-center text-center min-h-[58dvh]">
                <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" style={{ color: "#d97757" }}>{Array.from({ length: 12 }, (_, i) => <line key={i} x1="32" y1="32" x2="32" y2={i % 2 ? 6 : 2} stroke="currentColor" strokeWidth="4" strokeLinecap="round" transform={`rotate(${i * 30} 32 32) translate(0 0)`} />)}</svg>
                <h1 className="mt-6 text-[1.9rem] font-bold" style={{ fontFamily: "Georgia, 'Times New Roman', serif", letterSpacing: "-.01em" }}>{greet}</h1>
                <button className="mt-8 rounded-full px-5 py-3 text-sm" style={{ background: "#262626", color: "#c9c9c9" }} onClick={() => setOpenSet(true)}>{engLabel}{eng && !eng.cloud.length && <> · <b className="text-white">{s.lang === "si" ? "key එකක් දමන්න" : "Add key"}</b></>}</button>
                <div className="flex flex-wrap justify-center gap-2 mt-8 max-w-md">
                  {CARDS.map(([id, icon, k]) => <button key={id} className="rounded-full px-3 py-1.5 text-xs" style={{ background: "#1f1f1f", color: "#a8a8a8", border: "1px solid rgba(255,255,255,.07)" }} onClick={() => cardAct(id)}>{icon} {(t as any)[k]}</button>)}
                </div>
              </div>
            )}
            {!cur?.messages.length && uiTheme !== "calm" && (
              <div className="text-center pt-[5vh] sm:pt-[9vh]">
                <div className="orb mx-auto mb-10" />
                <motion.h1 initial={{ opacity: 0, letterSpacing: "1em" }} animate={{ opacity: 1, letterSpacing: ".35em" }} transition={{ duration: 1.2 }} className="title text-3xl sm:text-4xl">J.A.R.V.I.S.</motion.h1>
                <p className="mt-3 opacity-70">{t.hello}</p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-8 text-left">
                  {CARDS.map(([id, icon, k]) => <button key={id} className="card" onClick={() => cardAct(id)}><div className="text-2xl">{icon}</div><div className="font-medium text-sm mt-1.5">{(t as any)[k]}</div><div className="text-xs opacity-60 mt-0.5 hidden sm:block">{(t as any)[k + "2"]}</div></button>)}
                </div>
              </div>
            )}
            {cur?.messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : ""}`}>
                <div className={`bubble ${m.role === "user" ? "bubble-u" : "bubble-a w-full"} px-4 py-2 max-w-[92%]`}>
                  {m.attachments?.filter((a, k, arr) => !a.group || arr.findIndex((x) => x.group === a.group) === k).map((a, k) => a.gen ? <figure key={k} className="my-2"><img src={`data:${a.mime};base64,${a.data}`} alt="Generated image" className="rounded-xl max-w-full" style={{ maxHeight: 420 }} /><a className="text-xs underline opacity-70" href={`data:${a.mime};base64,${a.data}`} download="imagine.jpg">⬇ Download</a></figure> : <div key={k} className="text-xs opacity-70 mb-1">{a.group ? `🎞 ${a.name.split(" · ")[0]} (${m.attachments!.filter((x) => x.group === a.group).length} frames)` : `📎 ${a.name}`}</div>)}
                  {(() => { const sm = splitMsg(m.content); return (<>
                    {sm.think && <details className="think" open={sm.open}><summary>🧠 {t.thinking}{sm.open ? "…" : ""}</summary><div style={{ whiteSpace: "pre-wrap" }}>{sm.think}</div></details>}
                    <div className="md break-words">{sm.answer ? <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{ pre: Pre }}>{sm.answer}</ReactMarkdown> : !sm.think && <span className="dots"><i /><i /><i /></span>}</div></>); })()}
                  {m.role === "assistant" && m.content && !busy && <button className="opacity-50 hover:opacity-100 mt-1" aria-label="Speak" onClick={() => speak(cleanMsg(m.content))}><Volume2 size={14} /></button>}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
        </div>

        <div className="p-3">
          {s.autopilot && apItems.length > 0 && (
            <div className="max-w-3xl mx-auto mb-2 space-y-1.5">
              {apItems.map((it) => (
                <div key={it.id} className="glass rounded-xl p-2.5 text-xs flex flex-col gap-1.5" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <div><b>{it.kind === "whatsapp" ? "💬 " : it.kind === "reminder" ? "⏰ " : "🤖 "}{it.title}</b><div className="opacity-70 mt-0.5">{it.kind === "whatsapp" ? it.meta?.draft : it.body}</div></div>
                    <button className="opacity-60" onClick={() => apResolve(it.id, "dismiss")}>✕</button>
                  </div>
                  <div className="flex gap-2">
                    {it.kind === "whatsapp" && <button className="btn" disabled={apBusy === it.id} onClick={async () => {
                      setApBusy(it.id);
                      await fetch("/api/whatsapp/send", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ phone: it.meta?.phone, text: it.meta?.draft, keys: s.keys }) });
                      setApBusy(""); pollAutopilot();
                    }}>Approve & send</button>}
                    {it.kind === "reminder" && <button className="btn" onClick={async () => { await fetch(`/api/autopilot/reminders?id=${it.meta?.reminderId}`, { method: "DELETE", headers: await authHeader() }); pollAutopilot(); }}>Mark done</button>}
                    {it.kind === "robot" && <button className="btn" onClick={() => apResolve(it.id, "dismiss")}>Acknowledge</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {s.always && (
            <button className="mx-auto mb-2 flex items-center gap-2 text-xs rounded-full px-3 py-1" style={{ background: ear === "awake" ? "color-mix(in srgb,var(--accent) 22%,transparent)" : "transparent", color: ear === "denied" || ear === "nosup" ? "#fca5a5" : "inherit", opacity: ear === "awake" ? 1 : 0.65 }} onClick={() => setEarMute(!earMute)} title="Tap to mute / unmute the always-on mic">
              {earMute ? <>🔇 {s.lang === "si" ? "මයික් නිශ්ශබ්දයි · ඔබා ක්‍රියාත්මක කරන්න" : "Mic muted · tap to listen"}</>
                : ear === "denied" ? <>🎙 {s.lang === "si" ? "මයික් අවසරය අවහිරයි (browser settings)" : "Microphone blocked. Allow it in the browser's site settings"}</>
                : ear === "nosup" && phoneEar !== null ? <>📱 {phoneEar ? (s.lang === "si" ? "දුරකථනය පසුබිමින් සවන් දෙයි: “Jarvis …” කියන්න" : "Phone is listening in the background. Say “Jarvis …”") : (s.lang === "si" ? "දුරකථන සවන්දීම ක්‍රියාත්මක කරන්න (Settings)" : "Turn on phone listening in Settings")}</>
                : ear === "nosup" ? <>🎙 {s.lang === "si" ? "මෙම browser එකේ හඬ හඳුනාගැනීම නැත. Chrome භාවිතා කරන්න" : "Voice not supported here. Use Chrome or Edge"}</>
                : ear === "awake" ? <><span className="dots"><i /><i /><i /></span> {s.lang === "si" ? "සවන් දෙමින්… කියන්න" : "Listening… go ahead"}</>
                : ear === "idle" ? <>🎙 {s.lang === "si" ? "“Jarvis …” හෝ “Tony …” කියන්න" : "Say “Jarvis …” or “Tony …”"}</> : <>🎙 …</>}
            </button>
          )}
          <div className="max-w-3xl mx-auto glass composer rounded-2xl p-2">
            {!custom && uiTheme !== "calm" && (
              <div className="flex gap-1.5 overflow-x-auto px-1 pb-1.5">
                {(s.persona === "engineering" ? QUICK : QUICK2).map(([en, si, p]) => <button key={en} className="btn shrink-0" style={{ padding: ".2rem .6rem", fontSize: ".75rem" }} onClick={() => setInput(p + "\n\n" + input)}>{s.lang === "si" ? si : en}</button>)}
              </div>
            )}
            {files.length > 0 && (
              <div className="flex gap-2 flex-wrap p-1">
                {files.filter((f, i) => !f.group || files.findIndex((x) => x.group === f.group) === i).map((f, i) => (
                  <div key={i} className="relative glass rounded-lg p-1 text-xs flex items-center gap-1">
                    {f.mime.startsWith("image/") ? <><img src={`data:${f.mime};base64,${f.data}`} alt={f.name} className="h-12 rounded" />{f.group && <span className="px-1">🎞 {f.name.split(" · ")[0]} ×{files.filter((x) => x.group === f.group).length}</span>}</> : <span className="px-1">📄 {f.name}</span>}
                    <button aria-label="Remove" onClick={() => setFiles(files.filter((x) => (f.group ? x.group !== f.group : x !== f)))}><X size={12} /></button>
                  </div>
                ))}
              </div>
            )}
            {rec && <canvas ref={wave} width={600} height={44} className="w-full h-11" />}
            {uiTheme === "calm" ? (
              <div className="flex items-center gap-2">
                <input ref={fileRef} type="file" multiple hidden accept="image/*,video/*,application/pdf,text/*,.ts,.tsx,.js,.jsx,.py,.json,.md,.css,.html,.java,.go,.rs,.sql,.sh,.yml,.csv,.docx,.xlsx,.pptx" onChange={(e) => e.target.files && addFiles(e.target.files)} />
                <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
                <input ref={vidRef} type="file" accept="video/*" capture="environment" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
                <div className="relative">
                  <button className="cbtn" aria-label="More" onClick={() => setPlus(!plus)}><Plus size={22} style={{ transform: plus ? "rotate(45deg)" : "none", transition: "transform .15s" }} /></button>
                  {plus && (<>
                    <div className="fixed inset-0 z-20" onClick={() => setPlus(false)} />
                    <div className="plus-menu">{plusItems.map(([Ic, label, fn, on]) => <button key={label} onClick={() => { fn(); setPlus(false); }} style={{ color: on ? "var(--accent)" : "inherit" }}><Ic size={18} />{label}{on && <Check size={14} className="ml-auto" />}</button>)}</div>
                  </>)}
                </div>
                <textarea rows={1} className="flex-1 bg-transparent outline-none resize-none py-2 max-h-40 text-[16px]" placeholder={s.lang === "si" ? "ටෝනි සමඟ කතා කරන්න" : "Chat with Tony"} value={input}
                  onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
                <button className="cbtn" style={{ color: rec ? "#f87171" : "inherit" }} aria-label="Voice" onClick={mic}><Mic size={20} /></button>
                {busy ? <button className="cbtn" aria-label="Stop" onClick={() => abort.current?.abort()}><Square size={18} /></button>
                  : input.trim() || files.length ? <button className="talk" aria-label="Send" onClick={send}><Send size={18} /></button>
                  : <button className="talk" aria-label={t.talk} onClick={() => setS({ ...s, talk: !s.talk, tts: !s.talk || s.tts })} style={s.talk ? { background: "var(--accent)" } : undefined}><AudioLines size={18} />Talk</button>}
              </div>
            ) : (
            <div className="flex items-end gap-1">
              <input ref={fileRef} type="file" multiple hidden accept="image/*,video/*,application/pdf,text/*,.ts,.tsx,.js,.jsx,.py,.json,.md,.css,.html,.java,.go,.rs,.sql,.sh,.yml,.csv,.docx,.xlsx,.pptx" onChange={(e) => e.target.files && addFiles(e.target.files)} />
              <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
              <button className="p-2 opacity-70 hover:opacity-100" aria-label="Attach" onClick={() => fileRef.current?.click()}><Paperclip size={20} /></button>
              <input ref={vidRef} type="file" accept="video/*" capture="environment" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
              <button className="p-2 opacity-70 hover:opacity-100" aria-label="Record video" onClick={() => vidRef.current?.click()}><Video size={20} /></button>
              <button className="p-2 opacity-70 hover:opacity-100" aria-label="Camera" onClick={() => camRef.current?.click()}><Camera size={20} /></button>
              <textarea rows={1} className="flex-1 bg-transparent outline-none resize-none py-2 max-h-40 text-[15px]" placeholder={t.ph} value={input}
                onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
              <button className="p-2" style={{ color: s.search ? "var(--accent)" : "inherit", opacity: s.search ? 1 : 0.6 }} aria-label={t.web} title={t.web} onClick={() => setS({ ...s, search: !s.search })}><Globe size={20} /></button>
              <button className="p-2" style={{ color: s.verify ? "var(--accent)" : "inherit", opacity: s.verify ? 1 : 0.6 }} aria-label={t.ver} title={t.ver} onClick={() => setS({ ...s, verify: !s.verify })}><ShieldCheck size={20} /></button>
              <button className="p-2 opacity-70 hover:opacity-100" aria-label={t.cardImg} title="/imagine" onClick={() => (input.trim() ? imagine(input.replace(/^\/imagine\s+/i, "")) : setInput("/imagine "))}><Palette size={20} /></button>
              <button className="p-2" style={{ color: s.think ? "var(--accent)" : "inherit", opacity: s.think ? 1 : 0.6 }} aria-label={t.think} title={t.think} onClick={() => setS({ ...s, think: !s.think })}><Brain size={20} /></button>
              <button className="p-2" style={{ color: s.talk ? "var(--accent)" : "inherit", opacity: s.talk ? 1 : 0.6 }} aria-label={t.talk} title={t.talk} onClick={() => setS({ ...s, talk: !s.talk, tts: !s.talk || s.tts })}><Headphones size={20} /></button>
              <button className="p-2" style={{ color: s.agent ? "var(--accent)" : "inherit", opacity: s.agent ? 1 : 0.6 }} aria-label={t.ag} title={t.ag} onClick={() => setS({ ...s, agent: !s.agent })}><Cpu size={20} /></button>
              <button className="p-2" style={{ color: rec ? "#f87171" : "inherit" }} aria-label="Voice" onClick={mic}><Mic size={20} /></button>
              {busy ? <button className="p-2" aria-label="Stop" onClick={() => abort.current?.abort()}><Square size={20} /></button>
                : <button className="p-2" style={{ color: "var(--accent)" }} aria-label="Send" onClick={send}><Send size={20} /></button>}
            </div>
            )}
          </div>
        </div>
      </main>

      {learned && <div className="toast">🧠 {t.learned}: {learned}</div>}
      {pending && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4">
          <div className="glass rounded-2xl p-5 w-full max-w-md space-y-3">
            <div className="font-semibold">{t.approve}</div>
            <div className="text-sm" style={{ color: "var(--accent)", fontFamily: "var(--f-mono)" }}>{pending.tool}</div>
            {pending.tool === "edit_file" ? (
              <div className="text-xs max-h-60 overflow-auto space-y-1" style={{ fontFamily: "var(--f-mono)" }}>
                <div className="opacity-70">{String(pending.args.path)}</div>
                <pre className="whitespace-pre-wrap rounded p-2" style={{ background: "rgba(248,113,113,.15)" }}>{"- " + String(pending.args.old_str).slice(0, 1200)}</pre>
                <pre className="whitespace-pre-wrap rounded p-2" style={{ background: "rgba(52,211,153,.15)" }}>{"+ " + String(pending.args.new_str).slice(0, 1200)}</pre>
              </div>
            ) : pending.tool === "write_file" && typeof pending.args.content === "string" ? (
              <DiffView url={s.agentUrl} token={s.agentToken} path={String(pending.args.path)} content={pending.args.content} />
            ) : pending.tool === "multi_edit" && Array.isArray(pending.args.edits) ? (
              <div className="text-xs max-h-60 overflow-auto space-y-1" style={{ fontFamily: "var(--f-mono)" }}>
                <div className="opacity-70">{String(pending.args.path)} · {pending.args.edits.length} edits</div>
                {pending.args.edits.slice(0, 8).map((e: any, i: number) => <div key={i} className="space-y-1">
                  <pre className="whitespace-pre-wrap rounded p-2" style={{ background: "rgba(248,113,113,.15)" }}>{"- " + String(e.old_str).slice(0, 600)}</pre>
                  <pre className="whitespace-pre-wrap rounded p-2" style={{ background: "rgba(52,211,153,.15)" }}>{"+ " + String(e.new_str).slice(0, 600)}</pre></div>)}
              </div>
            ) : pending.tool === "write_files" && Array.isArray(pending.args.files) ? (
              <div className="text-xs max-h-60 overflow-auto rounded p-2" style={{ background: "rgba(0,0,0,.4)", fontFamily: "var(--f-mono)" }}>
                {pending.args.files.map((f: any, i: number) => <div key={i}>+ {String(f?.path)} <span className="opacity-60">({String(f?.content ?? "").split("\n").length} lines)</span></div>)}
              </div>
            ) : (
              <pre className="text-xs max-h-60 overflow-auto rounded p-2 whitespace-pre-wrap" style={{ background: "rgba(0,0,0,.4)", fontFamily: "var(--f-mono)" }}>{JSON.stringify(pending.args, null, 2).slice(0, 2000)}</pre>
            )}
            <div className="flex gap-2">
              <button className="btn flex-1" onClick={() => pending.res(false)}>{t.deny}</button>
              <button className="btn flex-1" style={{ background: "var(--accent)", color: "#030712" }} onClick={() => pending.res(true)}>{t.allow}</button>
            </div>
          </div>
        </div>
      )}
      {prev && (
        <div className="glass fixed inset-0 md:static md:w-[45%] z-40 flex flex-col">
          <div className="flex justify-between items-center p-2 text-sm gap-2">
            <span className="flex gap-1">
              <button className="btn" style={{ opacity: prevCode ? 0.6 : 1 }} onClick={() => setPrevCode(false)}>{t.preview}</button>
              <button className="btn" style={{ opacity: prevCode ? 1 : 0.6 }} onClick={() => setPrevCode(true)}>Code</button>
            </span>
            <span className="flex gap-1 items-center">
              <button className="btn" onClick={() => navigator.clipboard?.writeText(prev)}>Copy</button>
              <button className="btn" onClick={() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([prev], { type: "text/html" })); a.download = "artifact.html"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }}>Download</button>
              <button aria-label={t.close} onClick={() => setPrev("")}><X size={18} /></button>
            </span>
          </div>
          {prevCode
            ? <pre className="flex-1 overflow-auto p-3 text-xs whitespace-pre-wrap" style={{ fontFamily: "var(--f-mono)" }}>{prev}</pre>
            : <iframe sandbox="allow-scripts" srcDoc={prev} className="flex-1 bg-white" title="preview" />}
        </div>
      )}

      <AnimatePresence>
        {aiOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => { setAiOpen(false); setDraft(null); }}>
            <div className="glass rounded-2xl p-5 w-full max-w-md space-y-3 max-h-[90dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-center"><h2 className="font-semibold">{t.myAI}</h2><button aria-label={t.close} onClick={() => { setAiOpen(false); setDraft(null); }}><X size={18} /></button></div>
              {!draft ? (<>
                <button className="btn w-full" title="Your chats as JSONL for fine-tuning" onClick={() => download("jarvis-finetune.jsonl", chatsToJsonl(chats))}>Export chats for fine-tuning (.jsonl)</button>
                <button className="btn w-full" onClick={() => setDraft({ id: "", name: "", emoji: "🤖", desc: "", prompt: "", model: s.model })}><Plus size={16} />{t.aiNew}</button>
                {customs.map((c) => (
                  <div key={c.id} className="glass rounded-xl p-3 space-y-2">
                    <div className="font-medium">{c.emoji} {c.name}</div>
                    {c.desc && <div className="text-xs opacity-70">{c.desc}</div>}
                    <div className="flex gap-2">
                      <button className="btn flex-1" onClick={() => { pickPersona("c:" + c.id); setId(""); setAiOpen(false); }}>{t.aiUse}</button>
                      <button className="btn flex-1" onClick={() => setDraft(c)}>{t.aiEdit}</button>
                      <button className="btn" title="Standalone Python script" onClick={() => { const x = exportPython(c); download(x.file, x.text); }}>.py</button>                       <button className="btn" title="Ollama Modelfile" onClick={() => { const x = exportModelfile(c); download(x.file, x.text); }}>Modelfile</button>                       <button className="btn" aria-label={t.aiDel} onClick={() => { setCustoms((p) => p.filter((x) => x.id !== c.id)); if (s.persona === "c:" + c.id) setS({ ...s, persona: "general" }); }}><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
              </>) : (<>
                <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                  <div className="text-xs opacity-80">{t.aiGen}</div>
                  <textarea className="inp" rows={2} value={gen} onChange={(e) => setGen(e.target.value)} />
                  <button className="btn w-full" disabled={genBusy} onClick={generateAI}><Sparkles size={16} />{genBusy ? "…" : t.aiGenBtn}</button>
                </div>
                <div className="flex gap-2"><input className="inp" style={{ width: "4rem" }} value={draft.emoji} onChange={(e) => setDraft({ ...draft, emoji: e.target.value })} /><input className="inp" placeholder={t.aiName} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
                <input className="inp" placeholder={t.aiDesc} value={draft.desc} onChange={(e) => setDraft({ ...draft, desc: e.target.value })} />
                <textarea className="inp" rows={8} placeholder={t.aiPrompt} value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
                <div className="text-sm">Project knowledge ({(draft.knowledge || "").length.toLocaleString()} / 60,000 chars)</div>
                <textarea className="inp" rows={5} placeholder="Paste notes, docs or code this project should always know…" value={draft.knowledge || ""} onChange={(e) => setDraft({ ...draft, knowledge: e.target.value.slice(0, 60000) })} />
                <label className="btn w-full cursor-pointer text-center"><input type="file" multiple className="hidden" accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.yml,.yaml" onChange={async (e) => { const fl = [...(e.target.files || [])]; let add = ""; for (const f of fl) add += `\n\n--- ${f.name} ---\n` + (await f.text()); setDraft((d) => d ? { ...d, knowledge: ((d.knowledge || "") + add).slice(0, 60000) } : d); e.target.value = ""; }} />Add files to project knowledge</label>
                <select className="inp" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })}>{MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <div className="flex gap-2"><button className="btn flex-1" onClick={() => setDraft(null)}>{t.cancel}</button><button className="btn flex-1" style={{ background: "var(--accent)", color: "#030712" }} onClick={saveAI}>{t.aiSave}</button></div>
              </>)}
            </div>
          </motion.div>
        )}
        {openSet && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setOpenSet(false)}>
            <motion.div initial={{ y: 20 }} animate={{ y: 0 }} className="glass rounded-2xl p-5 w-full max-w-md space-y-3 max-h-[90dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-center"><h2 className="font-semibold">{t.settings}</h2><button aria-label={t.close} onClick={() => setOpenSet(false)}><X size={18} /></button></div>
              <label className="block text-sm">{t.model}<select className="inp mt-1" value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })}>{MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="block text-sm">{s.model === "ollama" ? "Local AI model (bigger = smarter, needs more RAM/VRAM, still $0/no key)" : "Model version"}<select className="inp mt-1" value={s.variants?.[s.model] || ""} onChange={(e) => setS({ ...s, variants: { ...s.variants, [s.model]: e.target.value } })}>{vlist(s).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              {s.model === "ollama" && <div className="text-xs opacity-70">Pick one, then on your PC: <code>ollama pull {s.variants?.ollama || "nemotron-mini"}</code>. "Refresh model list" below shows what you've already pulled.</div>}
              <label className="block text-sm">{t.persona}<select className="inp mt-1" value={s.persona} onChange={(e) => pickPersona(e.target.value)}>{personaOptions()}</select></label>
              {installEv && <button className="btn w-full" onClick={async () => { installEv.prompt(); await installEv.userChoice.catch(() => {}); setInstallEv(null); }}><Download size={16} />Install app</button>}
              <div className="text-sm">{t.lang}<div className="flex gap-2 mt-1">{(["en", "si"] as const).map((l) => <button key={l} className="btn flex-1" style={s.lang === l ? { background: "var(--accent)", color: "#030712" } : {}} onClick={() => setS({ ...s, lang: l })}>{l === "en" ? "English" : "සිංහල"}</button>)}</div></div>
              <label className="block text-sm">{t.rate}: {s.rate.toFixed(1)}×<input type="range" min={0.5} max={2} step={0.1} value={s.rate} onChange={(e) => setS({ ...s, rate: +e.target.value })} className="w-full" /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.tts} onChange={(e) => setS({ ...s, tts: e.target.checked })} />{t.tts}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.eleven} onChange={(e) => setS({ ...s, eleven: e.target.checked })} />{t.eleven}</label>
              {phoneEar !== null && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={phoneEar} onChange={(e) => { try { setPhoneEar(!!(window as any).JarvisNative.setEar(e.target.checked)); } catch {} }} />📱 Phone always-listening in the background (say “Jarvis …” even when the app is closed)</label>}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.always} onChange={(e) => setS({ ...s, always: e.target.checked })} />Always-listening mic: just say “Jarvis …” or “Tony …” (no click)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.talk} onChange={(e) => setS({ ...s, talk: e.target.checked, tts: e.target.checked || s.tts })} />{t.talk}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.learn} onChange={(e) => setS({ ...s, learn: e.target.checked })} />{t.learn}</label>
              <label className="block text-sm">{t.voiceEn}<select className="inp mt-1" value={s.voiceEn} onChange={(e) => setS({ ...s, voiceEn: e.target.value })}><option value="">{t.voiceAuto}</option>{voices.filter((v) => v.lang.toLowerCase().startsWith("en")).map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</select></label>
              <label className="block text-sm">{t.voiceSi}<select className="inp mt-1" value={s.voiceSi} onChange={(e) => setS({ ...s, voiceSi: e.target.value })}><option value="">{t.voiceAuto}</option>{voices.filter((v) => v.lang.toLowerCase().startsWith("si")).map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</select></label>
              {voices.length > 0 && !voices.some((v) => v.lang.toLowerCase().startsWith("si")) && <div className="text-xs" style={{ color: "#fcd34d" }}>{t.noSiVoice}</div>}
              <label className="block text-sm">{t.speechLang}<select className="inp mt-1" value={s.speechLang} onChange={(e) => setS({ ...s, speechLang: e.target.value })}><option value="">{t.voiceAuto}</option>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
              <label className="block text-sm">🎨 Image generation<select className="inp mt-1" value={s.imgProvider} onChange={(e) => setS({ ...s, imgProvider: e.target.value })}><option value="auto">Auto</option><option value="gemini">Gemini</option><option value="openai">OpenAI (GPT Image)</option></select></label>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <div className="text-sm font-medium">📚 {t.studyT}</div>
                <input className="inp" placeholder={t.studyTopics} value={topicsDraft} onChange={(e) => setTopicsDraft(e.target.value)} onBlur={() => setS({ ...s, study: { ...s.study, topics: topicsDraft.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8) } })} />
                <div className="flex flex-wrap gap-1.5">{["Quantum physics", "Cybersecurity", "Engineering", "AI & software"].map((x) => <button key={x} className="btn" style={{ padding: ".15rem .5rem", fontSize: ".72rem" }} onClick={() => { const list = Array.from(new Set([...topicsDraft.split(",").map((y) => y.trim()).filter(Boolean), x])).slice(0, 8); setTopicsDraft(list.join(", ")); setS({ ...s, study: { ...s.study, topics: list } }); }}>+ {x}</button>)}</div>
                <button className="btn w-full" disabled={studying} onClick={() => { const list = topicsDraft.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8); setS({ ...s, study: { ...s.study, topics: list } }); studyNow(list); }}><BookOpen size={16} />{studying ? "…" : t.studyNow}</button>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!s.study?.auto} onChange={(e) => setS({ ...s, study: { ...s.study, auto: e.target.checked } })} />{t.studyAuto}</label>
                {studyMsg && <div className="text-xs opacity-80">{studyMsg}</div>}
                {s.study?.notes.length > 0 && <><div className="text-xs opacity-60">{s.study.notes.length} notes</div><div className="max-h-28 overflow-y-auto text-xs opacity-80 space-y-1">{s.study.notes.slice(0, 6).map((n, i) => <div key={i}>• <b>{n.t}</b> — {n.f}</div>)}</div><button className="text-xs underline opacity-70" onClick={() => setS({ ...s, study: { ...s.study, notes: [], last: {} } })}>{t.clearNotes}</button></>}
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.search} onChange={(e) => setS({ ...s, search: e.target.checked })} />{t.web}</label>
              <button className="btn w-full" onClick={refreshModels}>Refresh model list from provider</button>{modelMsg && <div className="text-xs opacity-70">{modelMsg}</div>}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.research} onChange={(e) => setS({ ...s, research: e.target.checked })} />Research mode (many searches, cited report)</label>
              <label className="block text-sm">Memory (facts Tony should always know about you)<textarea className="inp mt-1" rows={3} maxLength={4000} value={s.memory || ""} onChange={(e) => setS({ ...s, memory: e.target.value })} placeholder="e.g. I'm a developer in Colombo. I prefer short answers." /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.rag} onChange={(e) => setS({ ...s, rag: e.target.checked })} />Use my knowledge base (RAG — needs sign-in + supabase/rag.sql)</label>
              {s.rag && <div className="space-y-1">
                <label className="btn w-full cursor-pointer text-center"><input type="file" multiple className="hidden" accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql" onChange={(e) => { kbAdd(e.target.files); e.target.value = ""; }} />Add files to knowledge base</label>
                <button className="text-xs underline opacity-70" onClick={kbRefresh}>Refresh list</button>{kbMsg && <div className="text-xs opacity-70">{kbMsg}</div>}
                {kb.map((k) => <div key={k.name} className="flex justify-between text-xs"><span className="truncate">{k.name} ({k.chunks})</span><button aria-label="Delete" onClick={async () => { try { await kbCall({ action: "delete", name: k.name }); kbRefresh(); } catch (e: any) { setKbMsg(e.message); } }}><Trash2 size={12} /></button></div>)}
              </div>}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.think} onChange={(e) => setS({ ...s, think: e.target.checked })} />Extended thinking (Claude — deeper reasoning, slower)</label>
              <label className="block text-sm">Fallback if the model is down<select className="inp mt-1" value={s.fallback || ""} onChange={(e) => setS({ ...s, fallback: e.target.value })}><option value="">None</option>{MODELS.filter(([v]) => v !== s.model).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.verify} onChange={(e) => setS({ ...s, verify: e.target.checked })} />{t.ver}</label>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.agent} onChange={(e) => setS({ ...s, agent: e.target.checked })} />{t.ag}</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.autoApprove} onChange={(e) => setS({ ...s, autoApprove: e.target.checked })} />Auto-approve file edits in the workspace (commands, deletes and git still ask)</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.autoPrev !== false} onChange={(e) => setS({ ...s, autoPrev: e.target.checked })} />Open finished HTML pages in the side panel automatically</label>
                <div className="text-sm">UI look<div className="flex gap-2 mt-1">
                {([["calm", "Calm (Claude-style)"], ["classic", "Classic JARVIS"], ["hacker", "Hacker terminal"]] as const).map(([v, l]) => (
                  <button key={v} className="btn flex-1 text-xs" style={uiTheme === v ? { background: "var(--accent)", color: "#030712" } : {}} onClick={() => setS({ ...s, theme: v, classic: v !== "calm" })}>{l}</button>
                ))}
              </div></div>
                <label className="block text-xs opacity-80">{t.agUrl}<input className="inp mt-1" value={s.agentUrl} onChange={(e) => setS({ ...s, agentUrl: e.target.value })} /></label>
                <label className="block text-xs opacity-80">{t.agTok}<input className="inp mt-1" type="password" autoComplete="off" value={s.agentToken} onChange={(e) => setS({ ...s, agentToken: e.target.value.trim() })} /></label>
              </div>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <div className="text-sm">🤖 My robot (your own ESP32 board — see firmware/esp32_http_node.ino)</div>
                <div className="text-xs opacity-70">Flash the firmware, read the token it prints on Serial once, then pair it here. Works over Wi-Fi from this phone — no PC needed.</div>
                <input className="inp" placeholder="Board IP or jarvisbot.local" value={s.robotHost} onChange={(e) => setS({ ...s, robotHost: e.target.value.trim() })} />
                <input className="inp" type="password" autoComplete="off" placeholder="32-char token from Serial Monitor" value={s.robotToken} onChange={(e) => setS({ ...s, robotToken: e.target.value.trim() })} />
                <div className="flex gap-2">
                  <button className="btn flex-1" onClick={async () => { setRobotMsg("Checking…"); setRobotMsg(await robot({ do: "status" })); }}>Test connection</button>
                  <button className="btn" onClick={() => { setS({ ...s, robotHost: "", robotToken: "" }); setRobotMsg(""); }}>Forget</button>
                </div>
                {robotMsg && <pre className="text-xs whitespace-pre-wrap rounded p-2" style={{ background: "rgba(0,0,0,.3)", fontFamily: "var(--f-mono)" }}>{robotMsg}</pre>}
              </div>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <div className="text-sm">🧠 Long-term memory (local, no API key - one file on this PC)</div>
                <div className="text-xs opacity-70">{memStats ? `${memStats.count} chunk(s) saved across ${memStats.sources.length} source(s)${memStats.methods.length ? " · " + memStats.methods.join(", ") : ""}` : "Loading…"}</div>
                <input className="inp" placeholder='Label, e.g. "notes/about-me"' value={memSrc} onChange={(e) => setMemSrc(e.target.value)} />
                <textarea className="inp" rows={3} placeholder="Paste anything you want JARVIS to remember and recall later…" value={memTxt} onChange={(e) => setMemTxt(e.target.value)} />
                <div className="flex gap-2">
                  <button className="btn flex-1" onClick={async () => {
                    if (!memSrc.trim() || !memTxt.trim()) { setMemMsg("Need both a label and some text."); return; }
                    setMemMsg("Saving…");
                    const r = await fetch("/api/memory", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ source: memSrc.trim(), text: memTxt }) });
                    const j = await r.json(); setMemMsg(r.ok ? `Saved ${j.chunks} chunk(s) (${j.method}).` : j.error || "Failed"); setMemTxt(""); loadMemStats();
                  }}>Remember this</button>
                  <button className="btn" onClick={async () => { if (!confirm("Forget ALL local memory?")) return; await fetch("/api/memory?source=*", { method: "DELETE", headers: await authHeader() }); setMemMsg("Cleared."); loadMemStats(); }}>Forget all</button>
                </div>
                {memStats && memStats.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {memStats.sources.map((s) => (
                      <button key={s.source} className="text-xs rounded-full px-2 py-1" style={{ background: "rgba(255,255,255,.08)" }}
                        onClick={async () => { await fetch(`/api/memory?source=${encodeURIComponent(s.source)}`, { method: "DELETE", headers: await authHeader() }); loadMemStats(); }}
                        title="Click to forget this source">{s.source} ({s.chunks}) ✕</button>
                    ))}
                  </div>
                )}
                {memMsg && <div className="text-xs opacity-80">{memMsg}</div>}
              </div>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.autopilot} onChange={(e) => setS({ ...s, autopilot: e.target.checked })} />🤖 Autopilot — proactively surface things with no typed prompt (WhatsApp drafts, due reminders, robot alerts)</label>
                <div className="text-xs opacity-70">Checks every 45s while this is on. WhatsApp never auto-sends — every draft needs your Approve click. Add a reminder:</div>
                <div className="flex gap-2">
                  <input className="inp flex-1" placeholder="Remind me to…" value={remText} onChange={(e) => setRemText(e.target.value)} />
                  <input className="inp" type="datetime-local" value={remWhen} onChange={(e) => setRemWhen(e.target.value)} />
                  <button className="btn" onClick={async () => {
                    if (!remText.trim() || !remWhen) return;
                    await fetch("/api/autopilot/reminders", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ text: remText, due_at: new Date(remWhen).getTime() }) });
                    setRemText(""); setRemWhen(""); pollAutopilot();
                  }}>Add</button>
                </div>
              </div>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <div className="text-sm">💬 WhatsApp Business (official API — opted-in contacts only)</div>
                <div className="text-xs opacity-70">Sends are blocked in code for anyone not added here — this is not for cold outreach. Needs WABA_TOKEN + WABA_PHONE_ID from Meta’s developer console (set in .env.local or below).</div>
                <input className="inp" placeholder="WABA_TOKEN" type="password" autoComplete="off" value={s.keys?.waba_token || ""} onChange={(e) => setS({ ...s, keys: { ...s.keys, waba_token: e.target.value.trim() } })} />
                <input className="inp" placeholder="WABA_PHONE_ID" value={s.keys?.waba_phone_id || ""} onChange={(e) => setS({ ...s, keys: { ...s.keys, waba_phone_id: e.target.value.trim() } })} />
                <div className="text-xs font-semibold opacity-80 mt-1">Opted-in contacts</div>
                <div className="flex gap-2">
                  <input className="inp flex-1" placeholder="+94 7X XXX XXXX" value={waPhone} onChange={(e) => setWaPhone(e.target.value)} />
                  <input className="inp flex-1" placeholder="Name" value={waName} onChange={(e) => setWaName(e.target.value)} />
                  <button className="btn" onClick={async () => {
                    const r = await fetch("/api/whatsapp/contacts", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ phone: waPhone, name: waName }) });
                    const j = await r.json(); setWaMsg(r.ok ? `Added ${j.phone}.` : j.error); if (r.ok) { setWaPhone(""); setWaName(""); loadWaContacts(); }
                  }}>Add</button>
                </div>
                {waContacts.map((c) => (
                  <div key={c.phone} className="flex items-center justify-between text-xs rounded px-2 py-1" style={{ background: "rgba(255,255,255,.06)" }}>
                    <span>{c.name} · {c.phone}</span>
                    <button onClick={async () => { await fetch(`/api/whatsapp/contacts?phone=${encodeURIComponent(c.phone)}`, { method: "DELETE", headers: await authHeader() }); loadWaContacts(); }}>✕</button>
                  </div>
                ))}
                <div className="text-xs font-semibold opacity-80 mt-1">Send a message (opted-in contacts only)</div>
                <div className="flex gap-2">
                  <select className="inp" style={{ width: "auto" }} value={waSendTo} onChange={(e) => setWaSendTo(e.target.value)}>
                    <option value="">Pick a contact…</option>
                    {waContacts.map((c) => <option key={c.phone} value={c.phone}>{c.name}</option>)}
                  </select>
                  <input className="inp flex-1" placeholder="Message text" value={waSendTxt} onChange={(e) => setWaSendTxt(e.target.value)} />
                  <button className="btn" onClick={async () => {
                    const r = await fetch("/api/whatsapp/send", { method: "POST", headers: { "content-type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ phone: waSendTo, text: waSendTxt, keys: s.keys }) });
                    const j = await r.json(); setWaMsg(r.ok ? "Sent." : j.error); if (r.ok) setWaSendTxt("");
                  }}>Send</button>
                </div>
                {waMsg && <div className="text-xs opacity-80">{waMsg}</div>}
              </div>
              <div className="space-y-2 rounded-xl p-3" style={{ border: "1px solid rgba(255,255,255,.12)" }}>
                <div className="text-sm">{t.keysT}</div><div className="text-xs opacity-70">{t.keysH}</div>
                <input className="inp" type="password" autoComplete="off" placeholder="🔑 ONE key for everything: paste any key (Claude, GPT, Gemini, DeepSeek or OpenRouter)" value={s.keys?.universal || ""} onChange={(e) => { const v = e.target.value.trim(), d = detectKey(v), keys = { ...s.keys, universal: v }; if (d) keys[d] = v; setS({ ...s, keys }); }} />
                <div className="text-xs opacity-70">{s.keys?.universal ? (detectKey(s.keys.universal) ? `Detected: ${detectKey(s.keys.universal) === "openrouter" ? "OpenRouter, one key that runs Claude + GPT + Gemini together" : detectKey(s.keys.universal)}` : "Key not recognised. Use the box for that service below.") : "No key at all? JARVIS still answers (free cloud AI, then local AI, then offline helper)."}</div>
                {MODELS.filter(([v]) => v !== "unified").map(([v, l]) => <input key={v} className="inp" type="password" autoComplete="off" placeholder={`${l} API key`} value={s.keys?.[v] || ""} onChange={(e) => setS({ ...s, keys: { ...s.keys, [v]: e.target.value.trim() } })} />)}
              </div>
              <div className="text-sm">{t.accent}<div className="flex gap-3 mt-2">{ACCENTS.map((c) => <button key={c} aria-label={c} onClick={() => setS({ ...s, accent: c })} className="h-8 w-8 rounded-full" style={{ background: c, outline: s.accent === c ? "2px solid #fff" : "none", outlineOffset: 2 }} />)}</div></div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
