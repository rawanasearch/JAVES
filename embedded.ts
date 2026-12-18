// Embedded AI: a small open model that runs INSIDE this app (node-llama-cpp, GGUF). No API key, no Ollama, no cloud.
// Default model is NVIDIA's real open-weight Nemotron-Mini-4B-Instruct (quantized GGUF; see nvidia.com/nemotron) - it genuinely is made by NVIDIA, not a rebrand of anything else.
// First use downloads the model once (~2.7 GB for the default), then it works fully offline. Only enabled on your own PC (LOCAL_MODE=1).
import path from "node:path";
import os from "node:os";
import type { ChatMessage } from "@/lib/providers";

export const embeddedEnabled = () => process.env.EMBEDDED !== "0" && (process.env.LOCAL_MODE === "1" || process.env.EMBEDDED === "1");
const MODEL = () => process.env.EMBEDDED_MODEL || "hf:QuantFactory/Nemotron-Mini-4B-Instruct-GGUF:Q4_K_M";
const dir = () => path.join(process.env.DATA_DIR || path.join(os.homedir(), ".jarvis-data"), "models");

type G = { llama?: any; model?: any; mod?: any };
const g = globalThis as unknown as { __jarvisEmb?: Promise<G> };
let warm = false;
export const embeddedIsWarm = () => warm;

async function load(): Promise<G> {
  const mod = await (new Function("p", "return import(p)") as (p: string) => Promise<any>)("node-llama-cpp");
  const llama = await mod.getLlama();
  const modelPath = await mod.resolveModelFile(MODEL(), dir());
  const model = await llama.loadModel({ modelPath });
  warm = true;
  return { llama, model, mod };
}

const txt = (m: ChatMessage) => m.content + (m.attachments ?? []).filter((a) => a.isText).map((a) => `\n\n--- ${a.name} ---\n${a.data}`).join("");

export async function* embeddedStream(msgs: ChatMessage[], system: string, signal: AbortSignal): AsyncGenerator<string> {
  if (!g.__jarvisEmb) g.__jarvisEmb = load().catch((e) => { g.__jarvisEmb = undefined; throw e; });
  const { model, mod } = await g.__jarvisEmb;
  const context = await model.createContext({ contextSize: 4096 });
  try {
    const history = msgs.slice(0, -1).slice(-8).map((m) => m.role === "user" ? { type: "user", text: txt(m).slice(0, 3000) } : { type: "model", response: [txt(m).slice(0, 3000)] });
    const session = new mod.LlamaChatSession({ contextSequence: context.getSequence() });
    session.setChatHistory([{ type: "system", text: system.slice(0, 5000) }, ...history]);
    const q: string[] = []; let done = false, err: unknown, wake: (() => void) | null = null;
    const ping = () => { wake?.(); wake = null; };
    session.prompt(txt(msgs[msgs.length - 1]).slice(0, 6000), { signal, stopOnAbortSignal: true, maxTokens: 1500, onTextChunk: (t: string) => { q.push(t); ping(); } })
      .catch((e: unknown) => { err = e; }).finally(() => { done = true; ping(); });
    for (;;) {
      while (q.length) yield q.shift()!;
      if (done) break;
      await new Promise<void>((r) => { wake = r; });
    }
    if (err && (err as Error).name !== "AbortError") throw err;
  } finally { await context.dispose?.(); }
}
