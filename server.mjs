// J.A.R.V.I.S. device agent — runs on YOUR computer, listens on 127.0.0.1 only.
// Every request needs the token + an allowed browser origin. File access is limited to WORKSPACE.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { exec, execFile, spawn } from "node:child_process";

const PORT = +process.env.PORT || 7777;
const ROOT = path.resolve(process.env.WORKSPACE || path.join(os.homedir(), "jarvis-workspace"));
const ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:3000").split(",").map((s) => s.trim());
const TOKEN = process.env.AGENT_TOKEN || crypto.randomBytes(16).toString("hex");
const EXTRA_HOSTS = (process.env.AGENT_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean); // e.g. mypc.tailnet.ts.net (Tailscale Serve)
const SHELL = process.env.AGENT_ALLOW_SHELL !== "0";
await fs.mkdir(ROOT, { recursive: true });

const cap = (s, n = 20000) => (s.length > n ? s.slice(0, n) + `\n…[truncated ${s.length - n} chars]` : s);
const DENY = /(\brm\s+-[a-z]*r[a-z]*\s+(\/|~|\$HOME)|\bmkfs|\bdd\s+if=|\bshutdown\b|\breboot\b|\bformat\s+[a-z]:|:\(\)\s*\{|\bsudo\b|\bdel\s+\/[sq]|\brd\s+\/s|(curl|wget)[^|]*\|\s*(sh|bash))/i;

async function safe(p = "") {
  const full = path.resolve(ROOT, String(p));
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) throw new Error("Path is outside the workspace");
  const rr = await fs.realpath(ROOT);
  let probe = full;
  for (;;) {
    try {
      const real = await fs.realpath(probe);
      if (real !== rr && !real.startsWith(rr + path.sep)) throw new Error("Path escapes the workspace via a symlink");
      break;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      const up = path.dirname(probe);
      if (up === probe) break;
      probe = up;
    }
  }
  return full;
}
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, (e) => (e ? rej(e) : res())));
async function* walk(dir, left = { n: 2000 }) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git" || e.isSymbolicLink()) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(f, left);
    else if (left.n-- > 0) yield f;
  }
}

const UNDO = [];
async function snap(f) {
  try { UNDO.push({ f, prev: await fs.readFile(f) }); }
  catch (e) { if (e.code === "ENOENT") UNDO.push({ f, prev: null }); else throw e; }
  if (UNDO.length > 50) UNDO.shift();
}
const GIT_OK = new Set(["status", "diff", "log", "show", "add", "commit", "branch", "switch", "checkout", "stash", "init"]);

