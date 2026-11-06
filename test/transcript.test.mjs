// Unit tests for the transcript check: word error rate, word alignment and the
// parsers of the two transcript tools.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  alignWords, heardAsMap, normalizeWord, parseWhisperCppJson, parseWhisperJson, resample, scriptWords, wordErrorRate,
} from '../shared/transcript.mjs';

test('a perfect transcript has a word error rate of 0', () => {
  assert.equal(wordErrorRate('Save it now. Read it later.', 'save it now, read it later'), 0);
});

test('one wrong word in four gives 0.25', () => {
  assert.equal(wordErrorRate('one two three four', 'one two tree four'), 0.25);
});

test('digits and spoken numbers are the same words in English', () => {
  assert.equal(wordErrorRate('It costs twenty percent less in twenty twenty-four.', 'It costs 20% less in 2024.'), 0);
  assert.equal(wordErrorRate('Wait 15 minutes.', 'wait fifteen minutes'), 0);
});

test('heardAs tells the check how a transcript spells a name', () => {
  const text = 'Vois Studio reads each line.';
  const heard = 'Voice Studio reads each line.';
  assert.ok(wordErrorRate(text, heard) > 0);
  assert.equal(wordErrorRate(text, heard, { heardAs: { Vois: 'voice' } }), 0);
});

test('a word heard as two words, or two words heard as one, is not an error', () => {
  assert.equal(wordErrorRate('Meet Readlane today.', 'Meet read lane today.'), 0);
  assert.equal(wordErrorRate('Open the app store.', 'Open the appstore.'), 0);
  assert.equal(wordErrorRate('Meet Readlane.', 'Meet ReadLane.', { heardAs: { Readlane: 'read lane' } }), 0);
});

test('bracket tags are not words', () => {
  assert.deepEqual(scriptWords('[sigh] Well, here we go.'), ['Well,', 'here', 'we', 'go.']);
  assert.deepEqual(normalizeWord('[laugh]'), []);
});

test('heardAsMap keeps only one-word keys', () => {
  const m = heardAsMap({ Vois: 'voice', 'two words': 'x' });
  assert.deepEqual([...m.keys()], ['vois']);
});

test('alignWords gives each script word the time of its heard word', () => {
  const heard = [
    { text: 'Voice', start: 0.1, end: 0.4 },
    { text: 'Studio', start: 0.45, end: 0.9 },
    { text: 'reads', start: 0.95, end: 1.3 },
  ];
  const out = alignWords('Vois Studio reads.', heard, null, { heardAs: { Vois: 'voice' } });
  assert.deepEqual(out.map((w) => w.text), ['Vois', 'Studio', 'reads.']);
  assert.deepEqual(out.map((w) => w.start), [0.1, 0.45, 0.95]);
  assert.ok(out.every((w) => w.heard));
});

test('alignWords puts a missing word between its neighbours', () => {
  const heard = [{ text: 'one', start: 0, end: 0.4 }, { text: 'three', start: 1.0, end: 1.4 }];
  const out = alignWords('one two three', heard);
  assert.equal(out[1].text, 'two');
  assert.equal(out[1].heard, false);
  assert.ok(out[1].start >= 0.4 && out[1].end <= 1.0);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].start >= out[i - 1].end - 1e-9);
});

test('alignWords ignores extra heard words and keeps the script text', () => {
  const heard = ['um', 'save', 'it', 'uh', 'now'].map((t, i) => ({ text: t, start: i * 0.3, end: i * 0.3 + 0.25 }));
  const out = alignWords('Save it now.', heard);
  assert.deepEqual(out.map((w) => w.text), ['Save', 'it', 'now.']);
  assert.deepEqual(out.map((w) => w.start), [0.3, 0.6, 1.2]);
});

test('alignWords gives a split word the span of both heard parts', () => {
  const heard = [{ text: 'Meet', start: 0, end: 0.3 }, { text: 'read', start: 0.35, end: 0.6 }, { text: 'lane', start: 0.6, end: 0.9 }];
  const out = alignWords('Meet Readlane', heard);
  assert.equal(out[1].start, 0.35);
  assert.equal(out[1].end, 0.9);
});

test('parseWhisperCppJson joins tokens into words and drops special tokens', () => {
  const doc = {
    transcription: [{
      text: ' Hello, world.',
      offsets: { from: 0, to: 1500 },
      tokens: [
        { text: '[_BEG_]', offsets: { from: 0, to: 0 } },
        { text: ' Hel', offsets: { from: 100, to: 300 } },
        { text: 'lo', offsets: { from: 300, to: 500 } },
        { text: ',', offsets: { from: 500, to: 520 } },
        { text: ' world', offsets: { from: 600, to: 1100 } },
        { text: '.', offsets: { from: 1100, to: 1200 } },
        { text: '[_TT_75]', offsets: { from: 1500, to: 1500 } },
      ],
    }],
  };
  const r = parseWhisperCppJson(doc);
  assert.equal(r.text, 'Hello, world.');
  assert.deepEqual(r.words, [{ text: 'Hello,', start: 0.1, end: 0.52 }, { text: 'world.', start: 0.6, end: 1.2 }]);
});

test('parseWhisperJson reads word times', () => {
  const r = parseWhisperJson({ text: ' Hi there.', segments: [{ start: 0, end: 1, text: ' Hi there.', words: [{ word: ' Hi', start: 0.1, end: 0.3 }, { word: ' there.', start: 0.35, end: 0.8 }] }] });
  assert.equal(r.text, 'Hi there.');
  assert.deepEqual(r.words.map((w) => w.text), ['Hi', 'there.']);
});

test('resample makes 16 kHz from 24 kHz with the correct length', () => {
  const src = Float32Array.from({ length: 24000 }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / 24000));
  const out = resample(src, 24000, 16000);
  assert.equal(out.length, 16000);
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak > 0.9 && peak <= 1.0001);
});
