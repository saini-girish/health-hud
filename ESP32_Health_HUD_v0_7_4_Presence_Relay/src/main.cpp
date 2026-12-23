// ESP32 Health HUD v0.6.0 firmware  (Freenove ESP32-S3 Board Lite FNK0099, 16 MB flash / 8 MB PSRAM)
//  - BLE central: reads standard Heart Rate Service (0x180D / 0x2A37) from the Amazfit Helio Strap broadcast
//  - Web server: serves the HUD from LittleFS and a small local JSON API
//  - POST /api/health: authenticated Health Auto Export receiver
//  - Storage: per-minute HR summaries + per-metric records in LittleFS, hot copies in PSRAM
// STATUS: written against documented APIs; NOT compiled or run on hardware by the author. See README "Tested vs untested".
#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <LittleFS.h>
#include <ArduinoJson.h>
#include <Update.h>
#include <esp_ota_ops.h>
#include <NimBLEDevice.h>
#include <time.h>
#include "config.h"
#include "hud_idle.h"
#include "hud_settings.h"
#include "presence_relay.h"

#define FW_VERSION "0.7.4"

// ------------------------------------------------------------------ helpers
static inline uint32_t nowEpoch() { time_t t = time(nullptr); return (t > 1700000000) ? (uint32_t)t : 0; }
static bool timeValid() { return nowEpoch() != 0; }
static void *psAlloc(size_t n) { void *p = ps_malloc(n); if (!p) p = malloc(n); return p; }

// ------------------------------------------------------------------ live heart-rate state (written from BLE task)
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static volatile uint8_t liveBpm = 0;
static volatile uint32_t liveMs = 0;       // millis() of last sample (0 = never)
static volatile bool bleConn = false;
static uint16_t rrBuf[8]; static volatile uint8_t rrN = 0;
static String bleAddr = "", bleName = "";

// ------------------------------------------------------------------ per-minute HR ring (PSRAM) + flash batching
struct HrRec { uint32_t minute; uint8_t avg, mn, mx, n; };   // 8 bytes, minute = epoch/60
static HrRec *hr = nullptr; static size_t hrN = 0, hrCap = 0, hrFlushed = 0;
static uint32_t accMinute = 0; static uint32_t accSum = 0; static uint16_t accN = 0; static uint8_t accMn = 255, accMx = 0;
static uint32_t lastFlushMs = 0;

static void hrPushLocked(const HrRec &r) {
  if (hrN >= hrCap) { // drop oldest 10%
    size_t drop = hrCap / 10; memmove(hr, hr + drop, (hrN - drop) * sizeof(HrRec)); hrN -= drop;
    hrFlushed = hrFlushed > drop ? hrFlushed - drop : 0;
  }
  hr[hrN++] = r;
}
static void onHrSample(uint8_t bpm) {
  uint32_t t = nowEpoch();
  portENTER_CRITICAL(&mux);
  liveBpm = bpm; liveMs = millis() ? millis() : 1;
  if (t) {
    uint32_t m = t / 60;
    if (accN && m != accMinute) {
      HrRec r; r.minute = accMinute; r.avg = accSum / accN; r.mn = accMn; r.mx = accMx; r.n = accN > 255 ? 255 : accN;
      hrPushLocked(r); accN = 0; accSum = 0; accMn = 255; accMx = 0;
    }
    accMinute = m; accSum += bpm; accN++; if (bpm < accMn) accMn = bpm; if (bpm > accMx) accMx = bpm;
  }
  portEXIT_CRITICAL(&mux);
}
static void hrFlush(bool force) {
  if (!force && millis() - lastFlushMs < (uint32_t)HR_FLUSH_SECONDS * 1000UL) return;
  lastFlushMs = millis();
  if (hrFlushed >= hrN) return;
  File f = LittleFS.open("/hr.bin", "a"); if (!f) return;
  f.write((uint8_t *)(hr + hrFlushed), (hrN - hrFlushed) * sizeof(HrRec)); f.close(); hrFlushed = hrN;
  File g = LittleFS.open("/hr.bin", "r"); size_t sz = g ? g.size() : 0; if (g) g.close();
  if (sz > hrCap * sizeof(HrRec) * 2) { // compact: rewrite what is in RAM
    File w = LittleFS.open("/hr.bin", "w"); if (w) { w.write((uint8_t *)hr, hrN * sizeof(HrRec)); w.close(); }
  }
}
static void hrLoad() {
  hrCap = (size_t)HR_RETENTION_DAYS * 1440; hr = (HrRec *)psAlloc(hrCap * sizeof(HrRec)); hrN = 0;
  File f = LittleFS.open("/hr.bin", "r"); if (!f) return;
  size_t cnt = f.size() / sizeof(HrRec), skip = cnt > hrCap ? cnt - hrCap : 0;
  f.seek(skip * sizeof(HrRec)); hrN = f.read((uint8_t *)hr, (cnt - skip) * sizeof(HrRec)) / sizeof(HrRec); f.close(); hrFlushed = hrN;
}

