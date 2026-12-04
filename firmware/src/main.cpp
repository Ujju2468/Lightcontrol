// Lumen firmware: own HTTP/JSON API, effects, Wi-Fi setup, UDP realtime (for the future TV ambilight app).
#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <WiFiUdp.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>

#define VER "0.1.0"
#define UDP_PORT 4210
#define MAXN 1024

struct { String name = "Lumen"; uint16_t leds = 60; uint8_t pin = 16; String order = "GRB"; String ssid, pass; } cfg;
struct { bool on = true; uint8_t bri = 180, sx = 128, ix = 128; String fx = "Aurora"; uint32_t c[3] = {0x5EC26A, 0xFFFFFF, 0x000000}; } st;
Preferences prefs; WebServer server(80); WiFiUDP udp; Adafruit_NeoPixel* strip = nullptr;
uint32_t N = 60, buf[MAXN]; uint8_t heat[MAXN];
uint32_t rtUntil = 0, saveAt = 0, apOffAt = 0, lastOk = 0; bool dirty = false, wasConn = false;

// ---------- helpers ----------
uint32_t C(int i) { return st.c[i]; }
void fill(uint32_t c) { for (uint32_t i = 0; i < N; i++) buf[i] = c; }
uint32_t dim(uint32_t c, uint8_t s) { return ((((c >> 16) & 255) * s / 255) << 16) | ((((c >> 8) & 255) * s / 255) << 8) | ((c & 255) * s / 255); }
uint32_t mix(uint32_t a, uint32_t b, uint8_t k) { return dim(a, 255 - k) + dim(b, k); }
void fade(uint8_t k) { for (uint32_t i = 0; i < N; i++) buf[i] = dim(buf[i], 255 - k); }
uint32_t hue(uint16_t h) { return Adafruit_NeoPixel::ColorHSV(h); }
float tri(uint16_t ph) { return ph < 32768 ? ph / 32768.0f : 2.0f - ph / 32768.0f; }
uint32_t hexc(const char* s) { if (*s == '#') s++; return strtoul(s, nullptr, 16) & 0xFFFFFF; }

// ---------- effects (ph = 16-bit phase driven by speed) ----------
typedef void (*FxF)(uint16_t, uint32_t);
const struct Fx { const char* n; FxF f; } FX[] = {
  {"Solid", [](uint16_t, uint32_t) { fill(C(0)); }},
  {"Blink", [](uint16_t ph, uint32_t) { fill(ph < 32768 ? C(0) : C(2)); }},
  {"Breathe", [](uint16_t ph, uint32_t) { fill(mix(C(2), C(0), (uint8_t)(255 * tri(ph)))); }},
  {"Wipe", [](uint16_t ph, uint32_t) { uint32_t p = (uint32_t)ph * N / 65536; for (uint32_t i = 0; i < N; i++) buf[i] = i < p ? C(0) : C(1); }},
  {"Twinkle", [](uint16_t, uint32_t) { fade(20); if (random(255) < st.ix / 4 + 4) buf[random(N)] = random(2) ? C(0) : C(1); }},
  {"Sparkle", [](uint16_t, uint32_t) { fill(C(2)); for (int k = 0; k < 1 + st.ix / 64; k++) buf[random(N)] = C(0); }},
  {"Strobe", [](uint16_t, uint32_t t) { fill((t / (300 - st.sx)) % 2 ? C(0) : C(2)); }},
  {"Chase", [](uint16_t ph, uint32_t) { uint32_t p = (uint32_t)ph * N / 65536; for (uint32_t i = 0; i < N; i++) buf[i] = ((i + N - p) % 6 < 3) ? C(0) : C(1); }},
  {"Chase Rainbow", [](uint16_t ph, uint32_t) { uint32_t p = (uint32_t)ph * N / 65536; for (uint32_t i = 0; i < N; i++) buf[i] = ((i + N - p) % 6 < 3) ? hue(ph + i * 65536 / N) : 0; }},
  {"Theater", [](uint16_t ph, uint32_t) { uint32_t p = (uint32_t)ph * N / 65536; for (uint32_t i = 0; i < N; i++) buf[i] = ((i + p) % 3 == 0) ? C(0) : C(2); }},
  {"Scanner", [](uint16_t ph, uint32_t) { fade(60); buf[(uint32_t)(tri(ph) * (N - 1))] = C(0); }},
  {"Running", [](uint16_t ph, uint32_t) { for (uint32_t i = 0; i < N; i++) buf[i] = mix(C(2), C(0), (uint8_t)(127.5f * (1 + sinf(i * 0.6f + ph * 6.2832f / 65536 * 4)))); }},
  {"Meteor", [](uint16_t ph, uint32_t) { fade(50); uint32_t p = (uint32_t)ph * N / 65536; for (int k = 0; k < 4; k++) buf[(p + N - k) % N] = dim(C(0), 255 - k * 55); }},
  {"Colorloop", [](uint16_t ph, uint32_t) { fill(hue(ph)); }},
  {"Rainbow", [](uint16_t ph, uint32_t) { for (uint32_t i = 0; i < N; i++) buf[i] = hue(ph + i * 65536 / N); }},
  {"Aurora", [](uint16_t ph, uint32_t) { float w = ph * 6.2832f / 65536; for (uint32_t i = 0; i < N; i++) { float k = (sinf(i * 0.18f + w * 2) + sinf(i * 0.07f - w * 3) + 2) / 4; buf[i] = dim(mix(C(0), C(1), (uint8_t)(255 * k)), 90 + 165 * k); } }},
  {"Fire 2012", [](uint16_t, uint32_t) {
    for (uint32_t i = 0; i < N; i++) { int h = heat[i] - (int)random(0, 550 / N + 2); heat[i] = h < 0 ? 0 : h; }
    for (uint32_t k = N - 1; k >= 2; k--) heat[k] = (heat[k - 1] + heat[k - 2] + heat[k - 2]) / 3;
    if (random(255) < 60 + st.ix / 2) { uint32_t y = random(N < 7 ? N : 7); int h = heat[y] + random(160, 255); heat[y] = h > 255 ? 255 : h; }
    for (uint32_t i = 0; i < N; i++) { uint8_t t = heat[i] * 191 / 255, r = (t & 0x3F) << 2; buf[i] = (t & 0x80) ? (0xFFFF00u | r) : (t & 0x40) ? (0xFF0000u | (r << 8)) : ((uint32_t)r << 16); } }},
  {"Candle", [](uint16_t, uint32_t) { static float v = 200; v += (random(100, 255) - v) * 0.08f; fill(dim(C(0), (uint8_t)v)); }},
  {"Heartbeat", [](uint16_t ph, uint32_t) { float x = ph / 65536.0f, v = expf(-powf((x - 0.1f) * 18, 2)) + 0.6f * expf(-powf((x - 0.3f) * 18, 2)); fill(mix(C(2), C(0), (uint8_t)(255 * (v > 1 ? 1 : v)))); }},
  {"Fireworks", [](uint16_t, uint32_t) { fade(35); if (random(255) < st.ix / 6 + 3) { uint32_t p = random(N), c = hue(random(65535)); for (int k = -2; k <= 2; k++) if (p + k < N) buf[p + k] = dim(c, 255 - abs(k) * 70); } }},
};
void render(uint32_t t) {
  uint16_t ph = (uint16_t)((uint64_t)t * (st.sx + 8) / 4);
  for (auto& f : FX) if (st.fx == f.n) { f.f(ph, t); return; }
  fill(0);
}
void push() {
  if (!strip) return; uint8_t b = st.on ? st.bri : 0;
  for (uint32_t i = 0; i < N; i++) strip->setPixelColor(i, Adafruit_NeoPixel::gamma32(dim(buf[i], b)));
  strip->show();
}

