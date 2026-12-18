// STARK node for ESP32. Needs the "ESP32Servo" library. Serial 115200, line commands:
// SERVO <0-7> <angle>, RELAY <0-3> <0|1>, STATUS, ESTOP, RESET
// Safety: angle limited to 10-170, relays auto-off after 10 s without any command, ESTOP latches until RESET.
// ALWAYS add a hardware E-stop, a fuse and over-current protection; test with nothing attached to a person.
#include <ESP32Servo.h>
const int SERVO_PINS[8] = {13, 14, 15, 16, 17, 18, 19, 21};
const int RELAY_PINS[4] = {22, 23, 25, 26};
const int SERVO_MIN = 10, SERVO_MAX = 170;
const unsigned long RELAY_TIMEOUT_MS = 10000;
Servo servos[8];
bool relayOn[4] = {false, false, false, false};
bool estop = false;
unsigned long lastCmd = 0;
String buf;

void relaysOff() { for (int i = 0; i < 4; i++) { digitalWrite(RELAY_PINS[i], LOW); relayOn[i] = false; } }
void attachServos() { for (int i = 0; i < 8; i++) { servos[i].attach(SERVO_PINS[i], 500, 2400); servos[i].write(90); } }

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 4; i++) { pinMode(RELAY_PINS[i], OUTPUT); digitalWrite(RELAY_PINS[i], LOW); }
  attachServos();
  lastCmd = millis();
  Serial.println("OK READY");
}

void handle(String l) {
  l.trim(); l.toUpperCase(); lastCmd = millis();
  if (l == "ESTOP") { estop = true; relaysOff(); for (int i = 0; i < 8; i++) servos[i].detach(); Serial.println("OK ESTOP LATCHED"); return; }
  if (l == "RESET") { if (estop) { estop = false; attachServos(); } Serial.println("OK RESET"); return; }
  if (l == "STATUS") {
    Serial.printf("OK estop=%d relays=%d%d%d%d uptime_s=%lu\n", estop, relayOn[0], relayOn[1], relayOn[2], relayOn[3], millis() / 1000);
    return;
  }
  if (estop) { Serial.println("ERR ESTOP LATCHED, send RESET"); return; }
  int id, v;
  if (sscanf(l.c_str(), "SERVO %d %d", &id, &v) == 2) {
    if (id < 0 || id > 7) { Serial.println("ERR servo id"); return; }
    v = constrain(v, SERVO_MIN, SERVO_MAX);
    servos[id].write(v);
    Serial.printf("OK SERVO %d %d\n", id, v);
  } else if (sscanf(l.c_str(), "RELAY %d %d", &id, &v) == 2) {
    if (id < 0 || id > 3) { Serial.println("ERR relay id"); return; }
    relayOn[id] = (v != 0);
    digitalWrite(RELAY_PINS[id], relayOn[id] ? HIGH : LOW);
    Serial.printf("OK RELAY %d %d\n", id, relayOn[id]);
  } else {
    Serial.println("ERR unknown command");
  }
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { handle(buf); buf = ""; }
    else if (buf.length() < 64) buf += c;
  }
  bool any = false; for (int i = 0; i < 4; i++) any = any || relayOn[i];
  if (any && millis() - lastCmd > RELAY_TIMEOUT_MS) { relaysOff(); Serial.println("WARN RELAY TIMEOUT, all relays off"); }
}
