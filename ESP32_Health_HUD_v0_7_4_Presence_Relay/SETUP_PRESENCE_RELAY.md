# Health HUD v0.7.4 — Vinyl Light Studio home presence relay

The Health HUD ESP32-S3 subscribes to the private Adafruit IO feed
`YOUR_ADAFRUIT_USERNAME/feeds/vinyl-home-presence` over verified TLS (port 8883). The iPhone
posts `1` when arriving home and `0` when leaving. Health HUD forwards the
last value to the Vinyl Light Studio ESP32 at `YOUR_VINYL_HOST` by local HTTP.
It asks Adafruit IO to resend the latest feed value after every reconnect.
Only the one-bit home/away value goes to Adafruit IO. No health records or BLE
data are transmitted to it.

This is source code, **not a compiled firmware.bin**. It has not been compiled
or tested on the physical devices. Build on your Mac and check the 1.5 MiB OTA
limit before uploading. There is no need to change the Vinyl Light Studio
firmware if its `/api/spotify/presence` route from v1.0t is installed.

## 1. Back up Health HUD

1. While on your home Wi-Fi, save `http://healthhud.local/api/export?fmt=json`
   to your Mac. Keep the file private: it contains your health history.
2. Save `http://healthhud.local/api/injuries` to your Mac.
3. Record the counts from `http://healthhud.local/api/status`.
4. Do not run `uploadfs`, `erase`, or `erase_flash` with this release. For an existing installation, OTA updates the firmware only. The partition layout is unchanged. This release includes a sanitized website for fresh installs.

## 2. Configure and build on your Mac

1. Extract this ZIP into a new folder. Copy **only** `src/config.h` from your
   working Health HUD v0.7.3 folder into this new project's `src/config.h`.
   This retains your existing Wi-Fi, Health Auto Export token, and BLE settings.
2. Open the new project's `src/presence_config.h`. Replace
   `PASTE_YOUR_ADAFRUIT_IO_KEY_HERE` with the **AIO key** displayed in your
   Adafruit IO account. Keep the quotation marks. Do not share this file or
   the key. Set the username to your own Adafruit IO username. The default feed key is
   `vinyl-home-presence`.
3. Confirm Vinyl Light Studio's IP is still `YOUR_VINYL_HOST`. If it changed,
   edit `VINYL_STUDIO_HOST` in `src/presence_config.h`. A DHCP reservation for
   Vinyl Light Studio on the router will keep this address stable.
4. Open Terminal and `cd` into this new project folder. Run:

   ```bash
   ~/.platformio/penv/bin/pio run -e fnk0099
   ```

5. Confirm `SUCCESS`, and check `.pio/build/fnk0099/firmware.bin` is **at most
   1,572,864 bytes**. If the build fails or is too large, do not upload it.

## 3. Install firmware only, by Health HUD OTA

1. On trusted home Wi-Fi, open `http://healthhud.local/` and choose **Settings**.
2. Enter your existing `HUD_TOKEN` from `src/config.h`, then click
   **VERIFY OTA ACCESS**. It must show an available next OTA partition.
3. Select the new project's `.pio/build/fnk0099/firmware.bin` and click
   **INSTALL FIRMWARE**. Keep the board powered until it restarts.
4. Open `http://healthhud.local/api/status`. Confirm `fw` is `0.7.4`, the
   original health-record counts remain, and `presence_relay.configured` is
   `true`. `cloud_connected` should become `true` after Wi-Fi, time, and TLS
   connect. With the feed's initial value `0`, `desired_home` and
   `delivered_home` should become `false` and `local_http` should be `200`.

## 4. Set up the iPhone automations

Use the same URL in both automations:

`https://io.adafruit.com/api/v2/YOUR_ADAFRUIT_USERNAME/feeds/vinyl-home-presence/data`

For each automation in **Shortcuts → Automation**, choose a location trigger
for your home, **Run Immediately**, and **Get Contents of URL**:

| Trigger | Method | Request Body → Form | Header |
|---|---|---|---|
| Arrive at Home | POST | `value` = `1` | `X-AIO-Key` = your private AIO key |
| Leave Home | POST | `value` = `0` | `X-AIO-Key` = your private AIO key |

To assemble the action: add a **URL** action with the URL above, then add
**Get Contents of URL**, tap its options, set **Method: POST**, set
**Request Body: Form** and add one field named `value` with the value shown in
the table. Under **Headers**, add `X-AIO-Key` and paste the key. Test each
automation manually and confirm the feed shows the new value before relying
on the location trigger. Keep the Shortcuts private because they contain the
key. The key belongs in the header, not in the URL.

## 5. Verify both directions

1. In Adafruit IO, use **Add Data** to set `1` temporarily. Within a few
   seconds, Health HUD `/api/status` should show `desired_home: true`, then
   `delivered_home: true` and `local_http: 200`.
2. Visit `http://YOUR_VINYL_HOST/api/spotify/status` and check that its home
   presence reflects `1`. Spotify is allowed to poll if it is paired.
3. Set `0` in the feed. Confirm Health HUD shows both fields `false`, then
   Vinyl Light Studio stops Spotify polling.
4. Leave the feed at the correct state for where you actually are.

If `cloud_connected` never becomes true, check Wi-Fi, the valid clock, the AIO
key, and the TLS CA chain. The firmware does **not** disable certificate
verification. If `local_http` is not 200, check Vinyl's IP and its presence
endpoint. A location automation may fail to run if iOS location permissions or
network access are unavailable. The last successful home/away state remains
in the feed and on Vinyl Light Studio until a new value arrives.

This release only modifies the Health HUD firmware application. It retains
the v0.7.3 LittleFS partition layout and does not rewrite health data. A
firmware OTA is still a real device update: keep the known working v0.7.3
project and a USB cable for recovery if the build or runtime misbehaves.
