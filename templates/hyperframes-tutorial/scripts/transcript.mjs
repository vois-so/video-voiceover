// transcript.mjs: the transcript check of the video-voiceover templates.
// Finds a transcript tool on this computer (whisper.cpp `whisper-cli`, or the Python
// `whisper`), transcribes one take with word times, gives the word error rate against
// the script, and aligns the script words to the heard words. Then the captions show
// the script text at the times that the voice said each word.
// Node.js 18+. No npm dependencies. Audio does not leave this computer.
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Vois Studio. Released under the MIT License:
// https://opensource.org/license/mit

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { wordWeight, writeWav } from './vois-voice.mjs';

// ---------------------------------------------------------------- tools

function which(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() || null : null;
}

// A whisper.cpp model file in a usual folder: base.en first, then base, small, tiny.
export function findCppModel(language) {
  const english = langCode(language) === 'en';
  const dirs = [join(homedir(), '.cache', 'whisper'), '/opt/homebrew/share/whisper-cpp/models', '/usr/local/share/whisper-cpp/models'];
  const rank = english ? ['base.en', 'base', 'small.en', 'small', 'tiny.en', 'tiny'] : ['base', 'small', 'tiny'];
  let best = null;
  for (const d of dirs) {
    let names = [];
    try { names = readdirSync(d); } catch { continue; }
    for (const n of names) {
      const m = n.match(/^[a-z]+-(base|small|tiny)(\.en)?\.bin$/);
      if (!m) continue;
      const r = rank.indexOf(m[1] + (m[2] || ''));
      if (r >= 0 && (!best || r < best.r)) best = { r, file: join(d, n) };
    }
  }
  return best?.file || null;
}

// opts: { asr: 'auto'|'whisper-cli'|'whisper'|'none', asrBin, asrModel, language }
// Returns { kind, bin, model } or { kind: null, why }.
export function findAsr(opts = {}) {
  const want = opts.asr || 'auto';
  if (want === 'none') return { kind: null, why: 'the transcript check is off (--asr none)' };
  const order = want === 'auto' ? ['whisper-cli', 'whisper'] : [want];
  const notes = [];
  for (const kind of order) {
    if (kind === 'whisper-cli') {
      const bin = (want === 'whisper-cli' && opts.asrBin) || which('whisper-cli') || which('whisper-cpp');
      const model = [opts.asrModel, process.env.WHISPER_CPP_MODEL].find((m) => m && existsSync(m)) || findCppModel(opts.language);
      if (bin && model) return { kind, bin, model };
      if (bin) notes.push('whisper-cli has no model file (give --asr-model <model file>)');
    } else if (kind === 'whisper') {
      const bin = (want === 'whisper' && opts.asrBin) || which('whisper');
      if (bin) return { kind, bin, model: opts.asrModel || (langCode(opts.language) === 'en' ? 'base.en' : 'base') };
    } else {
      throw new Error(`--asr must be auto, whisper-cli, whisper or none (not ${kind})`);
    }
  }
  return { kind: null, why: notes[0] || 'no transcript tool found (install whisper.cpp or whisper)' };
}

// ---------------------------------------------------------------- languages

const LANG = {
  english: 'en', german: 'de', spanish: 'es', french: 'fr', italian: 'it', portuguese: 'pt', dutch: 'nl', japanese: 'ja',
  chinese: 'zh', korean: 'ko', hindi: 'hi', arabic: 'ar', russian: 'ru', polish: 'pl', turkish: 'tr', swedish: 'sv',
  danish: 'da', norwegian: 'no', finnish: 'fi', greek: 'el', hebrew: 'he', malay: 'ms', swahili: 'sw', indonesian: 'id',
  vietnamese: 'vi', thai: 'th', tagalog: 'tl', czech: 'cs', ukrainian: 'uk', romanian: 'ro', hungarian: 'hu',
};
export const langCode = (l) => LANG[String(l || '').toLowerCase()] || (String(l || '').length === 2 ? String(l).toLowerCase() : null);

// ---------------------------------------------------------------- run a transcript

