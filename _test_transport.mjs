import http from "node:http";
import { wifiTransport, serialTransport } from "./esp32Transport.mjs";
import * as safety from "./safetyClient.mjs";

const ok = (name, cond) => console.log(cond ? "PASS" : "FAIL", name);

// --- mock ESP32 Wi-Fi board ---
let lastCmd = "", lastToken = "";
const mock = http.createServer((req, res) => {
  lastToken = req.headers["x-jarvis-token"] || "";
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    lastCmd = body;
    if (lastToken !== "right-token") { res.writeHead(401); return res.end("bad token"); }
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(body.startsWith("SERVO") || body.startsWith("RELAY") ? `OK ${body}` : "OK");
  });
});

await new Promise((r) => mock.listen(0, r));
const port = mock.address().port;
const t = wifiTransport(`127.0.0.1:${port}`, "right-token");

await t.send({ do: "servo", id: 3, angle: 90 });
ok("servo id/angle forwarded", lastCmd === "SERVO 3 90");

await t.send({ do: "servo", id: 3, angle: 999 });
ok("servo angle clamped to 170 before send", lastCmd === "SERVO 3 170");

try { await t.send({ do: "servo", id: 9, angle: 90 }); ok("servo id bounds", false); }
catch (e) { ok("servo id out-of-range rejected: " + e.message, /0-7/.test(e.message)); }

try { await t.send({ do: "relay", id: 9, state: "on" }); ok("relay id bounds", false); }
catch (e) { ok("relay id out-of-range rejected: " + e.message, /0-3/.test(e.message)); }

const wrong = wifiTransport(`127.0.0.1:${port}`, "wrong-token");
try { await wrong.send({ do: "status" }); ok("wrong token rejected", false); }
catch (e) { ok("wrong token rejected: " + e.message, /token/i.test(e.message)); }

// --- timeout: point at a port nothing listens on ---
const dead = wifiTransport("127.0.0.1:1", "x");
const t0 = Date.now();
try { await dead.send({ do: "status" }); ok("dead host should throw", false); }
catch (e) { ok(`dead host times out/fails fast (${Date.now() - t0}ms): ${e.message}`, Date.now() - t0 < 3000); }

// --- serial transport without the optional package installed: should fail with a helpful message, not crash ---
try { await serialTransport("/dev/ttyUSB0"); ok("serial w/o package should throw", false); }
catch (e) { ok("serial missing-package message: " + e.message, /serialport/.test(e.message)); }

// --- safetyClient fail-closed when the Python API isn't running ---
const v = await safety.validate({ do: "servo", id: 0, angle: 90 });
ok("safetyClient fails CLOSED when API is down: " + v.reason, v.ok === false);

mock.close();
process.exit(0);