// ------------------------------------------------------------------ generic metrics (from Health Auto Export)
enum { M_RHR, M_HRV, M_RR, M_SPO2, M_TEMP, M_STEPS, M_DIST, M_KCAL, M_HRX, M_COUNT };
static const char *MKEY[M_COUNT] = {"rhr", "hrv", "rr", "spo2", "temp", "steps", "dist", "kcal", "hrx"};
static const bool MCUM[M_COUNT] = {0, 0, 0, 0, 0, 1, 1, 1, 0};
struct Rec { uint32_t ts; float v; };
static Rec *mr[M_COUNT]; static size_t mn[M_COUNT]; static bool mdirty[M_COUNT];
static String mfile(int i) { return String("/m_") + MKEY[i] + ".bin"; }
static void metricsLoad() {
  for (int i = 0; i < M_COUNT; i++) {
    mr[i] = (Rec *)psAlloc((size_t)METRIC_MAX_RECORDS * sizeof(Rec)); mn[i] = 0; mdirty[i] = false;
    File f = LittleFS.open(mfile(i), "r"); if (!f) continue;
    size_t c = f.size() / sizeof(Rec); if (c > METRIC_MAX_RECORDS) { f.seek((c - METRIC_MAX_RECORDS) * sizeof(Rec)); c = METRIC_MAX_RECORDS; }
    mn[i] = f.read((uint8_t *)mr[i], c * sizeof(Rec)) / sizeof(Rec); f.close();
  }
}
static void metricSave(int i) {
  File f = LittleFS.open(mfile(i), "w"); if (!f) return; f.write((uint8_t *)mr[i], mn[i] * sizeof(Rec)); f.close(); mdirty[i] = false;
}
// insert keeping time order; same timestamp replaces value. returns true if changed
static bool metricInsert(int i, uint32_t ts, float v) {
  size_t lo = 0, hi = mn[i];
  while (lo < hi) { size_t mid = (lo + hi) / 2; if (mr[i][mid].ts < ts) lo = mid + 1; else hi = mid; }
  if (lo < mn[i] && mr[i][lo].ts == ts) { if (mr[i][lo].v == v) return false; mr[i][lo].v = v; mdirty[i] = true; return true; }
  if (mn[i] >= METRIC_MAX_RECORDS) { size_t d = METRIC_MAX_RECORDS / 10; memmove(mr[i], mr[i] + d, (mn[i] - d) * sizeof(Rec)); mn[i] -= d; if (lo >= d) lo -= d; else lo = 0; mdirty[i] = true; }
  if (lo == mn[i]) { // append fast path
    mr[i][mn[i]++] = {ts, v};
    File f = LittleFS.open(mfile(i), "a"); if (f) { Rec r = {ts, v}; f.write((uint8_t *)&r, sizeof(r)); f.close(); }
    return true;
  }
  memmove(mr[i] + lo + 1, mr[i] + lo, (mn[i] - lo) * sizeof(Rec)); mr[i][lo] = {ts, v}; mn[i]++; mdirty[i] = true; return true;
}

// sleep episodes (aggregated nights)
struct SleepRec { uint32_t start, end; uint16_t total, deep, rem, light, awake, pad; };   // minutes, 24 bytes
#define SLEEP_MAX 400
static SleepRec sl[SLEEP_MAX]; static size_t slN = 0;
static void sleepLoad() { File f = LittleFS.open("/sleep.bin", "r"); if (!f) return; slN = f.read((uint8_t *)sl, min((size_t)f.size(), sizeof(sl))) / sizeof(SleepRec); f.close(); }
static void sleepSave() { File f = LittleFS.open("/sleep.bin", "w"); if (!f) return; f.write((uint8_t *)sl, slN * sizeof(SleepRec)); f.close(); }
static void sleepInsert(const SleepRec &r) {
  for (size_t i = 0; i < slN; i++) if (sl[i].end / 86400 == r.end / 86400) { sl[i] = r; return; }   // one record per end-day
  if (slN >= SLEEP_MAX) { memmove(sl, sl + 1, (SLEEP_MAX - 1) * sizeof(SleepRec)); slN--; }
  size_t p = slN; while (p > 0 && sl[p - 1].end > r.end) { sl[p] = sl[p - 1]; p--; } sl[p] = r; slN++;
}

