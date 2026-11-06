#!/usr/bin/env node
// A fake vois-cli for the tests. It answers "status" and "tts generate". For a line, it
// writes a WAV with a tone burst for each word and silence at each comma and full stop,
// so the speech analysis finds the words and the pauses. --speed makes it faster.
// FAKE_VOIS_LOG, when set, gets one JSON line for each command.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
if (process.env.FAKE_VOIS_LOG) appendFileSync(process.env.FAKE_VOIS_LOG, JSON.stringify(argv) + '\n');

if (argv[0] === 'status') {
  process.stdout.write(JSON.stringify({ status: 'running', cli_access_enabled: true, license_valid: true, access_mode: 'subscription', plan_code: 'pro', next_action: 'ready', version: 'test' }));
  process.exit(0);
}
if (argv[0] !== 'tts' || argv[1] !== 'generate') {
  process.stderr.write(JSON.stringify({ error: { code: 64, message: 'unsupported in the fake CLI' } }));
  process.exit(64);
}
let text = opt('--text');
if (text === '-') text = readFileSync(0, 'utf8');
const out = opt('--output');
const speed = Number(opt('--speed') ?? 1);
const rate = 24000;
const parts = [{ silence: 0.12 }];
for (const w of text.trim().split(/\s+/)) {
  const syl = Math.max(1, (w.toLowerCase().match(/[aeiouy]+/g) || []).length);
  parts.push({ tone: (0.16 + 0.11 * syl) / speed });
  if (/[.!?]$/.test(w)) parts.push({ silence: 0.36 / speed });
  else if (/[,;:]$/.test(w)) parts.push({ silence: 0.24 / speed });
  else parts.push({ silence: 0.03 / speed });
}
parts.push({ silence: 0.15 });
const n = Math.round(parts.reduce((a, p) => a + (p.tone ?? p.silence), 0) * rate);
const pcm = new Int16Array(n);
let at = 0;
for (const p of parts) {
  const len = Math.round((p.tone ?? p.silence) * rate);
  if (p.tone) for (let i = 0; i < len; i++) pcm[at + i] = Math.round(9000 * Math.sin((2 * Math.PI * 220 * i) / rate) * Math.sin((Math.PI * i) / len));
  at += len;
}
const buf = Buffer.alloc(44 + n * 2);
buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8, 'ascii');
buf.write('fmt ', 12, 'ascii'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36, 'ascii'); buf.writeUInt32LE(n * 2, 40);
Buffer.from(pcm.buffer).copy(buf, 44);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, buf);
process.stdout.write(JSON.stringify({ path: out, duration_secs: n / rate, engine_used: opt('--engine') ?? 'expressive', voice: opt('--voice') ?? null }));
