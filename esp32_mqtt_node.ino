// STARK MQTT node for ESP32. Libraries: PubSubClient, ESP32Servo. Edit the five constants below.
// Topics (prefix stark/node1/): cmd/servo/<0-7> = angle, cmd/relay/<0-3> = on|off|1|0, cmd/estop, cmd/reset; telemetry every 5 s.
// Safety: angle limited to 10-170, relays auto-off after 10 s without a command, ESTOP latches until reset.
// ALWAYS add a hardware E-stop, a fuse and over-current protection; test with nothing attached to a person.
#include <WiFi.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>
const char* WIFI_SSID = "your-wifi-name";
const char* WIFI_PASS = "your-wifi-password";
const char* MQTT_HOST = "192.168.1.50";
const int MQTT_PORT = 1883;
const char* BASE = "stark/node1/";
const int SERVO_PINS[8] = {13, 14, 15, 16, 17, 18, 19, 21};
const int RELAY_PINS[4] = {22, 23, 25, 26};
const unsigned long RELAY_TIMEOUT_MS = 10000;
Servo servos[8];
bool relayOn[4] = {false, false, false, false};
bool estop = false;
unsigned long lastCmd = 0, lastTele = 0, lastTry = 0;
WiFiClient net;
PubSubClient mqtt(net);

void relaysOff() { for (int i = 0; i < 4; i++) { digitalWrite(RELAY_PINS[i], LOW); relayOn[i] = false; } }
void attachServos() { for (int i = 0; i < 8; i++) { servos[i].attach(SERVO_PINS[i], 500, 2400); servos[i].write(90); } }

void onMsg(char* topic, byte* payload, unsigned int len) {
  String p; for (unsigned int i = 0; i < len && i < 16; i++) p += (char)payload[i];
  p.trim(); p.toLowerCase();
  const char* sub = topic + strlen(BASE);
  if (strncmp(sub, "cmd/", 4) != 0) return;
  sub += 4; lastCmd = millis();
  int id;
  if (strcmp(sub, "estop") == 0) { estop = true; relaysOff(); for (int i = 0; i < 8; i++) servos[i].detach(); return; }
  if (strcmp(sub, "reset") == 0) { if (estop) { estop = false; attachServos(); } return; }
  if (estop) return;
  if (sscanf(sub, "servo/%d", &id) == 1 && id >= 0 && id < 8) { servos[id].write(constrain(p.toInt(), 10, 170)); }
  else if (sscanf(sub, "relay/%d", &id) == 1 && id >= 0 && id < 4) {
    relayOn[id] = (p == "on" || p == "1");
    digitalWrite(RELAY_PINS[id], relayOn[id] ? HIGH : LOW);
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 4; i++) { pinMode(RELAY_PINS[i], OUTPUT); digitalWrite(RELAY_PINS[i], LOW); }
  attachServos();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMsg);
  lastCmd = millis();
}

void loop() {
  if (WiFi.status() == WL_CONNECTED && !mqtt.connected() && millis() - lastTry > 3000) {
    lastTry = millis();
    String cmdTopic = String(BASE) + "cmd/#";
    if (mqtt.connect("stark-node1")) mqtt.subscribe(cmdTopic.c_str());
  }
  mqtt.loop();
  bool any = false; for (int i = 0; i < 4; i++) any = any || relayOn[i];
  if (any && millis() - lastCmd > RELAY_TIMEOUT_MS) relaysOff();
  if (mqtt.connected() && millis() - lastTele > 5000) {
    lastTele = millis();
    char buf[128];
    snprintf(buf, sizeof(buf), "{\"estop\":%d,\"relays\":[%d,%d,%d,%d],\"rssi\":%d,\"uptime\":%lu}", estop, relayOn[0], relayOn[1], relayOn[2], relayOn[3], WiFi.RSSI(), millis() / 1000);
    String tt = String(BASE) + "telemetry";
    mqtt.publish(tt.c_str(), buf);
  }
}
