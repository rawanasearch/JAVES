// Turns a custom AI (name + instructions + model) into a standalone Python script (stdlib only) or an Ollama Modelfile.
type AIc = { name: string; emoji?: string; prompt: string; model?: string };
const slug = (s: string) => (s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "my_ai").slice(0, 40);
export function exportPython(c: AIc): { file: string; text: string } {
  const prov = ["anthropic", "gemini", "openai", "deepseek", "ollama"].includes(c.model || "") ? c.model : "";
  const text = `#!/usr/bin/env python3
# ${c.name.replace(/[\r\n]/g, " ")} - standalone AI exported from JARVIS. Python 3.8+, no packages to install.
# Run: set ONE key (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY or DEEPSEEK_API_KEY) or start Ollama, then:  python ${slug(c.name)}.py
# Optional: AI_PROVIDER=anthropic|openai|gemini|deepseek|ollama   AI_MODEL=<model name>
# Inside the chat: /reset clears the conversation, /quit exits.
import json, os, sys, urllib.request, urllib.error

NAME = ${JSON.stringify(c.name)}
SYSTEM = ${JSON.stringify(c.prompt)}
DEFAULT_PROVIDER = ${JSON.stringify(prov)}
MODELS = {"anthropic": "claude-sonnet-5-5", "openai": "gpt-4o", "gemini": "gemini-2.5-flash", "deepseek": "deepseek-chat", "ollama": "qwen2.5:7b"}
KEYS = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY", "gemini": "GEMINI_API_KEY", "deepseek": "DEEPSEEK_API_KEY"}


def pick_provider():
    p = os.environ.get("AI_PROVIDER") or DEFAULT_PROVIDER
    if p and (p == "ollama" or os.environ.get(KEYS.get(p, ""))):
        return p
    for name, env in KEYS.items():
        if os.environ.get(env):
            return name
    return "ollama"


def post(url, headers, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"content-type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raise RuntimeError("HTTP %s: %s" % (e.code, e.read().decode()[:300]))
    except urllib.error.URLError as e:
        raise RuntimeError("Network error: %s (is Ollama running?)" % e.reason)


def ask(provider, model, history):
    key = os.environ.get(KEYS.get(provider, ""), "")
    if provider == "anthropic":
        j = post("https://api.anthropic.com/v1/messages", {"x-api-key": key, "anthropic-version": "2023-06-01"},
                 {"model": model, "max_tokens": 4096, "system": SYSTEM, "messages": history})
        return "".join(b.get("text", "") for b in j["content"])
    if provider == "gemini":
        contents = [{"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]} for m in history]
        j = post("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent" % model, {"x-goog-api-key": key},
                 {"systemInstruction": {"parts": [{"text": SYSTEM}]}, "contents": contents})
        return "".join(p.get("text", "") for p in j["candidates"][0]["content"]["parts"])
    msgs = [{"role": "system", "content": SYSTEM}] + history
    if provider == "ollama":
        base = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
        return post(base + "/api/chat", {}, {"model": model, "messages": msgs, "stream": False})["message"]["content"]
    url = "https://api.openai.com/v1/chat/completions" if provider == "openai" else "https://api.deepseek.com/chat/completions"
    return post(url, {"authorization": "Bearer " + key}, {"model": model, "messages": msgs})["choices"][0]["message"]["content"]


def main():
    provider = pick_provider()
    model = os.environ.get("AI_MODEL") or MODELS[provider]
    print("%s ready (%s / %s). /reset, /quit" % (NAME, provider, model))
    history = []
    while True:
        try:
            text = input("\\nyou> ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not text:
            continue
        if text == "/quit":
            break
        if text == "/reset":
            history = []
            print("(cleared)")
            continue
        history.append({"role": "user", "content": text})
        try:
            reply = ask(provider, model, history[-40:])
        except Exception as e:
            history.pop()
            print("error:", e)
            continue
        history.append({"role": "assistant", "content": reply})
        print("\\n%s> %s" % (NAME, reply))


if __name__ == "__main__":
    sys.exit(main())
`;
  return { file: slug(c.name) + ".py", text };
}
export function exportModelfile(c: AIc): { file: string; text: string } {
  const text = `# Create a local custom AI:  ollama create ${slug(c.name)} -f ${slug(c.name)}.Modelfile   then:  ollama run ${slug(c.name)}
FROM qwen2.5:7b
PARAMETER temperature 0.7
SYSTEM """${c.prompt.split('"""').join("'''")}"""
`;
  return { file: slug(c.name) + ".Modelfile", text };
}
// Chat history -> JSONL in the common chat fine-tuning format. Review and remove private data before uploading anywhere.
export function chatsToJsonl(chats: { messages: { role: string; content: string }[] }[]): string {
  return chats.map((c) => c.messages.filter((m) => m.content && !m.content.includes("⚠️")).map((m) => ({ role: m.role, content: m.content.replace(/<think>[\s\S]*?<\/think>/g, "").trim() })))
    .filter((m) => m.length >= 2 && m.some((x) => x.role === "assistant")).map((m) => JSON.stringify({ messages: m })).join("\n");
}
