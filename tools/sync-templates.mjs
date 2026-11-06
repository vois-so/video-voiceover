#!/usr/bin/env node
// sync-templates.mjs: copies the shared scripts into each template, so that each
// template runs on its own after you copy its folder.
//
//   node tools/sync-templates.mjs           copy the files
//   node tools/sync-templates.mjs --check   exit 1 when a template copy is not the same
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Vois Studio.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ALL = [
  ['shared/vois-voice.mjs', 'scripts/vois-voice.mjs'],
  ['shared/transcript.mjs', 'scripts/transcript.mjs'],
  ['shared/voiceover.mjs', 'scripts/voiceover.mjs'],
  ['shared/verify.mjs', 'scripts/verify.mjs'],
];
const BY_KIND = {
  remotion: [['shared/remotion/voiceover.ts', 'src/voiceover.ts']],
  hyperframes: [['shared/hyperframes/vo-runtime.js', 'vo-runtime.js']],
};

export function templates() {
  const dir = join(ROOT, 'templates');
  return readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory()).sort();
}

export function copies() {
  const out = [];
  for (const t of templates()) {
    const kind = t.split('-')[0];
    if (!BY_KIND[kind]) throw new Error(`templates/${t}: the name must start with remotion- or hyperframes-`);
    for (const [from, to] of [...ALL, ...BY_KIND[kind]]) out.push({ template: t, from: join(ROOT, from), to: join(ROOT, 'templates', t, to) });
  }
  return out;
}

const isMain = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const check = process.argv.includes('--check');
  let bad = 0;
  for (const c of copies()) {
    const same = existsSync(c.to) && readFileSync(c.to).equals(readFileSync(c.from));
    if (same) continue;
    if (check) {
      bad++;
      console.error(`not in sync: ${c.to.slice(ROOT.length + 1)} (run: node tools/sync-templates.mjs)`);
      continue;
    }
    mkdirSync(dirname(c.to), { recursive: true });
    copyFileSync(c.from, c.to);
    if (c.to.endsWith('.mjs')) chmodSync(c.to, 0o755);
    console.log(`copied ${c.from.slice(ROOT.length + 1)} -> ${c.to.slice(ROOT.length + 1)}`);
  }
  if (check) console.log(bad ? `${bad} file(s) not in sync.` : 'All template copies are in sync.');
  process.exitCode = bad ? 1 : 0;
}
