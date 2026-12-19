# Node firmware

Firmware for the two ATOM node types, revision `2.0.0`. Source: `nodes/source/`.

| File | Role |
| --- | --- |
| `SynthNode.h` | Whole node implementation (setup AP, Wi-Fi, TLS-PSK link, camera, display, OTA) |
| `app.ino` | Entry point: `#define IS_CAM 1`, include `SynthNode.h`, call `nodeSetup()` / `nodeLoop()` |
| `partitions.csv` | Custom partition table for 8 MiB flash |

`IS_CAM 1` builds the **AtomS3R-CAM** node (GC0308 sensor, type `C`, model name `C126-CAM`). `IS_CAM 0` builds the **AtomS3R display** node (M5GFX 0.3.1, type `D`, model name `C126`).

## Build

Settings used: Arduino-ESP32 2.0.17, board *ESP32S3 Dev Module*, 8 MB flash, QIO, OPI-PSRAM, hardware CDC, 240 MHz, with `partitions.csv` as the partition scheme. Put the three files in an Arduino sketch folder named `app`; change the `IS_CAM` define in `app.ino` to select the variant. The display variant needs the M5GFX 0.3.1 library. The camera code uses `esp32-camera`, which is part of the Arduino-ESP32 core (ESP-IDF 4.4.7).

The images produced by a plain build are **not** suitable for direct USB upload: they contain no device key. The hub produces the personalized image.

## Images in `nodes/`

`nodes/C.image` (camera) and `nodes/D.image` (display) are complete 8 MiB-layout flash images up to the end of the app, with this layout:

| Offset | Content |
| --- | --- |
| `0x0000` | Bootloader |
| `0x8000` | Partition table |
| `0x9000` | `synth` partition, 4 KiB, left at `0xFF` in the shipped image |
| `0x10000` | Application (this is what an OTA update sends) |

`src/nodehash.cjs` pins the SHA-256 of both files; the hub refuses to use a modified image. When exporting a USB file the hub copies the image, checks that `0x9000..0xE000` is still all `0xFF`, writes the personalization record at `0x9000`, and saves the result as `SYNTH-<model>-<first six ID characters>.bin` in the downloads folder. The images in `nodes/` can be rebuilt from `nodes/source/` with the settings above; pinning means a rebuilt image also needs its hash updated in `src/nodehash.cjs`.

### Partition table

| Name | Type | Offset | Size |
| --- | --- | --- | --- |
| `synth` | `0x40`/`0x01` | `0x9000` | `0x1000` |
| `nvs` | data/nvs | `0xA000` | `0x4000` |
| `otadata` | data/ota | `0xE000` | `0x2000` |
| `app0` | app/ota_0 | `0x10000` | `0x300000` |
| `app1` | app/ota_1 | `0x310000` | `0x300000` |
| `coredump` | data/coredump | `0x7F0000` | `0x10000` |

### Personalization record

The `synth` partition holds one fixed 108-byte record, written once by the hub for each device (ASCII):

| Bytes | Field |
| --- | --- |
| 8 | magic `SYNTHM52` |
| 1 | kind: `C` (camera) or `D` (display) |
| 16 + NUL | device ID (hex); also the TLS-PSK identity |
| 64 + NUL | pre-shared key (hex, 32 random bytes) |
| 16 + NUL | setup access point password (hex) |

The node refuses to start (`NO KEY`) if the magic, kind or character classes do not match its build. Its setup access point is named `SYNTH-<kind>-<first six ID characters>`; Wi-Fi credentials for the hotspot are stored separately in NVS (namespace `synth`, key `wifi`) and are not part of the record or of the hub's device file.

## Behaviour

- **No saved Wi-Fi**: opens the setup access point (WPA2, channel 6, one client) for ten minutes and, once a client has an address, connects to the hub at that client's IP on port 37856 to receive the hotspot name and password (`NET`). It reboots after saving.
- **Saved Wi-Fi**: joins the hotspot and dials its gateway on TCP 37856 over TLS 1.2 with the PSK cipher `PSK-AES128-GCM-SHA256`, retrying every 2.2 s. If the Wi-Fi is lost for 60 s the setup access point opens once more.
- **Link protocol** (line-based, over TLS-PSK): the node sends `HI 2 <kind> <PAIR|RUN> <revision> <rssi> <uptime>`; the hub sends `PING` (answer `OK <rssi> <uptime>`), `NET <ssid-len> <pw-len>` (setup only), `UPDATE <size> <sha256>` (run mode) and, for cameras, `VIEW <width> <quality>` (answer `J <len> <rssi> <uptime>` plus JPEG bytes). The node closes the link after 16 s without a command.
- **Camera**: GC0308 via the ESP32-S3 camera interface, RGB565 in PSRAM converted to JPEG in software; widths 320 or 640, JPEG quality 40-85 accepted (the UI offers 45-85); frames over 200,000 bytes are rejected. GPIO 18 switches the camera power rail and its indicator; the sensor is powered down 4.5 s after the last `VIEW`. Pin map follows the M5Stack C126-CAM schematic.
- **Display**: shows status lines (`SETUP`, `PAIR`, `WLAN`, `HUB`, `ONLINE`, `WAIT`, `UPDATE`, ...) and the IP address.
- **OTA**: `UPDATE` streams an app image of 64 KiB to 3 MiB into the inactive OTA slot, computing SHA-256 while writing. Only if the hash matches the announced value and `Update.end` succeeds does the node reply `DONE` and restart into the new slot. A failed transfer is aborted and leaves the running slot in place. There is no rollback after later boot problems.

## Not verified on hardware

The node behaviour above is taken from the source. It has not been verified on real AtomS3R-CAM or AtomS3R-display devices, including sensor start, power, hotspot joining, OTA and firmware start. The hub side was exercised only with simulated nodes.