// The whisper.cpp input must be 16 kHz mono 16-bit PCM. This makes it without ffmpeg.
export function resample(samples, from, to) {
  if (from === to) return samples;
  // A short box filter before a downsample keeps most of the alias noise out.
  let src = samples;
  if (to < from) {
    const k = Math.max(1, Math.round(from / to));
    if (k > 1) {
      src = new Float32Array(samples.length);
      let acc = 0;
      for (let i = 0; i < samples.length; i++) {
        acc += samples[i];
        if (i >= k) acc -= samples[i - k];
        src[i] = acc / Math.min(i + 1, k);
      }
      // Undo the delay of the box filter.
      const shift = Math.floor((k - 1) / 2);
      if (shift) src = Float32Array.from({ length: src.length }, (_, i) => src[Math.min(src.length - 1, i + shift)]);
    }
  }
  const n = Math.floor((samples.length * to) / from);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * from) / to;
    const i0 = Math.floor(x);
    const i1 = Math.min(src.length - 1, i0 + 1);
    const f = x - i0;
    out[i] = src[i0] * (1 - f) + src[i1] * f;
  }
  return out;
}

// Merges whisper.cpp tokens (from -ojf) into words. A token that starts with a space
// starts a new word. Special tokens such as [_BEG_] are dropped. Times are in seconds.
export function parseWhisperCppJson(doc) {
  const words = [];
  for (const seg of doc?.transcription || []) {
    const tokens = seg.tokens || [];
    if (!tokens.length && seg.text) {
      // No token list: one word for each item in the segment text, spread over the segment.
      const parts = seg.text.trim().split(/\s+/).filter(Boolean);
      const t0 = seg.offsets.from / 1000;
      const t1 = seg.offsets.to / 1000;
      parts.forEach((p, i) => words.push({ text: p, start: t0 + ((t1 - t0) * i) / parts.length, end: t0 + ((t1 - t0) * (i + 1)) / parts.length }));
      continue;
    }
    for (const t of tokens) {
      const text = t.text ?? '';
      if (/^\s*\[_[A-Z0-9_]+\]\s*$/.test(text) || /^\s*\[_/.test(text)) continue;
      const start = (t.offsets?.from ?? 0) / 1000;
      const end = (t.offsets?.to ?? 0) / 1000;
      const last = words[words.length - 1];
      if (!/^\s/.test(text) && last) {
        last.text += text;
        last.end = Math.max(last.end, end);
      } else if (text.trim()) {
        words.push({ text: text.trim(), start, end });
      }
    }
  }
  return { text: words.map((w) => w.text).join(' '), words: words.filter((w) => /[\p{L}\p{N}]/u.test(w.text)) };
}

// Reads the JSON of the Python whisper with --word_timestamps True.
export function parseWhisperJson(doc) {
  const words = [];
  for (const seg of doc?.segments || []) {
    if (Array.isArray(seg.words) && seg.words.length) {
      for (const w of seg.words) if (String(w.word).trim()) words.push({ text: String(w.word).trim(), start: w.start, end: w.end });
    } else if (seg.text) {
      const parts = seg.text.trim().split(/\s+/).filter(Boolean);
      parts.forEach((p, i) => words.push({ text: p, start: seg.start + ((seg.end - seg.start) * i) / parts.length, end: seg.start + ((seg.end - seg.start) * (i + 1)) / parts.length }));
    }
  }
  return { text: String(doc?.text ?? words.map((w) => w.text).join(' ')).replace(/\s+/g, ' ').trim(), words };
}

// Transcribes one WAV (an object from readWav). Returns { text, words } or { error }.
export function transcribe(asr, wav, language) {
  if (!asr?.kind) return null;
  const code = langCode(language);
  const tmp = mkdtempSync(join(tmpdir(), 'vois-transcript-'));
  try {
    if (asr.kind === 'whisper-cli') {
      const in16 = join(tmp, 'in16k.wav');
      writeWav(in16, resample(wav.samples, wav.sampleRate, 16000), 16000);
      const r = spawnSync(asr.bin, ['-m', asr.model, '-f', in16, '-l', code || 'auto', '-ojf', '-of', join(tmp, 'out'), '-np'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const out = join(tmp, 'out.json');
      if (r.error || r.status !== 0 || !existsSync(out)) return { error: tail(r.error?.message || r.stderr || 'whisper-cli failed') };
      return parseWhisperCppJson(JSON.parse(readFileSync(out, 'utf8')));
    }
    const args = [wav.file, '--model', asr.model, '--output_format', 'json', '--output_dir', tmp, '--word_timestamps', 'True',
      '--fp16', 'False', '--verbose', 'False', '--condition_on_previous_text', 'False'];
    if (code) args.push('--language', code);
    const r = spawnSync(asr.bin, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const name = wav.file.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
    const out = join(tmp, `${name}.json`);
    if (r.error || r.status !== 0 || !existsSync(out)) return { error: tail(r.error?.message || r.stderr || 'whisper failed') };
    return parseWhisperJson(JSON.parse(readFileSync(out, 'utf8')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const tail = (s) => String(s).trim().split('\n').slice(-2).join(' ');

// ---------------------------------------------------------------- words and numbers

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function under1000(n) {
  const out = [];
  if (n >= 100) { out.push(ONES[Math.floor(n / 100)], 'hundred'); n %= 100; }
  if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; if (n) out.push(ONES[n]); } else if (n || !out.length) out.push(ONES[n]);
  return out;
}
function cardinal(n) {
  if (n === 0) return ['zero'];
  const out = [];
  for (const [v, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
    if (n >= v) { out.push(...under1000(Math.floor(n / v)), w); n %= v; }
  }
  if (n) out.push(...under1000(n));
  return out;
}
// English words for the digits that a transcript writes: 2024, 15, 10,000, 9.99, 3:30.
function numberWords(tok) {
  const t = tok.replace(/,/g, '');
  let m;
  if ((m = t.match(/^(\d{1,2}):(\d{2})$/))) return [...cardinal(+m[1]), ...(m[2] === '00' ? [] : +m[2] < 10 ? ['oh', ONES[+m[2]]] : cardinal(+m[2]))];
  if ((m = t.match(/^(\d+)\.(\d+)$/))) return [...cardinal(+m[1]), 'point', ...[...m[2]].map((d) => ONES[+d])];
  if (/^\d{4}$/.test(t) && +t >= 1100 && +t < 2100 && !(+t >= 2000 && +t < 2010) && +t % 100 !== 0) {
    return [...cardinal(Math.floor(+t / 100)), ...(+t % 100 < 10 ? ['oh', ONES[+t % 100]] : cardinal(+t % 100))];
  }
  if (/^\d{1,12}$/.test(t)) return cardinal(+t);
  if ((m = t.match(/^(\d+)(st|nd|rd|th)$/))) return cardinal(+m[1]);
  return [tok];
}

// Normal form of one written word: zero or more compare tokens.
export function normalizeWord(word, opts = {}) {
  let t = String(word).normalize('NFKC').toLowerCase()
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[$€£](\d[\d,.]*)/g, (x, n) => `${n} ${x[0] === '$' ? 'dollars' : x[0] === '€' ? 'euros' : 'pounds'}`)
    .replace(/(\d)%/g, '$1 percent')
    .replace(/&/g, ' and ')
    .replace(/[‐-―-]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}':.,\s]/gu, ' ')
    .replace(/(?<!\d)[.,:]|[.,:](?!\d)/g, ' ')
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ');
  let list = t.split(/\s+/).filter(Boolean);
  if (opts.english !== false) list = list.flatMap((w) => (/\d/.test(w) ? numberWords(w) : [w]));
  const map = opts.heardAs;
  if (map && map.size) list = list.flatMap((w) => map.get(w) ?? [w]);
  return list;
}

// heardAs: { "Vois": "voice" } tells the check how a transcript writes a name.
export function heardAsMap(obj, english = true) {
  const map = new Map();
  for (const [k, v] of Object.entries(obj || {})) {
    const key = normalizeWord(k, { english });
    if (key.length === 1) map.set(key[0], normalizeWord(String(v), { english }));
  }
  return map;
}

// The written words of a script, as they show in captions. Bracket tags are not words.
export const scriptWords = (text) => String(text).replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

function tokens(words, opts) {
  const out = [];
  words.forEach((w, i) => normalizeWord(typeof w === 'string' ? w : w.text, opts).forEach((t) => out.push({ t, i })));
  return out;
}

// Levenshtein alignment of two token lists. Two more steps cost nothing: one script
// word that the transcript writes as two words ("readlane" and "read lane"), and two
// script words that it writes as one. Returns, for each ref token, the range of hyp
// tokens [h0, h1] on its step, or null for a missing word, and the token distance.
function align(ref, hyp) {
  const R = ref.length;
  const H = hyp.length;
  const d = Array.from({ length: R + 1 }, () => new Uint32Array(H + 1));
  for (let i = 0; i <= R; i++) d[i][0] = i;
  for (let j = 0; j <= H; j++) d[0][j] = j;
  const split = (i, j) => i >= 1 && j >= 2 && ref[i - 1].t === hyp[j - 2].t + hyp[j - 1].t;
  const merge = (i, j) => i >= 2 && j >= 1 && ref[i - 2].t + ref[i - 1].t === hyp[j - 1].t;
  for (let i = 1; i <= R; i++) {
    for (let j = 1; j <= H; j++) {
      let v = Math.min(d[i - 1][j - 1] + (ref[i - 1].t === hyp[j - 1].t ? 0 : 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
      if (split(i, j)) v = Math.min(v, d[i - 1][j - 2]);
      if (merge(i, j)) v = Math.min(v, d[i - 2][j - 1]);
      d[i][j] = v;
    }
  }
  const pair = new Array(R).fill(null);
  let i = R;
  let j = H;
  while (i > 0 && j > 0) {
    const same = ref[i - 1].t === hyp[j - 1].t;
    if (split(i, j) && d[i][j] === d[i - 1][j - 2]) { pair[i - 1] = { h0: j - 2, h1: j - 1, exact: true }; i--; j -= 2; } else if (merge(i, j) && d[i][j] === d[i - 2][j - 1]) {
      pair[i - 1] = { h0: j - 1, h1: j - 1, exact: true };
      pair[i - 2] = { h0: j - 1, h1: j - 1, exact: true };
      i -= 2; j--;
    } else if (d[i][j] === d[i - 1][j - 1] + (same ? 0 : 1)) { pair[i - 1] = { h0: j - 1, h1: j - 1, exact: same }; i--; j--; } else if (d[i][j] === d[i - 1][j] + 1) i--; else j--;
  }
  return { distance: d[R][H], pair };
}

// Word error rate of the heard text against the script text. 0 is a perfect match.
export function wordErrorRate(scriptText, heardText, opts = {}) {
  const english = opts.english !== false;
  const heardAs = opts.heardAs instanceof Map ? opts.heardAs : heardAsMap(opts.heardAs, english);
  const ref = tokens(scriptWords(scriptText), { english, heardAs });
  const hyp = tokens(String(heardText).split(/\s+/).filter(Boolean), { english });
  if (!ref.length) return hyp.length ? 1 : 0;
  return Math.round((align(ref, hyp).distance / ref.length) * 1000) / 1000;
}

// Gives each script word the time of the heard word that it aligns with. Script words
// with no heard word get a time between their neighbours, by syllable weight.
// heard: [{ text, start, end }] in seconds. span: { start, end } of the speech.
// Returns [{ text, start, end, heard: true|false }], one for each script word.
export function alignWords(scriptText, heard, span = null, opts = {}) {
  const english = opts.english !== false;
  const heardAs = opts.heardAs instanceof Map ? opts.heardAs : heardAsMap(opts.heardAs, english);
  const written = scriptWords(scriptText);
  const ref = tokens(written, { english, heardAs });
  const hyp = [];
  for (const w of heard || []) {
    const ts = normalizeWord(w.text, { english });
    ts.forEach((t, k) => hyp.push({ t, start: w.start + ((w.end - w.start) * k) / ts.length, end: w.start + ((w.end - w.start) * (k + 1)) / ts.length }));
  }
  const { pair } = align(ref, hyp);
  const out = written.map((text) => ({ text, start: null, end: null, heard: false }));
  ref.forEach((r, k) => {
    const p = pair[k];
    if (!p) return;
    const w = out[r.i];
    const h0 = hyp[p.h0];
    const h1 = hyp[p.h1];
    w.start = w.start === null ? h0.start : Math.min(w.start, h0.start);
    w.end = w.end === null ? h1.end : Math.max(w.end, h1.end);
    if (p.exact) w.heard = true;
  });
  // Fill the words with no time.
  const s0 = span?.start ?? (hyp[0]?.start ?? 0);
  const s1 = span?.end ?? (hyp[hyp.length - 1]?.end ?? s0 + written.length * 0.4);
  for (let i = 0; i < out.length;) {
    if (out[i].start !== null) { i++; continue; }
    let j = i;
    while (j < out.length && out[j].start === null) j++;
    const from = i > 0 ? out[i - 1].end : s0;
    const to = j < out.length ? out[j].start : Math.max(from, s1);
    const weights = out.slice(i, j).map((w) => wordWeight(w.text));
    const total = weights.reduce((a, b) => a + b, 0);
    let t = from;
    for (let k = i; k < j; k++) {
      const dur = ((to - from) * weights[k - i]) / total;
      out[k].start = t;
      out[k].end = t + dur;
      t += dur;
    }
    i = j;
  }
  // Keep the times in order, with no overlap.
  for (let i = 0; i < out.length; i++) {
    if (i > 0 && out[i].start < out[i - 1].start) out[i].start = out[i - 1].start;
    if (out[i].end < out[i].start) out[i].end = out[i].start;
    if (i > 0 && out[i - 1].end > out[i].start) out[i - 1].end = out[i].start;
  }
  return out.map((w) => ({ text: w.text, start: r3(w.start), end: r3(Math.max(w.end, w.start + 0.04)), heard: w.heard }));
}

const r3 = (x) => Math.round(x * 1000) / 1000;
