/**
 * Install the better-sqlite3 binary for the Electron ABI.
 *
 * `electron-builder install-app-deps` compiles from source, which requires
 * Python + MSVC on Windows. better-sqlite3 publishes Electron prebuilds, so try
 * those first and only fall back to a source rebuild when no prebuild exists.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const electronPkg = path.join(root, 'node_modules', 'electron', 'package.json');
const moduleDir = path.join(root, 'node_modules', 'better-sqlite3');
const prebuild = path.join(root, 'node_modules', 'prebuild-install', 'bin.js');

if (!fs.existsSync(electronPkg) || !fs.existsSync(moduleDir)) {
  console.log('[native] electron/better-sqlite3 not installed yet; skipping.');
  process.exit(0);
}

const electronVersion = JSON.parse(fs.readFileSync(electronPkg, 'utf8')).version;
console.log(`[native] better-sqlite3 for Electron ${electronVersion} (${process.arch})`);

if (fs.existsSync(prebuild)) {
  const result = spawnSync(
    process.execPath,
    [prebuild, '--runtime=electron', `--target=${electronVersion}`, `--arch=${process.arch}`],
    { cwd: moduleDir, stdio: 'inherit', env: process.env },
  );
  if (result.status === 0) {
    console.log('[native] prebuilt binary installed.');
    process.exit(0);
  }
  console.warn('[native] prebuild unavailable; falling back to a source rebuild.');
}

const builder = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
const fallback = spawnSync(process.execPath, [builder, 'install-app-deps'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
process.exit(fallback.status ?? 1);
