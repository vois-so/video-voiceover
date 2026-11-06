# Tutorial: steps for the agent

This HyperFrames project makes a tutorial video in steps, 1920 x 1080. You write the narration in `script.json` and the screen of each step in `index.html`. Vois Studio speaks each step through vois-cli. A transcript check examines each take. Then the script writes the times into `index.html`.

## Rules

- Do not buy a plan or credits, and do not fill a checkout. If the script shows a purchase link, give the link to the user and stop.
- Write only the steps and the facts that the user gives you. Make sure that each step agrees with the app or the tool that the tutorial teaches.
- Use a cloned voice only with the consent of the person who owns that voice.
- Do not edit the files in `scripts/` and `vo-runtime.js`. They are copies from vois-so/video-voiceover.
- Do not edit the text between the `vois-voiceover` markers in `index.html`. The script writes it.

## Step 1: Get the steps

Get from the user the task that the tutorial teaches, and each step of the task. Use 3 to 6 steps. Add an intro scene and an outro scene.

## Step 2: Write script.json

| Field | What it does |
| --- | --- |
| `id` | The name of the scene. It must be the same as `data-vo-scene` in `index.html` |
| `text` | The narration. The captions show this text |
| `say` | The words for the voice, when they are different from `text` |
| `tail` | The pause after the line, in seconds. Use a longer pause on the last scene |
| `minSeconds` | The minimum length of the scene, for a screen with much text |

Write each line for the ear:

- Use one step in each sentence. Start with "First", "Next" and "Then".
- Do not say a file name, a command or a key with symbols. Say what it does, and show the accurate text on the screen.
- `"heardAs": { "Vois": "voice" }` tells the check that a transcript writes "Vois Studio" as "Voice Studio".

## Step 3: Write the screen of each scene

Each scene is a `<section>` in `index.html` with `data-vo-scene="<id>"`. To add a scene, copy a section and change its `id` and `data-vo-scene`.

- A part with the class `enter` comes on screen at the start of the scene.
- A part with `data-vo-cue="<word>"` comes on screen when the voice says that word in the scene.
- Keep the text out of the bottom 260 pixels. The captions are there.

Change the colors in the `:root` block.

## Step 4: Speak the script

```sh
npm run voice:plan
npm run voice
```

The script speaks each changed scene and checks each take. Then it writes the times of the scenes, the voice clips and the caption data into `index.html`.

For each FAIL line, compare `expected` and `heard`. If the same word is incorrect in each take, respell it in `say`, or add a `heardAs` spelling. Then start `npm run voice` again. It speaks only the scenes that changed.

## Step 5: Examine, render and verify

```sh
npm run check
npm run render
npm run verify
```

`npm run check` must show "Check passed". It also shows warnings that ask for sub-compositions. This template keeps all scenes in `index.html`. Thus, one script can write all times. You can ignore those warnings.

The video is `renders/tutorial.mp4`. You cannot hear the audio. Tell the user to listen to the video before they publish it.

## Step 6: Tell the user

Give the user the path and the length of the video, and the table from `npm run voice`. Tell the user about each line with the result FAIL.

## Exit codes

| Exit | Cause | What to do |
| --- | --- | --- |
| 2 | Vois Studio is not open | Tell the user to open Vois Studio, or start `vois-cli service start` |
| 3 | `index.html` has no markers, or a bad value | Read the message |
| 7 | The plan does not include this | Show the purchase link to the user and stop |
| 8 | Quota | Show the purchase link to the user and stop |
| 65 | A line has the result FAIL | Read the table and correct the lines |
