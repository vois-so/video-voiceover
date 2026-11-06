// Structure tests: each template has the files it needs to run on its own, its copies of
// the shared scripts are the same as shared/, and the names that must match do match.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { copies, ROOT, templates } from '../tools/sync-templates.mjs';
import { loadScript } from '../shared/voiceover.mjs';

test('each template copy of a shared file is the same as shared/', () => {
  for (const c of copies()) {
    assert.ok(existsSync(c.to), `${c.to} is missing: run node tools/sync-templates.mjs`);
    assert.ok(readFileSync(c.to).equals(readFileSync(c.from)), `${c.to} is not in sync: run node tools/sync-templates.mjs`);
  }
});

for (const name of templates()) {
  const dir = join(ROOT, 'templates', name);
  const read = (f) => readFileSync(join(dir, f), 'utf8');

  test(`${name}: the files to run on its own`, () => {
    for (const f of ['README.md', 'AGENTS.md', 'CLAUDE.md', 'LICENSE', 'package.json', 'script.json', '.gitignore']) {
      assert.ok(existsSync(join(dir, f)), `${name}/${f} is missing`);
    }
    assert.match(read('CLAUDE.md'), /@AGENTS\.md/);
    const pkg = JSON.parse(read('package.json'));
    for (const s of ['voice', 'voice:plan', 'render', 'verify']) assert.ok(pkg.scripts[s], `${name}: no "${s}" script`);
    assert.equal(pkg.license, 'MIT');
    const kind = name.split('-')[0];
    assert.match(pkg.scripts.voice, new RegExp(`--target ${kind} `));
    assert.match(pkg.scripts.verify, new RegExp(`--target ${kind}$`));
    const { scenes } = loadScript(JSON.parse(read('script.json')));
    assert.ok(scenes.length >= 2);
  });

  if (name.startsWith('remotion-')) {
    test(`${name}: the render script names the composition in Root.tsx`, () => {
      const pkg = JSON.parse(read('package.json'));
      const id = pkg.scripts.render.split(/\s+/)[2];
      assert.match(read('src/Root.tsx'), new RegExp(`id="${id}"`));
      assert.ok(existsSync(join(dir, 'package-lock.json')), 'package-lock.json is missing');
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const [k, v] of Object.entries(deps)) assert.match(v, /^\d+\.\d+\.\d+$/, `${k} must have an exact version`);
      const remotion = Object.entries(deps).filter(([k]) => k === 'remotion' || k.startsWith('@remotion/')).map(([, v]) => v);
      assert.equal(new Set(remotion).size, 1, 'all Remotion packages have the same version');
    });
  }

  if (name.startsWith('hyperframes-')) {
    test(`${name}: index.html has the voiceover markers and one element for each scene`, () => {
      const html = read('index.html');
      for (const m of ['vois-voiceover:audio', '/vois-voiceover:audio', 'vois-voiceover:data', '/vois-voiceover:data']) assert.ok(html.includes(`<!-- ${m} -->`), `no <!-- ${m} -->`);
      assert.match(html, /data-vo-root/);
      assert.match(html, /<script src="vo-runtime\.js"><\/script>/);
      assert.match(html, /window\.__timelines\["main"\]/);
      const { scenes } = loadScript(JSON.parse(read('script.json')));
      for (const s of scenes) assert.match(html, new RegExp(`data-vo-scene="${s.id}"`), `no element for scene ${s.id}`);
      const pkg = JSON.parse(read('package.json'));
      const pins = new Set(Object.values(pkg.scripts).flatMap((c) => c.match(/hyperframes@[\d.]+/g) || []));
      assert.equal(pins.size, 1, 'all scripts use the same HyperFrames version');
    });
  }
}
