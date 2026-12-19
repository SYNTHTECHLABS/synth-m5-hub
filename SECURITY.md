# Security

## Scope and model

The hub is a single-user tool that runs on your own phone. It is not designed to be reachable from other machines or from the internet.

| Surface | Exposure | Controls |
| --- | --- | --- |
| Web UI and local API, `127.0.0.1:37855` (`SYNTH_M5_PORT`) | Loopback only | `Host` must be `127.0.0.1:<port>` or `localhost:<port>`; if an `Origin` header is present it must be that origin; `Sec-Fetch-Site` must be same-origin/none (GET also same-site); strict content security policy; `Cache-Control: no-store`. API calls need a per-run random token (`X-Hub-Key`, 256 bit, regenerated on every start and stored in `local.key`, mode 0600), `Content-Type: application/json`, and a valid login session. |
| Login | Password | Minimum 10 characters, stored as a scrypt hash with salt (N=16384, r=8, p=1) in `auth.json` (mode 0600). Session cookie `m5s`: 256-bit random, `HttpOnly`, `SameSite=Strict`, 12 hours; setting a new password signs out all sessions. Five wrong attempts within ten minutes lock the login for two minutes. Until a password is set the UI serves nothing but a setup notice. |
| Node receiver, TCP `37856` | Binds `0.0.0.0` so nodes on the phone's hotspot can reach it | TLS 1.2 with a pre-shared key per device (`PSK-AES128-GCM-SHA256`); unknown identities are rejected; session reuse is rejected; connections from addresses outside loopback and the private IPv4 ranges (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) are dropped before the handshake; at most 36 connections and 20 registered devices. Do not forward this port. |
| Stick access | Outbound HTTP to a private IPv4 on port 80 | M5Launcher's WUI is plain HTTP; the hub accepts only private IPv4 addresses and the exact Launcher 3.1.0 layout, requires a typed confirmation per install and does not retry automatically. |

All key and credential files are created with mode 0600 (process umask 077), in `SYNTH_M5_STATE` (default `~/.synth-stick`):

- `local.key`: the per-run API token.
- `auth.json`: the password hash.
- `devices.json`: device IDs, per-device keys and settings. It does not contain the hotspot password; the node keeps that in its own flash, which is not encrypted against physical access.
- `stick-cred.json`: the M5Launcher WUI user and password, **stored in plain text** after a successful auto-connect (the stick uses it over plain HTTP anyway). Delete it with *Forget* in the stick page or by removing the file.
- `nodes-debug.log`: connection log of the node receiver (timestamps, peer addresses, first characters of the PSK identity; no keys).

The hub never records camera frames; the latest frame is held in memory while a viewer is active. Personalized USB images and flash backups contain secrets (device keys, possibly stored Wi-Fi data of the original firmware) and must be treated as confidential. Removing a device only deletes its local entry.

## Network scan

*Search stick* sends `GET /ping` to port 80 of each host in the phone's own /24 IPv4 networks and keeps only replies equal to `launcher-pong`. It sends no credentials.

## Out of scope

- A malicious local app on the same phone that can read Termux's files or loopback traffic.
- Physical access to the phone, a node or a stick.
- Third-party firmware offered through the catalog or the *Own firmware* page; a matching SHA-256 shows integrity against the catalog, not safety.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting: open the **Security** tab of https://github.com/SYNTHTECHLABS/synth-m5-hub and choose **Report a vulnerability** (a private security advisory). Do not post details in a public issue.
