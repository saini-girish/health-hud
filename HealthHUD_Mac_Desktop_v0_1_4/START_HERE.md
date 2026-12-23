# Health HUD Desktop v0.1.4 — Injury JSON Import

Built from working v0.1.3 with the same wallpaper anchoring, original heart/body artwork, energy modes, and live BLE heart rate. **No ESP32 firmware updates or filesystem upload.**

## Import injuries (without editing on the ESP32)

1. In the full ESP32 website, go to **Injuries → Backup → JSON export**. Copy the JSON and save it as a `.json` text file on your Mac, if you haven't saved it already. The exported format is `{ "ver": 1, "items": [...] }` (or an array of records). Do **not** use the Health Auto Export health-metrics JSON; that's different data.
2. Launch Health HUD Desktop v0.1.4. Click the **heart icon in the menu bar → Import Injuries JSON…**. This works while the HUD is pinned behind ordinary windows.
3. Pick your `.json` file. The body illustration should highlight **active** injury locations in red and **recovering** locations in amber. Healed/deleted records do not glow.
4. The copy is stored privately in `~/Library/Application Support/HealthHUDDesktop/injuries.json` and loaded automatically on subsequent launches. It is **never uploaded or synced back** to the ESP32. Importing again **replaces** the Mac-side copy. You can clear it with **Clear Imported Injury Markers…** in the menu.

## Anatomical accuracy / limitations

Markers use the same 321×878 Overview artwork anchor coordinates in `assets/atlas.json` from the original Health HUD, packaged as a compact `injury_anchors.js`. This is the same *approximate* Overview mapping as on the ESP32 (fine bones / small structures show as dots or ellipses; not clinically precise). Other layers and back-facing structures may show a locator on the front illustration, just as the Overview's basic hologram markers do. This Mac widget **does not** load the full layered injury editor; edit your records on the full dashboard, then re-export and import.

The importer validates the JSON format, requires injury `id` and target `t` fields, and caps file size at 2 MB. Imported notes are never displayed in the body widget. A local copy of imported records (including any notes present) is retained in Application Support until cleared.

## Installation

1. Quit the existing HUD from the menu-bar heart icon. Stop a running Xcode instance if necessary.
2. Extract the ZIP, open `HealthHUDMac.xcodeproj` in Xcode, select **My Mac**, then Run.
3. Check the menu-bar icon for **Import Injuries JSON…**. After testing, use Xcode → Product → Show Build Folder in Finder and copy the built app into Applications, replacing the older version.

## Validation

The source is syntactically checked and JSON anchors are checked against the original atlas. It has not been compiled on a physical macOS/Xcode installation in this environment. Your ESP32 and Health Auto Export setup remain unchanged.

---

# Health HUD Desktop v0.1.3 — Battery Saver (macOS 26.2)

Built from the user's working wallpaper-anchored **v0.1.2**, retaining original body scan and multi-frame heart artwork, direct Bluetooth heart-rate measurements, menu bar repositioning, and optional remote ESP32 support. No ESP32 firmware changes.

## Energy optimizations

- **Battery Saver is enabled by default.** Heart animation redraws at up to **10 frames per second** when receiving live BPM instead of unbounded 60+ FPS display-refresh painting. With no fresh BPM it redraws at only **1 FPS**.
- Optional menu bar **Power Usage** submenu: **Battery Saver (10 FPS)**, **Balanced (18 FPS)**, **Smooth (30 FPS)**. These are target repaint rates, not CPU/battery benchmarks.
- The illustrative ECG is drawn less frequently in Battery Saver mode.
- The blue body-scan sweep now uses the same throttled renderer rather than a continuously running CSS animation. Decorative ring rotation is disabled in Battery Saver/Balanced.
- WebKit is only sent updated measurements or connection changes, instead of reprocessing identical state every second.
- Remote ESP32 fallback polling is relaxed to **every 10 seconds** in Battery Saver if the strap is unavailable (6 seconds Balanced, 3 seconds Smooth).
- Bluetooth scanning uses a bounded **14-second discovery window**, and retries after **60 seconds** when the strap is out of range rather than scanning continuously. Once connected, BPM is still driven by regular Bluetooth notifications; frame limits **do not slow the sensor feed**.
- The renderer stops when macOS reports that the display is asleep; it resumes on wake. The OS can also throttle/background the app automatically.

## Update from v0.1.2

1. Quit the current Health HUD from the menu-bar heart icon. If launched by Xcode, press **Stop** in Xcode.
2. Extract this ZIP and open `HealthHUDMac.xcodeproj` in Xcode.
3. Choose **My Mac** and press **Run**. The wallpaper-pinned HUD should return to its saved position.
4. Check the **Power Usage** submenu in the heart menu-bar icon; it defaults to **Battery Saver · 10 FPS**.
5. To install standalone, Xcode → **Product → Show Build Folder in Finder → Products → Release** (or Debug if you just ran the Debug build), and copy `Health HUD Desktop.app` to Applications. Quit the previous copy first.
6. If the wallpaper HUD is behind other windows, use **Show Desktop** or move a window aside; use **Move / Resize HUD…** in the menu-bar heart icon to reposition.

## Measure real energy consumption

Open **Activity Monitor → Energy** and observe the app's **Energy Impact** over 5–10 minutes, comparing Battery Saver and Smooth modes under the same conditions. Activity Monitor → CPU can also help. Absolute savings vary by Mac, macOS, display, and GPU. Apple controls final desktop compositing.

## Limitations / verification

This was statically parsed and asset-checked in the authoring environment, **not built on a Mac with Xcode**. Send the first red error if Xcode cannot compile. The heart image remains illustrative, paced by actual BPM; the ECG is not a measured electrical tracing. A continuously visible animated display cannot have zero power cost. Stopping animation during complete occlusion would require additional macOS-specific testing; this release stops explicitly on display sleep rather than trusting wallpaper-layer occlusion reports.
