# Health HUD

Health HUD is a local wellness dashboard for an ESP32-S3 and a browser, with a macOS wallpaper companion and a local desktop plugin. The browser dashboard shows heart rate, synced wellness metrics, trends, and an interactive anatomy and injury log. Future release is hoped to include a force sensor using the wearable for punches during boxing.

| Component | Version | Open or install |
|---|---|---|
| Offline demo | Based on 0.7.4 | Open `docs/index.html` in a browser. The simulated metrics and fictional injury are built in. Injury edits reset when you reload. |
| ESP32 firmware and local web dashboard | 0.7.4 | Open `ESP32_Health_HUD_v0_7_4_Presence_Relay/platformio.ini` as a PlatformIO project. The device website is in its `data/` folder. |
| Mac desktop companion | 0.1.4 | Open `HealthHUD_Mac_Desktop_v0_1_4/HealthHUDMac.xcodeproj` in Xcode. Select My Mac and Run. |
| Local Health HUD AI app | 0.1.0 | Follow `health-hud-ai/README.md` using a compatible ChatGPT desktop host with local MCP execution. |

## Set up the ESP32

1. Use the configured Freenove FNK0099 ESP32-S3 N16R8 board profile. In `src/config.h`, set 2.4 GHz Wi-Fi, a unique HTTP ingest token, and optional BLE strap settings. Keep those values out of Git.
2. Run `pio run -e fnk0099`. For a fresh device, connect over USB and use `pio run -e fnk0099 -t upload` and `pio run -e fnk0099 -t uploadfs` for the firmware and the website. Uploading the LittleFS image on a device already in use replaces its filesystem, including stored records.
3. For an existing installation, back up data and follow `SETUP_PRESENCE_RELAY.md` for the firmware-only OTA path. The presence relay is optional and is disabled until configured.
4. Open `http://healthhud.local/` on the same trusted local network. The local health and injury endpoints use plain HTTP. Keep them off the public internet.

## Release contents

The release copy uses generic device settings and illustrative spine graphics. The stand-alone demo uses the original dashboard tabs and bundled anatomy, with simulated readings and no device requests. Its `docs/index.html` can also serve as the entry point for a static host or GitHub Pages.

The ESP32 and Mac components ship as source. This release was not compiled or tested on physical ESP32 hardware or macOS. For anatomy credits, see [ARTWORK-ATTRIBUTION.md](ARTWORK-ATTRIBUTION.md).
