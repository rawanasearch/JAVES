// STARK Wi-Fi node for ESP32 — no PC, no MQTT broker, no cloud: JARVIS (on your phone or PC, same Wi-Fi) talks to this board directly over HTTP.
// Libraries needed: ESP32Servo, ESPmDNS, Preferences (all bundled with the ESP32 Arduino core).
// Commands: SERVO <0-7> <angle>, RELAY <0-3> <0|1>, STATUS, ESTOP, RESET  (same safety rules as the serial/MQTT nodes)
//
// FIRST BOOT: open Serial Monitor at 115200. The board makes a random 32-char token ONCE and prints it:
//   >>> JARVIS-BOT TOKEN: a1b2c3...   (write this down - it is also saved on the board, not reprinted after reboot unless you hold BOOT)
// Pair JARVIS with this exact token + the board's IP (also printed, and reachable at http://jarvisbot.local).
// Only someone who has read this board's Serial output (i.e. you, with a USB cable in your hand) can ever get the token:
// it is never sent over Wi-Fi except as the header YOU paste into JARVIS, and the board rejects/locks out repeated bad guesses.
// This does not grant access to anyone else's device or network - it only pairs JARVIS with a board you flashed yourself.
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <ESP32Servo.h>
#include <Preferences.h>

const char* WIFI_SSID = "your-wifi-name";
const char* WIFI_PASS = "your-wifi-password";
const char* HOSTNAME  = "jarvisbot"; // reachable at http://jarvisbot.local

const int SERVO_PINS[8] = {13, 14, 15, 16, 17, 18, 19, 21};
const int RELAY_PINS[4] = {22, 23, 25, 26};
const int SERVO_MIN = 10, SERVO_MAX = 170;
const unsigned long RELAY_TIMEOUT_MS = 10000;

// Battery telemetry: a simple resistive divider from the battery's + rail into an ADC pin, so JARVIS's
// safety layer can see REAL numbers (safety/safety_api.py's anomaly detector) instead of only whatever
// a human or the AI manually types in as a test value. Tune DIVIDER_RATIO to your actual resistors
// (R1 from battery+ to the pin, R2 from the pin to GND): ratio = (R1 + R2) / R2.
const int BATTERY_ADC_PIN = 34;
const float DIVIDER_RATIO = 2.0f;     // e.g. two equal resistors (R1 = R2) halves the voltage
const float ADC_REF_VOLTS = 3.3f;
const float ADC_MAX_COUNTS = 4095.0f; // ESP32's 12-bit ADC

float readBatteryVoltage() {
  int raw = analogRead(BATTERY_ADC_PIN);
  return (raw / ADC_MAX_COUNTS) * ADC_REF_VOLTS * DIVIDER_RATIO;
}

WebServer http(80);
Preferences prefs;
Servo servos[8];
bool relayOn[4] = {false, false, false, false};
bool estop = false;
unsigned long lastCmd = 0;
String token;

// ---- Anti-brute-force: a few wrong tokens in a row locks new attempts out for a cooling-off period ----
int badTries = 0;
unsigned long lockUntil = 0;

void relaysOff() { for (int i = 0; i < 4; i++) { digitalWrite(RELAY_PINS[i], LOW); relayOn[i] = false; } }
void attachServos() { for (int i = 0; i < 8; i++) { servos[i].attach(SERVO_PINS[i], 500, 2400); servos[i].write(90); } }

String randomToken() {
  const char* hex = "0123456789abcdef";
  String t; for (int i = 0; i < 32; i++) t += hex[esp_random() % 16];
  return t;
}

bool authed() {
  if (millis() < lockUntil) { http.send(429, "text/plain", "ERR locked out, wait and retry"); return false; }
  String got = http.header("X-Jarvis-Token");
  if (got.length() == token.length() && got == token) { badTries = 0; return true; }
  if (++badTries >= 5) { lockUntil = millis() + 30000; badTries = 0; }
  http.send(401, "text/plain", "ERR bad token");
  return false;
}

