// End-to-end tests of the voice pipeline of each template, with a fake vois-cli and a
// fake transcript tool. They run on any computer, without Vois Studio.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const FAKE_CLI = join(ROOT, 'test/fixtures/fake-vois-cli.mjs');
const FAKE_ASR = join(ROOT, 'test/fixtures/fake-whisper-cli.mjs');
const SKIP = /^(node_modules|out|renders|\.hyperframes)$|^voiceover$/;
const work = mkdtempSync(join(tmpdir(), 'vois-templates-'));
after(() => rmSync(work, { recursive: true, force: true }));

function copyTemplate(name) {
  const dir = join(work, `${name}-${Math.random().toString(36).slice(2, 8)}`);
  cpSync(join(ROOT, 'templates', name), dir, { recursive: true, filter: (src) => !SKIP.test(src.split(/[\\/]/).pop()) });
  return dir;
}

// The arguments of "npm run voice" in the template's package.json.
function voiceArgs(dir) {
  const cmd = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts.voice;
  return cmd.split(/\s+/).slice(2);
}

function voice(dir, extra = [], env = {}) {
  const log = join(dir, 'cli-calls.log');
  const r = spawnSync(process.execPath, [join(dir, 'scripts/voiceover.mjs'), ...voiceArgs(dir), '--cli', FAKE_CLI, ...extra], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, FAKE_VOIS_LOG: log, ...env },
  });
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  rmSync(log, { force: true });
  return { code: r.status, out: r.stdout, err: r.stderr, renders: calls.filter((c) => c[0] === 'tts').length, calls };
}

function manifestOf(dir) {
  const target = voiceArgs(dir)[voiceArgs(dir).indexOf('--target') + 1];
  const p = target === 'remotion' ? 'public/voiceover/voiceover.json' : 'assets/voiceover/voiceover.json';
  return JSON.parse(readFileSync(join(dir, p), 'utf8'));
}

function checkManifest(m) {
  assert.ok(m.totalFrames > 0);
  assert.equal(m.totalSeconds, Math.round((m.totalFrames / m.fps) * 1000) / 1000);
  let frame = 0;
  for (const s of m.scenes) {
    assert.equal(s.startFrame, frame, `scene ${s.id} starts where the scene before it stops`);
    assert.ok(s.durationFrames > 0);
    frame += s.durationFrames;
  }
  assert.equal(frame, m.totalFrames, 'the scenes fill the video');
  for (let i = 1; i < m.words.length; i++) assert.ok(m.words[i].start >= m.words[i - 1].start, 'word times are in order');
  for (const w of m.words) assert.ok(w.end <= m.totalSeconds + 1e-6 && w.start >= 0);
  for (const c of m.cues) assert.ok(c.from <= c.to && c.start < c.end);
  for (const a of m.audio) assert.ok(a.startFrame + a.durationFrames <= m.totalFrames, `audio ${a.id} ends in the video`);
  const words = m.scenes.flatMap((s) => s.text.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)));
  assert.deepEqual(m.words.map((w) => w.text), words, 'the caption words are the script words');
}

const templates = readdirSync(join(ROOT, 'templates')).sort();