// ------------------------------------------------------------------ Health Auto Export parsing
static int daysFromCivil(int y, int m, int d) { y -= m <= 2; int era = (y >= 0 ? y : y - 399) / 400; unsigned yoe = y - era * 400; unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1; unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy; return era * 146097 + (int)doe - 719468; }
// "2024-05-01 10:24:00 -0400"  (also tolerates "T" separator and trailing Z)
static uint32_t parseDate(const char *s) {
  if (!s) return 0; int Y, Mo, D, h = 0, mi = 0, se = 0; char sign = '+'; int oh = 0, om = 0;
  if (sscanf(s, "%d-%d-%d%*[ T]%d:%d:%d %c%2d%2d", &Y, &Mo, &D, &h, &mi, &se, &sign, &oh, &om) < 6) { if (sscanf(s, "%d-%d-%d", &Y, &Mo, &D) < 3) return 0; }
  long t = (long)daysFromCivil(Y, Mo, D) * 86400L + h * 3600L + mi * 60L + se; long off = (oh * 3600L + om * 60L) * (sign == '-' ? -1 : 1);
  return (uint32_t)(t - off);
}
static int metricFor(const char *name) {
  struct { const char *n; int id; } map[] = {{"resting_heart_rate", M_RHR}, {"heart_rate_variability", M_HRV}, {"heart_rate_variability_sdnn", M_HRV}, {"respiratory_rate", M_RR},
    {"blood_oxygen_saturation", M_SPO2}, {"body_temperature", M_TEMP}, {"apple_sleeping_wrist_temperature", M_TEMP}, {"step_count", M_STEPS},
    {"walking_running_distance", M_DIST}, {"active_energy", M_KCAL}, {"heart_rate", M_HRX}};
  for (auto &e : map) if (!strcmp(name, e.n)) return e.id; return -1;
}
static float num(JsonVariantConst v, float dflt = NAN) { if (v.is<float>() || v.is<int>() || v.is<double>()) return v.as<float>(); return dflt; }
static uint16_t hoursToMin(JsonVariantConst v) { float h = num(v, 0); return (uint16_t)(h * 60.0f + 0.5f); }
struct Result { int stored = 0, metrics = 0, skipped = 0; String note; };

static void handlePayload(JsonDocument &doc, Result &res) {
  JsonArrayConst arr = doc["data"]["metrics"].as<JsonArrayConst>();
  for (JsonObjectConst m : arr) {
    const char *name = m["name"] | ""; const char *units = m["units"] | "";
    JsonArrayConst data = m["data"].as<JsonArrayConst>(); res.metrics++;
    if (!strcmp(name, "sleep_analysis")) {
      for (JsonObjectConst d : data) {
        if (!d["sleepEnd"].isNull() || !d["totalSleep"].isNull() || !d["asleep"].isNull()) {
          SleepRec r = {}; r.end = parseDate(d["sleepEnd"] | (d["date"] | "")); r.start = parseDate(d["sleepStart"] | "");
          float tot = num(d["totalSleep"], num(d["asleep"], 0)); r.total = (uint16_t)(tot * 60 + 0.5f);
          r.deep = hoursToMin(d["deep"]); r.rem = hoursToMin(d["rem"]); r.light = hoursToMin(d["core"]); r.awake = hoursToMin(d["awake"]);
          if (!r.end) { res.skipped++; continue; } sleepInsert(r); res.stored++;
        } else { res.skipped++; res.note = "sleep_analysis not aggregated: enable 'Aggregate Sleep Data' in Health Auto Export"; }
      }
      continue;
    }
    int id = metricFor(name); if (id < 0) { res.skipped += data.size(); continue; }
    for (JsonObjectConst d : data) {
      uint32_t ts = parseDate(d["date"] | ""); if (!ts) { res.skipped++; continue; }
      float v = id == M_HRX ? num(d["Avg"], num(d["qty"])) : num(d["qty"]);
      if (isnan(v)) { res.skipped++; continue; }
      if (id == M_SPO2 && v <= 1.5f) v *= 100.0f;
      if (id == M_TEMP && (strstr(units, "degF") || strstr(units, "F"))) v = (v - 32.0f) * 5.0f / 9.0f;
      if (id == M_DIST && !strcmp(units, "mi")) v *= 1.609344f;
      if (id == M_KCAL && (!strcmp(units, "kJ"))) v /= 4.184f;
      if (metricInsert(id, ts, v)) res.stored++;
    }
  }
  for (int i = 0; i < M_COUNT; i++) if (mdirty[i]) metricSave(i);
  if (res.stored) sleepSave();
}

