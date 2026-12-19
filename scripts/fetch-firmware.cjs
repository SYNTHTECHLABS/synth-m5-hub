#!/usr/bin/env node
'use strict';
// Downloads the third-party firmware images listed in src/catalog.json from their upstream
// GitHub release pages into ./firmware/ and verifies the SHA-256 recorded in the catalog.
// Nothing third-party is shipped in this repository. Usage: node scripts/fetch-firmware.cjs [id ...]
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src', 'catalog.json'), 'utf8'));
const want = process.argv.slice(2);
let failed = 0;
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
// End offset of an ESP32-S3 app image starting at `start` (segments + checksum + optional SHA-256), or -1.
function imageEnd(b, start) {
  if (start + 24 > b.length || b[start] !== 0xE9 || b.readUInt16LE(start + 12) !== 9) return -1;
  let p = start + 24, sum = 0xEF;
  for (let j = 0; j < b[start + 1]; j++) {
    if (p + 8 > b.length) return -1;
    const len = b.readUInt32LE(p + 4); p += 8;
    if (p + len > b.length) return -1;
    for (const v of b.subarray(p, p + len)) sum ^= v;
    p += len;
  }
  p = (p | 15) + 1;
  if (p > b.length || b[p - 1] !== sum) return -1;
  if (b[start + 23] === 1) p += 32;
  return p <= b.length ? p : -1;
}
for (const it of catalog) {
  if (want.length && !want.includes(it.id)) continue;
  const dest = path.join(root, 'firmware', it.file);
  const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  if (fs.existsSync(dest) && sha(dest) === it.sha) { console.log(`ok       ${it.id} (already present)`); continue; }
  const url = it.source.replace('/releases/tag/', '/releases/download/') + '/' + it.upstream;
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\//.test(url)) { console.error(`skip     ${it.id}: unexpected URL`); failed++; continue; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const r = spawnSync('curl', ['-fsSL', '--max-time', '300', '-o', tmp, url], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0 || !fs.existsSync(tmp)) { console.error(`FAILED   ${it.id}: download error (${url})`); failed++; continue; }
  if (sha(tmp) !== it.sha) {
    // Some upstream assets are merged images (bootloader + partitions + app). The hub stores only the app
    // image, which sits at 0x10000 in such a file. Accept it only if the extracted part matches the catalog hash.
    const raw = fs.readFileSync(tmp), end = imageEnd(raw, 0x10000);
    if (end > 0 && sha256(raw.subarray(0x10000, end)) === it.sha) fs.writeFileSync(tmp, raw.subarray(0x10000, end));
    else { fs.rmSync(tmp); console.error(`FAILED   ${it.id}: SHA-256 mismatch, file discarded`); failed++; continue; }
  }
  fs.renameSync(tmp, dest);
  console.log(`fetched  ${it.id} -> firmware/${it.file}`);
}
process.exit(failed ? 1 : 0);
