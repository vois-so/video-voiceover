# Test ad (HyperFrames)

An ad of 15 seconds, 1080 x 1080, with a Vois Studio voiceover that fits its slot and captions that follow the words. This folder is one template of [vois-so/video-voiceover](https://github.com/vois-so/video-voiceover).

This template is a test. The sample is an ad for Northside Bakery, a fictional brand. Each frame shows a "TEST AD" mark. Remove the mark only when the ad is for your brand.

## Start

```sh
npx degit vois-so/video-voiceover/templates/hyperframes-ad my-ad
cd my-ad
npm run voice
npm run render
npm run verify
```

Vois Studio must be open. The sample uses the Omni engine with a direction, which is on Pro. On Subscriber or AppSumo Lifetime, set `"engine": "expressive"` and remove `instruct` in `script.json`. An ad is commercial use: Pro, Subscriber or AppSumo Lifetime Tier 3. The [repository README](https://github.com/vois-so/video-voiceover#before-you-start) gives the install steps.

## How the read fits the slot

1. Vois Studio speaks all scenes as one read.
2. The script measures the spoken part of the read. A read is correct when the spoken part is no more than 0.5 seconds from the slot, and when it fits in the slot.
3. If the read is not correct, the script makes a new take at a different speed. The speed changes by 15 percent at most.
4. If a speed change is not sufficient, the script tells you how many words to cut or add.
5. The transcript check examines each take. Each scene starts when the voice says its first word.

## Files

| Path | What it is |
| --- | --- |
| `script.json` | The words of the ad, the slot and the direction. You or your agent write it |
| `index.html` | The composition. The screen of each scene is a `<section>` |
| `AGENTS.md` | The steps for an AI agent. `CLAUDE.md` loads it for Claude Code |
| `vo-runtime.js` | Reads the voiceover data and makes the captions |
| `scripts/` | The voice pipeline. Do not edit these copies |
| `assets/voiceover/` | The output of `npm run voice`: the read, `voiceover.wav` (the slot length), `voiceover.json`, `captions.srt` and `words.json` |
