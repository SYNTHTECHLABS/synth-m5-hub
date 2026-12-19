# StickS3 (model K150)

A stick that already runs M5Launcher only needs section 3. Sections 1 and 2 are for a new or unprepared StickS3. In the hub's device overview choose **StickS3** first and open its management page. If the stick has already been overwritten, reading it again only gives you the current state, so keep old backups.

## 1. Back up the original

Finish the running read in ESP32_Flasher. For a complete dump of an unchanged stick, two files must be in the downloads folder:

| File | Start address | Length | Bytes |
| --- | --- | --- | ---: |
| `M5-A.bin` | `0x000000` | `0x400000` | 4,194,304 |
| `M5-B.bin` | `0x400000` | `0x400000` | 4,194,304 |

```bash
m5hub backup && m5hub usb
```

Or choose **Check backup** in the browser first and tap **Copy launcher** only on success. Both commands read local files and copy the launcher into the downloads folder. The USB write itself happens in the Android flasher app, never in the hub.

The hub joins the halves in address order and checks the size, the ESP32-S3 identification, the bootloader, the partition table (MD5) and the detected apps with their image checksums. A private copy with its SHA-256 is stored in `~/.synth-m5/backups/`; the original files stay untouched. Stop here if only part A exists, on a timeout, on a wrong size or on a failed check. Re-read the affected half; never pad with zeros.

The check catches many read errors. It cannot verify all payload data and does not replace a restore test. For extra assurance read the flash a second time unchanged and compare the SHA-256 of both full dumps. The backup may contain credentials. Keep a second private copy outside Termux, for example on a computer.

## 2. One-time USB setup

**This step replaces the existing firmware and partition table.** Continue only with a complete backup and a stable connection. If M5Launcher 3.1.0 is already on the right stick, skip it.

