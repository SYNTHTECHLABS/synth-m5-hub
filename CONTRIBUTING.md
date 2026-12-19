# Contributing

Issues and pull requests are welcome at https://github.com/SYNTHTECHLABS/synth-m5-hub.

- Open an issue before larger changes.
- Keep the hub dependency-free (Node.js built-ins only) and loopback-only; do not add network exposure.
- Do not add third-party binaries. Extend `src/catalog.json` with the upstream release URL, file name, size and SHA-256 instead, and add the license to `THIRD_PARTY_NOTICES.md`.
- `src/files.cjs` pins the SHA-256 of `src/catalog.json`. After editing the catalog, update that hash (`sha256sum src/catalog.json`).
- If you rebuild `nodes/C.image` or `nodes/D.image`, update the pinned hashes in `src/nodehash.cjs` and state the build settings in the pull request.
- State what you tested and on which hardware; mark anything untested as such.
- Security issues: see [SECURITY.md](SECURITY.md), not a public issue.
- By contributing you agree that your contribution is licensed under Apache-2.0.
