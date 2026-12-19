# Changelog

## 0.1.0 - 2026-12-19

Initial public release.

- Local web UI on `127.0.0.1:37855` with password login, `m5hub` command line.
- AtomS3R-CAM and AtomS3R-display nodes: per-device keys, USB image personalization, Wi-Fi setup over a private setup network, TLS-PSK link on port 37856, camera live view, OTA updates (node firmware revision 2.0.0, source in `nodes/source/`).
- StickS3 with M5Launcher 3.1.0: backup check, WUI pairing, find-stick scan and auto-connect, installation of catalogued apps over Wi-Fi, *Own firmware* page.
- Third-party firmware is fetched by the user with `scripts/fetch-firmware.cjs` and verified against SHA-256 values in `src/catalog.json`; none is redistributed.
- Not verified on hardware; see the README.

### Notes on this release
- Paths are configurable through environment variables (`paths.cjs`); nothing user-specific is stored in the checkout.
- Third-party firmware is no longer bundled. `node scripts/fetch-firmware.cjs` downloads the upstream release assets and checks them against the pinned SHA-256 (merged upstream images are reduced to their app image at `0x10000`).
- Restored the manual `connect` action (stick IP, user, password, optional "remember"); the UI and `m5hub connect` use it.
- UI, messages and documentation are in English. The typed confirmation word for custom images is `OWN`.
