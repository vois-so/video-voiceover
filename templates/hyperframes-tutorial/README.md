# Tutorial (HyperFrames)

A tutorial video in steps, 1920 x 1080, with a Vois Studio voiceover and captions that follow the words. This folder is one template of [vois-so/video-voiceover](https://github.com/vois-so/video-voiceover).

The sample is a tutorial of 33 seconds. It shows how to use this template.

## Start

```sh
npx degit vois-so/video-voiceover/templates/hyperframes-tutorial my-tutorial
cd my-tutorial
npm run voice
npm run render
npm run verify
```

Vois Studio must be open. For the transcript check, install `whisper-cli` (whisper.cpp) with a model file, or `whisper`. The [repository README](https://github.com/vois-so/video-voiceover#before-you-start) gives the plans and the install steps. The scripts start HyperFrames with `npx`. `npm install` is not necessary.

## How the times go into index.html

`npm run voice` writes these items into `index.html`:

| Item | Value |
| --- | --- |
| `data-duration` on the element with `data-vo-root` | The length of the video |
| `data-start` and `data-duration` on each `data-vo-scene` element | The time of that scene |
| `data-start` and `data-duration` on each `data-vo-span="all"` element | The full video |
| The text between the `vois-voiceover:audio` markers | One `<audio>` clip for each scene |
| The text between the `vois-voiceover:data` markers | The scenes, the words and the caption cues |

`vo-runtime.js` reads the data and adds the captions to the GSAP timeline. A part with `data-vo-cue="<word>"` comes on screen when the voice says that word.

## Files

| Path | What it is |
| --- | --- |
| `script.json` | The narration of each scene. You or your agent write it |
| `index.html` | The composition. The screen of each scene is a `<section>` |
| `AGENTS.md` | The steps for an AI agent. `CLAUDE.md` loads it for Claude Code |
| `vo-runtime.js` | Reads the voiceover data and makes the captions |
| `scripts/` | The voice pipeline. Do not edit these copies |
| `assets/voiceover/` | The output of `npm run voice`: the takes, `voiceover.wav`, `voiceover.json`, `captions.srt` and `words.json` |
