#!/usr/bin/env node
// A fake whisper-cli for the tests. It takes the next transcript from the JSON list in
// FAKE_ASR_QUEUE (and removes it), spreads its words over the input WAV, and writes the
// whisper.cpp -ojf JSON. With an empty list it says nothing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const wav = readFileSync(opt('-f'));
const seconds = wav.readUInt32LE(40) / 2 / wav.readUInt32LE(24);
const qfile = process.env.FAKE_ASR_QUEUE;
const queue = qfile && existsSync(qfile) ? JSON.parse(readFileSync(qfile, 'utf8')) : [];
const text = queue.length ? queue.shift() : '';
if (qfile) writeFileSync(qfile, JSON.stringify(queue));
const words = text.split(/\s+/).filter(Boolean);
const t0 = 0.12;
const step = words.length ? (seconds - 0.27) / words.length : 0;
const tokens = [{ text: '[_BEG_]', offsets: { from: 0, to: 0 } }];
words.forEach((w, i) => tokens.push({ text: ` ${w}`, offsets: { from: Math.round((t0 + i * step) * 1000), to: Math.round((t0 + (i + 1) * step) * 1000) } }));
writeFileSync(`${opt('-of')}.json`, JSON.stringify({ transcription: [{ text: ` ${text}`, offsets: { from: 0, to: Math.round(seconds * 1000) }, tokens }] }));