// ------------------------------------------------------------------ BLE heart-rate client
static NimBLEAdvertisedDevice *hrDev = nullptr; static bool doConnect = false; static NimBLEClient *bleClient = nullptr; static uint32_t lastScanMs = 0;
static void notifyCB(NimBLERemoteCharacteristic *c, uint8_t *d, size_t len, bool) {
  if (len < 2) return; uint8_t fl = d[0]; size_t i = 1; uint16_t bpm;
  if (fl & 0x01) { if (len < 3) return; bpm = d[1] | (d[2] << 8); i = 3; } else { bpm = d[1]; i = 2; }
  if (fl & 0x08) i += 2;                                   // energy expended
  if (fl & 0x10) { uint8_t k = 0; while (i + 1 < len + 0 && k < 8) { uint16_t rr = d[i] | (d[i + 1] << 8); rrBuf[k++] = (uint16_t)((rr * 1000UL) / 1024UL); i += 2; } rrN = k; }
  if (bpm > 20 && bpm < 240) onHrSample((uint8_t)bpm);
}
class ClientCB : public NimBLEClientCallbacks {
  void onConnect(NimBLEClient *c) override { bleConn = true; }
  void onDisconnect(NimBLEClient *c) override { bleConn = false; Serial.println("[BLE] disconnected"); }
};
static ClientCB clientCB;
class ScanCB : public NimBLEAdvertisedDeviceCallbacks {
  void onResult(NimBLEAdvertisedDevice *d) override {
    if (!d->isAdvertisingService(NimBLEUUID((uint16_t)0x180D))) return;
    String a = String(d->getAddress().toString().c_str()), n = String(d->getName().c_str());
    Serial.printf("[BLE] HR device: %s '%s' rssi %d\n", a.c_str(), n.c_str(), d->getRSSI());
    if (strlen(HR_DEVICE_ADDR) && !a.equalsIgnoreCase(HR_DEVICE_ADDR)) return;
    if (!strlen(HR_DEVICE_ADDR) && strlen(HR_NAME_HINT) && n.indexOf(HR_NAME_HINT) < 0) return;
    NimBLEDevice::getScan()->stop(); if (hrDev) delete hrDev; hrDev = new NimBLEAdvertisedDevice(*d); doConnect = true;
  }
};
static ScanCB scanCB;
static bool bleConnect() {
  if (!hrDev) return false;
  if (!bleClient) { bleClient = NimBLEDevice::createClient(); bleClient->setClientCallbacks(&clientCB, false); bleClient->setConnectTimeout(8); }
  if (!bleClient->connect(hrDev)) { Serial.println("[BLE] connect failed"); return false; }
  NimBLERemoteService *s = bleClient->getService(NimBLEUUID((uint16_t)0x180D)); if (!s) { bleClient->disconnect(); return false; }
  NimBLERemoteCharacteristic *c = s->getCharacteristic(NimBLEUUID((uint16_t)0x2A37)); if (!c || !c->canNotify()) { bleClient->disconnect(); return false; }
  if (!c->subscribe(true, notifyCB)) { bleClient->disconnect(); return false; }
  bleAddr = hrDev->getAddress().toString().c_str(); bleName = hrDev->getName().c_str(); Serial.printf("[BLE] subscribed to %s\n", bleAddr.c_str()); return true;
}
static void bleLoop() {
  if (bleConn) return;
  if (doConnect) { doConnect = false; bleConnect(); return; }
  NimBLEScan *sc = NimBLEDevice::getScan();
  if (!sc->isScanning() && millis() - lastScanMs > 6000) { lastScanMs = millis(); sc->start(5, nullptr, false); }
}

// ------------------------------------------------------------------ web API
static WebServer server(80);
static bool authed() {
  if (server.hasHeader("X-HUD-Token") && server.header("X-HUD-Token") == HUD_TOKEN) return true;
  if (server.hasHeader("Authorization") && server.header("Authorization") == String("Bearer ") + HUD_TOKEN) return true;
  return false;
}
static void sendJson(const String &s) { server.sendHeader("Cache-Control", "no-store"); server.send(200, "application/json", s); }
static float ageNow(uint32_t ts) { uint32_t n = nowEpoch(); return (n && ts) ? (float)(n - ts) : -1; }

