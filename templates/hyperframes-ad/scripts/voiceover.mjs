#!/usr/bin/env node
// voiceover.mjs: the voice of a video-voiceover template, made with Vois Studio.
// Reads script.json, speaks each line with vois-cli, checks each take with a transcript
// and makes a new take of a line with wrong words, aligns the script words to the heard
// words, and writes the audio, the timing manifest and the captions for the video.
//
//   node scripts/voiceover.mjs --target remotion|hyperframes --layout scenes|tight|slot
//        [--script script.json] [--project .] [--fps 30] [--tries 3] [--max-wer 0.15]
//        [--asr auto|whisper-cli|whisper|none] [--asr-bin PATH] [--asr-model PATH|NAME]
//        [--only a,b] [--force] [--recheck] [--draft] [--dry-run] [--use-credits] [--cli PATH]
//
// Layouts:
//   scenes  one clip for each scene. Scene length = lead + clip + tail (explainer, tutorial)
//   tight   lines cut at the speech ends and joined with a short gap (vertical Short)
//   slot    one read of all lines, fitted to a slot of seconds (ad)
//
// Exit 0: all lines and checks pass. Exit 65: a line or a check failed; the files are
// written. Other exit codes follow vois-cli.
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Vois Studio. Released under the MIT License:
// https://opensource.org/license/mit

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VoisError, analyseSpeech, countWords, creditGate, findCli, fingerprint, joinWavs, log, main, num, parseArgs,
  preflight, readJson, readWav, renderLine, round3, takeProblem, takesDirection, timePhrases, timeWords, toSrt,
  wrap, writeJson, writeWav,
} from './vois-voice.mjs';
import { alignWords, findAsr, heardAsMap, langCode, scriptWords, transcribe, wordErrorRate } from './transcript.mjs';

const HELP = `Usage: node scripts/voiceover.mjs --target remotion|hyperframes --layout scenes|tight|slot [options]
  --script FILE      the script (default: script.json)
  --project DIR      project root (default: current folder)
  --fps N            frame rate of the video (default: 30)
  --tries N          takes for each line, the first take included (default: 3, slot: 4)
  --max-wer N        highest word error rate that passes (default: 0.15)
  --asr KIND         auto | whisper-cli | whisper | none (default: auto)
  --asr-bin PATH     path of the transcript tool
  --asr-model M      whisper.cpp model file, or a whisper model name
  --only a,b         render only these scene ids
  --force            render again even when nothing changed
  --recheck          check the kept takes again, and make retakes of lines that fail
  --draft            do not stop for the word count of a Short
  --dry-run          show the plan, render nothing
  --use-credits      allow a run that uses export credits (Free plan)
  --cli PATH         path to vois-cli`;

export const TARGETS = {
  remotion: { out: join('public', 'voiceover'), base: 'public' },
  hyperframes: { out: join('assets', 'voiceover'), base: '.', index: 'index.html' },
};
export const LAYOUTS = ['scenes', 'tight', 'slot'];
const VOICE_KEYS = new Set(['id', 'text', 'say', 'instruct', 'direction', 'voice', 'engine', 'language', 'speed', 'seed', 'lead', 'tail', 'minSeconds']);

// Slot and tight constants (from the ad-voiceover and faceless-short skills).
const PRE = 0.05; // silence before the voice in a slot read
const EDGE = 0.05; // audio kept around the speech of a slot read
const PAD = 0.04; // audio kept around the speech of each line of a Short
const MIN_FACTOR = 0.85;
const MAX_FACTOR = 1.15;

const toPosix = (p) => p.split(sep).join('/');

// A new take needs a new seed. The seed comes from the line key, so a run can be repeated.
export const retakeSeed = (key, take) => parseInt(createHash('sha256').update(`${key}:${take}`).digest('hex').slice(0, 8), 16) % 2147483647;

// ---------------------------------------------------------------- script

