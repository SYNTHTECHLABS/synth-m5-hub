# Example apps for the StickS3

The apps below are **examples** of what you can install on a StickS3 through M5Launcher and this hub. They are independent projects by other authors. **This repository contains none of their files.** You download each one yourself from the author's release page, under the author's license, and the hub only installs the file you provide (after checking that it is a valid ESP32-S3 app image).

You are not limited to this list: any compatible app image can be installed through the **Own firmware** page (`/custom`).

| App | What it does | Author / project page | Download |
| --- | --- | --- | --- |
| M5Launcher 3.1.0 | Start menu and web UI of the stick (needed for everything else) | [bmorcelli/Launcher](https://github.com/bmorcelli/Launcher) | [release 3.1.0](https://github.com/bmorcelli/Launcher/releases/tag/3.1.0), file `Launcher-m5stack-sticks3.bin` |
| Find Unwelcome Devices v0.50b | Passive hints about conspicuous Wi-Fi/Bluetooth signals | [thoughtfix/FUD-Firmware](https://github.com/thoughtfix/FUD-Firmware) | [release v0.50b](https://github.com/thoughtfix/FUD-Firmware/releases/tag/v0.50b), file `fud-firmware-sticks3-v0.50b.bin` |
| IRcito v1.5.0 | IR remote for your own devices | [WhippedFlunky/IRcito](https://github.com/WhippedFlunky/IRcito) | [release v1.5.0](https://github.com/WhippedFlunky/IRcito/releases/tag/v1.5.0), file `IRcito-v1.5.bin` |
| AirMouse S3 v1.0 | Bluetooth air mouse | [Teapot174/AirMouseS3](https://github.com/Teapot174/AirMouseS3) | [release v1.0](https://github.com/Teapot174/AirMouseS3/releases/tag/v1.0), file `AirMouseS3.bin` |
| AI Usage v0.3.4 | Shows AI-service usage (needs the project's Mac service) | [fcavalcantirj/sticks3-ai-usage](https://github.com/fcavalcantirj/sticks3-ai-usage) | [release v0.3.4](https://github.com/fcavalcantirj/sticks3-ai-usage/releases/tag/v0.3.4), file `ai-usage-firmware-v0.3.4-m5sticks3.bin` |
| TaskHub for StickS3 v2.2.0 | Status display for running agents (needs TaskHub Host on a Mac) | [sheepxux/Taskhub-for-StickS3](https://github.com/sheepxux/Taskhub-for-StickS3) | [release v2.2.0](https://github.com/sheepxux/Taskhub-for-StickS3/releases/tag/v2.2.0), file `task_monitor.ino.merged.bin` |

Please star and credit the projects you use. Licenses are the authors'; read them on the project pages before use. This project is not affiliated with any of them.

## How to get the files

### Option 1: helper script (downloads from the upstream page on your machine)

```bash
node scripts/fetch-firmware.cjs            # all entries
node scripts/fetch-firmware.cjs fud ircito # selected ones
```

The script fetches the release asset listed above, compares its SHA-256 with `src/catalog.json`, and discards it on a mismatch. For assets that are published as merged full-flash images (AirMouse S3, AI Usage, TaskHub) it cuts out the app image at `0x10000`, which is the form the hub installs. Files end up in `./firmware/` (ignored by git). The hashes pin the exact release assets this catalog was made for; if an author replaces a file, the script refuses it.

### Option 2: by hand

1. Open the release page from the table and download the listed file.
2. Put it in `firmware/apps/<id>.bin` (`firmware/usb/Launcher-m5stack-sticks3.bin` for M5Launcher). IDs: `fud`, `ircito`, `airmouse`, `aiusage`, `taskhub`.
3. The hub installs **app images only**. If the download is a merged full-flash image (it starts with a bootloader and has a partition table at `0x8000`), extract the app that starts at offset `0x10000` and save that part.
4. Run `m5hub check`; it lists which files are present and valid.

### Option 3: your own app

Use the **Own firmware** page (`/custom`): pick any ESP32-S3 app image (at most 4 MiB), confirm by typing `OWN`, and the hub installs it over Wi-Fi to the stick.