for (const name of templates) {
  test(`${name}: voice, keep, and dry run with the fake CLI`, () => {
    const dir = copyTemplate(name);
    const first = voice(dir, ['--asr', 'none', '--draft']);
    assert.equal(first.code, 0, first.err);
    assert.ok(first.renders >= 1);
    const m = manifestOf(dir);
    checkManifest(m);
    assert.equal(m.transcriptCheck.tool, null);

    if (name.startsWith('hyperframes-')) {
      const html = readFileSync(join(dir, 'index.html'), 'utf8');
      assert.match(html, new RegExp(`data-duration="${m.totalSeconds}" data-vo-root`));
      for (const s of m.scenes) assert.match(html, new RegExp(`data-start="${s.start}" data-duration="${s.duration}"[^>]*data-vo-scene="${s.id}"`));
      assert.equal((html.match(/<audio id="vo-/g) || []).length, m.audio.length);
      const data = JSON.parse(html.match(/<script type="application\/json" id="vo-data">([\s\S]*?)<\/script>/)[1]);
      assert.equal(data.words.length, m.words.length);
      assert.equal(data.total, m.totalSeconds);
      for (const a of m.audio) assert.ok(existsSync(join(dir, a.src)), `${a.src} exists`);
    } else {
      for (const a of m.audio) assert.ok(existsSync(join(dir, 'public', a.src)), `public/${a.src} exists`);
    }

    // A second run with no change renders nothing and writes the same timeline.
    const again = voice(dir, ['--asr', 'none', '--draft']);
    assert.equal(again.code, 0, again.err);
    assert.equal(again.renders, 0);
    assert.equal(manifestOf(dir).totalFrames, m.totalFrames);

    // The dry run renders nothing.
    const dry = voice(dir, ['--asr', 'none', '--draft', '--dry-run']);
    assert.equal(dry.code, 0);
    assert.equal(dry.renders, 0);
  });
}

test('a line with wrong words gets a new take, and the captions use the heard times', () => {
  const dir = copyTemplate('remotion-app-explainer');
  const script = JSON.parse(readFileSync(join(dir, 'script.json'), 'utf8'));
  script.scenes = script.scenes.slice(0, 2);
  writeFileSync(join(dir, 'script.json'), JSON.stringify(script));
  const queue = join(dir, 'asr-queue.json');
  writeFileSync(queue, JSON.stringify([
    script.scenes[0].text.replace('reading list', 'ready lisp'),
    script.scenes[0].text.replace('reading list', 'ready lisp').replace('links', 'lynx'),
    script.scenes[0].text,
    script.scenes[1].text,
  ]));
  const model = join(dir, 'fake-model.bin');
  writeFileSync(model, 'x');
  const r = voice(dir, ['--asr', 'whisper-cli', '--asr-bin', FAKE_ASR, '--asr-model', model], { FAKE_ASR_QUEUE: queue });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.renders, 4, 'three takes of the first line and one of the second');
  const m = manifestOf(dir);
  const hook = m.lines.find((l) => l.id === script.scenes[0].id);
  assert.equal(hook.takes.length, 3);
  assert.deepEqual(hook.takes.map((t) => t.pass), [false, false, true]);
  assert.notEqual(hook.takes[1].seed, hook.takes[2].seed, 'each retake has a new seed');
  assert.equal(hook.wer, 0);
  assert.equal(m.transcriptCheck.tool, 'whisper-cli');
  checkManifest(m);
});

test('a line that fails all takes makes exit 65 and still writes the files', () => {
  const dir = copyTemplate('hyperframes-tutorial');
  const script = JSON.parse(readFileSync(join(dir, 'script.json'), 'utf8'));
  script.scenes = script.scenes.slice(0, 1);
  writeFileSync(join(dir, 'script.json'), JSON.stringify(script));
  const queue = join(dir, 'asr-queue.json');
  writeFileSync(queue, JSON.stringify(['nothing like it', 'nothing like it', 'nothing like it']));
  const model = join(dir, 'fake-model.bin');
  writeFileSync(model, 'x');
  const r = voice(dir, ['--asr', 'whisper-cli', '--asr-bin', FAKE_ASR, '--asr-model', model], { FAKE_ASR_QUEUE: queue });
  assert.equal(r.code, 65);
  assert.match(r.err, /HINT: the words are wrong in each take/);
  assert.ok(existsSync(join(dir, 'assets/voiceover/voiceover.json')));
});

test('a Short with too few words stops before it renders, unless --draft', () => {
  const dir = copyTemplate('remotion-short');
  const script = JSON.parse(readFileSync(join(dir, 'script.json'), 'utf8'));
  script.scenes = script.scenes.slice(0, 3);
  writeFileSync(join(dir, 'script.json'), JSON.stringify(script));
  const r = voice(dir, ['--asr', 'none']);
  assert.equal(r.code, 65);
  assert.equal(r.renders, 0);
  assert.match(r.err, /needs 110 to 160 words/);
});

test('a slot read changes its speed until the speech fits the slot', () => {
  const dir = copyTemplate('hyperframes-ad');
  const script = JSON.parse(readFileSync(join(dir, 'script.json'), 'utf8'));
  script.slot = 12;
  writeFileSync(join(dir, 'script.json'), JSON.stringify(script));
  const r = voice(dir, ['--asr', 'none']);
  const m = manifestOf(dir);
  assert.equal(m.totalSeconds, 12);
  const read = m.lines[0];
  if (r.code === 0) {
    assert.ok(m.checks.slot.pass);
    assert.ok(read.speech.seconds <= 12 - 0.15 && read.speech.seconds >= 11.5);
  } else {
    assert.equal(r.code, 65);
    assert.match(m.checks.slot.advice, /(cut|add) about \d+ word/);
  }
  const speeds = r.calls.filter((c) => c[0] === 'tts').map((c) => Number(c[c.indexOf('--speed') + 1] ?? 1));
  assert.ok(speeds.length >= 1);
});

test('a paid plan that Vois Studio cannot examine online gets no purchase link', () => {
  const dir = copyTemplate('remotion-short');
  const status = { cli_access_enabled: false, next_action: 'connect_and_retry', purchase_url: null, message: null };
  const r = voice(dir, ['--asr', 'none', '--draft'], { FAKE_VOIS_STATUS: JSON.stringify(status) });
  assert.equal(r.code, 7);
  assert.equal(r.renders, 0);
  assert.match(r.err, /connect the computer to the internet/);
  assert.doesNotMatch(r.err, /pricing|Show this link/);
});

test('for connect_and_retry with a message, npm run voice shows the status message as it is', () => {
  const dir = copyTemplate('remotion-short');
  const message = "Vois Studio couldn't confirm your paid plan. Connect to the internet and retry.";
  const status = { cli_access_enabled: false, next_action: 'connect_and_retry', purchase_url: null, message };
  const r = voice(dir, ['--asr', 'none', '--draft'], { FAKE_VOIS_STATUS: JSON.stringify(status) });
  assert.equal(r.code, 7);
  assert.ok(r.err.includes(`${message} Do not show a purchase page.`), r.err);
  assert.doesNotMatch(r.err, /connect the computer to the internet|pricing|Show this link/);
});

test('for a deactivation that is not complete, npm run voice shows the license status message', () => {
  const dir = copyTemplate('remotion-short');
  const status = { cli_access_enabled: false, license_valid: false, next_action: 'register', purchase_url: 'https://vois.so/pricing#credits' };
  const message = 'The license server did not complete the deactivation of this device. Try again.';
  const license = { access: 'validation_unavailable', message };
  const r = voice(dir, ['--asr', 'none', '--draft'], { FAKE_VOIS_STATUS: JSON.stringify(status), FAKE_VOIS_LICENSE: JSON.stringify(license) });
  assert.equal(r.code, 7);
  assert.equal(r.renders, 0);
  assert.ok(r.err.includes(message), r.err);
  assert.doesNotMatch(r.err, /pricing|Show this link/);
  assert.ok(r.calls.some((c) => c[0] === 'license' && c[1] === 'status'));
});

test('with no license, npm run voice tells the user to register or to activate a key', () => {
  const dir = copyTemplate('remotion-short');
  const status = { cli_access_enabled: false, license_valid: false, next_action: 'register', purchase_url: 'https://vois.so/pricing#credits' };
  const r = voice(dir, ['--asr', 'none', '--draft'], { FAKE_VOIS_STATUS: JSON.stringify(status) });
  assert.equal(r.code, 7);
  assert.match(r.err, /do the registration in Vois Studio, or to activate a license key/);
  assert.doesNotMatch(r.err, /pricing|Show this link/);
});

test('contact_support stops before a generation, also with CLI access and export credits', () => {
  const dir = copyTemplate('remotion-short');
  const status = { cli_access_enabled: true, license_valid: true, access_mode: 'payg', credit_balance: 2, next_action: 'contact_support' };
  const r = voice(dir, ['--asr', 'none', '--draft', '--use-credits'], { FAKE_VOIS_STATUS: JSON.stringify(status) });
  assert.equal(r.code, 7);
  assert.equal(r.renders, 0);
  assert.match(r.err, /support@vois\.so/);
  assert.ok(!r.calls.some((c) => c[0] === 'tts'), 'no tts generate');
});

test('a plan without CLI files gets the purchase link of vois-cli', () => {
  const dir = copyTemplate('remotion-short');
  const status = { cli_access_enabled: false, next_action: 'upgrade_plan', purchase_url: 'https://vois.so/pro/lifetime-upgrade' };
  const r = voice(dir, ['--asr', 'none', '--draft'], { FAKE_VOIS_STATUS: JSON.stringify(status) });
  assert.equal(r.code, 7);
  assert.match(r.err, /Show this link to the user: https:\/\/vois\.so\/pro\/lifetime-upgrade/);
});

test('a generation refused with plan_unconfirmed tells the user to connect, not to buy', () => {
  const dir = copyTemplate('remotion-short');
  const r = voice(dir, ['--asr', 'none', '--draft'], { FAKE_VOIS_GENERATE_EXIT: '7', FAKE_VOIS_GENERATE_REASON: 'plan_unconfirmed' });
  assert.equal(r.code, 7);
  assert.match(r.err, /\(plan_unconfirmed\).*\n.*connect the computer to the internet/);
  assert.doesNotMatch(r.err, /purchase_url/);
});
