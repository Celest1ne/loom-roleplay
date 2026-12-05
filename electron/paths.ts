import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface AppPaths {
  root: string;
  assets: string;
  cards: string;
  exports: string;
  db: string;
  logs: string;
}

let cached: AppPaths | null = null;

export function ensurePaths(): AppPaths {
  if (cached) return cached;
  const root = app.getPath('userData');
  const assets = path.join(root, 'assets');
  const cards = path.join(assets, 'cards');
  const exportsDir = path.join(root, 'exports');
  const logs = path.join(root, 'logs');
  for (const dir of [root, assets, cards, exportsDir, logs]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  cached = { root, assets, cards, exports: exportsDir, db: path.join(root, 'loom.db'), logs };
  return cached;
}

export function getPaths(): AppPaths {
  return cached ?? ensurePaths();
}

export function isInsideAssets(filePath: string): boolean {
  const assets = getPaths().assets;
  const resolved = path.resolve(filePath);
  const relative = path.relative(assets, resolved);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

export function toAssetUrl(filePath: string | null | undefined): string {
  if (!filePath) return '';
  return `loom-asset://local/${encodeURIComponent(filePath)}`;
}

export function safeFileName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'untitled';
}
