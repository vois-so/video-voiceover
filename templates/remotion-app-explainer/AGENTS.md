# App explainer: steps for the agent

This Remotion project makes an explainer video for an app, 1920 x 1080. You write `script.json`. Vois Studio speaks each scene through vois-cli. A transcript check examines each take. The video gets its times from `public/voiceover/voiceover.json`.

## Rules

- Do not buy a plan or credits, and do not fill a checkout. If the script shows a purchase link, give the link to the user and stop.
- Write only the facts that the user gives you. Do not promise sales, income, views or followers.
- Use a cloned voice only with the consent of the person who owns that voice.
- Do not edit the files in `scripts/` and `src/voiceover.ts`. They are copies from vois-so/video-voiceover.

## Step 1: Get the brief

Get these items from the user:

- The name of the app, and what it does.
- The problem that the app solves, and two or three features.
- The step for the viewer at the end, for example "Get it in your app store".

## Step 2: Write script.json

Use 4 to 6 scenes. Each scene has one idea. Each scene has 8 to 16 words of narration, about 3 to 6 seconds.

| Field | What it does |
| --- | --- |
| `id` | The name of the scene. Letters, digits, `-` and `_` |
| `text` | The narration. The captions show this text |
| `say` | The words for the voice, when they are different from `text`. For a name that the voice says incorrectly |
| `kind` | The picture: `hook`, `brand`, `feature` or `cta` |

The screen text for each `kind` value:

| `kind` | Fields |
| --- | --- |
| `hook` | `title`, `subtitle` |
| `brand` | `name`, `tagline` |
| `feature` | `heading`, `items`: a list of `{ "label", "detail", "cue" }` |
| `cta` | `headline`, `action` |

`cue` is one word from the `text` of the scene. The item comes on screen when the voice says that word.

Write each line for the ear:

- Use one idea in each sentence. Keep each sentence below 20 words.
- Write numbers and symbols as words: "twenty percent", not "20%".
- Use commas and full stops for pauses.
- A name that is not a usual word is not easy for the voice and for the transcript. Use a `say` respelling, for example `"say": "Meet Read Lane."` for "Readlane". Add `"heardAs": { "Readlane": "read lane" }` at the top of the file.

To change the voice, get the voice IDs with `/Applications/Vois.app/Contents/MacOS/vois-cli voice list --source all --format json` (on Windows: `%LOCALAPPDATA%\Vois\vois-cli.exe`). Use the `id` with no change.

## Step 3: Speak the script

```sh
npm run voice:plan
npm run voice
```

The first command shows the plan and does not speak. The second command speaks each changed scene, checks each take and writes the manifest.

Read the table at the end:

- PASS: the transcript of the take agrees with the text.
- FAIL with `expected` and `heard`: compare the two lines. If the same word is incorrect in each take, a new take does not correct it. Respell the word in `say`, or add a `heardAs` spelling when only the transcript spells it differently. If the transcript wrote a word that sounds the same (for example "right" for "write"), write the line with different words.
- Then start `npm run voice` again. It speaks only the scenes that changed.

## Step 4: Render and examine

```sh
npm install
npm run render
npm run verify
```

Do `npm install` one time. `npm run verify` examines the video in `out/explainer.mp4`: the picture, the sound, the length and a transcript of the full video.

You cannot hear the audio. Tell the user to listen to the video before they publish it.

## Step 5: Tell the user

Give the user the path and the length of the video. Also give the table from `npm run voice`, and each line with the result FAIL.

## Exit codes

| Exit | Cause | What to do |
| --- | --- | --- |
| 2 | Vois Studio is not open | Tell the user to open Vois Studio, or start `vois-cli service start` |
| 4 | A voice or a file is not there | Get the voice ID again with `voice list` |
| 7 | The plan does not include this | Show the purchase link to the user and stop |
| 8 | Quota | Show the purchase link to the user and stop |
| 11 | Not sufficient memory | Close other apps, or use the `expressive` engine |
| 65 | A line or a check has the result FAIL | Read the table and correct the lines |