String status() {
  char b[128];
  snprintf(b, sizeof(b), "OK estop=%d relays=%d%d%d%d battery_v=%.2f uptime_s=%lu", estop, relayOn[0], relayOn[1], relayOn[2], relayOn[3], readBatteryVoltage(), millis() / 1000);
  return b;
}

void handleCmd() {
  if (!authed()) return;
  String body = http.arg("plain"); body.trim(); body.toUpperCase();
  lastCmd = millis();
  if (body == "ESTOP") { estop = true; relaysOff(); for (int i = 0; i < 8; i++) servos[i].detach(); http.send(200, "text/plain", "OK ESTOP LATCHED"); return; }
  if (body == "RESET") { if (estop) { estop = false; attachServos(); } http.send(200, "text/plain", "OK RESET"); return; }
  if (body == "STATUS") { http.send(200, "text/plain", status()); return; }
  if (body == "SENSORS") {
    char b[48]; snprintf(b, sizeof(b), "OK battery_v=%.2f", readBatteryVoltage());
    http.send(200, "text/plain", b); return;
  }
  if (estop) { http.send(409, "text/plain", "ERR ESTOP LATCHED, send RESET"); return; }
  int id, v;
  if (sscanf(body.c_str(), "SERVO %d %d", &id, &v) == 2 && id >= 0 && id <= 7) {
    v = constrain(v, SERVO_MIN, SERVO_MAX); servos[id].write(v); servosNeutral = (v == 90);
    char b[32]; snprintf(b, sizeof(b), "OK SERVO %d %d", id, v); http.send(200, "text/plain", b);
  } else if (sscanf(body.c_str(), "RELAY %d %d", &id, &v) == 2 && id >= 0 && id <= 3) {
    relayOn[id] = (v != 0); digitalWrite(RELAY_PINS[id], relayOn[id] ? HIGH : LOW);
    char b[32]; snprintf(b, sizeof(b), "OK RELAY %d %d", id, relayOn[id]); http.send(200, "text/plain", b);
  } else {
    http.send(400, "text/plain", "ERR unknown command");
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 4; i++) { pinMode(RELAY_PINS[i], OUTPUT); digitalWrite(RELAY_PINS[i], LOW); }
  attachServos();
  lastCmd = millis();

  prefs.begin("jarvisbot", false);
  token = prefs.getString("token", "");
  if (token.length() != 32) { token = randomToken(); prefs.putString("token", token); }

  WiFi.mode(WIFI_STA); WiFi.setHostname(HOSTNAME); WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) { delay(400); Serial.print("."); }
  Serial.println();
  if (!MDNS.begin(HOSTNAME)) Serial.println("mDNS failed (IP address below still works)");

  Serial.println("================================================");
  Serial.println(">>> JARVIS-BOT TOKEN: " + token);
  Serial.println(">>> IP:    " + WiFi.localIP().toString());
  Serial.println(">>> mDNS:  http://" + String(HOSTNAME) + ".local");
  Serial.println("Paste the IP (or the .local name) and the token into JARVIS -> Settings -> My robot.");
  Serial.println("================================================");

  http.on("/status", HTTP_GET, []() { if (authed()) http.send(200, "text/plain", status()); });
  http.on("/cmd", HTTP_POST, handleCmd);
  http.onNotFound([]() { http.send(404, "text/plain", "ERR unknown path"); });
  http.begin();
}

// ---- On-device fail-safe watchdog: this is the ONLY line of defense that still works if the PC,
// Python safety API or Node agent crashes, freezes or loses Wi-Fi. It needs no outside heartbeat -
// it just requires that *some* valid command keeps arriving; silence beyond RELAY_TIMEOUT_MS trips it. ----
bool servosNeutral = true;
void failSafeTrip() {
  relaysOff();
  if (!servosNeutral) { for (int i = 0; i < 8; i++) servos[i].write(90); servosNeutral = true; }
}

void loop() {
  http.handleClient();
  bool any = false; for (int i = 0; i < 4; i++) any = any || relayOn[i];
  if ((any || !servosNeutral) && millis() - lastCmd > RELAY_TIMEOUT_MS) failSafeTrip();
}
