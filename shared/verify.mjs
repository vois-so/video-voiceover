#!/usr/bin/env node
// verify.mjs: checks a rendered video of a video-voiceover template.
// It examines that the video has a picture and a sound stream, that its length is the
// length in the voiceover manifest, and that a transcript of its sound is the script.
//
//   node scripts/verify.mjs <video.mp4> --target remotion|hyperframes [--project .]
//        [--max-wer 0.1] [--asr auto|whisper-cli|whisper|none] [--asr-bin PATH] [--asr-model M]
//
// Needs ffmpeg and ffprobe. Exit 0: all checks pass. Exit 65: a check failed.
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Vois Studio. Released under the MIT License:
// https://opensource.org/license/mit

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { VoisError, log, main, num, parseArgs, readJson, readWav, round3 } from './vois-voice.mjs';
import { findAsr, heardAsMap, langCode, transcribe, wordErrorRate } from './transcript.mjs';
import { TARGETS } from './voiceover.mjs';

main(() => {
  const a = parseArgs(process.argv.slice(2), ['help']);
  const video = a._[0];
  if (a.help || !video || !TARGETS[a.target]) {
    log('Usage: node scripts/verify.mjs <video.mp4> --target remotion|hyperframes [--max-wer 0.1] [--asr auto|whisper-cli|whisper|none]');
    return a.help ? 0 : 64;
  }
  const project = resolve(a.project ?? '.');
  const file = resolve(project, video);
  if (!existsSync(file)) throw new VoisError(`${file} not found. Render the video first.`, 4);
  const manifestPath = join(project, TARGETS[a.target].out, 'voiceover.json');
  const m = readJson(manifestPath);
  if (!m) throw new VoisError(`${manifestPath} not found. Run npm run voice first.`, 4);
  const script = readJson(resolve(project, a.script ?? 'script.json'), {});
  const language = script.language ?? 'English';

  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (probe.error) throw new VoisError('ffprobe was not found. Install ffmpeg.', 2);
  const info = JSON.parse(probe.stdout || '{}');
  const types = (info.streams || []).map((s) => s.codec_type);
  const duration = Number(info.format?.duration);
  const tol = 1 / (m.fps || 30) + 0.05;

  const checks = [
    { rule: 'the video has a picture stream', pass: types.includes('video'), value: types.join(', ') },
    { rule: 'the video has a sound stream', pass: types.includes('audio'), value: types.join(', ') },
    { rule: `the length is ${m.totalSeconds} s (±${round3(tol)} s)`, pass: Math.abs(duration - m.totalSeconds) <= tol, value: round3(duration) },
  ];

  const asr = findAsr({ asr: a.asr ?? 'auto', asrBin: a['asr-bin'], asrModel: a['asr-model'], language });
  if (types.includes('audio') && asr.kind) {
    const tmp = mkdtempSync(join(tmpdir(), 'vois-verify-'));
    try {
      const wavFile = join(tmp, 'sound.wav');
      const x = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', wavFile]);
      if (x.status !== 0) throw new VoisError('ffmpeg could not read the sound of the video.', 6);
      const wav = readWav(wavFile);
      const t = transcribe(asr, wav, language);
      if (t?.error) checks.push({ rule: 'transcript', pass: false, value: t.error });
      else {
        const text = m.scenes.map((s) => s.text).join(' ');
        const english = langCode(language) === 'en';
        const wer = wordErrorRate(text, t.text, { english, heardAs: heardAsMap(script.heardAs, english) });
        const maxWer = num(a['max-wer'], 0.1);
        checks.push({ rule: `the transcript of the video is the script (WER at most ${maxWer})`, pass: wer <= maxWer, value: wer, heard: t.text, text });
      }
      const loud = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wavFile, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' });
      const j = (loud.stderr || '').match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
      if (j) log(`loudness: ${JSON.parse(j[0]).input_i} LUFS, true peak ${JSON.parse(j[0]).input_tp} dBTP`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } else if (!asr.kind) {
    log(`NOTE: no transcript check of the video: ${asr.why}.`);
  }

  for (const c of checks) {
    log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.rule}: ${c.value}`);
    if (!c.pass && c.heard) log(`      expected: ${c.text}\n      heard:    ${c.heard}`);
  }
  const failed = checks.filter((c) => !c.pass);
  process.stdout.write(JSON.stringify({ video: file, seconds: round3(duration), failed: failed.map((c) => c.rule) }) + '\n');
  return failed.length ? 65 : 0;
});