static void apiLive() {
  uint8_t b; uint32_t ms; uint8_t k; uint16_t rr[8];
  portENTER_CRITICAL(&mux); b = liveBpm; ms = liveMs; k = rrN; for (int i = 0; i < 8; i++) rr[i] = rrBuf[i]; portEXIT_CRITICAL(&mux);
  String s = "{\"bpm\":"; s += b ? String(b) : "null"; s += ",\"age_s\":"; s += ms ? String((millis() - ms) / 1000.0f, 1) : "null";
  s += ",\"connected\":"; s += bleConn ? "true" : "false"; s += ",\"uptime\":"; s += String(millis() / 1000); s += ",\"rr\":[";
  for (int i = 0; i < k && i < 8; i++) { if (i) s += ","; s += rr[i]; } s += "]}"; sendJson(s);
}
static uint32_t localMidnight() { time_t t = time(nullptr); struct tm tmv; localtime_r(&t, &tmv); tmv.tm_hour = tmv.tm_min = tmv.tm_sec = 0; return (uint32_t)mktime(&tmv); }
static void apiLatest() {
  String s = "{\"m\":{"; bool first = true; uint32_t mid = timeValid() ? localMidnight() : 0;
  for (int i = 0; i < M_HRX; i++) {
    if (!mn[i]) continue; Rec &r = mr[i][mn[i] - 1]; if (!first) s += ","; first = false;
    s += "\""; s += MKEY[i]; s += "\":{\"v\":"; s += String(r.v, 3); s += ",\"age_s\":"; s += String(ageNow(r.ts));
    if (MCUM[i]) { float sum = 0; for (size_t j = mn[i]; j > 0 && mr[i][j - 1].ts >= mid; j--) sum += mr[i][j - 1].v; s += ",\"today\":"; s += String(sum, 2); }
    s += "}";
  }
  s += "},\"sleep\":"; if (slN) { SleepRec &r = sl[slN - 1]; s += "{\"total_min\":" + String(r.total) + ",\"deep\":" + String(r.deep) + ",\"rem\":" + String(r.rem) + ",\"light\":" + String(r.light) + ",\"awake\":" + String(r.awake) + ",\"end_age_s\":" + String(ageNow(r.end)) + "}"; } else s += "null";
  s += "}"; sendJson(s);
}
static void apiHistory() {
  String m = server.arg("m"), range = server.arg("range"); uint32_t now = nowEpoch();
  if (!now) { sendJson("{\"m\":\"" + m + "\",\"t0\":0,\"dt\":60,\"n\":0,\"v\":[]}"); return; }
  uint32_t span = 86400; int n = 96;
  if (range == "1h") { span = 3600; n = 60; } else if (range == "6h") { span = 21600; n = 72; } else if (range == "24h") { span = 86400; n = 96; } else if (range == "7d") { span = 604800; n = 168; }
  else if (range == "30d") { span = 2592000; n = 120; } else if (range == "90d") { span = 7776000; n = 90; } else if (range == "today") { span = 86400; n = 24; }
  uint32_t t0 = now - span; if (range == "today") t0 = localMidnight();
  String s;
  if (m == "sleep") { int days = range == "7d" ? 7 : (range == "30d" ? 30 : 90); n = days; t0 = now - (uint32_t)days * 86400UL; uint32_t dt = 86400;
    s = "{\"m\":\"sleep\",\"t0\":" + String(t0) + ",\"dt\":86400,\"n\":" + String(n) + ",\"v\":[";
    for (int i = 0; i < n; i++) { long v = -1; for (size_t j = 0; j < slN; j++) if (sl[j].end >= t0 + (uint32_t)i * dt && sl[j].end < t0 + (uint32_t)(i + 1) * dt) v = sl[j].total; if (i) s += ","; s += v < 0 ? "null" : String(v); }
    sendJson(s + "]}"); return; }
  uint32_t dt = (range == "today") ? 3600 : span / n;
  float *sum = (float *)calloc(n, sizeof(float)); int *cnt = (int *)calloc(n, sizeof(int));
  if (!sum || !cnt) { free(sum); free(cnt); server.send(500, "text/plain", "oom"); return; }
  if (m == "hr") {
    for (size_t j = 0; j < hrN; j++) { uint32_t t = hr[j].minute * 60; if (t < t0 || t >= t0 + dt * n) continue; int b = (t - t0) / dt; sum[b] += hr[j].avg; cnt[b]++; }
    portENTER_CRITICAL(&mux); if (accN && accMinute * 60 >= t0 && accMinute * 60 < t0 + dt * n) { int b = (accMinute * 60 - t0) / dt; sum[b] += accSum / accN; cnt[b]++; } portEXIT_CRITICAL(&mux);
    int id = M_HRX; for (size_t j = 0; j < mn[id]; j++) { uint32_t t = mr[id][j].ts; if (t < t0 || t >= t0 + dt * n) continue; int b = (t - t0) / dt; if (!cnt[b]) { sum[b] += mr[id][j].v; cnt[b]++; } }
  } else {
    int id = -1; for (int i = 0; i < M_HRX; i++) if (m == MKEY[i]) id = i;
    if (id < 0) { free(sum); free(cnt); server.send(404, "text/plain", "unknown metric"); return; }
    for (size_t j = 0; j < mn[id]; j++) { uint32_t t = mr[id][j].ts; if (t < t0 || t >= t0 + dt * n) continue; int b = (t - t0) / dt; sum[b] += mr[id][j].v; cnt[b]++; }
  }
  bool cum = false; for (int i = 0; i < M_HRX; i++) if (m == MKEY[i] && MCUM[i]) cum = true;
  s = "{\"m\":\"" + m + "\",\"t0\":" + String(t0) + ",\"dt\":" + String(dt) + ",\"n\":" + String(n) + ",\"v\":[";
  for (int i = 0; i < n; i++) { if (i) s += ","; if (!cnt[i]) s += "null"; else s += String(cum ? sum[i] : sum[i] / cnt[i], cum ? 2 : 2); }
  free(sum); free(cnt); sendJson(s + "]}");
}
static void apiStatus() {
  String s = "{\"fw\":\"" FW_VERSION "\",\"uptime\":" + String(millis() / 1000) + ",\"time_valid\":" + (timeValid() ? "true" : "false") + ",\"epoch\":" + String(nowEpoch()) +
    ",\"rssi\":" + String(WiFi.RSSI()) + ",\"heap\":" + String(ESP.getFreeHeap()) + ",\"psram_free\":" + String(ESP.getFreePsram()) +
    ",\"fs_used\":" + String(LittleFS.usedBytes()) + ",\"fs_total\":" + String(LittleFS.totalBytes()) + ",\"ble\":{\"connected\":" + (bleConn ? "true" : "false") +
    ",\"addr\":\"" + bleAddr + "\",\"name\":\"" + bleName + "\"},\"hr_minutes\":" + String(hrN) + ",\"records\":{";
  for (int i = 0; i < M_COUNT; i++) { if (i) s += ","; s += "\"" + String(MKEY[i]) + "\":" + String(mn[i]); } s += "},\"sleep_nights\":" + String(slN) + ",\"presence_relay\":" + PresenceRelay::statusJson() + "}"; sendJson(s);
}
static void apiExport() {
  String m = server.arg("m"), fmt = server.arg("fmt"); bool csv = fmt != "json";
  server.setContentLength(CONTENT_LENGTH_UNKNOWN); server.sendHeader("Content-Disposition", "attachment; filename=\"" + (m.length() ? m : String("all")) + (csv ? ".csv" : ".json") + "\"");
  server.send(200, csv ? "text/csv" : "application/json", ""); if (csv) server.sendContent("metric,epoch_s,value\n"); else server.sendContent("[");
  bool first = true; char line[96];
  auto emit = [&](const char *k, uint32_t t, float v) { if (csv) snprintf(line, sizeof(line), "%s,%u,%.3f\n", k, t, v); else snprintf(line, sizeof(line), "%s{\"m\":\"%s\",\"t\":%u,\"v\":%.3f}", first ? "" : ",", k, t, v); first = false; server.sendContent(line); };
  if (!m.length() || m == "hr") for (size_t j = 0; j < hrN; j++) emit("hr", hr[j].minute * 60, hr[j].avg);
  for (int i = 0; i < M_COUNT; i++) if (!m.length() || m == MKEY[i]) for (size_t j = 0; j < mn[i]; j++) emit(MKEY[i], mr[i][j].ts, mr[i][j].v);
  if (!m.length() || m == "sleep") for (size_t j = 0; j < slN; j++) emit("sleep_min", sl[j].end, sl[j].total);
  if (!csv) server.sendContent("]"); server.sendContent("");
}
static void apiHealth() {
  if (!authed()) { server.send(401, "application/json", "{\"ok\":false,\"error\":\"unauthorized\"}"); return; }
  if (!server.hasArg("plain")) { server.send(400, "application/json", "{\"ok\":false,\"error\":\"empty body\"}"); return; }
  const String &body = server.arg("plain");
  if (body.length() > 3000000) { server.send(413, "application/json", "{\"ok\":false,\"error\":\"payload too large: export a shorter period\"}"); return; }
  File lp = LittleFS.open("/last_payload.txt", "w"); if (lp) { lp.write((const uint8_t *)body.c_str(), min((size_t)6000, (size_t)body.length())); lp.close(); }   // for verifying the real format
  JsonDocument filter; filter["data"]["metrics"] = true; JsonDocument doc;
  DeserializationError e = deserializeJson(doc, body, DeserializationOption::Filter(filter));
  if (e) { server.send(400, "application/json", String("{\"ok\":false,\"error\":\"json: ") + e.c_str() + "\"}"); return; }
  Result r; handlePayload(doc, r);
  Serial.printf("[HAE] metrics=%d stored=%d skipped=%d %s\n", r.metrics, r.stored, r.skipped, r.note.c_str());
  sendJson("{\"ok\":true,\"metrics\":" + String(r.metrics) + ",\"stored\":" + String(r.stored) + ",\"skipped\":" + String(r.skipped) + ",\"note\":\"" + r.note + "\"}");
}
// ---- injury records: one JSON document {ver, rev, items:[...]} stored in LittleFS (atomic tmp+rename)
static void apiInjGet() { File f = LittleFS.open("/injuries.json", "r"); server.sendHeader("Cache-Control", "no-store"); if (!f) { server.send(200, "application/json", "{\"ver\":1,\"items\":[]}"); return; } server.streamFile(f, "application/json"); f.close(); }
static void apiInjPut() {
  if (!server.hasArg("plain")) { server.send(400, "application/json", "{\"ok\":false,\"error\":\"empty\"}"); return; }
  const String &b = server.arg("plain");
  if (b.length() > 262144) { server.send(413, "application/json", "{\"ok\":false,\"error\":\"too large\"}"); return; }
  JsonDocument d; DeserializationError e = deserializeJson(d, b);                       // validate before replacing the stored copy
  if (e || !d["items"].is<JsonArrayConst>()) { server.send(400, "application/json", "{\"ok\":false,\"error\":\"invalid\"}"); return; }
  File t = LittleFS.open("/injuries.tmp", "w"); if (!t) { server.send(500, "application/json", "{\"ok\":false}"); return; }
  t.write((const uint8_t *)b.c_str(), b.length()); t.close();
  LittleFS.remove("/injuries.bak"); if (LittleFS.exists("/injuries.json")) LittleFS.rename("/injuries.json", "/injuries.bak");
  LittleFS.rename("/injuries.tmp", "/injuries.json");
  sendJson("{\"ok\":true}");
}
static void apiLastPayload() { if (!authed()) { server.send(401, "application/json", "{\"error\":\"unauthorized\"}"); return; } File f = LittleFS.open("/last_payload.txt", "r"); if (!f) { server.send(404, "text/plain", "none yet"); return; } server.streamFile(f, "text/plain"); f.close(); }

