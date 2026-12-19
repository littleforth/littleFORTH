// openocd.js - find OpenOCD and its arguments per board, and install it.
// Search order: the copy Forth: Install OpenOCD put in the extension's storage,
// the Pico SDK's copy (~/.pico-sdk/openocd), then PATH.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { execFile } = require('child_process');

const EXE = process.platform === 'win32' ? 'openocd.exe' : 'openocd';
let storeDir = null;                               // <globalStorage>/openocd, set at activation
function setStore(dir) { storeDir = dir; }

// openocd and its scripts folder under dir (an unpacked archive: at the top or one level down)
function inDir(dir) {
  const tries = [dir];
  try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) tries.push(path.join(dir, e.name)); } catch { return null; }
  for (const d of tries) {
    for (const exe of [path.join(d, EXE), path.join(d, 'bin', EXE)]) {
      if (!fs.existsSync(exe)) continue;
      const scripts = [path.join(d, 'scripts'), path.join(d, 'share', 'openocd', 'scripts')].find(s => fs.existsSync(s)) || null;
      return { exe, scripts };
    }
  }
  return null;
}

function findOpenocd() {
  if (storeDir) { const f = inDir(storeDir); if (f) return f; }
  const sdk = path.join(os.homedir(), '.pico-sdk', 'openocd');
  try {
    for (const v of fs.readdirSync(sdk).sort().reverse()) {
      const p = path.join(sdk, v, EXE);
      if (fs.existsSync(p)) return { exe: p, scripts: fs.existsSync(path.join(sdk, v, 'scripts')) ? path.join(sdk, v, 'scripts') : null };
    }
  } catch { /* no SDK */ }
  for (const d of (process.env.PATH || '').split(path.delimiter)) if (d && fs.existsSync(path.join(d, EXE))) return { exe: path.join(d, EXE), scripts: null };
  return null;
}

// [exe, args...] for the board (its file in boards/ gives the interface and target), or null
function openocdArgs(board, found) {
  const b = require('../boards').get(board);
  if (!b || !b.openocd) return null;
  return [found.exe, ...(found.scripts ? ['-s', found.scripts] : []), ...b.openocd];
}

// ---- install: Raspberry Pi's build (RP2350 support), pinned, checked by SHA-256 ----
const RELEASE = 'https://github.com/raspberrypi/pico-sdk-tools/releases/download/v2.3.1-0/';
const ASSETS = {
  'win32-x64': ['openocd-0.12.0+dev-x64-win.zip', 'd13b7bbedaab72b7575f32c7f2f6120e14949f2dfb89366d4618fd8170f6a493'],
  'darwin-x64': ['openocd-0.12.0+dev-mac.zip', '412caeab08a4613d3fd425fc1fa3fa84aa95ff05bca008f13eacee118e05035d'],
  'darwin-arm64': ['openocd-0.12.0+dev-mac.zip', '412caeab08a4613d3fd425fc1fa3fa84aa95ff05bca008f13eacee118e05035d'],
  'linux-x64': ['openocd-0.12.0+dev-x86_64-lin.tar.gz', '7b2ad4bb310356c7e50c17d0a813f7f803765ea4a0610a2191909767835f3b0d'],
  'linux-arm64': ['openocd-0.12.0+dev-aarch64-lin.tar.gz', '7b2d56d74ca27485bfc5a72fd59ac6684877a41e09abddcc18475cc9291adff5'],
};
function asset() { return ASSETS[`${process.platform}-${process.arch}`] || null; }

function download(url, file, hops = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'littleFORTH-vscode' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops > 0) {
        res.resume(); return resolve(download(new URL(res.headers.location, url).href, file, hops - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`download failed: HTTP ${res.statusCode}`)); }
      const out = fs.createWriteStream(file);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

const run = (cmd, args) => new Promise((resolve, reject) =>
  execFile(cmd, args, { timeout: 60000 }, (e, so, se) => (e ? reject(new Error((se || e.message).trim())) : resolve(so + se))));

// Download, check, unpack into storeDir, check it runs. -> {exe, scripts, version}
async function installOpenocd(progress = () => {}) {
  const a = asset();
  if (!a) throw new Error(`there is no OpenOCD build for ${process.platform}-${process.arch}. Install an OpenOCD that supports the RP2350, and add it to the PATH`);
  if (!storeDir) throw new Error('no storage folder');
  const [name, sha] = a;
  fs.mkdirSync(path.dirname(storeDir), { recursive: true });
  const tmp = path.join(path.dirname(storeDir), name);
  progress(`downloading ${name}`);
  await download(RELEASE + encodeURIComponent(name), tmp);
  const got = crypto.createHash('sha256').update(fs.readFileSync(tmp)).digest('hex');
  if (got !== sha) { fs.rmSync(tmp, { force: true }); throw new Error(`${name}: SHA-256 mismatch (got ${got})`); }
  progress('unpacking');
  const dest = storeDir + '.new';
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  // tar unpacks zip and tar.gz (Windows 10+, macOS, Linux)
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  await run(tar, ['-xf', tmp, '-C', dest]);
  fs.rmSync(tmp, { force: true });
  const f = inDir(dest);
  if (!f) throw new Error(`${name}: no ${EXE} in the archive`);
  if (process.platform !== 'win32') fs.chmodSync(f.exe, 0o755);
  progress('checking');
  const version = ((await run(f.exe, ['--version'])).match(/Open On-Chip Debugger [^\r\n]*/) || ['OpenOCD'])[0];
  fs.rmSync(storeDir, { recursive: true, force: true });
  fs.renameSync(dest, storeDir);
  return Object.assign(inDir(storeDir), { version });
}

// When OpenOCD is missing: offer the install (does not wait for the answer)
function offerInstall(vscode) {
  vscode.window.showWarningMessage('OpenOCD was not found. The debugger, the Profiler and flashing by SWD need it.', 'Install OpenOCD')
    .then(c => { if (c) vscode.commands.executeCommand('forth.installOpenocd'); });
}

module.exports = { findOpenocd, openocdArgs, setStore, installOpenocd, download, offerInstall, asset };
