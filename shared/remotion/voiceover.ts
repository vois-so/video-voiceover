// voiceover.ts: reads the voiceover manifest that scripts/voiceover.mjs writes to
// public/voiceover/voiceover.json, and gives the composition its length and frame rate.
// This file is a copy of shared/remotion/voiceover.ts in vois-so/video-voiceover.
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Vois Studio.

import type { CalculateMetadataFunction } from 'remotion';
import { staticFile } from 'remotion';

export type VoWord = { text: string; start: number; end: number; scene: number };
export type VoCue = { from: number; to: number; start: number; end: number; text: string };
export type VoAudio = { id: string; src: string; start: number; duration: number; startFrame: number; durationFrames: number };
export type VoScene<V = Record<string, unknown>> = {
  id: string;
  text: string;
  start: number;
  duration: number;
  startFrame: number;
  durationFrames: number;
  visual: V;
};
export type Voiceover<V = Record<string, unknown>> = {
  layout: 'scenes' | 'tight' | 'slot';
  fps: number;
  totalFrames: number;
  totalSeconds: number;
  audio: VoAudio[];
  scenes: VoScene<V>[];
  words: VoWord[];
  cues: VoCue[];
};

export type VoProps = { voiceover: Voiceover | null };

export const MANIFEST = 'voiceover/voiceover.json';

// calculateMetadata for a <Composition>: the manifest sets the length and the fps.
export const loadVoiceover: CalculateMetadataFunction<VoProps> = async ({ abortSignal }) => {
  const res = await fetch(staticFile(MANIFEST), { signal: abortSignal });
  if (!res.ok) throw new Error('There is no voiceover yet. Run "npm run voice" in the project folder, then reload.');
  const voiceover = (await res.json()) as Voiceover;
  return { durationInFrames: Math.max(1, voiceover.totalFrames), fps: voiceover.fps, props: { voiceover } };
};

// The caption cue at time t (seconds), or null.
export const cueAt = (v: Voiceover, t: number): VoCue | null => v.cues.find((c) => t >= c.start && t < c.end) ?? null;

// The index of the word that the voice says at time t, or of the last word before t.
export const wordIndexAt = (v: Voiceover, t: number): number => {
  let i = -1;
  for (let k = 0; k < v.words.length && v.words[k].start <= t; k++) i = k;
  return i;
};

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// The time (seconds from the scene start) at which the voice says `word` in a scene.
// Use it to show a part of the picture when its word is said.
export const cueTime = (v: Voiceover, sceneIndex: number, word: string | undefined, fallback = 0): number => {
  if (!word) return fallback;
  const scene = v.scenes[sceneIndex];
  const w = v.words.find((x) => x.scene === sceneIndex && norm(x.text) === norm(word));
  return w ? Math.max(0, w.start - scene.start) : fallback;
};