// ------------------------------------------------------------------ authenticated Wi-Fi firmware OTA
// POST multipart form with one field "firmware" containing PlatformIO firmware.bin.
// Requires two OTA application partitions (see partitions.csv). Never formats LittleFS.
static bool otaAuthorized = false, otaFailed = false, otaStarted = false, otaCompleted = false;
static String otaFailure;
static size_t otaWritten = 0;
static uint32_t otaRebootAt = 0;

static void apiOtaStatus() {
  if (!authed()) { server.send(401, "application/json", "{\"ok\":false,\"error\":\"unauthorized\"}"); return; }
  const esp_partition_t *running = esp_ota_get_running_partition();
  const esp_partition_t *next = esp_ota_get_next_update_partition(NULL);
  String s = "{\"ok\":true,\"fw\":\"" FW_VERSION "\",\"ota_ready\":";
  s += next ? "true" : "false";
  s += ",\"current_slot\":\"" + String(running ? running->label : "unknown") + "\"";
  s += ",\"next_slot\":\"" + String(next ? next->label : "none") + "\"";
  s += ",\"max_binary_bytes\":" + String(next ? next->size : 0) + "}";
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", s);
}
static void otaFail(const char *msg) {
  if (!otaFailed) otaFailure = msg;
  otaFailed = true;
  if (otaStarted) { Update.abort(); otaStarted = false; }
}
static void apiOtaUpload() {
  HTTPUpload &u = server.upload();
  if (u.status == UPLOAD_FILE_START) {
    otaAuthorized = authed(); otaFailed = false; otaStarted = false; otaCompleted = false;
    otaFailure = ""; otaWritten = 0;
    if (!otaAuthorized) { otaFail("unauthorized"); return; }
    if (u.name != "firmware" || !u.filename.endsWith(".bin")) {
      otaFail("Choose a compiled firmware.bin file, not a ZIP or filesystem image"); return;
    }
    if (!esp_ota_get_next_update_partition(NULL)) { otaFail("No OTA partition available"); return; }
    // Open the inactive OTA app partition, never LittleFS. Use final checksum validation.
    if (!Update.begin(UPDATE_SIZE_UNKNOWN, U_FLASH)) { otaFail("Unable to begin firmware update"); return; }
    otaStarted = true;
  } else if (u.status == UPLOAD_FILE_WRITE) {
    if (!otaAuthorized || otaFailed || !otaStarted) return;
    if (otaWritten == 0 && (!u.currentSize || u.buf[0] != 0xE9)) {
      otaFail("Not a valid ESP32 firmware image (magic byte)"); return;
    }
    if (Update.write(u.buf, u.currentSize) != u.currentSize) {
      otaFail("Firmware write failed or image is larger than OTA slot"); return;
    }
    otaWritten += u.currentSize;
  } else if (u.status == UPLOAD_FILE_END) {
    if (!otaAuthorized || otaFailed || !otaStarted) return;
    if (otaWritten < 65536) { otaFail("Firmware image unexpectedly small"); return; }
    if (!Update.end(true)) { otaFail("Firmware validation failed; previous firmware remains active"); return; }
    otaStarted = false; otaCompleted = true;
    Serial.printf("[OTA] Firmware validated: %u bytes. Boot switch pending.\n", (unsigned)otaWritten);
  } else if (u.status == UPLOAD_FILE_ABORTED) {
    otaFail("Upload interrupted");
  }
}
static void apiOtaFinish() {
  if (!otaAuthorized || !authed()) { server.send(401, "application/json", "{\"ok\":false,\"error\":\"unauthorized\"}"); return; }
  if (otaFailed || otaStarted || !otaCompleted || otaWritten < 65536) {
    if (otaStarted) { Update.abort(); otaStarted = false; }
    String why = otaFailure.length() ? otaFailure : String("Incomplete upload");
    server.send(400, "application/json", "{\"ok\":false,\"error\":\"" + why + "\"}");
    return;
  }
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", "{\"ok\":true,\"message\":\"Firmware written and validated; restarting\"}");
  otaCompleted = false; otaAuthorized = false;
  otaRebootAt = millis() + 2200;
}

