// Built-in offline helper: works with NO API key and NO local model (no Ollama).
// It is not an LLM. It can calculate, tell the date/time, and show live key-less data
// (weather, news, Wikipedia, currency, GitHub via lib/sources.ts and web search via lib/search.ts).
const SI = /[\u0D80-\u0DFF]/;

export async function ollamaUp(): Promise<boolean> {
  const base = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
  try { const r = await fetch(base + "/api/tags", { signal: AbortSignal.timeout(1500) }); return r.ok; } catch { return false; }
}

export function calc(q: string): string | null {
  let e = q.toLowerCase().replace(/^(please\s+)?(calculate|calc|compute|what is|what's|solve)\s*/i, "").replace(/[=?]+\s*$/, "").replace(/\bx\b/g, "*").replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, "").trim();
  if (!e || !/\d/.test(e) || !/[+\-*/^%]/.test(e) || !/^[0-9+\-*/().^%\s]+$/.test(e) || e.length > 200) return null;
  const shown = e;
  e = e.replace(/\^/g, "**").replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
  try {
    const v = Function(`"use strict";return (${e})`)();
    if (typeof v !== "number" || !isFinite(v)) return null;
    return `**${shown} = ${Number(v.toPrecision(12))}**`;
  } catch { return null; }
}

// Instant answers that need no network. Returns null when the question needs something else.
export function localAnswer(q: string): string | null {
  const si = SI.test(q);
  const c = calc(q);
  if (c) return c;
  if (/\b(what('?s| is) (the )?(time|date|day)|time now|today'?s date|current time|current date)\b|වේලාව|දිනය|අද දිනය/i.test(q)) {
    const d = new Date();
    return (si ? "දැන්: " : "Now: ") + d.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" }) + " (" + Intl.DateTimeFormat().resolvedOptions().timeZone + ")";
  }
  if (/^\s*(hi|hello|hey|yo|ayubowan|hola)\b|^\s*ආයුබෝවන්|^\s*හායි/i.test(q)) return si ? "ආයුබෝවන්! මම ටෝනි. දැන් ඔෆ්ලයින් සහායක මාදිලියේ ඉන්නවා - ගණනය, දිනය/වේලාව, කාලගුණය, පුවත්, Wikipedia, මුදල් අනුපාත, වෙබ් සෙවුම් ඉල්ලන්න." : "Hello! I'm JARVIS in offline helper mode. Ask me to calculate, tell the time, or look up weather, news, Wikipedia, currency rates or the web.";
  return null;
}

export const HELP = `**Offline helper mode** (no API key and no local AI found). I can calculate (e.g. \`25*4+10\`), tell the date/time, and fetch live weather, news, Wikipedia, currency rates, GitHub info and web search results without any key.

For full AI answers (writing, coding, translating, analysis):
1. **Free + offline:** install Ollama (https://ollama.com), then run \`ollama pull qwen2.5:7b\`. Tony will detect it automatically.
2. **Free cloud key:** add a Gemini key in Settings (https://aistudio.google.com).

**ඔෆ්ලයින් සහායක මාදිලිය:** API key එකක් හෝ local AI එකක් හමු නොවීය. ගණනය, දිනය/වේලාව, සජීවී කාලගුණය/පුවත්/Wikipedia/මුදල් අනුපාත සහ වෙබ් සෙවුම් key නැතිවම කළ හැක. සම්පූර්ණ AI පිළිතුරු සඳහා Ollama (ollama.com) ස්ථාපනය කර \`ollama pull qwen2.5:7b\` ධාවනය කරන්න (නොමිලේ, ඔෆ්ලයින්), නැතිනම් Settings හි නොමිලේ Gemini key එකක් දමන්න.`;

export function offlineReply(live: string, web: string): string {
  const parts: string[] = [];
  if (live.trim()) parts.push("**Live data**\n" + live.trim());
  const w = web.trim();
  if (w && !w.startsWith("(The web search returned nothing")) parts.push("**Web results (raw excerpts, not AI-written)**\n" + w.slice(0, 3500));
  else if (!live.trim()) parts.push("_I could not reach the internet for this._");
  return parts.join("\n\n") + "\n\n---\n" + HELP;
}

// Numbered source list for answers from the embedded / offline engines.
export function sourcesFooter(...texts: string[]): string {
  const urls = [...new Set(texts.join("\n").match(/https?:\/\/[^\s)<>\]"']+/g) || [])].map((u) => u.replace(/[.,;]+$/, "")).slice(0, 6);
  return urls.length ? "\n\n**Sources**\n" + urls.map((u, i) => `${i + 1}. ${u}`).join("\n") : "";
}