export function loadScript(doc, a = {}) {
  if (!doc || typeof doc !== 'object') throw new VoisError('script.json must be an object with "scenes".', 3);
  const list = Array.isArray(doc) ? doc : doc.scenes ?? doc.lines;
  const top = Array.isArray(doc) ? {} : doc;
  if (!Array.isArray(list) || !list.length) throw new VoisError('script.json has no scenes. Give "scenes": [{ "id", "text" }].', 3);
  const pick = (k, d) => a[k] ?? top[k] ?? d;
  const base = {
    voice: pick('voice') ?? null,
    engine: pick('engine', 'expressive'),
    language: pick('language', 'English'),
    speed: num(pick('speed'), 1),
    instruct: top.instruct ?? top.direction ?? null,
    lead: num(pick('lead'), 0.25),
    tail: num(pick('tail'), 0.5),
  };
  const seen = new Set();
  const scenes = list.map((s, i) => {
    if (!s || typeof s.text !== 'string' || !s.text.trim()) throw new VoisError(`Scene ${i + 1} has no text.`, 3);
    const id = String(s.id ?? `scene-${String(i + 1).padStart(2, '0')}`);
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id)) throw new VoisError(`Scene id "${id}" must use only letters, digits, - and _.`, 3);
    if (seen.has(id)) throw new VoisError(`Scene id "${id}" is used two times.`, 3);
    seen.add(id);
    const visual = Object.fromEntries(Object.entries(s).filter(([k]) => !VOICE_KEYS.has(k)));
    const sc = {
      id,
      text: s.text.trim().replace(/\s+/g, ' '),
      say: typeof s.say === 'string' && s.say.trim() ? s.say.trim() : null,
      instruct: s.instruct ?? s.direction ?? base.instruct,
      voice: s.voice ?? base.voice,
      engine: s.engine ?? base.engine,
      language: s.language ?? base.language,
      speed: num(s.speed, base.speed),
      seed: s.seed ?? null,
      lead: num(s.lead, base.lead),
      tail: num(s.tail, base.tail),
      minSeconds: num(s.minSeconds, 0),
      visual,
    };
    if (sc.instruct && !takesDirection(sc.engine)) sc.instruct = null;
    sc.spoken = sc.say ?? sc.text;
    return sc;
  });
  return { top, base, scenes };
}

// ---------------------------------------------------------------- checks of one take

// Words of a take with no transcript: phrase ends on the measured pauses, words by syllables.
export function estimateWords(text, an) {
  const clean = scriptWords(text).join(' ');
  if (!clean || an.silent) return [];
  return timePhrases(clean, an, 0).flatMap(timeWords).map((w) => ({ ...w, heard: false }));
}

// Checks one take: the signal, then the words. Returns the result and a score (lower is better).
export function checkTake(ctx, line, file) {
  const wav = readWav(file);
  const an = analyseSpeech(wav);
  const problem = takeProblem(line.spoken, an);
  let wer = null;
  let heard = null;
  let words = null;
  let asrError = null;
  if (ctx.asr.kind && !an.silent) {
    const t = transcribe(ctx.asr, wav, line.language);
    if (t?.error) asrError = t.error;
    else if (t) {
      const opts = { english: langCode(line.language) === 'en', heardAs: ctx.heardAs };
      heard = t.text;
      wer = wordErrorRate(line.text, t.text, opts);
      words = alignWords(line.text, t.words, an, opts);
    }
  }
  if (!words) words = estimateWords(line.text, an);
  return judge({ wav, an, problem, wer, heard, words, asrError }, ctx.maxWer);
}

export function judge(take, maxWer) {
  const werOk = take.wer === null || take.wer <= maxWer;
  return { ...take, pass: !take.problem && werOk, score: (take.problem ? 10 : 0) + (take.wer ?? 0) };
}

const describe = (c) => [c.problem, c.wer !== null ? `WER ${c.wer}` : null, c.asrError ? `transcript: ${c.asrError}` : null].filter(Boolean).join(', ');

function cleanTakes(stem) {
  for (let t = 1; t <= 9; t++) rmSync(`${stem}.take${t}.wav`, { force: true });
}

const SAME_WORD_HINT = '  HINT: the words are wrong in each take. A new take does not correct a word that the voice says incorrectly. '
  + 'Respell the word in "say" (for example "Read Lane"). If only the transcript spells it differently, add a "heardAs" spelling.';

function hintIfStuck(takes, maxWer) {
  if (takes.some((k) => k.pass)) return;
  if (takes.filter((k) => k.wer !== null && k.wer > maxWer).length >= 2) log(SAME_WORD_HINT);
}

// Speaks one line until a take passes or the tries end. Keeps the best take at line.file.
function voiceLine(ctx, line) {
  const stem = line.file.replace(/\.wav$/, '');
  const takes = [];
  for (let t = 1; t <= ctx.tries; t++) {
    const seed = t === 1 ? line.seed : retakeSeed(line.key, t);
    const tmp = `${stem}.take${t}.wav`;
    log(`render ${line.id} (take ${t}${seed !== null && seed !== undefined ? `, seed ${seed}` : ''})`);
    const res = renderLine(ctx.cli, { ...line, text: line.spoken, out: tmp, seed });
    const c = checkTake(ctx, line, tmp);
    takes.push({ take: t, seed, tmp, engine: res.engine_used ?? line.engine, ...c });
    log(`  ${c.pass ? 'PASS' : 'FAIL'}${describe(c) ? `: ${describe(c)}` : ''}`);
    if (c.pass) break;
    if (c.heard) log(`  expected: ${line.text}\n  heard:    ${c.heard}`);
  }
  hintIfStuck(takes, ctx.maxWer);
  const best = takes.find((k) => k.pass) ?? takes.reduce((x, y) => (y.score < x.score ? y : x));
  renameSync(best.tmp, line.file);
  cleanTakes(stem);
  return { ...best, takes: takes.map(({ take, seed, wer, heard, problem, pass }) => ({ take, seed, wer, heard, problem, pass })) };
}