// Serve only public UI files. Do NOT expose the filesystem root: it also contains
// private /injuries.json, /last_payload.txt, and physiological history files.
static void serveHudStatic() {
  String p = server.uri();
  if (p == "/") p = "/index.html";
  // These additions are embedded in firmware: no LittleFS overwrite needed.
  if (p == "/hud_idle.js") {
    server.sendHeader("Cache-Control", "no-store");
    server.send_P(200, "application/javascript", HEALTH_HUD_IDLE_JS);
    return;
  }
  if (p == "/hud_settings.js") {
    server.sendHeader("Cache-Control", "no-store");
    server.send_P(200, "application/javascript", HEALTH_HUD_SETTINGS_JS);
    return;
  }
  bool publicRoot = p == "/index.html" || p == "/config.js" || p == "/hud.js" ||
                    p == "/hud.css" || p == "/pages.js" || p == "/injuries.js" || p == "/overview_ext.js";
  bool publicAsset = p.startsWith("/assets/");
  if ((!publicRoot && !publicAsset) || p.indexOf("..") >= 0 ||
      p.indexOf('%') >= 0 || p.indexOf('\\') >= 0) {
    server.send(404, "text/plain", "not found"); return;
  }
  File f = LittleFS.open(p, "r");
  if (!f || f.isDirectory()) {
    if (f) f.close();
    server.send(404, "text/plain", "UI file missing; run pio run -t uploadfs"); return;
  }
  // Inject the optional UX upgrade into the original HTML at serve-time,
  // while leaving every file in LittleFS intact (including patient history).
  if (p == "/index.html") {
    String page = f.readString(); f.close();
    if (page.indexOf("</body>") < 0) {
      server.send(500, "text/plain", "invalid UI index.html"); return;
    }
    page.replace("src=\"hud.js\"", "src=\"hud.js?v=073\"");
    if (page.indexOf("/hud_idle.js") < 0) page.replace("</body>", "<script src=\"/hud_idle.js?v=073\"></script></body>");
    page.replace("</body>", "<script src=\"/hud_settings.js?v=073\"></script></body>");
    page.replace("Health HUD v0.7.1", "Health HUD v0.7.3");
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "text/html", page);
    return;
  }
  // The original canvas render loop is throttled while the idle screen is up.
  // Only a temporary in-memory transform of the served JS is made.
  if (p == "/hud.js") {
    String js = f.readString(); f.close();
    const String orig = "var now=Date.now();stepClock(now);";
    if (js.indexOf("window.HUD_IDLE_ACTIVE") < 0 && js.indexOf(orig) >= 0)
      js.replace(orig, "if(window.HUD_IDLE_ACTIVE){setTimeout(function(){window.requestAnimationFrame(frame);},1000);return;}var now=Date.now();stepClock(now);");
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "application/javascript", js);
    return;
  }
  String mime = "application/octet-stream";
  if (p.endsWith(".html")) mime = "text/html";
  else if (p.endsWith(".js")) mime = "application/javascript";
  else if (p.endsWith(".css")) mime = "text/css";
  else if (p.endsWith(".json")) mime = "application/json";
  else if (p.endsWith(".png")) mime = "image/png";
  else if (p.endsWith(".jpg") || p.endsWith(".jpeg")) mime = "image/jpeg";
  else if (p.endsWith(".svg")) mime = "image/svg+xml";
  server.sendHeader("Cache-Control", "max-age=120");
  server.streamFile(f, mime); f.close();
}

