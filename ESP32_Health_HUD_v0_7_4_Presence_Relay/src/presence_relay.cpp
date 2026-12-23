#include "presence_relay.h"
#include "presence_config.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <PubSubClient.h>
#include <time.h>

// Bundle is generated from public root CAs; no certificate verification bypass.
#include "presence_roots.h"

namespace PresenceRelay {
static WiFiClientSecure tls;
static PubSubClient mqtt(tls);
static volatile bool online = false;
static volatile int8_t desired = -1, delivered = -1;
static volatile int lastLocalHttp = 0;
static volatile uint32_t lastCloudMs = 0, lastDeliveryMs = 0;
static bool enabled = false;
static TaskHandle_t taskHandle = nullptr;
static String topic, getTopic;

static void onMessage(char *receivedTopic, byte *payload, unsigned int n) {
  if (topic != receivedTopic || n != 1 || (payload[0] != '0' && payload[0] != '1')) return;
  desired = payload[0] - '0';
  lastCloudMs = millis();
}

static void relayTask(void *) {
  tls.setCACert(PRESENCE_ROOTS);
  tls.setTimeout(5000);
  mqtt.setServer("io.adafruit.com", 8883);
  mqtt.setCallback(onMessage);
  mqtt.setKeepAlive(45);
  mqtt.setSocketTimeout(5);
  mqtt.setBufferSize(160);
  uint32_t lastConnect = 0, lastPost = 0;
  for (;;) {
    if (WiFi.status() != WL_CONNECTED || time(nullptr) < 1700000000) {
      if (mqtt.connected()) mqtt.disconnect();
      online = false;
      desired = -1;
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }
    uint32_t now = millis();
    if (!mqtt.connected()) {
      online = false;
      desired = -1; // wait for the broker's current value before forwarding
      if ((uint32_t)(now - lastConnect) >= 15000 || !lastConnect) {
        lastConnect = now ? now : 1;
        char clientId[32];
        snprintf(clientId, sizeof(clientId), "healthhud-%06lX", (unsigned long)(ESP.getEfuseMac() & 0xFFFFFF));
        if (mqtt.connect(clientId, PRESENCE_AIO_USER, PRESENCE_AIO_KEY)) {
          delivered = -1;
          if (mqtt.subscribe(topic.c_str()) && mqtt.publish(getTopic.c_str(), "")) {
            // Re-fetch last value on each reconnect; also reapply if the Vinyl ESP restarted.
            online = true;
          } else mqtt.disconnect();
        }
      }
    } else {
      online = true;
      if (!mqtt.loop()) { online = false; desired = -1; }
    }
    now = millis();
    const int8_t state = desired;
    if (online && state >= 0 && state != delivered && ((uint32_t)(now - lastPost) >= 5000 || !lastPost)) {
      lastPost = now ? now : 1;
      WiFiClient local;
      HTTPClient http;
      const String url = String("http://") + VINYL_STUDIO_HOST + "/api/spotify/presence?home=" + String((int)state);
      if (http.begin(local, url)) {
        http.setConnectTimeout(2000);
        http.setTimeout(3000);
        lastLocalHttp = http.POST("");
        http.end();
        if (lastLocalHttp == 200) {
          delivered = state;
          lastDeliveryMs = millis();
        }
      } else lastLocalHttp = -1;
    }
    vTaskDelay(pdMS_TO_TICKS(100));
  }
}

void begin() {
  enabled = String(PRESENCE_AIO_KEY) != "PASTE_YOUR_ADAFRUIT_IO_KEY_HERE" &&
            strlen(PRESENCE_AIO_KEY) > 15 && strlen(PRESENCE_AIO_USER) > 0;
  if (!enabled) { Serial.println("[Presence] Disabled: configure presence_config.h"); return; }
  topic = String(PRESENCE_AIO_USER) + "/feeds/" + PRESENCE_FEED_KEY;
  getTopic = topic + "/get";
  if (xTaskCreatePinnedToCore(relayTask, "hud_presence", 12288, nullptr, 1, &taskHandle, 1) != pdPASS)
    Serial.println("[Presence] Unable to create relay task");
}

String statusJson() {
  String s = "{\"configured\":";
  s += (enabled && taskHandle) ? "true" : "false";
  s += ",\"cloud_connected\":";
  s += online ? "true" : "false";
  s += ",\"desired_home\":";
  s += desired < 0 ? "null" : (desired ? "true" : "false");
  s += ",\"delivered_home\":";
  s += delivered < 0 ? "null" : (delivered ? "true" : "false");
  s += ",\"local_http\":" + String(lastLocalHttp);
  s += ",\"cloud_age_ms\":";
  s += lastCloudMs ? String((uint32_t)(millis() - lastCloudMs)) : "null";
  s += ",\"delivery_age_ms\":";
  s += lastDeliveryMs ? String((uint32_t)(millis() - lastDeliveryMs)) : "null";
  return s + "}";
}
}
