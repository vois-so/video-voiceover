# Test ad: steps for the agent

This HyperFrames project makes an ad of 15 seconds, 1080 x 1080. This template is a test. Its sample is an ad for Northside Bakery, a fictional brand, and each frame shows a "TEST AD" mark.

You write `script.json`. Vois Studio speaks all scenes as one read through vois-cli. The script changes the speed of the read until the spoken part fits the slot. A transcript check examines each take. Each scene starts when the voice says its first word.

## Rules

- An ad is commercial use. Commercial use is only on Pro, Subscriber or AppSumo Lifetime Tier 3. Tell the user this before the first take.
- Do not buy a plan or credits, and do not fill a checkout. If the script shows a purchase link, give the link to the user and stop.
- Write only the claims that the user can prove. Do not write "the best", "number one" or "guaranteed". Do not promise sales, income or views.
- Use a cloned voice only with the consent of its owner. Do not copy the voice of a known person.
- Do not edit the files in `scripts/` and `vo-runtime.js`. They are copies from vois-so/video-voiceover.
- Keep the "TEST AD" mark until the ad is for the brand of the user. Then remove the element with `id="test-mark"` from `index.html`.

## Step 1: Get the brief

Get these items from the user: the brand, what it sells, the one message and the offer. Also get the step for the listener at the end.

## Step 2: Write script.json

| Field | What it does |
| --- | --- |
| `slot` | The length of the ad in seconds. The default is 15 |
| `tolerance` | The permitted distance from the slot, in seconds. The default is 0.5 |
| `engine`, `instruct` | On Pro: `omni` with a direction in plain words, for example "warm and friendly, a smile in the voice" |
| `scenes[].id` | The name of the scene. It must be the same as `data-vo-scene` in `index.html` |
| `scenes[].text` | The words of the scene. The captions show this text |

On Subscriber or AppSumo Lifetime, the Omni engine is not available. Set `"engine": "expressive"` and remove `instruct`.

Use this number of words for each slot:

| Slot | Words |
| --- | --- |
| 15 seconds | 32 to 39 |
| 30 seconds | 62 to 75 |
| 60 seconds | 130 to 150 |

- Say the brand name in the first 5 seconds and again at the end.
- Write the last step as the voice must say it, for example "northside bakery dot com".
- Use short sentences. Each comma and each full stop gives a short pause.

## Step 3: Write the screen of each scene

Each scene is a `<section>` in `index.html` with `data-vo-scene="<id>"`. A part with the class `enter` comes on screen at the start of the scene. A part with `data-vo-cue="<word>"` comes on screen when the voice says that word. Change the colors in the `:root` block.

## Step 4: Speak the script

```sh
npm run voice:plan
npm run voice
```

The plan shows the number of words and the word budget for the slot. The script then speaks the read, measures the spoken part and changes the speed by 15 percent at most. It makes 4 takes at most.

If the result is FAIL for the slot, the script tells you how many words to cut or add. Change the words and start `npm run voice` again. Do not change the tolerance to get a PASS result.

## Step 5: Examine, render and verify

```sh
npm run check
npm run render
npm run verify
```

`npm run check` must show "Check passed". You can ignore the warnings that ask for sub-compositions. The video is `renders/ad.mp4`. You cannot hear the audio. Tell the user to listen to the ad before they publish it.

## Exit codes

| Exit | Cause | What to do |
| --- | --- | --- |
| 2 | Vois Studio is not open | Tell the user to open Vois Studio, or start `vois-cli service start` |
| 7 | The plan does not include this | Omni is on Pro. Use `expressive`, or show the purchase link to the user |
| 8 | Quota | Show the purchase link to the user and stop |
| 65 | The read or the slot has the result FAIL | Change the words as the message tells you |