1. Check the model (K150). Connect a USB-C data cable directly between phone and stick. Hold the power button until the green LED blinks, then release.
2. In [ESP32_Flasher](https://play.google.com/store/apps/details?id=com.esp_flash.esp_flash_app) select ESP32-S3 and allow USB access. In manual download mode, automatic bootloader switching can stay off.
3. Select **one file**: `Launcher-m5stack-sticks3.bin` from the downloads folder. It is the merged image with start address `0x0`. Disable other file rows. Keep the image's flash parameters if the app offers the choice. No separate erase. Do not select a single app, a backup half or an extra partition table.
4. Write with **Flash**. Leave power, cable and app unchanged until success is reported. On an error stop and read the log. Then restart the stick and check the launcher menu.

## 3. Install the first app over Wi-Fi

1. In the launcher enable **CFG → Boot to Launcher** so the menu is easy to reach after a restart. Otherwise press the select button at the start screen.
2. Use a private, password-protected **2.4 GHz hotspot** on the phone. On the stick choose **WUI → my Network** and connect to the hotspot. Alternatively join both devices to the same private Wi-Fi. Keep the WUI open.
3. Read IP, user and WUI password from the stick. The WUI password is a separate credential; set your own under **Config → User/Pass** in the stick's web interface. M5Launcher uses unencrypted HTTP. Use it only in a trusted network.
4. In the hub either use **Search stick** (see below) or enter the IP shown on the stick together with the WUI credentials, and tap **Connect**. Before installing, check model, IP and app and confirm by typing `K150`. The WUI gives the hub no definitive model evidence. The confirmation is valid for 90 seconds.
5. As a first test choose `fud`. Wait for the stick's confirmation. The percentage refers to sending; the stick confirms completion separately. Then restart the device, select the app in the launcher and check it. For another install open the WUI and connect again.

The same Wi-Fi step in a terminal (replace the example IP with the address on the display):

```bash
m5hub connect 192.168.4.2
m5hub status
m5hub flash fud
```

The command asks for user and password interactively. The local connection expires after 15 minutes; the stick manages its own session separately. Do not open a second WUI session during an upload. Keep the phone awake and Termux open.

### Search stick and auto-connect

**Search stick** probes every host of the phone's own /24 IPv4 network(s) on port 80 for `GET /ping` and accepts only the answer `launcher-pong`. Only the first match is remembered. The probe is limited to those networks and sends no credentials.

**Auto-connect** connects to the remembered IP (searching once if that fails) with the stored WUI credentials. If none are stored it first tries the M5Launcher default credentials. After a successful login the credentials are saved in `stick-cred.json` in the state directory (mode 0600, plain text). **Forget** in the stick page deletes them. After a successful install the hub asks you to restart the stick and re-open the WUI before the next install.

## Catalog

`src/catalog.json` lists six example files. None is part of this repository; download them from the upstream pages ([docs/APPS.md](APPS.md)) or with `node scripts/fetch-firmware.cjs`.

| ID | Version | Purpose |
| --- | --- | --- |
| `launcher` | 3.1.0 | Start menu and web UI; only for the first USB setup |
| `fud` | v0.50b | Find Unwelcome Devices: passive hints about conspicuous Wi-Fi and Bluetooth signals without an extra radio module. False alarms and missed events are possible. |
| `ircito` | v1.5.0 | IR remote for your own devices. Learned keys need space in the shared NVS storage. |
| `airmouse` | v1.0 | Bluetooth mouse for your own computer or phone using the StickS3 motion sensors |
| `aiusage` | v0.3.4 | Display of AI-service usage; needs the project's separate Mac program |
| `taskhub` | v2.2.0 | Status of running agents on a Mac; needs TaskHub Host |

The two Mac services are not included. Review their permissions before use. Whether all apps fit at once depends on the current partition layout; apps can share persistent storage. For Wi-Fi transfer the hub accepts only the five catalogued apps (and your own images, see below).

## Own firmware

The **Own firmware** page (`/custom`) accepts a pure ESP32-S3 app image (no bootloader or full-flash image; at most 4 MiB for the stick, 3 MiB for a node) and installs it over Wi-Fi to the stick or to a connected ATOM. The file is fully checked (header, checksum, SHA-256), held in memory for 10 minutes, and installed only after typed confirmation (`K150` for the stick; model name and `EIGENE` for a node). The hub does not judge what such an image does.

## Other options for the StickS3

| Project | Notes |
| --- | --- |
| [UIFlow2](https://docs.m5stack.com/en/uiflow2/sticks3/program) | Official entry to your own MicroPython projects |
| [ESP-Claw](https://docs.m5stack.com/en/guide/sticks3/esp_claw) | AI terminal with device functions |
| [Xiaozhi](https://docs.m5stack.com/en/guide/sticks3/xiaozhi_voice_assistant) | Voice assistant with microphone and speaker |
| Original Flipper Zero firmware | The [Flipper hardware](https://docs.flipper.net/zero/development/hardware/schematic/) uses an STM32WB55; the firmware does not run on the ESP32-S3. |
| Bruce and NEMO | StickS3 support is documented upstream. These offensive tools are excluded from the catalog. |
| ESP32 Marauder | The official hardware list names StickC Plus and Plus 2. An official StickS3 binary could not be confirmed. |
| StickS3 Toolkit v1.0.1 | Deferred. Size and SHA-256 of the published merged image differ from the values in its `fw-meta.json`. |

The three M5Stack guides describe their own installation paths via M5Burner. A full system image can replace the launcher layout; it is not an app for this hub.

## Operation and failure cases

| Command | Effect |
| --- | --- |
| `m5hub open` or `m5hub url` | Open the browser or print the local link |
| `m5hub guide` | Print the main README |
| `m5hub list` or `m5hub check` | Verify all six catalog files and the node images |
| `m5hub backup` | Read both halves and verify the full backup |
| `m5hub usb` | Copy the verified USB image into the downloads folder |
| `m5hub connect IP` | Connect to the WUI at a private IPv4 address and check storage |
| `m5hub status` | Show the last known state and progress |
| `m5hub flash ID` | Verify one app and install it through the WUI after confirmation |
| `m5hub disconnect` | Drop the local pairing |
| `m5hub stop` or `m5hub start` | Stop or start the local service |

- **No connection**: enter the IP from the display without port and without `http://`. If the hotspot blocks access, use a private Wi-Fi for both devices. After a changed WUI password connect again. Only private IPv4 addresses (10.x, 172.16-31.x, 192.168.x) are accepted.
- **Layout or version unknown**: the hub checks for Launcher 3.1.0, the running launcher partition, 8 MiB flash and the largest contiguous aligned free range. On a mismatch check the stick's display. Do not change partitions during an upload.
- **State unclear**: after an abort there is no automatic retry. Wait for running writes on the device. Check the app list and **PMan** on the stick before connecting again. Leave existing partitions unchanged.
- **File error**: reinstall the app from the unchanged package. If a file of the same name in the downloads folder differs, it is kept; check and back it up separately before making a new copy.

## Provenance and test scope

`catalog.json` records for each file the release link, original file name, source size, original SHA-256, app offset and package SHA-256. For AirMouse S3, AI Usage and TaskHub the app was cut from the full upstream image from `0x10000` to the verified end of the image; the program code is unchanged. `scripts/fetch-firmware.cjs` downloads the upstream asset and verifies the package SHA-256 recorded in the catalog. Never write files from the catalog's `apps/` entries as full USB images at `0x0`. Licenses and sources are listed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

The web UI binds only to `127.0.0.1:37855`; the separate ATOM service accepts encrypted connections on TCP 37856. Wi-Fi installation uses the [M5Launcher web UI](https://github.com/bmorcelli/Launcher/wiki/Functionalities-explained). Further references: [StickS3 manual](https://docs.m5stack.com/en/core/StickS3) and [M5Launcher 3.1.0](https://github.com/bmorcelli/Launcher/releases/tag/3.1.0).

Development tests covered installation, reinstallation, terminal commands, the mobile Chromium UI, synthetic backups and all five uploads against a local simulation of the WUI, including modified files, invalid logins, insufficient space, HTTP errors and connection loss. They are **not verified on hardware**: no USB or Wi-Fi run on a real phone with a real K150 has been done, and the tests do not confirm correct operation of the apps after they start. A matching checksum is not a security review of third-party firmware.
