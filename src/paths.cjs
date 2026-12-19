'use strict';
// Central path configuration. Everything user-specific lives outside the repository.
const path = require('node:path'), os = require('node:os');
const home = process.env.HOME || os.homedir();
const P = {
  root: path.join(__dirname, '..'),                                             // repository checkout
  state: process.env.SYNTH_M5_STATE || path.join(home, '.synth-stick'),         // keys, passwords, device list (0600)
  backups: process.env.SYNTH_M5_BACKUPS || path.join(home, '.synth-m5', 'backups'),
  downloads: process.env.SYNTH_M5_DOWNLOADS || path.join(home, 'storage', 'downloads'),
  firmware: path.join(__dirname, '..', 'firmware'),                             // fetched third-party images (not in git)
  port: Number(process.env.SYNTH_M5_PORT) || 37855
};
require('node:fs').mkdirSync(P.state, { recursive: true, mode: 0o700 });
module.exports = P;
