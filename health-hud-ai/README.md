# Health HUD AI v0.1.0

Local desktop MCP plugin for the ESP32 Health HUD. Requires the ChatGPT desktop host with local MCP execution enabled, macOS Python 3 (`/usr/bin/python3`, typically provided by Xcode Command Line Tools), and trusted Wi-Fi where `http://healthhud.local` resolves. No pip packages or cloud server. Account installation alone does not grant local network access. No credentials are included.

1. Install/select the private plugin in a compatible desktop host and allow local execution if prompted.
2. Check `http://healthhud.local/api/injuries` in a browser on your Mac. Do not share the response publicly. Keep the ESP32 on and on trusted Wi-Fi.
3. In chat, ask Health HUD AI to check its connection. Then search an anatomical area and list existing injuries. Only proceed if these reads work.
4. Back up injuries using the website's Injuries > Backup > Export. Finish and close all other injury editors before confirming a preview. The bridge reads current records, prepares a change, requires explicit review and checks for differences immediately before PUT. Legacy firmware lacks atomic compare-and-swap: simultaneous editing can still overwrite a change. It then re-reads the entire document and reports success only on a match. If a write outcome is uncertain, inspect current records before attempting another write.
5. Reload the iPad website, open Injuries, then return to Overview. Mac v0.1.4 only imports injuries manually; re-export/import to update it. Automatic screen polling is not implemented yet.

The legacy injury API in v0.7.3 is unauthenticated and uses HTTP. Do not expose it to public networks or use it on untrusted Wi-Fi. Future remote access requires an authenticated gateway, a safer atomic record API, and display-side synchronization. This package does not modify ESP32 or Mac firmware/software. Health data remains on the ESP32 except for records requested in chat; previews are held in process memory for 15 minutes. It is a symptom log, not a medical diagnosis or treatment tool.
