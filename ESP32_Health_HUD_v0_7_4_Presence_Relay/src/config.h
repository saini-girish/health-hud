// ESP32 Health HUD - firmware settings. EDIT THIS FILE before building.
#pragma once

// ---- Wi-Fi (2.4 GHz only) ----
#define WIFI_SSID "YOUR_2_4_GHZ_WIFI"
#define WIFI_PASS ""
#define HOSTNAME       "healthhud"          // reachable as http://healthhud.local

// ---- Security: Health Auto Export must send this token (header X-HUD-Token) ----
// Use a long random string. Never reuse a real password.
#define HUD_TOKEN "REPLACE_WITH_A_LONG_RANDOM_TOKEN"

// ---- Heart-rate strap (BLE Heart Rate Service 0x180D / characteristic 0x2A37) ----
// Leave both empty to connect to the first device advertising 0x180D.
// Preferred: set the strap's BLE address (lowercase, e.g. "aa:bb:cc:dd:ee:ff"), found in the serial log.
#define HR_DEVICE_ADDR ""
#define HR_NAME_HINT ""              // substring of the advertised name

// ---- Time ----
// POSIX TZ string. Eastern Canada/US:
#define TZ_INFO        "EST5EDT,M3.2.0,M11.1.0"
#define NTP_SERVER     "pool.ntp.org"       // only external connection; used for the clock

// ---- Storage limits ----
#define HR_RETENTION_DAYS   90              // per-minute HR summaries (8 bytes each)
#define METRIC_MAX_RECORDS  20000           // per metric (12 B each in file)
#define HR_FLUSH_SECONDS    600             // flash write batching (wear protection)
