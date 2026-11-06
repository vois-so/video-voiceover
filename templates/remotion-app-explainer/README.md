# App explainer (Remotion)

An explainer video for an app, 1920 x 1080, with a Vois Studio voiceover and captions that follow the words. This folder is one template of [vois-so/video-voiceover](https://github.com/vois-so/video-voiceover).

The sample is a video of 19 seconds for Shelf, a fictional app.

## Start

```sh
npx degit vois-so/video-voiceover/templates/remotion-app-explainer my-explainer
cd my-explainer
npm install
npm run voice
npm run render
npm run verify
```

Vois Studio must be open. For the transcript check, install `whisper-cli` (whisper.cpp) with a model file, or `whisper`. The [repository README](https://github.com/vois-so/video-voiceover#before-you-start) gives the plans and the install steps.

## Files

| Path | What it is |
| --- | --- |
| `script.json` | The narration and the screen text of each scene. You or your agent write it |
| `AGENTS.md` | The steps for an AI agent. `CLAUDE.md` loads it for Claude Code |
| `src/Explainer.tsx` | The composition: one `Sequence` for each scene, the voice clips and the captions |
| `src/scenes.tsx` | The picture of each scene `kind`: `hook`, `brand`, `feature` and `cta` |
| `src/Captions.tsx` | The caption line. The word that the voice says has the accent color |
| `src/theme.ts` | The colors and the font |
| `scripts/` | The voice pipeline. Do not edit these copies |
| `public/voiceover/` | The output of `npm run voice`: the takes, `voiceover.json`, `captions.srt` and `words.json` |

## Commands

| Command | What it does |
| --- | --- |
| `npm run voice:plan` | Shows the plan. It does not speak |
| `npm run voice` | Speaks each changed scene, checks each take and writes the manifest |
| `npm run studio` | Opens Remotion Studio |
| `npm run render` | Writes `out/explainer.mp4` |
| `npm run verify` | Examines the video: the picture, the sound, the length and a transcript |

Remotion has its own license. Read the [Remotion license](https://www.remotion.dev/license) before you use this template for a company.
