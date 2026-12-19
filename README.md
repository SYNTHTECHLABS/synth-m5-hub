<p align="left"><a href="https://synthtechlabs.github.io/"><img src="docs/logo.png" width="84" alt="SYNTH Tech Labs"></a></p>

# synth-m5-hub

**Project page:** [synthtechlabs.github.io/projects/m5-hub](https://synthtechlabs.github.io/projects/m5-hub/) · **All SYNTH.UNIVERSE tools:** [synthtechlabs.github.io](https://synthtechlabs.github.io/) · **Help:** [support](https://synthtechlabs.github.io/support/)

Local hub for an M5Stack **StickS3** (running M5Launcher) and two kinds of **ATOM** nodes: the **AtomS3R-CAM** (camera) and the **AtomS3R with display**. It runs on an Android phone under Termux and is operated from the phone's browser.

- Web UI on `127.0.0.1:37855` (loopback only), protected by a password.
- Private TLS-PSK link on TCP port `37856` between the ATOM nodes and the hub. The phone's hotspot is the gateway the nodes dial. Each node has its own key.
- Camera live view needs no cloud and no memory card. The hub does not record audio or video.
- StickS3: find the stick on the local network, auto-connect to its M5Launcher web UI, install a fixed catalog of apps over Wi-Fi.
- Backup checks for the original flash of all three device types.
- Can be started and stopped from SYNTH.CONTROL (service entry id `synth-m5-hub`, port 37855).

Companion repository: [synth-m5-flasher](https://github.com/SYNTHTECHLABS/synth-m5-flasher) (USB flasher/reader). The hub UI links to it at `http://127.0.0.1:37860/`.

Repository: https://github.com/SYNTHTECHLABS/synth-m5-hub · License: Apache-2.0

## Requirements

- Android with Termux, Node.js 18 or newer (TLS-PSK support is required; install `nodejs-lts` in Termux).
- `termux-setup-storage` run once, so `~/storage/downloads` exists.
- The ESP32_Flasher Android app (or the synth-m5-flasher companion) for USB writes. The hub itself never writes a device over USB.

## Quick start

```bash
git clone https://github.com/SYNTHTECHLABS/synth-m5-hub.git
cd synth-m5-hub
node scripts/fetch-firmware.cjs     # only needed for the StickS3 (see "Third-party apps")
bin/m5hub passwd                    # set the UI password (minimum 10 characters)
bin/m5hub open                      # start the hub and open the browser
```

Optionally link `bin/m5hub` into your `PATH`. The examples below use `m5hub`.

Until a password is set, the UI only shows a page asking you to run `m5hub passwd`. If Android opens no browser, run `m5hub url` and open the printed link on the phone. Do not share it.

## Commands

| Command | Effect |
| --- | --- |
| `m5hub open` | Start the hub if needed and open the local browser |
| `m5hub url` | Print the local link |
| `m5hub passwd` | Set or change the UI password (signs out all sessions) |
| `m5hub start`, `m5hub stop` | Start or stop the local service |
| `m5hub devices` | List registered ATOMs: ID, model, name, state, IP, firmware version |
| `m5hub update ID` | Write the bundled node firmware to a registered ATOM over Wi-Fi, after typing the model name to confirm |
| `m5hub cambackup` | Check `CAM-A.bin` + `CAM-B.bin` in the downloads folder and store the verified 8 MiB copy |
| `m5hub displaybackup` | Same for `DISPLAY-A.bin` + `DISPLAY-B.bin` |
| `m5hub backup` | Same for `M5-A.bin` + `M5-B.bin` (StickS3) |
| `m5hub usb` | Copy the verified M5Launcher image into the downloads folder (no device is written) |
| `m5hub connect IP` | Pair with the Launcher web UI of a stick (asks for user and password) |
| `m5hub status` | Show the stick pairing and the state of the last action |
| `m5hub list`, `m5hub check` | Verify the catalog files and the node images |
| `m5hub flash ID` | Install one catalog app on the stick after typed confirmation |
| `m5hub disconnect` | Drop the local stick session |
| `m5hub guide` | Print this README |

## Phone hotspot

Set a stable, visible network name and your own strong password under *Settings → Connections → Mobile Hotspot and Tethering → Mobile Hotspot*. Start with 2.4 GHz and WPA2-Personal; avoid 5 GHz-only and WPA3-only. The ESP32 nodes support 2.4 GHz only. Changing the name or password later requires re-doing the node's Wi-Fi setup. The hub never changes hotspot settings.

For tests, disable the hotspot's automatic switch-off when no device is connected (or lengthen it). For long sessions allow unrestricted battery use for Termux if Android suspends it. Keep the phone awake while writing.

## Camera and display nodes

Nodes run firmware from this repository (see [docs/FIRMWARE.md](docs/FIRMWARE.md)). The hub registers each node with its own device key and produces a personalized USB image for it.

| Device | Hub model name | Backup file names | Backup check |
| --- | --- | --- | --- |
| AtomS3R-CAM | `C126-CAM` | `CAM-A.bin`, `CAM-B.bin` | `m5hub cambackup` |
| AtomS3R with display | `C126` | `DISPLAY-A.bin`, `DISPLAY-B.bin` | `m5hub displaybackup` |
| StickS3 with M5Launcher | `K150` | `M5-A.bin`, `M5-B.bin` | `m5hub backup` |

### Back up the original firmware first

Before the first USB write to an ATOM, read its existing flash over USB (for example with ESP32_Flasher). The 8 MiB flash is read in two halves of 4 MiB each:

| File | Start | Length | Bytes |
| --- | --- | --- | ---: |
| part A | `0x0` | `0x400000` | 4,194,304 |
| part B | `0x400000` | `0x400000` | 4,194,304 |

Read both halves of the same device without flashing in between and save them to the downloads folder under the names above. The backup command then checks the sizes, the bootloader and app images including embedded SHA-256 values, and the partition table (MD5), and stores the joined 8 MiB file and its SHA-256 under `~/.synth-m5/backups/`. This does not verify arbitrary data regions, and it is not a restore test. Keep an additional private copy of the originals and archive used file names before backing up another device.

### Set up a node

1. In the hub choose *Set up camera* / *Add*, check the model and give the node a unique name.
2. Choose *Create USB file* and type the model name exactly. This writes a personalized `SYNTH-C126-CAM-<id>.bin` (camera) or `SYNTH-C126-<id>.bin` (display) to the downloads folder. It contains the node's device key but no hotspot password. Create one entry per device and never share the file.
3. Connect only the target ATOM over USB-C (data cable). Hold reset until the green LED lights, then release. In the flasher app select ESP32-S3 with 8 MiB and write only the new file at offset `0x0`. Keep the flash settings embedded in the image; no separate erase.
4. Writing replaces the old partition table, settings and factory firmware (the camera loses its USB webcam function). On errors do not continue flashing. Restart the ATOM afterwards and remove the personalized file from the downloads folder (and trash).
5. In the hub choose *Show network name and password*. Switch the phone hotspot off briefly and join the shown setup network (`SYNTH-C-xxxxxx` for cameras, `SYNTH-D-xxxxxx` for displays) with its individual password. Keep Android connected even without internet and keep Termux running.
6. When the hub shows the encrypted connection, enter the exact hotspot name (1-32 bytes) and password (8-63 bytes) under *Save fold hotspot*. After *Wi-Fi saved*, leave the setup network, enable the 2.4 GHz hotspot and forget the temporary network on the phone.
7. The ATOM restarts and joins the hotspot. The display shows connection state and IP. The camera view starts with auto-live when the camera card is visible. The camera's indicator stays on while the sensor is on.

The setup access point is open for ten minutes after power-up without saved credentials, and reopens once about 60 seconds after saved credentials stop working.

### Picture settings

- First try 320 x 240, 6 frames/s, JPEG quality 65. The frame rate is a target; the camera converts RGB565 to JPEG in software. If the picture stutters, try 4 frames/s first. For more detail on good Wi-Fi try 640 x 480 at 2-4 frames/s. The UI offers 2/4/6/8 frames/s and quality 45/55/65/75/85.
- Rotation and mirroring only change how the picture is shown in the browser. The profile and device name are stored on the phone.
- When the view is closed or the stream stopped, the ATOM stops sending frames after a short time. The camera has no public stream URL.
- Acceptance test: run live view for a minute, power-cycle the ATOM, check again, then switch the hotspot off and on; the camera should return without entering an IP. Runtimes and frame rates have not been measured on hardware.
- Termux must keep running for continuous operation; start the hub again with `m5hub open` after an Android restart. The ATOM dials the Wi-Fi gateway, which on a phone hotspot is the phone. In an ordinary home network the gateway is usually the router, so this node profile is intended for the phone hotspot.

### Over-the-air updates

`m5hub update ID` (or the UI) writes the bundled node firmware to a connected node. The update is bound to the node's key, the current session, the model and the bundled firmware. The inactive OTA slot is activated only after the transfer completes and its SHA-256 is verified. There is no automatic rollback after later boot problems and no automatic retry; keep the device powered and, after an interrupted transfer, check its state and let it reconnect.

## StickS3

See [docs/STICKS3.md](docs/STICKS3.md). Short version: with M5Launcher 3.1.0 already installed, enable *CFG → Auto connect to known Wifi* on the stick, set up the phone's Wi-Fi under *WUI → my Network*, open the WUI, then use *StickS3 → Connect stick and manage apps* in the hub. The hub can scan the local /24 for a stick (*Search stick*) and auto-connect with stored credentials. M5Launcher uses plain HTTP: use it only in a private network.

The hub also has an *Own firmware* page (`/custom`) for installing a pure app image of your own over Wi-Fi to the stick or a node. See [docs/STICKS3.md](docs/STICKS3.md) and [SECURITY.md](SECURITY.md).

## Third-party apps (examples, not included)

The StickS3 page offers M5Launcher and five community apps as **examples**. No third-party binary is part of this repository: you download each file yourself from its author's release page. The links, credits and step-by-step instructions are in **[docs/APPS.md](docs/APPS.md)**. A helper script does the download on your machine and checks the SHA-256 against `src/catalog.json`:

```bash
node scripts/fetch-firmware.cjs          # all entries
node scripts/fetch-firmware.cjs fud      # selected IDs
```

Licenses belong to the respective authors: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). A matching checksum shows that you got the file this catalog was made for; it does not vouch for the software. Any other app image can be installed through the **Own firmware** page.

The two node images in `nodes/` (`C.image`, `D.image`) are built from the source in `nodes/source/` and are part of this repository.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `SYNTH_M5_STATE` | `~/.synth-stick` | Keys, password hash, device list, stick credentials (files mode 0600) |
| `SYNTH_M5_BACKUPS` | `~/.synth-m5/backups` | Verified flash backups |
| `SYNTH_M5_DOWNLOADS` | `~/storage/downloads` | Where backup halves are read and USB files are written |
| `SYNTH_M5_PORT` | `37855` | Loopback port of the web UI |

The node receiver port `37856` is fixed (it is also compiled into the node firmware).

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No `SYNTH-...` Wi-Fi | After the USB write press reset briefly. The setup window lasts ten minutes. If credentials are already saved, switch the hotspot off and wait about 60 seconds after the restart. |
| "Waiting for the ATOM" | Stay on the right temporary network, keep Termux active, check that the hub is active and that port 37856 is listening (`m5hub devices`). Check VPN, automatic network switching and local network filters. |
| Wi-Fi saved, device offline | Check name, password and the 2.4 GHz band. If the ATOM shows in the phone's connected-devices list but not in the hub, check whether the phone accepts incoming local connections on port 37856. |
| GC0308 error | Check model, power and sensor; test at 320 x 240 first. A camera with another sensor (for example M12 with OV3660) needs different firmware. |
| Hub offline | Run `m5hub open`, then `m5hub devices`. If the port is in use, do not kill unrelated processes. |
| Hotspot password changed | Switch the old hotspot off. After about a minute the private setup network appears for ten minutes; send the saved data again through the same device entry. |
| Stick not found | Hotspot on? Stick connected in the launcher and WUI open? Enter the IP shown on the stick without `http://` and port. |

## Privacy and security

Short version: the UI listens on loopback only, the node receiver accepts only private-network senders with a matching key, and all keys live in `~/.synth-stick` (override with `SYNTH_M5_STATE`) with mode 0600. Do not forward any port to the internet. Removing a device only deletes the local entry; without the device key a new USB setup is needed. Personalized `.bin` files, backups and the state directory are confidential. Details: [SECURITY.md](SECURITY.md).

## Status

Not verified on hardware: node behaviour on real ATOM devices (sensor, power, hotspot, firmware start), USB flashing, and the Wi-Fi install flow against a real StickS3 as documented here. See [CHANGELOG.md](CHANGELOG.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

<!-- credits -->
## Credits

SYNTH.M5 HUB builds on the work of these projects. Thank you!

- [Termux](https://termux.dev/) — Termux contributors
- [Node.js](https://nodejs.org/) — OpenJS Foundation
- [Arduino-ESP32, ESP-IDF and esp32-camera](https://github.com/espressif/arduino-esp32) — Espressif Systems
- [M5GFX](https://github.com/m5stack/M5GFX) — M5Stack

All credits: [synthtechlabs.github.io/credits/](https://synthtechlabs.github.io/credits/). Names and logos belong to their owners; this project is independent and not affiliated with them.
<!-- /credits -->
