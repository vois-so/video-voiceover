# Vertical Short (Remotion)

A vertical Short of 30 to 60 seconds, 1080 x 1920, with a Vois Studio voiceover and large captions that follow the words. This folder is one template of [vois-so/video-voiceover](https://github.com/vois-so/video-voiceover).

The sample is a Short of 43 seconds with three rules for a voiceover.

## Start

```sh
npx degit vois-so/video-voiceover/templates/remotion-short my-short
cd my-short
npm install
npm run voice
npm run render
npm run verify
```

Vois Studio must be open. For the transcript check, install `whisper-cli` (whisper.cpp) with a model file, or `whisper`. The [repository README](https://github.com/vois-so/video-voiceover#before-you-start) gives the plans and the install steps.

## What the script examines

- The script has 110 to 160 words.
- The video is 30 to 60 seconds long.
- The voice says all of the hook in the first 2 seconds.
- The transcript of each line agrees with the text.

## Files

| Path | What it is |
| --- | --- |
| `script.json` | The lines of the Short. You or your agent write it |
| `AGENTS.md` | The steps for an AI agent. `CLAUDE.md` loads it for Claude Code |
| `src/Short.tsx` | The composition: the background, the labels, the captions and the voice track |
| `scripts/` | The voice pipeline. Do not edit these copies |
| `public/voiceover/` | The output of `npm run voice`: `voiceover.wav`, `voiceover.json`, `captions.srt` and `words.json` |

The captions stay out of the bottom 20 percent and the right edge of the frame. The apps put their buttons there.

Remotion has its own license. Read the [Remotion license](https://www.remotion.dev/license) before you use this template for a company.