// Uses the kept take. With --recheck, checks it again and makes retakes when it fails.
function keepLine(ctx, line, prev, voicer = voiceLine) {
  if (!ctx.recheck) {
    const wav = readWav(line.file);
    return { wav, an: analyseSpeech(wav), words: prev.words, wer: prev.wer, heard: prev.heard, problem: prev.problem, pass: prev.pass, seed: prev.seed, engine: prev.engine, takes: prev.takes, kept: true };
  }
  const c = checkTake(ctx, line, line.file);
  log(`check ${line.id}: ${c.pass ? 'PASS' : 'FAIL'}${describe(c) ? `: ${describe(c)}` : ''}`);
  if (c.pass || !ctx.cli) return { ...c, seed: prev.seed, engine: prev.engine, takes: prev.takes, kept: true };
  return voicer(ctx, line);
}

// ---------------------------------------------------------------- timelines

// scenes: one clip for each scene. Lengths in whole frames.
export function scenesTimeline(lines, fps) {
  let at = 0;
  const audio = [];
  const scenes = [];
  const words = [];
  const parts = [];
  lines.forEach((l) => {
    const leadF = Math.round(l.lead * fps);
    const clipF = Math.ceil(l.wav.duration * fps - 1e-6);
    const tailF = Math.round(l.tail * fps);
    const sceneF = Math.max(leadF + clipF + tailF, Math.ceil(l.minSeconds * fps - 1e-6));
    const t0 = at / fps;
    const a0 = (at + leadF) / fps;
    audio.push({ id: l.id, file: l.file, startFrame: at + leadF, durationFrames: clipF, start: round3(a0), duration: round3(clipF / fps) });
    scenes.push({ id: l.id, startFrame: at, durationFrames: sceneF });
    for (const w of l.words) words.push({ text: w.text, start: round3(a0 + w.start), end: round3(a0 + w.end), scene: scenes.length - 1, heard: w.heard });
    parts.push({ silence: leadF / fps }, { wav: l.wav }, { silence: (sceneF - leadF) / fps - l.wav.duration });
    at += sceneF;
  });
  return { totalFrames: at, audio, scenes, words, parts };
}

// tight: each line cut at its speech ends and joined with a short gap, from time 0.
export function tightTimeline(lines, fps, gap = 0.25, tail = 0.6) {
  const parts = [];
  const words = [];
  const rows = [];
  let at = 0;
  lines.forEach((l, i) => {
    const { wav, an } = l;
    const rate = wav.sampleRate;
    const a0 = Math.floor(Math.max(0, an.start - PAD) * rate);
    const a1 = Math.ceil(Math.min(wav.duration, an.end + PAD) * rate);
    const piece = { ...wav, samples: wav.samples.subarray(a0, a1), frames: a1 - a0, duration: (a1 - a0) / rate };
    if (i > 0) { parts.push({ silence: gap }); at += Math.round(gap * rate) / rate; }
    parts.push({ wav: piece });
    const shift = at - a0 / rate;
    rows.push({ id: l.id, start: round3(at), speechStart: round3(an.start + shift), speechEnd: round3(an.end + shift) });
    for (const w of l.words) words.push({ text: w.text, start: round3(w.start + shift), end: round3(w.end + shift), scene: i, heard: w.heard });
    at += piece.duration;
  });
  const audioSeconds = at;
  const totalFrames = Math.ceil((audioSeconds + tail) * fps - 1e-6);
  const starts = rows.map((r, i) => (i === 0 ? 0 : Math.round(r.start * fps)));
  const scenes = rows.map((r, i) => ({ id: r.id, startFrame: starts[i], durationFrames: (i + 1 < rows.length ? starts[i + 1] : totalFrames) - starts[i] }));
  return { totalFrames, scenes, words, parts, rows, audioSeconds };
}

// slot: one read, PRE seconds of silence, then the speech, padded to the slot length.
export function slotTimeline(take, sceneWordCounts, slot, fps) {
  const { wav, an } = take;
  const rate = wav.sampleRate;
  const from = Math.max(0, Math.floor((an.start - EDGE) * rate));
  const to = Math.min(wav.frames, Math.ceil((an.end + EDGE) * rate));
  const total = Math.round(slot * rate);
  const pre = Math.round(PRE * rate);
  const pcm = new Float32Array(total);
  pcm.set(wav.samples.subarray(from, Math.min(to, from + total - pre)), pre);
  const shift = pre / rate - from / rate;
  const words = take.words.map((w) => ({ text: w.text, start: round3(w.start + shift), end: round3(w.end + shift), heard: w.heard }));
  // Each word belongs to the scene that holds it in the script.
  let k = 0;
  sceneWordCounts.forEach((n, s) => { for (let j = 0; j < n && k < words.length; j++, k++) words[k].scene = s; });
  for (; k < words.length; k++) words[k].scene = sceneWordCounts.length - 1;
  const totalFrames = Math.round(slot * fps);
  const firstWord = sceneWordCounts.map((_, s) => words.findIndex((w) => w.scene === s));
  const starts = [];
  firstWord.forEach((w, s) => {
    const t = s === 0 || w < 0 ? 0 : Math.max(0, words[w].start - 0.12);
    starts.push(s === 0 ? 0 : Math.max(starts[s - 1] + 1, Math.min(totalFrames - 1, Math.round(t * fps))));
  });
  const scenes = starts.map((f, s) => ({ startFrame: f, durationFrames: (s + 1 < starts.length ? starts[s + 1] : totalFrames) - f }));
  return { totalFrames, scenes, words, pcm, rate, speechStart: round3(an.start + shift), speechEnd: round3(an.end + shift) };
}

