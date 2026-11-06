# Vertical Short: steps for the agent

This Remotion project makes a vertical Short of 30 to 60 seconds, 1080 x 1920, for YouTube Shorts, TikTok or Reels. You write `script.json`. Vois Studio speaks each line through vois-cli. A transcript check examines each take. The script connects the lines into one voice track, with a short pause between them. The captions show one to three words at a time.

## Rules

- Do not buy a plan or credits, and do not fill a checkout. If the script shows a purchase link, give the link to the user and stop.
- Write only the facts that the user gives you. Do not promise views, followers, reach or money.
- Use a cloned voice only with the consent of the person who owns that voice.
- Do not edit the files in `scripts/` and `src/voiceover.ts`. They are copies from vois-so/video-voiceover.

## Step 1: Get the topic

Get the topic from the user, and the one point that the viewer must know at the end.

## Step 2: Write script.json

- Use 110 to 160 words in total. The script stops before it speaks when the number is not correct. Use `--draft` only for a test.
- The first line is the hook. Use 5 to 8 words. The voice must say all of it in the first 2 seconds.
- Do not start with "Hi", "So" or the name of a channel.
- Write one sentence for each line. A line is one take, and the label on the screen changes at each line.
- Use short words and short sentences. Keep most sentences below 15 words.
- Write numbers and symbols as words: "forty percent", not "40%".

| Field | What it does |
| --- | --- |
| `id` | The name of the line. Letters, digits, `-` and `_` |
| `text` | The narration. The captions show this text |
| `say` | The words for the voice, when they are different from `text` |
| `label` | The short label at the top of the screen, for example "Rule 1" |
| `speed` | The speed of this line, 0.5 to 2.0. Set `1.1` on a hook that is too long |

In a short hook, a word that sounds the same as a different word (for example "write" and "right") can give a FAIL result. The transcript has no context to find the correct word. Use different words in the hook.

## Step 3: Speak the script

```sh
npm run voice:plan
npm run voice
```

The script speaks each changed line, checks each take, and examines the Short:

| Item | Rule |
| --- | --- |
| Words | 110 to 160 |
| Length | 30 to 60 seconds |
| The hook | The voice says it all by 2.0 seconds |
| Voice start | The voice starts by 0.2 seconds |

For each FAIL line, compare `expected` and `heard`. If the same word is incorrect in each take, respell it in `say`, or add a `heardAs` spelling at the top of the file. Then start `npm run voice` again. It speaks only the lines that changed.

## Step 4: Render and examine

```sh
npm install
npm run render
npm run verify
```

Do `npm install` one time. The video is `out/short.mp4`. You cannot hear the audio. Tell the user to listen to the video before they publish it.

## Step 5: Tell the user

Give the user the path and the length of the video, and the table of checks. Tell the user about each line with the result FAIL.

## Exit codes

| Exit | Cause | What to do |
| --- | --- | --- |
| 2 | Vois Studio is not open | Tell the user to open Vois Studio, or start `vois-cli service start` |
| 7 | The plan does not include this | Show the purchase link to the user and stop |
| 8 | Quota | Show the purchase link to the user and stop |
| 65 | A line or a check has the result FAIL | Read the table and correct the lines |