// ---------- storage ----------
neoPixelType ordMap() { const String& o = cfg.order; return o == "RGB" ? NEO_RGB : o == "BRG" ? NEO_BRG : o == "RBG" ? NEO_RBG : o == "BGR" ? NEO_BGR : o == "GBR" ? NEO_GBR : NEO_GRB; }
void initStrip() { N = constrain(cfg.leds, 3, MAXN); strip = new Adafruit_NeoPixel(N, cfg.pin, ordMap() + NEO_KHZ800); strip->begin(); memset(buf, 0, sizeof buf); memset(heat, 0, sizeof heat); }
void fillState(JsonDocument& o) {
  o["on"] = st.on; o["bri"] = st.bri; o["fx"] = st.fx; o["sx"] = st.sx; o["ix"] = st.ix;
  JsonArray a = o["colors"].to<JsonArray>(); for (int i = 0; i < 3; i++) { char b[8]; snprintf(b, 8, "#%06X", (unsigned)st.c[i]); a.add(String(b)); }
  o["name"] = cfg.name; o["leds"] = cfg.leds; o["pin"] = cfg.pin; o["order"] = cfg.order; o["ver"] = VER; o["rssi"] = WiFi.RSSI();
}
void applyState(JsonDocument& d) {
  if (d["on"].is<bool>()) st.on = d["on"].as<bool>();
  if (!d["bri"].isNull()) st.bri = d["bri"].as<int>();
  if (!d["sx"].isNull()) st.sx = d["sx"].as<int>();
  if (!d["ix"].isNull()) st.ix = d["ix"].as<int>();
  if (d["fx"].is<const char*>()) st.fx = d["fx"].as<String>();
  JsonArray a = d["colors"]; for (size_t i = 0; i < 3 && i < a.size(); i++) st.c[i] = hexc(a[i].as<const char*>());
}
void saveState() { JsonDocument d; fillState(d); String s; serializeJson(d, s); prefs.putString("st", s); dirty = false; }
void saveCfg() { JsonDocument d; d["name"] = cfg.name; d["leds"] = cfg.leds; d["pin"] = cfg.pin; d["order"] = cfg.order; d["ssid"] = cfg.ssid; d["pass"] = cfg.pass; String s; serializeJson(d, s); prefs.putString("cfg", s); }
void load() {
  prefs.begin("lumen"); JsonDocument d;
  deserializeJson(d, prefs.getString("cfg", "{}")); cfg.name = d["name"] | "Lumen"; cfg.leds = d["leds"] | 60; cfg.pin = d["pin"] | 16; cfg.order = d["order"] | "GRB"; cfg.ssid = d["ssid"] | ""; cfg.pass = d["pass"] | "";
  JsonDocument s; deserializeJson(s, prefs.getString("st", "{}")); if (!s.isNull()) applyState(s);
}