// ---------------------------------------------------------------- captions

// Caption cues as word ranges. A cue stops at a sentence end and at a scene change.
// With maxWords, each phrase is cut into groups of about the same size (Short captions).
export function makeCues(words, style = {}) {
  const maxChars = style.maxChars ?? 40;
  const maxLines = style.maxLines ?? 2;
  const maxWords = style.maxWords ?? Infinity;
  const hold = style.hold ?? 0.3;
  const groups = [];
  const end = /[.!?…]["'”’)\]]*$/;
  const clause = /[,;:–—]["'”’)\]]*$/;
  const text = (ix) => ix.map((i) => words[i].text).join(' ');
  if (Number.isFinite(maxWords)) {
    let phrase = [];
    const flushPhrase = () => {
      if (!phrase.length) return;
      let k = Math.ceil(phrase.length / maxWords);
      const cut = () => Array.from({ length: k }, (_, n) => phrase.slice(Math.round((n * phrase.length) / k), Math.round(((n + 1) * phrase.length) / k)));
      let g = cut();
      while (k < phrase.length && g.some((x) => text(x).length > maxChars)) { k++; g = cut(); }
      groups.push(...g.filter((x) => x.length));
      phrase = [];
    };
    words.forEach((w, i) => {
      if (phrase.length && words[phrase[phrase.length - 1]].scene !== w.scene) flushPhrase();
      phrase.push(i);
      if (end.test(w.text) || clause.test(w.text)) flushPhrase();
    });
    flushPhrase();
  } else {
    const fits = (ix) => wrap(text(ix), maxChars).length <= maxLines;
    let cur = [];
    const flush = () => { if (cur.length) groups.push(cur); cur = []; };
    words.forEach((w, i) => {
      if (cur.length && words[cur[cur.length - 1]].scene !== w.scene) flush();
      if (cur.length && !fits([...cur, i])) {
        let k = -1;
        for (let m = cur.length - 2; m >= 1; m--) if (clause.test(words[cur[m]].text)) { k = m; break; }
        if (k >= 1 && fits([...cur.slice(k + 1), i])) { groups.push(cur.slice(0, k + 1)); cur = cur.slice(k + 1); } else flush();
      }
      cur.push(i);
      if (end.test(w.text)) flush();
    });
    flush();
  }
  return groups.map((ix, n) => {
    const next = groups[n + 1];
    const last = words[ix[ix.length - 1]];
    const stop = next ? Math.min(words[next[0]].start, last.end + hold) : last.end + hold;
    return {
      from: ix[0],
      to: ix[ix.length - 1],
      start: words[ix[0]].start,
      end: round3(Math.max(stop, words[ix[0]].start + 0.2)),
      text: Number.isFinite(maxWords) ? text(ix) : wrap(text(ix), maxChars).join('\n'),
    };
  });
}

const CAPTION_STYLE = {
  scenes: { maxChars: 40, maxLines: 2 },
  tight: { maxWords: 3, maxChars: 22, hold: 0.15 },
  slot: { maxChars: 24, maxLines: 2, hold: 0.2 },
};

// ---------------------------------------------------------------- HyperFrames

const setAttr = (tag, name, value) => {
  const re = new RegExp(`\\s${name}="[^"]*"`);
  if (re.test(tag)) return tag.replace(re, ` ${name}="${value}"`);
  return tag.replace(/\s*(\/?)>$/, ` ${name}="${value}"$1>`);
};

const region = (html, name, body) => {
  const re = new RegExp(`(<!--\\s*vois-voiceover:${name}\\s*-->)[\\s\\S]*?(<!--\\s*/vois-voiceover:${name}\\s*-->)`);
  if (!re.test(html)) throw new VoisError(`index.html has no <!-- vois-voiceover:${name} --> ... <!-- /vois-voiceover:${name} --> markers.`, 3);
  return html.replace(re, (m, open, close) => `${open}\n${body}\n${close}`);
};

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Writes the times into a HyperFrames index.html:
//   [data-vo-root]          data-duration = the video length
//   [data-vo-scene="id"]    data-start and data-duration of that scene
//   [data-vo-span="all"]    data-start = 0, data-duration = the video length
//   <!-- vois-voiceover:audio -->  the <audio> clips
//   <!-- vois-voiceover:data -->   <script type="application/json" id="vo-data"> with scenes, words and cues
export function patchHyperframes(html, m, opts = {}) {
  const track = opts.track ?? 9;
  const warnings = [];
  const total = m.totalSeconds;
  let found = 0;
  html = html.replace(/<[a-zA-Z][^>]*\sdata-vo-root(?:="[^"]*")?[^>]*>/g, (tag) => { found++; return setAttr(tag, 'data-duration', total); });
  if (!found) throw new VoisError('index.html has no element with data-vo-root. Put it on the root composition.', 3);
  html = html.replace(/<[a-zA-Z][^>]*\sdata-vo-span="all"[^>]*>/g, (tag) => setAttr(setAttr(tag, 'data-start', 0), 'data-duration', total));
  const byId = new Map(m.scenes.map((s) => [s.id, s]));
  const used = new Set();
  html = html.replace(/<[a-zA-Z][^>]*\sdata-vo-scene="([^"]+)"[^>]*>/g, (tag, id) => {
    const s = byId.get(id);
    if (!s) { warnings.push(`index.html has a scene "${id}" that is not in script.json.`); return tag; }
    used.add(id);
    return setAttr(setAttr(tag, 'data-start', s.start), 'data-duration', s.duration);
  });
  for (const s of m.scenes) if (!used.has(s.id)) warnings.push(`index.html has no element with data-vo-scene="${s.id}".`);
  const clips = m.audio.map((a) => `<audio id="vo-${a.id}" src="${escAttr(a.src)}" data-start="${a.start}" data-duration="${a.duration}" data-track-index="${track}" data-volume="1" data-audio-group="voiceover"></audio>`);
  html = region(html, 'audio', clips.join('\n'));
  const data = {
    total,
    scenes: m.scenes.map((s) => ({ id: s.id, start: s.start, end: round3(s.start + s.duration) })),
    words: m.words.map((w) => [w.text, w.start, w.end, w.scene]),
    cues: m.cues.map((c) => [c.from, c.to, c.start, c.end]),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  html = region(html, 'data', `<script type="application/json" id="vo-data">${json}</script>`);
  return { html, warnings };
}

// ---------------------------------------------------------------- run

export function run(argv) {
  const a = parseArgs(argv, ['force', 'recheck', 'draft', 'dry-run', 'use-credits', 'help']);
  if (a.help) { log(HELP); return 0; }
  const target = TARGETS[a.target];
  if (!target) { log(HELP); throw new VoisError('Give --target remotion or --target hyperframes.', 64); }
  const layout = a.layout ?? 'scenes';
  if (!LAYOUTS.includes(layout)) throw new VoisError(`--layout must be ${LAYOUTS.join(', ')}.`, 64);

  const project = resolve(a.project ?? '.');
  const scriptPath = resolve(project, a.script ?? 'script.json');
  if (!existsSync(scriptPath)) throw new VoisError(`Script not found: ${scriptPath}`, 4);
  let doc;
  try { doc = JSON.parse(readFileSync(scriptPath, 'utf8')); } catch (e) { throw new VoisError(`${scriptPath} is not valid JSON: ${e.message}`, 3); }
  const { top, base, scenes } = loadScript(doc, a);
  const fps = num(a.fps ?? top.fps, 30);
  const outDir = resolve(project, top.out ?? target.out);
  const baseDir = resolve(project, target.base);
  const english = langCode(base.language) === 'en';
  const ctx = {
    fps,
    tries: Math.max(1, num(a.tries, layout === 'slot' ? 4 : 3)),
    maxWer: num(a['max-wer'] ?? top.maxWer, 0.15),
    heardAs: heardAsMap(top.heardAs, english),
    recheck: Boolean(a.recheck),
    asr: findAsr({ asr: a.asr ?? 'auto', asrBin: a['asr-bin'], asrModel: a['asr-model'], language: base.language }),
    cli: null,
  };
  const only = a.only ? new Set(String(a.only).split(',')) : null;
  const manifestPath = join(outDir, 'voiceover.json');
  const old = readJson(manifestPath, { lines: [] });
  const oldById = new Map((old.lines || []).map((l) => [l.id, l]));

  // The lines that Vois Studio speaks.
  let lines;
  if (layout === 'slot') {
    const slot = num(a.slot ?? top.slot, 15);
    for (const s of scenes) if (s.instruct !== base.instruct && s.instruct) log(`NOTE: scene ${s.id}: a slot read uses one direction. Put "instruct" at the top of script.json.`);
    const read = {
      id: 'read',
      text: scenes.map((s) => s.text).join(' '),
      spoken: scenes.map((s) => s.spoken).join(' '),
      voice: base.voice, engine: base.engine, language: base.language, speed: base.speed,
      instruct: takesDirection(base.engine) ? base.instruct : null,
      seed: top.seed ?? null, slot,
      tolerance: num(a.tolerance ?? top.tolerance, 0.5),
    };
    lines = [read];
  } else {
    lines = scenes.map((s) => ({ ...s }));
  }
  for (const l of lines) {
    l.file = join(outDir, 'lines', `${l.id}.wav`);
    l.key = fingerprint({ t: l.spoken, v: l.voice, e: l.engine, l: l.language, s: l.speed, i: l.instruct, seed: l.seed, slot: l.slot ?? null, tol: l.tolerance ?? null });
    if (/\[[^\]]+\]/.test(l.spoken) && l.engine !== 'expressive') log(`NOTE: ${l.id}: ${l.engine} does not act on bracket tags. Remove them.`);
  }

  // Script checks before any render.
  const totalWords = scenes.reduce((n, s) => n + countWords(s.text), 0);
  const [wordsLo, wordsHi] = top.words ?? [110, 160];
  const failures = [];
  if (layout === 'tight') {
    const hookWords = countWords(scenes[0].text);
    log(`${scenes.length} lines, ${totalWords} words, hook: ${hookWords} words ("${scenes[0].text}")`);
    if (hookWords > 9) log(`WARNING: the hook has ${hookWords} words. Keep it to 9 words or less, so that it ends in 2 seconds.`);
    if ((totalWords < wordsLo || totalWords > wordsHi) && !a.draft) {
      throw new VoisError(`The script has ${totalWords} words. This Short needs ${wordsLo} to ${wordsHi} words. `
        + `${totalWords < wordsLo ? 'Add' : 'Cut'} about ${totalWords < wordsLo ? wordsLo - totalWords : totalWords - wordsHi} words, or add --draft for a test.`, 65);
    }
  } else if (layout === 'slot') {
    const slot = lines[0].slot;
    const lo = Math.round((slot - 0.6) * 2.5 * 0.88);
    const hi = Math.round((slot - 0.4) * 2.5 * 1.08);
    log(`${scenes.length} scenes, one read of ${totalWords} words for a ${slot} s slot (budget about ${lo} to ${hi} words)`);
  } else {
    log(`${scenes.length} scenes, ${totalWords} words, about ${(totalWords / 2.5).toFixed(0)} s of speech`);
  }

  const todo = lines.filter((l) => {
    if (only && !only.has(l.id)) return false;
    const prev = oldById.get(l.id);
    return a.force || !existsSync(l.file) || !prev || prev.key !== l.key;
  });
  const missing = lines.filter((l) => !todo.includes(l) && !existsSync(l.file));
  if (missing.length) throw new VoisError(`No take yet for: ${missing.map((l) => l.id).join(', ')}. Run without --only.`, 4);

  log(`engine ${base.engine}, voice ${base.voice ?? '(engine default)'}, ${todo.length} of ${lines.length} to render`);
  log(`transcript check: ${ctx.asr.kind ? `${ctx.asr.kind} (${String(ctx.asr.model).split(/[\\/]/).pop()}), max WER ${ctx.maxWer}` : `OFF: ${ctx.asr.why}`}`);
  if (a['dry-run']) {
    for (const l of lines) log(`  ${todo.includes(l) ? 'render' : 'keep  '}  ${l.id.padEnd(16)} ~${(countWords(l.spoken) / 2.5).toFixed(1)} s  "${l.spoken.slice(0, 64)}"`);
    return 0;
  }

  if (todo.length || ctx.recheck) {
    ctx.cli = findCli(a.cli);
    const status = preflight(ctx.cli);
    creditGate(status, todo.length * ctx.tries, a['use-credits']);
  }
  if (!ctx.asr.kind) log('WARNING: no transcript check. The script cannot find wrong or missing words, and the caption times are estimates.');

  // Speak and check each line.
  const results = new Map();
  for (const l of lines) {
    if (layout === 'slot') continue;
    const prev = oldById.get(l.id);
    results.set(l.id, todo.includes(l) ? voiceLine(ctx, l) : keepLine(ctx, l, prev));
  }

  // Build the timeline.
  let tl;
  let audio = [];
  const checks = {};
  const voiceTrack = join(outDir, 'voiceover.wav');
  if (layout === 'scenes') {
    const ls = lines.map((l) => ({ ...l, ...results.get(l.id) }));
    tl = scenesTimeline(ls, fps);
    audio = tl.audio;
    joinWavs(voiceTrack, tl.parts);
  } else if (layout === 'tight') {
    const ls = lines.map((l) => ({ ...l, ...results.get(l.id) }));
    tl = tightTimeline(ls, fps, num(a.gap ?? top.gap, 0.25), num(top.end, 0.6));
    const track = joinWavs(voiceTrack, tl.parts);
    audio = [{ id: 'voiceover', file: voiceTrack, startFrame: 0, durationFrames: Math.ceil(track.duration * fps - 1e-6), start: 0, duration: round3(Math.ceil(track.duration * fps - 1e-6) / fps) }];
    const length = round3(tl.totalFrames / fps);
    const [lo, hi] = top.seconds ?? [30, 60];
    checks.words = { value: totalWords, pass: totalWords >= wordsLo && totalWords <= wordsHi, rule: `${wordsLo} to ${wordsHi} words`, skip: Boolean(a.draft) };
    checks.length = { value: length, pass: length >= lo && length <= hi, rule: `${lo} to ${hi} seconds`, skip: Boolean(a.draft) };
    checks.hook = { value: tl.rows[0].speechEnd, pass: tl.rows[0].speechEnd <= 2.0, rule: 'the hook ends by 2.0 s' };
    checks.voiceStart = { value: tl.rows[0].speechStart, pass: tl.rows[0].speechStart <= 0.2, rule: 'the voice starts by 0.2 s' };
  } else {
    const l = lines[0];
    const prev = oldById.get(l.id);
    const r = todo.includes(l) ? voiceSlot(ctx, l) : keepLine(ctx, l, prev, voiceSlot);
    if (r.kept && prev) { r.speed = prev.speed; r.speech = prev.speech; }
    results.set(l.id, r);
    const counts = scenes.map((s) => scriptWords(s.text).length);
    tl = slotTimeline(r, counts, l.slot, fps);
    writeWav(voiceTrack, tl.pcm, tl.rate);
    audio = [{ id: 'voiceover', file: voiceTrack, startFrame: 0, durationFrames: tl.totalFrames, start: 0, duration: round3(tl.totalFrames / fps) }];
    const len = r.an.speech;
    checks.slot = { value: round3(len), pass: Math.abs(len - l.slot) <= l.tolerance && len + PRE + 2 * EDGE <= l.slot, rule: `speech is ${l.slot - l.tolerance} to ${round3(l.slot - PRE - 2 * EDGE)} s for a ${l.slot} s slot` };
    if (!checks.slot.pass) {
      const words = countWords(l.spoken);
      const change = Math.max(1, Math.round(Math.abs(len - (l.slot - 0.3)) * (words / Math.max(0.5, len))));
      checks.slot.advice = `${len > l.slot - PRE - 2 * EDGE ? 'cut' : 'add'} about ${change} word(s)`;
    }
  }

  // Scenes, words and captions in composition time.
  const sceneById = new Map(scenes.map((s) => [s.id, s]));
  const manifestScenes = tl.scenes.map((s, i) => {
    const sc = layout === 'slot' ? scenes[i] : sceneById.get(s.id);
    return {
      id: sc.id,
      text: sc.text,
      start: round3(s.startFrame / fps),
      duration: round3(s.durationFrames / fps),
      startFrame: s.startFrame,
      durationFrames: s.durationFrames,
      visual: sc.visual,
    };
  });
  const style = { ...CAPTION_STYLE[layout], ...(top.captions || {}) };
  const cues = makeCues(tl.words, style);
  const srcOf = (file) => toPosix(relative(baseDir, file));

  const lineEntries = lines.map((l) => {
    const r = results.get(l.id);
    return {
      id: l.id,
      file: toPosix(relative(outDir, l.file)),
      text: l.text,
      say: l.say ?? null,
      key: l.key,
      voice: l.voice,
      engine: r.engine ?? l.engine,
      language: l.language,
      speed: r.speed ?? l.speed,
      instruct: l.instruct ?? null,
      seed: r.seed ?? null,
      pass: r.pass,
      problem: r.problem ?? null,
      wer: r.wer ?? null,
      heard: r.heard ?? null,
      takes: r.takes ?? [],
      speech: r.an ? { start: round3(r.an.start), end: round3(r.an.end), seconds: round3(r.an.speech) } : r.speech ?? null,
      words: r.words,
    };
  });

  const manifest = {
    generator: 'vois-studio video-voiceover',
    version: 1,
    target: a.target,
    layout,
    fps,
    totalFrames: tl.totalFrames,
    totalSeconds: round3(tl.totalFrames / fps),
    voiceover: srcOf(voiceTrack),
    captionsFile: srcOf(join(outDir, 'captions.srt')),
    transcriptCheck: { tool: ctx.asr.kind, maxWer: ctx.maxWer, note: ctx.asr.kind ? 'Word times come from the transcript, with the script text.' : 'No transcript tool: word times are estimates.' },
    checks,
    audio: audio.map((x) => ({ id: x.id, src: srcOf(x.file), start: x.start, duration: x.duration, startFrame: x.startFrame, durationFrames: x.durationFrames })),
    scenes: manifestScenes,
    words: tl.words.map((w) => ({ text: w.text, start: w.start, end: w.end, scene: w.scene })),
    cues,
    lines: lineEntries,
  };
  writeJson(manifestPath, manifest);
  writeFileSync(join(outDir, 'captions.srt'), toSrt(cues.map((c) => ({ ...c, text: c.text }))));
  writeJson(join(outDir, 'words.json'), manifest.words.map((w, i) => ({ id: `w${i}`, text: w.text, start: w.start, end: w.end })));

  if (a.target === 'hyperframes') {
    const indexPath = resolve(project, a.index ?? target.index);
    if (!existsSync(indexPath)) throw new VoisError(`${indexPath} not found.`, 4);
    const { html, warnings } = patchHyperframes(readFileSync(indexPath, 'utf8'), manifest);
    writeFileSync(indexPath, html);
    for (const w of warnings) log(`WARNING: ${w}`);
    log(`index.html: times written for ${manifest.scenes.length} scenes and ${manifest.audio.length} audio clip(s)`);
  }

  // Report.
  log('');
  log('line             take   WER    result');
  for (const e of lineEntries) {
    const take = e.takes?.length ? e.takes.length : '-';
    log(`${e.id.padEnd(16)} ${String(take).padStart(4)}   ${e.wer === null ? '  -  ' : e.wer.toFixed(2).padStart(5)}  ${e.pass ? 'PASS' : `FAIL${e.problem ? `: ${e.problem}` : ''}`}`);
    if (!e.pass) failures.push(`line ${e.id}`);
    if (!e.pass && e.heard) log(`${' '.repeat(17)}expected: ${e.text}\n${' '.repeat(17)}heard:    ${e.heard}`);
  }
  for (const [k, c] of Object.entries(checks)) {
    log(`${c.pass ? 'PASS' : c.skip ? 'SKIP' : 'FAIL'}  ${c.rule}: ${c.value}${c.advice ? ` (${c.advice})` : ''}`);
    if (!c.pass && !c.skip) failures.push(k);
  }
  log(`video: ${manifest.totalSeconds} s = ${manifest.totalFrames} frames at ${fps} fps, ${manifest.scenes.length} scenes, ${cues.length} caption cues`);
  log(`manifest: ${manifestPath}`);
  process.stdout.write(JSON.stringify({ manifest: manifestPath, totalSeconds: manifest.totalSeconds, failed: failures }) + '\n');
  if (failures.length) {
    log(`\nNot correct: ${failures.join(', ')}. Read the lines above. Change the text, add a "heardAs" spelling, or run again with --force --only <id>.`);
    return 65;
  }
  return 0;
}

