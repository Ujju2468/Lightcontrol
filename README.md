# Lumen: own app + own ESP32 firmware (no WLED, no cloud)

## 1. Get the builds
Push to GitHub -> Actions tab -> download `lumen-apk` (phone app) and `lumen-firmware` (ESP32 binaries).
If the firmware job fails, paste the error log to Claude.

## 2. Move off WLED (do in this order)
1. Phone on the same Wi-Fi as the ESP32 running WLED. Install the Lumen APK.
2. Lumen > Settings > **Import from WLED**: enter the WLED IP. This reads LED count, GPIO pin, color order and your presets (read-only).
3. Flash Lumen firmware by USB: install PlatformIO (VS Code), open `firmware/`, pick `esp32` (or `esp32c3`), Upload.
4. Join Wi-Fi **Lumen-Setup** (password `lumen1234`) > Lumen > Settings > **First-time Wi-Fi** > Send. It shows the new IP.
5. Rejoin home Wi-Fi > Settings > Connect > **Save to device** (applies the imported LED settings; device restarts).
6. Delete WLED.

## Device API (HTTP + JSON, port 80)
- `GET/POST /api/state` {on, bri, fx, sx, ix, colors:["#RRGGBB" x3]}
- `GET /api/fx` effect names, `POST /api/config` {name, leds, pin, order}, `POST /api/wifi` {ssid, pass}, `POST /api/reboot`

## UDP realtime (for the Android TV ambilight app)
Port 4210. Packet: `'L'`, timeout seconds (0 = 2 s), start index (2 bytes, big-endian), then R,G,B per LED.
While packets arrive, effects pause; 2 s after the last packet the effect resumes. Wi-Fi sleep is off for low latency.