const HA_OK = new Set(["light", "switch", "fan", "climate", "media_player", "scene", "cover", "lock", "vacuum", "input_boolean", "button", "humidifier", "water_heater"]);
const HA_CONFIRM = new Set(["lock", "cover"]);
const haCfg = () => {
  const u = (process.env.HA_URL || "").replace(/\/$/, ""), t = process.env.HA_TOKEN || "";
  if (!/^https?:\/\//.test(u) || !t) throw new Error("Home Assistant is not set up. Start the agent with HA_URL (e.g. http://homeassistant.local:8123) and HA_TOKEN (a long-lived access token from your HA profile).");
  return { u, t };
};
const MQ_PREFIX = process.env.MQTT_PREFIX || "stark/";
let mqc = null;
async function mq() {
  if (mqc?.connected) return mqc;
  const url = process.env.MQTT_URL;
  if (!url) throw new Error("MQTT is not set up. Start the agent with MQTT_URL (e.g. mqtt://192.168.1.50:1883), optional MQTT_USER, MQTT_PASS, MQTT_PREFIX (default 'stark/'). Run npm install once.");
  const m = await import("mqtt"), connect = m.connect || m.default.connect;
  mqc?.end(true);
  const c = connect(url, { username: process.env.MQTT_USER, password: process.env.MQTT_PASS, connectTimeout: 5000, reconnectPeriod: 0 });
  try { await new Promise((res, rej) => { c.once("connect", res); c.once("error", rej); setTimeout(() => rej(new Error("MQTT connect timeout")), 6000); }); }
  catch (e) { c.end(true); throw e; }
  return (mqc = c);
}
import * as safety from "./safetyClient.mjs";
import { wifiTransport, serialTransport } from "./esp32Transport.mjs";
import { scheduleAdd, scheduleList, scheduleRemove, scheduleSetEnabled, notify, recentNotifications, startScheduler } from "./scheduler.mjs";

// ---- Robot control: every command goes through the Python safety brain FIRST (fail-closed - if it
// can't be reached, the command is refused, not allowed through). The transport below also re-clamps
// bounds on its own, and the board's own firmware clamps and auto-estops again - three independent
// layers, any one of which can refuse a bad command. ----
let robotXport = null; // set by robot_connect
async function robotGuarded(action) {
  const check = await safety.validate(action);
  if (!check.ok) throw new Error(`Safety check refused: ${check.reason}`);
  if (!robotXport) throw new Error("Not connected to a robot. Call robot_connect first (wifi: host+token, or serial: path).");
  // Use the safety API's own (possibly clamped) values, never the raw caller-supplied ones.
  const safe_action = check.command === "servo" ? { do: "servo", id: check.id, angle: check.angle }
    : check.command === "relay" ? { do: "relay", id: check.id, state: check.state }
    : { do: check.command };
  return robotXport.send(safe_action);
}

const TOOLS = {
  async robot_connect({ transport, host, token, path: serialPath }) {
    if (robotXport?.close) await robotXport.close().catch(() => {});
    if (transport === "wifi") {
      if (!host || !token) throw new Error("wifi transport needs host and token (see firmware/esp32_http_node.ino Serial output)");
      robotXport = wifiTransport(host, token);
    } else if (transport === "serial") {
      if (!serialPath) throw new Error("serial transport needs a path, e.g. /dev/ttyUSB0 or COM5");
      robotXport = await serialTransport(serialPath);
    } else throw new Error('transport must be "wifi" or "serial"');
    return `Connected (${robotXport.kind}). Note: this only opens the transport - every command is still separately checked by the Safety API (start it with: python3 safety/safety_api.py) and the agent sends a heartbeat to it automatically.`;
  },
  async robot_status() {
    const s = await safety.status();
    return JSON.stringify({ safetyApi: s, transport: robotXport?.kind ?? "not connected" });
  },
  async robot_estop({ reason }) { await safety.estop(reason || "requested via agent"); if (robotXport) await robotXport.send({ do: "estop" }).catch(() => {}); return "E-STOP latched (safety API + board, if connected)."; },
  async robot_reset() { await safety.reset(); return robotGuarded({ do: "reset" }); },
  async robot_servo({ id, angle }) { return robotGuarded({ do: "servo", id, angle }); },
  async robot_relay({ id, state }) { return robotGuarded({ do: "relay", id, state }); },
  async robot_sensor({ name, value, critical }) { return JSON.stringify(await safety.sensor(name, value, !!critical)); },
  // Reads the board's OWN sensors (firmware/esp32_http_node.ino's "SENSORS" reply, e.g. "OK battery_v=3.71")
  // and feeds each real reading into the Safety API's anomaly detector - no human/AI has to type a number
  // in by hand for the anomaly check to mean anything. Read-only on the board side (no actuator moves).
  async robot_sensor_poll() {
    if (!robotXport) throw new Error("No robot transport connected - call robot_connect first.");
    const reply = await robotXport.send({ do: "sensors" });
    const readings = {};
    for (const m of String(reply).matchAll(/(\w+)=(-?\d+(?:\.\d+)?)/g)) readings[m[1]] = Number(m[2]);
    const results = {};
    for (const [name, value] of Object.entries(readings)) results[name] = await safety.sensor(name, value);
    return JSON.stringify({ raw: reply, readings, safety: results });
  },
  // Proactive automation: jobs that run on their own, no chat message needed each time (agent/scheduler.mjs).
  async schedule_add({ kind, time_hhmm, interval_s, config }) { return JSON.stringify({ id: scheduleAdd({ kind, time_hhmm, interval_s, config }) }); },
  async schedule_list() { return JSON.stringify(scheduleList()); },
  async schedule_remove({ id }) { return JSON.stringify({ removed: scheduleRemove(id) }); },
  async schedule_enable({ id, enabled }) { scheduleSetEnabled(id, enabled !== false); return "OK"; },
  async notify_test({ text }) { return JSON.stringify(await notify(text || "Test notification from JARVIS")); },
  async notifications_recent() { return JSON.stringify(recentNotifications()); },
  async read_file({ path: p }) {
    const f = await safe(p);
    if ((await fs.stat(f)).size > 1e6) throw new Error("File too large (>1 MB)");
    return cap(await fs.readFile(f, "utf8"));
  },
  async write_file({ path: p, content }) {
    if (typeof content !== "string") throw new Error("content must be a string");
    const f = await safe(p);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await snap(f);
    await fs.writeFile(f, content);
    return `Wrote ${content.length} chars to ${p}`;
  },
  async edit_file({ path: p, old_str, new_str }) {
    if (typeof old_str !== "string" || !old_str || typeof new_str !== "string") throw new Error("old_str and new_str are required");
    const f = await safe(p);
    const s = await fs.readFile(f, "utf8");
    const n = s.split(old_str).length - 1;
    if (n !== 1) throw new Error(`old_str must match exactly once (found ${n})`);
    await snap(f);
    await fs.writeFile(f, s.replace(old_str, () => new_str));
    return `Edited ${p}`;
  },
  async list_dir({ path: p = "" }) {
    const ents = await fs.readdir(await safe(p), { withFileTypes: true });
    return ents.map((e) => e.name + (e.isDirectory() ? "/" : "")).join("\n") || "(empty)";
  },
  async search_files({ pattern, path: p = "" }) {
    if (typeof pattern !== "string" || !pattern || pattern.length > 200) throw new Error("Invalid pattern");
    const re = new RegExp(pattern, "i"), out = [], base = await safe(p);
    for await (const f of walk(base)) {
      if (out.length >= 100) break;
      if ((await fs.stat(f)).size > 5e5) continue;
      const lines = (await fs.readFile(f, "utf8").catch(() => "")).split("\n");
      lines.forEach((l, i) => { if (out.length < 100 && re.test(l)) out.push(`${path.relative(ROOT, f)}:${i + 1}: ${l.trim().slice(0, 200)}`); });
    }
    return out.join("\n") || "No matches";
  },
  run_command({ command }) {
    if (!SHELL) throw new Error("Shell access is disabled (AGENT_ALLOW_SHELL=0)");
    if (typeof command !== "string" || !command.trim()) throw new Error("command is required");
    if (DENY.test(command)) throw new Error("Blocked by the agent's safety filter");
    return new Promise((res) => exec(command, { cwd: ROOT, timeout: 60000, maxBuffer: 5e6 }, (err, so, se) =>
      res(cap(`exit: ${err ? err.code ?? "error" : 0}${err?.killed ? " (timed out)" : ""}\n${so}${se ? "\nstderr:\n" + se : ""}`))));
  },
  async open({ target }) {
    const t = String(target || "");
    const url = /^https?:\/\//i.test(t);
    if (process.platform === "win32" && /[&|<>^%"]/.test(t)) throw new Error("Unsupported characters in target");
    const arg = url ? t : await safe(t);
    const [cmd, args] = process.platform === "darwin" ? ["open", [arg]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", arg]] : ["xdg-open", [arg]];
    await run(cmd, args);
    return `Opened ${t}`;
  },
  async open_app({ name }) {
    const n = String(name || "");
    if (!/^[\w .\-]{1,60}$/.test(n)) throw new Error("Invalid app name");
    if (process.platform === "darwin") await run("open", ["-a", n]);
    else if (process.platform === "win32") await run("cmd", ["/c", "start", "", n]);
    else spawn(n, [], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    return `Launched ${n}`;
  },
  async multi_edit({ path: p, edits }) {
    if (!Array.isArray(edits) || !edits.length || edits.length > 50) throw new Error("edits must be an array of 1-50 items");
    const f = await safe(p);
    let s = await fs.readFile(f, "utf8");
    edits.forEach((e, i) => {
      if (typeof e?.old_str !== "string" || !e.old_str || typeof e.new_str !== "string") throw new Error(`edit ${i + 1}: old_str and new_str are required`);
      const n = s.split(e.old_str).length - 1;
      if (n !== 1) throw new Error(`edit ${i + 1}: old_str must match exactly once (found ${n}); nothing was changed`);
      s = s.replace(e.old_str, () => e.new_str);
    });
    await snap(f);
    await fs.writeFile(f, s);
    return `Applied ${edits.length} edits to ${p}`;
  },
  async delete_file({ path: p }) {
    const f = await safe(p);
    if (!(await fs.stat(f)).isFile()) throw new Error("Only files can be deleted");
    await snap(f);
    await fs.unlink(f);
    return `Deleted ${p} (undo is available)`;
  },
  async move_file({ from, to }) {
    const a = await safe(from), b = await safe(to);
    await fs.access(b).then(() => { throw new Error("Destination already exists"); }, () => {});
    await fs.mkdir(path.dirname(b), { recursive: true });
    await fs.rename(a, b);
    return `Moved ${from} -> ${to} (not covered by undo)`;
  },
  async undo() {
    const u = UNDO.pop();
    if (!u) return "Nothing to undo";
    if (u.prev === null) await fs.rm(u.f, { force: true }); else await fs.writeFile(u.f, u.prev);
    return `Reverted ${path.relative(ROOT, u.f)} (${UNDO.length} more undo steps)`;
  },
  async tree({ path: p = "", depth = 2 }) {
    const base = await safe(p), d = Math.min(Math.max(+depth || 2, 1), 5), out = [];
    async function go(dir, lvl) {
      for (const e of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        if (out.length >= 300) return;
        if (e.name === "node_modules" || e.name === ".git" || e.isSymbolicLink()) continue;
        out.push("  ".repeat(lvl) + e.name + (e.isDirectory() ? "/" : ""));
        if (e.isDirectory() && lvl + 1 < d) await go(path.join(dir, e.name), lvl + 1);
      }
    }
    await go(base, 0);
    return out.join("\n") || "(empty)";
  },
  async sandbox_run({ language, code }) {
    if (!SHELL) throw new Error("Execution is disabled (AGENT_ALLOW_SHELL=0)");
    if (typeof code !== "string" || !code.trim() || code.length > 12000) throw new Error("code must be a non-empty string under 12 KB");
    if (!["javascript", "python"].includes(language)) throw new Error("Only JavaScript (Node) and Python are supported in this runner");
    const dir = await safe(".jarvis-sandbox"); await fs.mkdir(dir, { recursive: true });
    const ext = language === "javascript" ? ".mjs" : ".py", f = path.join(dir, `run-${crypto.randomUUID()}${ext}`);
    await fs.writeFile(f, code, { mode: 0o600 });
    const cmd = language === "javascript" ? process.execPath : (process.platform === "win32" ? "python" : "python3");
    const args = language === "javascript" ? ["--", f] : ["-I", f];
    try {
      const output = await new Promise((resolve) => execFile(cmd, args, { cwd: dir, timeout: 8000, maxBuffer: 200000, env: { PATH: process.env.PATH || "", LANG: "C.UTF-8" } }, (err, stdout, stderr) => resolve(`exit: ${err ? err.code ?? "error" : 0}${err?.killed ? " (timeout)" : ""}
${stdout}${stderr ? "\nstderr:\n" + stderr : ""}`)));
      return cap(String(output), 12000);
    } finally { await fs.rm(f, { force: true }); }
  },
  async project_info() {
    const parts = [];
    for (const [n, max] of [["JARVIS.md", 4000], ["README.md", 3000], ["package.json", 2000], ["pyproject.toml", 2000], ["requirements.txt", 1000], ["Cargo.toml", 1500], ["go.mod", 800]]) {
      try { parts.push(`# ${n}\n` + cap(await fs.readFile(await safe(n), "utf8"), max)); } catch {}
    }
    parts.push("# tree\n" + (await TOOLS.tree({ depth: 2 })));
    return parts.join("\n\n");
  },
  async git({ args }) {
    if (!Array.isArray(args) || !args.length || args.length > 30 || args.some((a) => typeof a !== "string")) throw new Error("args must be an array of strings");
    if (!GIT_OK.has(args[0])) throw new Error(`git ${args[0]} is not allowed (allowed: ${[...GIT_OK].join(", ")})`);
    if (args.some((a) => /^(--output|--no-index|--exec|--git-dir|--work-tree|--upload-pack|--receive-pack)/.test(a) || /(^|[\/\\])\.\.([\/\\]|$)/.test(a) || a.startsWith("/") || /^[a-z]:[\\/]/i.test(a) || a.includes("\0"))) throw new Error("Blocked git argument");
    return new Promise((res) => execFile("git", args, { cwd: ROOT, timeout: 30000, maxBuffer: 5e6, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
      (err, so, se) => res(cap(`exit: ${err ? err.code ?? "error" : 0}\n${so}${se ? "\nstderr:\n" + se : ""}`))));
  },
  async write_files({ files }) {
    if (!Array.isArray(files) || !files.length || files.length > 20) throw new Error("files must be an array of 1–20 {path, content}");
    const done = [];
    for (const x of files) { await TOOLS.write_file({ path: x?.path, content: x?.content }); done.push(x.path); }
    return `Wrote ${done.length} files:\n${done.join("\n")}`;
  },
  async run_tests({ path: p = "" }) {
    if (!SHELL) throw new Error("Shell access is disabled (AGENT_ALLOW_SHELL=0)");
    const dir = await safe(p), has = (n) => fs.access(path.join(dir, n)).then(() => true, () => false);
    let cmd = null;
    if (await has("package.json")) { try { if (JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8")).scripts?.test) cmd = "npm test --silent"; } catch {} }
    if (!cmd && (await has("pytest.ini") || await has("pyproject.toml") || await has("requirements.txt") || await has("tests"))) cmd = "python3 -m pytest -q";
    if (!cmd && await has("go.mod")) cmd = "go test ./...";
    if (!cmd && await has("Cargo.toml")) cmd = "cargo test";
    if (!cmd) throw new Error("No test setup detected (package.json test script, pytest, go.mod or Cargo.toml)");
    return new Promise((res) => exec(cmd, { cwd: dir, timeout: 120000, maxBuffer: 5e6 }, (err, so, se) =>
      res(cap(`$ ${cmd}\nexit: ${err ? err.code ?? "error" : 0}${err?.killed ? " (timed out)" : ""}\n${so}${se ? "\nstderr:\n" + se : ""}`))));
  },
  async ha_list({ domain = "" } = {}) {
    const { u, t } = haCfg();
    const r = await fetch(`${u}/api/states`, { headers: { authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return `Home Assistant error ${r.status}`;
    const list = (await r.json()).filter((e) => HA_OK.has(e.entity_id.split(".")[0]) && (!domain || e.entity_id.startsWith(domain + ".")))
      .slice(0, 150).map((e) => `${e.entity_id} | ${e.attributes?.friendly_name ?? ""} | ${e.state}`);
    return list.join("\n") || "(no controllable devices found)";
  },
  async ha_call({ domain, service, entity_id, data = {}, confirm = false }) {
    const { u, t } = haCfg();
    if (!HA_OK.has(domain)) return `Blocked: domain '${domain}' is not allowed`;
    if (!/^[a-z_]{2,40}$/.test(String(service))) return "Blocked: bad service name";
    if (!new RegExp(`^${domain}\\.[a-z0-9_]{1,80}$`).test(String(entity_id))) return "Blocked: entity_id must be a single entity of that domain";
    if (HA_CONFIRM.has(domain) && confirm !== true) return "Blocked: locks and covers (doors, garage) need the user to say yes explicitly in chat; ask, then repeat with confirm:true";
    const body = JSON.stringify({ ...(typeof data === "object" && data ? data : {}), entity_id });
    if (body.length > 2000) return "Blocked: data too large";
    const r = await fetch(`${u}/api/services/${domain}/${service}`, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body, signal: AbortSignal.timeout(8000) });
    return r.ok ? `Done: ${domain}.${service} on ${entity_id}` : `Home Assistant error ${r.status}: ${(await r.text()).slice(0, 200)}`;
  },
  async network_scan({ speed = false } = {}) {
    const { exec: ex } = await import("node:child_process"); const dns = await import("node:dns/promises");
    const run = (cmd) => new Promise((res) => ex(cmd, { timeout: 4000 }, (e, so) => res(String(so || ""))));
    let me = null;
    for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === "IPv4" && !i.internal && !me) me = i.address;
    if (!me) return "No active network interface found";
    const base = me.split(".").slice(0, 3).join("."), win = process.platform === "win32", lat = {};
    const ips = Array.from({ length: 254 }, (_, i) => `${base}.${i + 1}`);
    for (let i = 0; i < ips.length; i += 64) await Promise.all(ips.slice(i, i + 64).map(async (ip) => {
      const out = await run(win ? `ping -n 1 -w 400 ${ip}` : `ping -c 1 -W 1 ${ip}`);
      const m = /time[=<]\s*([\d.]+)\s*ms/i.exec(out); if (m) lat[ip] = +m[1];
    }));
    const mac = {};
    for (const l of (await run("arp -a")).split("\n")) { const m = /(\d+\.\d+\.\d+\.\d+)\D+([0-9a-f]{2}(?:[:-][0-9a-f]{2}){5})/i.exec(l); if (m && m[1].startsWith(base + ".") && !m[1].endsWith(".255")) mac[m[1]] = m[2].toLowerCase(); }
    const all = [...new Set([...Object.keys(lat), ...Object.keys(mac)])].sort((a, b) => +a.split(".")[3] - +b.split(".")[3]);
    const devices = await Promise.all(all.map(async (ip) => ({ ip, mac: mac[ip] || "", ms: lat[ip] ?? null, you: ip === me, gateway: ip === base + ".1",
      name: await Promise.race([dns.reverse(ip).then((n) => n[0] || "").catch(() => ""), new Promise((r) => setTimeout(() => r(""), 700))]) })));
    let mbps = null;
    if (speed) try { const t = Date.now(), r = await fetch("https://speed.cloudflare.com/__down?bytes=10000000"), n = (await r.arrayBuffer()).byteLength; mbps = +((n * 8) / 1e6 / ((Date.now() - t) / 1000)).toFixed(1); } catch {}
    return JSON.stringify({ subnet: `${base}.0/24`, you: me, speed: mbps, devices });
  },
  async mqtt_publish({ topic, payload }) {
    topic = String(topic || ""); payload = String(payload ?? "");
    if (!/^[\w\-\/]{1,120}$/.test(topic) || !topic.startsWith(MQ_PREFIX)) return `Blocked: topic must match [A-Za-z0-9_-/] and start with '${MQ_PREFIX}'`;
    if (/\/servo\/\d+$/.test(topic)) { const n = Number(payload); if (!Number.isFinite(n)) return "Blocked: servo payload must be a number"; payload = String(Math.min(170, Math.max(10, Math.round(n)))); }
    else if (/\/relay\/\d+$/.test(topic)) { const p = payload.toLowerCase(); if (!["on", "off", "1", "0"].includes(p)) return "Blocked: relay payload must be on/off"; payload = p; }
    else if (payload.length > 200) return "Blocked: payload too long";
    const c = await mq();
    await new Promise((res, rej) => c.publish(topic, payload, { qos: 0 }, (e) => (e ? rej(e) : res())));
    return `Published ${topic} = ${payload}`;
  },
  async mqtt_read({ topic, seconds = 3 }) {
    topic = String(topic || ""); seconds = Math.min(10, Math.max(1, Number(seconds) || 3));
    if (!/^[\w\-\/#+]{1,120}$/.test(topic) || !topic.startsWith(MQ_PREFIX)) return `Blocked: topic must start with '${MQ_PREFIX}'`;
    const c = await mq(), got = [];
    const h = (t, p) => { if (got.length < 20) got.push(`${t}: ${p.toString().slice(0, 300)}`); };
    c.on("message", h); await new Promise((res, rej) => c.subscribe(topic, (e) => (e ? rej(e) : res())));
    await new Promise((r) => setTimeout(r, seconds * 1000));
    c.removeListener("message", h); c.unsubscribe(topic);
    return got.join("\n") || "(no messages in that time)";
  },
  async edith() {
    const a = os.cpus().map((c) => ({ ...c.times }));
    await new Promise((r) => setTimeout(r, 500));
    let idle = 0, tot = 0;
    os.cpus().forEach((c, i) => { for (const k in c.times) { const d = c.times[k] - a[i][k]; tot += d; if (k === "idle") idle += d; } });
    const cpu = tot ? Math.round(100 * (1 - idle / tot)) : 0, ram = Math.round(100 * (1 - os.freemem() / os.totalmem()));
    const alerts = []; if (cpu > 90) alerts.push("CPU above 90%"); if (ram > 90) alerts.push("RAM above 90%");
    return JSON.stringify({ cpuPercent: cpu, ramPercent: ram, uptimeMin: Math.round(os.uptime() / 60), alerts: alerts.length ? alerts : ["all normal"] });
  },
  async system_info() {
    const nets = {};
    for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
      const a = (addrs || []).filter((x) => !x.internal).map((x) => `${x.family} ${x.address}`);
      if (a.length) nets[name] = a;
    }
    let disk = null;
    try {
      if (process.platform === "win32") {
        const out = await new Promise((res) => exec("wmic logicaldisk get caption,freespace,size", { timeout: 5000 }, (e, so) => res(e ? "" : so)));
        disk = out.trim().split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean).join("\n");
      } else {
        const out = await new Promise((res) => exec("df -h", { timeout: 5000 }, (e, so) => res(e ? "" : so)));
        disk = out.trim();
      }
    } catch {}
    return JSON.stringify({ platform: process.platform, release: os.release(), arch: os.arch(), cpus: os.cpus().length,
      totalMemMB: Math.round(os.totalmem() / 1048576), freeMemMB: Math.round(os.freemem() / 1048576), uptimeMin: Math.round(os.uptime() / 60),
      node: process.version, workspace: ROOT, shell: SHELL, network: nets, disk }, null, 1);
  },
  // Read-only directory LISTING anywhere on disk (names only, never file contents) — for "what's taking up space /
  // what's on this drive" questions. Always asks for your Allow before running (see AUTO/EDITS in the app). Capped
  // at 300 entries/depth 3 so it can't be used to silently dump an entire drive.
  async browse_path({ path: p, depth = 1 }) {
    const target = path.resolve(String(p || (process.platform === "win32" ? "C:\\" : "/")));
    const st = await fs.stat(target).catch(() => null);
    if (!st) throw new Error("Path not found");
    if (!st.isDirectory()) return `${target} (file, ${st.size} bytes, modified ${st.mtime.toISOString().slice(0, 10)})`;
    const d = Math.min(Math.max(+depth || 1, 1), 3), out = [];
    async function go(dir, lvl) {
      let ents; try { ents = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents.sort((a, b) => a.name.localeCompare(b.name))) {
        if (out.length >= 300) return;
        if (e.isSymbolicLink()) continue;
        out.push("  ".repeat(lvl) + e.name + (e.isDirectory() ? "/" : ""));
        if (e.isDirectory() && lvl + 1 < d) await go(path.join(dir, e.name), lvl + 1);
      }
    }
    await go(target, 0);
    return `${target}\n` + (out.join("\n") || "(empty)") + (out.length >= 300 ? "\n…[truncated at 300 entries]" : "");
  },
};

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin, okOrigin = !!origin && ORIGINS.includes(origin);
  const cors = { "Access-Control-Allow-Origin": okOrigin ? origin : "null", "Access-Control-Allow-Headers": "authorization,content-type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Private-Network": "true", Vary: "Origin" };
  const send = (c, o) => { res.writeHead(c, { ...cors, "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`, ...EXTRA_HOSTS].includes(req.headers.host)) return send(403, { error: "Bad host" });
  if (!okOrigin) return send(403, { error: "Origin not allowed" });
  const want = Buffer.from(`Bearer ${TOKEN}`), given = Buffer.from(req.headers.authorization || "");
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return send(401, { error: "Bad token" });
  if (req.method === "GET" && req.url === "/ping") return send(200, { ok: true, root: ROOT, shell: SHELL });
  if (req.method === "POST" && req.url === "/act") {
    let body = "";
    for await (const c of req) { body += c; if (body.length > 2e6) return send(413, { error: "Too large" }); }
    let j; try { j = JSON.parse(body); } catch { return send(400, { error: "Invalid JSON" }); }
    const fn = Object.hasOwn(TOOLS, j.tool) ? TOOLS[j.tool] : null;
    if (!fn) return send(400, { error: `Unknown tool: ${j.tool}` });
    console.log(new Date().toISOString(), j.tool, JSON.stringify(j.args ?? {}).slice(0, 200));
    try { return send(200, { result: await fn(j.args ?? {}) }); } catch (e) { return send(200, { error: e.message }); }
  }
  send(404, { error: "Not found" });
});
safety.startHeartbeat(); // tells safety/safety_api.py "the agent is alive" every ~1.5s; harmless no-op if that API isn't running
startScheduler({ systemInfo: () => TOOLS.system_info(), robotStatus: () => TOOLS.robot_status(), sensor: (n, v, c) => safety.sensor(n, v, c) }); // proactive digests + sensor-watch, see agent/scheduler.mjs
server.listen(PORT, "127.0.0.1", () => {
  console.log(`\nJARVIS device agent ready on http://127.0.0.1:${PORT}\nWorkspace : ${ROOT}\nToken     : ${TOKEN}\nOrigins   : ${ORIGINS.join(", ")}\nShell     : ${SHELL ? "enabled" : "disabled"}\nRobot     : connect via robot_connect; run the safety brain with \`python3 safety/safety_api.py\`\n\nPaste the URL and token into JARVIS → Settings → Device control.\n`);
});