// ------------------------------------------------------------------ setup / loop
static uint32_t wifiDownSince = 0;
static void wifiEnsure() {
  if (WiFi.status() == WL_CONNECTED) { wifiDownSince = 0; return; }
  if (!wifiDownSince) wifiDownSince = millis();
  static uint32_t lastTry = 0; if (millis() - lastTry > 10000) { lastTry = millis(); WiFi.disconnect(); WiFi.begin(WIFI_SSID, WIFI_PASS); }
  if (millis() - wifiDownSince > 600000UL) ESP.restart();   // no Wi-Fi for 10 min: reboot
}
void setup() {
  Serial.begin(115200); delay(300); Serial.println("\nHealth HUD " FW_VERSION);
  if (!LittleFS.begin(false, "/littlefs", 10, "littlefs")) Serial.println("LittleFS mount failed");
  hrLoad(); metricsLoad(); sleepLoad(); Serial.printf("loaded: hr=%u minutes, sleep=%u nights\n", (unsigned)hrN, (unsigned)slN);
  WiFi.mode(WIFI_STA); WiFi.setHostname(HOSTNAME); WiFi.setAutoReconnect(true); WiFi.begin(WIFI_SSID, WIFI_PASS);
  uint32_t t0 = millis(); while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) delay(250);
  Serial.printf("WiFi %s  IP %s\n", WiFi.status() == WL_CONNECTED ? "ok" : "FAILED (will keep retrying)", WiFi.localIP().toString().c_str());
  configTzTime(TZ_INFO, NTP_SERVER); MDNS.begin(HOSTNAME);
  NimBLEDevice::init("HealthHUD"); NimBLEScan *sc = NimBLEDevice::getScan(); sc->setAdvertisedDeviceCallbacks(&scanCB); sc->setActiveScan(true); sc->setInterval(100); sc->setWindow(80);
  const char *hdrs[] = {"X-HUD-Token", "Authorization"}; server.collectHeaders(hdrs, 2);
  server.on("/api/ota/status", HTTP_GET, apiOtaStatus);
  server.on("/api/ota", HTTP_POST, apiOtaFinish, apiOtaUpload);
  server.on("/api/live", HTTP_GET, apiLive); server.on("/api/latest", HTTP_GET, apiLatest); server.on("/api/history", HTTP_GET, apiHistory);
  server.on("/api/status", HTTP_GET, apiStatus); server.on("/api/export", HTTP_GET, apiExport); server.on("/api/health", HTTP_POST, apiHealth); server.on("/api/last_payload", HTTP_GET, apiLastPayload); server.on("/api/injuries", HTTP_GET, apiInjGet); server.on("/api/injuries", HTTP_PUT, apiInjPut); server.on("/api/injuries", HTTP_POST, apiInjPut);
  server.onNotFound(serveHudStatic);
  server.begin(); Serial.println("HTTP server started");
  PresenceRelay::begin();
}
void loop() {
  if (otaRebootAt && (int32_t)(millis() - otaRebootAt) >= 0) { hrFlush(true); ESP.restart(); }
  server.handleClient(); wifiEnsure(); bleLoop(); hrFlush(false);
  static uint32_t lastStale = 0; if (millis() - lastStale > 2000) { lastStale = millis(); if (liveMs && millis() - liveMs > 20000 && !bleConn) { /* keep last value; UI shows STALE from age_s */ } }
  delay(2);
}