// ---------- HTTP API ----------
void sendJson(JsonDocument& d, int code = 200) { String s; serializeJson(d, s); server.send(code, "application/json", s); }
bool body(JsonDocument& d) { return !deserializeJson(d, server.arg("plain")); }
void routes() {
  server.on("/api/state", HTTP_GET, [] { JsonDocument d; fillState(d); sendJson(d); });
  server.on("/api/state", HTTP_POST, [] {
    JsonDocument d; if (!body(d)) return server.send(400, "text/plain", "bad json");
    applyState(d); dirty = true; saveAt = millis() + 2000; JsonDocument r; fillState(r); sendJson(r); });
  server.on("/api/fx", HTTP_GET, [] { JsonDocument d; JsonArray a = d.to<JsonArray>(); for (auto& f : FX) a.add(String(f.n)); sendJson(d); });
  server.on("/api/config", HTTP_POST, [] {
    JsonDocument d; if (!body(d)) return server.send(400, "text/plain", "bad json");
    if (d["name"].is<const char*>()) cfg.name = d["name"].as<String>();
    if (!d["leds"].isNull()) cfg.leds = constrain(d["leds"].as<int>(), 3, MAXN);
    if (!d["pin"].isNull()) cfg.pin = d["pin"].as<int>();
    if (d["order"].is<const char*>()) cfg.order = d["order"].as<String>();
    saveCfg(); JsonDocument r; r["ok"] = true; sendJson(r); delay(400); ESP.restart(); });
  server.on("/api/wifi", HTTP_POST, [] {
    JsonDocument d; if (!body(d)) return server.send(400, "text/plain", "bad json");
    String s = d["ssid"].as<String>(), p = d["pass"].as<String>(); WiFi.begin(s.c_str(), p.c_str());
    uint32_t t0 = millis(); while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) delay(200);
    JsonDocument r; bool ok = WiFi.status() == WL_CONNECTED; r["ok"] = ok;
    if (ok) { cfg.ssid = s; cfg.pass = p; saveCfg(); r["ip"] = WiFi.localIP().toString(); apOffAt = millis() + 5000; }
    sendJson(r); });
  server.on("/api/reboot", HTTP_POST, [] { server.send(200, "text/plain", "ok"); delay(300); ESP.restart(); });
  server.begin();
}

// ---------- UDP realtime: ['L', timeoutSec, startHi, startLo, R,G,B, R,G,B, ...] ----------
void udpRecv() {
  int n = udp.parsePacket(); if (n < 7) return;
  static uint8_t pk[4 + MAXN * 3]; n = udp.read(pk, sizeof pk); if (n < 7 || pk[0] != 'L') return;
  rtUntil = millis() + (pk[1] ? pk[1] * 1000 : 2000); uint32_t s = (pk[2] << 8) | pk[3];
  for (int i = 4; i + 2 < n && s < N; i += 3, s++) buf[s] = ((uint32_t)pk[i] << 16) | (pk[i + 1] << 8) | pk[i + 2];
  push();
}

void setup() {
  Serial.begin(115200); load(); initStrip();
  WiFi.mode(WIFI_AP_STA); WiFi.setSleep(false); WiFi.setHostname("lumen"); WiFi.softAP("Lumen-Setup", "lumen1234");
  if (cfg.ssid.length()) WiFi.begin(cfg.ssid.c_str(), cfg.pass.c_str());
  routes(); udp.begin(UDP_PORT); lastOk = millis();
}
void loop() {
  server.handleClient(); udpRecv();
  uint32_t t = millis(); static uint32_t last = 0;
  if (t - last >= 16) { last = t; if (t > rtUntil) { render(t); push(); } }
  if (dirty && t > saveAt) saveState();
  if (WiFi.status() == WL_CONNECTED) {
    lastOk = t; if (!wasConn) { wasConn = true; MDNS.begin("lumen"); MDNS.addService("http", "tcp", 80); apOffAt = t + 5000; }
  } else if (t - lastOk > 60000 && WiFi.getMode() == WIFI_STA) { WiFi.mode(WIFI_AP_STA); WiFi.softAP("Lumen-Setup", "lumen1234"); }
  if (apOffAt && t > apOffAt) { WiFi.softAPdisconnect(true); apOffAt = 0; }
}
