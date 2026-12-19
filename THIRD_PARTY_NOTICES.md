# Third-party notices

This repository is licensed under Apache-2.0 (see `LICENSE`). It contains the following third-party components. Their license texts are in `licenses/`.

## Linked into the node firmware (`nodes/C.image`, `nodes/D.image`)

The node application source is in `nodes/source/`. The images were built against these upstream versions.

| Component | Version | License | Source |
| --- | --- | --- | --- |
| Arduino-ESP32 (Espressif) | 2.0.17 | LGPL-2.1 (`licenses/arduino-esp32-2.0.17.txt`) | https://github.com/espressif/arduino-esp32/tree/2.0.17 |
| ESP-IDF (Espressif), as bundled with Arduino-ESP32 2.0.17 | v4.4.7 | Apache-2.0 (`licenses/Apache-2.0.txt`) | https://github.com/espressif/esp-idf/tree/v4.4.7 |
| esp32-camera (Espressif), camera node | as bundled with the core | Apache-2.0 | https://github.com/espressif/esp32-camera |
| M5GFX (M5Stack), display node only | 0.3.1 | MIT (`licenses/M5GFX-0.3.1.txt`) | https://github.com/m5stack/M5GFX |

Other libraries bundled with the Arduino-ESP32 core (for example mbedTLS) are used under their own upstream licenses; see the upstream sources.

## Not distributed here: downloaded by the user (see docs/APPS.md)

`scripts/fetch-firmware.cjs` downloads the following files from their upstream release pages into `./firmware/` (ignored by git). They are **not** part of this repository and are not redistributed by it. Each is subject to its own license; check the upstream project before using or sharing it. The hub's catalog is `src/catalog.json`.

| Name | Version | Upstream release | License |
| --- | --- | --- | --- |
| M5Launcher | 3.1.0 | https://github.com/bmorcelli/Launcher/releases/tag/3.1.0 | see upstream |
| Find Unwelcome Devices (FUD) | v0.50b | https://github.com/thoughtfix/FUD-Firmware/releases/tag/v0.50b | see upstream |
| IRcito | v1.5.0 | https://github.com/WhippedFlunky/IRcito/releases/tag/v1.5.0 | see upstream |
| AirMouse S3 | v1.0 | https://github.com/Teapot174/AirMouseS3/releases/tag/v1.0 | see upstream |
| AI Usage (sticks3-ai-usage) | v0.3.4 | https://github.com/fcavalcantirj/sticks3-ai-usage/releases/tag/v0.3.4 | see upstream |
| TaskHub for StickS3 | v2.2.0 | https://github.com/sheepxux/Taskhub-for-StickS3/releases/tag/v2.2.0 | see upstream |

The hub communicates with the web interface of M5Launcher over HTTP; it contains none of M5Launcher's code. Product and project names belong to their respective owners; this project is not affiliated with M5Stack, Espressif or the projects above.