// One read for a slot. Corrects the speed until the speech fits the slot, and makes a
// new take with a new seed when the words are wrong.
function voiceSlot(ctx, l) {
  const target = l.slot - PRE - 2 * EDGE - 0.1;
  const stem = l.file.replace(/\.wav$/, '');
  let speed = l.speed;
  const takes = [];
  for (let t = 1; t <= ctx.tries; t++) {
    const seed = t === 1 ? l.seed : retakeSeed(l.key, t);
    const tmp = `${stem}.take${t}.wav`;
    log(`render ${l.id} (take ${t}, speed ${speed.toFixed(3)})`);
    const res = renderLine(ctx.cli, { ...l, text: l.spoken, out: tmp, seed, speed: round3(speed) });
    const c = checkTake(ctx, l, tmp);
    const len = c.an.speech;
    const fits = Math.abs(len - l.slot) <= l.tolerance && len + PRE + 2 * EDGE <= l.slot;
    const pass = c.pass && fits;
    takes.push({ take: t, seed, tmp, engine: res.engine_used ?? l.engine, speed: round3(speed), ...c, pass, score: c.score + Math.abs(len - target) });
    log(`  speech ${len.toFixed(2)} s for a ${l.slot} s slot: ${fits ? 'fits' : len > l.slot - PRE - 2 * EDGE ? 'too long' : 'too short'}; ${describe(c) || 'words not checked'}`);
    if (pass) break;
    if (!fits) {
      const factor = len / target;
      const next = speed * factor;
      if (factor < MIN_FACTOR || factor > MAX_FACTOR || next < 0.5 || next > 2) { log(`  a speed change of ${((factor - 1) * 100).toFixed(0)} percent is too large. Change the words.`); break; }
      speed = next;
    }
  }
  hintIfStuck(takes, ctx.maxWer);
  const best = takes.find((k) => k.pass) ?? takes.reduce((x, y) => (y.score < x.score ? y : x));
  renameSync(best.tmp, l.file);
  cleanTakes(stem);
  return { ...best, takes: takes.map(({ take, seed, speed: sp, wer, heard, problem, pass }) => ({ take, seed, speed: sp, wer, heard, problem, pass })) };
}

// Run only when this file is the command, not when a test or verify.mjs imports it.
const isMain = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (isMain) main(() => run(process.argv.slice(2)));
