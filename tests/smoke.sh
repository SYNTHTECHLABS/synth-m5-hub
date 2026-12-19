#!/usr/bin/env bash
# Offline checks: catalog/image integrity, server startup and access control, syntax.
set -u
cd "$(dirname "$0")/.."
fail=0; ok(){ echo "ok    $1"; }; bad(){ echo "FAIL  $1"; fail=1; }
t=$(mktemp -d); pid=
trap '[ -n "$pid" ] && kill $pid 2>/dev/null; rm -rf "$t"' EXIT

for f in src/*.cjs scripts/*.cjs; do node --check "$f" && ok "syntax $f" || bad "syntax $f"; done
bash -n bin/m5hub && ok "bash -n bin/m5hub" || bad "bash -n bin/m5hub"

node -e "
const c=JSON.parse(require('fs').readFileSync('src/catalog.json','utf8'));
let bad=0;for(const e of c){if(!/^[0-9a-f]{64}\$/.test(e.sha)||!/^https:\/\/github\.com\//.test(e.source)||!e.upstream||!e.file){console.error('bad catalog entry',e.id);bad=1}}
process.exit(bad)" && ok "catalog entries complete" || bad "catalog entries"

node -e "
const fs=require('fs'),cr=require('crypto'),p=require('./src/nodehash.cjs');let bad=0;
for(const k of ['C','D']){const h=cr.createHash('sha256').update(fs.readFileSync('nodes/'+k+'.image')).digest('hex');if(h!==p[k]){console.error('node image',k,'hash differs from nodehash.cjs');bad=1}}
process.exit(bad)" && ok "node images match pinned hashes" || bad "node image hashes"

if git ls-files --error-unmatch firmware >/dev/null 2>&1; then bad "firmware/ must not be tracked"; else ok "no third-party firmware tracked"; fi

port=$((37950 + RANDOM % 40))
SYNTH_M5_STATE="$t/state" SYNTH_M5_PORT=$port SYNTH_M5_BACKUPS="$t/bk" SYNTH_M5_DOWNLOADS="$t/dl" node src/server.cjs >"$t/log" 2>&1 & pid=$!
for _ in $(seq 1 40); do [ -s "$t/state/local.key" ] && break; sleep .2; done
[ -s "$t/state/local.key" ] && ok "hub started, key file written" || { bad "hub start"; cat "$t/log"; }
[ "$(stat -c %a "$t/state/local.key" 2>/dev/null)" = 600 ] && ok "key file mode 600" || bad "key file mode"
code(){ curl -s -o /dev/null -w '%{http_code}' "$@"; }
[ "$(code -H 'Host: evil.example' http://127.0.0.1:$port/)" = 403 ] && ok "foreign Host rejected" || bad "foreign Host"
[ "$(code -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:$port/api/devices)" = 403 ] && ok "API without key rejected" || bad "API without key"
[ "$(code -X POST -H 'Content-Type: application/json' -H 'X-Hub-Key: wrong' -d '{}' http://127.0.0.1:$port/api/devices)" = 403 ] && ok "API with wrong key rejected" || bad "API wrong key"
curl -s http://127.0.0.1:$port/ | grep -qi "password\|login\|m5hub" && ok "unauthenticated page is login/setup only" || bad "unauthenticated page"
[ $fail = 0 ] && echo "ALL TESTS PASSED" || { echo "SOME TESTS FAILED"; exit 1; }
