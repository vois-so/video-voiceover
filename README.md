# video-voiceover

Remotion and HyperFrames project templates for videos with a Vois Studio voiceover. An AI agent writes the script. Vois Studio speaks each line on your computer through vois-cli. A transcript check finds the lines with incorrect words and makes new takes of them. The captions follow the words.

Vois Studio is closed source. These templates are open source with the MIT license.

## Templates

| Template | Video | Framework |
| --- | --- | --- |
| [remotion-app-explainer](templates/remotion-app-explainer) | An explainer video for an app, 1920 x 1080 | Remotion |
| [remotion-short](templates/remotion-short) | A vertical Short of 30 to 60 seconds, 1080 x 1920 | Remotion |
| [hyperframes-tutorial](templates/hyperframes-tutorial) | A tutorial in steps, 1920 x 1080 | HyperFrames |
| [hyperframes-ad](templates/hyperframes-ad) (test) | A test ad of 15 seconds, 1080 x 1080 | HyperFrames |

The ad template is a test. Its sample is an ad for a fictional brand, and each frame shows a "TEST AD" mark. Remove the mark only when the ad is for your brand.

Each template operates alone. Copy one folder. The other folders are not necessary.

The [sample videos](https://github.com/vois-so/video-voiceover/releases/tag/v0.1.0) show the result of each template with its sample script.

## How it works

1. The agent writes `script.json`: the narration of each scene and the text on the screen.
2. `npm run voice` speaks each line with Vois Studio. A transcript tool on your computer transcribes each take. If a take has incorrect words, the script makes a new take with a new seed. Each line gets 3 takes at most.
3. The script aligns the words of the script with the words in the transcript. Then it writes the times of the scenes, the audio and the captions.
4. `npm run render` makes the video with Remotion or HyperFrames.
5. `npm run verify` examines the video: the picture, the sound, the length, and a transcript of the full video.

## Before you start

- [Vois Studio](https://vois.so/download?utm_source=github&utm_medium=video-voiceover&utm_campaign=oss) on an Apple Silicon Mac or on Windows. Vois Studio must be open, or its service must be on (`vois-cli service start`).
- A plan with audio files from vois-cli. Use the table below.
- [Node.js](https://nodejs.org) 18 or a newer version.
- A transcript tool for the transcript check: `whisper-cli` (whisper.cpp) with a model file, or `whisper` (OpenAI Whisper). Without a transcript tool, the script cannot find incorrect words, and the caption times are estimates.
- [ffmpeg](https://ffmpeg.org) for `npm run verify`.

| Plan | What the templates can do |
| --- | --- |
| Pro | All templates. The ad template uses the Omni engine with a direction in plain words. Commercial use |
| Subscriber, AppSumo Lifetime Tier 2 or 3 | The explainer, the Short and the tutorial. For the ad, set `"engine": "expressive"`. Commercial use: Subscriber and Tier 3 only |
| Free with export credits | Each take uses one credit. Non-commercial use only |

An agent does not buy a plan or credits for you. When a plan is necessary, the script shows you the link, and you make the decision.

### Install a transcript tool

On a Mac, with Homebrew:

```sh
brew install whisper-cpp
mkdir -p ~/.cache/whisper
```

Then download one model file from the [whisper.cpp model page](https://huggingface.co/ggerganov/whisper.cpp/tree/main). For English, use the file with a name that ends in `base.en.bin`. For other languages, use a file with a name that ends in `base.bin`. Put the file in `~/.cache/whisper`.

The script finds a model file in `~/.cache/whisper` that has `base`, `small` or `tiny` in its name. For a different path, give `--asr-model <file>`. On Windows, download whisper.cpp from its GitHub releases, and give `--asr-bin` and `--asr-model`.

You can also use OpenAI Whisper (`pipx install openai-whisper`). The script finds `whisper` when `whisper-cli` is not there.

## Start a video

Copy one template into a new folder:

```sh
npx degit vois-so/video-voiceover/templates/remotion-app-explainer my-video
cd my-video
```

For a Remotion template, install its packages:

```sh
npm install
```

Then speak the script, render the video and examine it:

```sh
npm run voice
npm run render
npm run verify
```

For the HyperFrames templates, `npm install` is not necessary. Their scripts start HyperFrames with `npx`.

To see the video before you render it, use `npm run studio` (Remotion) or `npm run preview` (HyperFrames).

## Write the script with an agent

Open the folder with Claude Code, Codex, Cursor or Gemini CLI. Each template has an `AGENTS.md` file (and a `CLAUDE.md` file that loads it). The file gives the agent the rules for the script, the commands and the checks.

For example, type this text:

```text
Write script.json for a 20-second explainer of my app, Tally. Tally splits a bill between friends.
Then run npm run voice. Correct each line that fails, and render the video.
```

The agent writes `script.json`, starts `npm run voice`, reads the report, and corrects the lines that fail. Then it renders the video.

## script.json

```json
{
  "voice": "explainers_ai_voices/clara_west",
  "engine": "expressive",
  "language": "English",
  "heardAs": { "Vois": "voice" },
  "scenes": [
    { "id": "hook", "text": "Your reading list is long, and the good links get lost.", "kind": "hook", "title": "Too many saved links?" }
  ]
}
```

| Field | What it does |
| --- | --- |
| `voice` | The voice ID. Get the IDs with `vois-cli voice list --source all --format json` |
| `engine` | `expressive`, `omni`, `craft`, `multilingual`, `fast` or `sonic` |
| `language` | The language of the script, for example `English` |
| `instruct` | A direction in plain words, for example "warm and calm". Only Omni and Craft act on it |
| `heardAs` | How a transcript spells a name. The check does not count this spelling as an error |
| `scenes[].id` | The name of the scene. Letters, digits, `-` and `_` |
| `scenes[].text` | The narration. The captions show this text |
| `scenes[].say` | The words for the voice, when they are different from `text`. Use it for a name that the voice says incorrectly |
| `scenes[].seed` | A fixed seed for the first take |
| Other fields | The text on the screen, for example `title` or `items`. The video reads them |

The Short template also checks the hook and the length. The ad template adds `slot` (the length of the ad in seconds) and `tolerance`.

## The transcript check

`npm run voice` gives a table, for example:

```text
line             take   WER    result
hook                1    0.00  PASS
feature             3    0.17  FAIL
                 expected: Each morning, Readlane picks three short reads that fit your time.
                 heard:    Each morning, ReBlame picks three short reads that fit your time.
```

- WER is the word error rate: the number of word changes divided by the number of words. A line passes at 0.15 or less (`--max-wer`).
- A take that fails gets a new take with a new seed, 3 takes at most (`--tries`).
- If a word is incorrect in each take, a new take does not correct it. Respell the word in `say`, or add a `heardAs` spelling when only the transcript spells it differently.
- When you start `npm run voice` again, it speaks only the lines that changed. Use `--force --only <id>` for a new take of one line, and `--recheck` to examine the kept takes again.
- Exit 0 means that all lines pass. Exit 65 means that a line or a check has the result FAIL. The script writes all files for exit 0 and for exit 65.

## Licenses

The templates are MIT. Remotion has its own license. Read the [Remotion license](https://www.remotion.dev/license) before you use a Remotion template for a company. HyperFrames uses the Apache 2.0 license.

Use a cloned voice only with the consent of the person who owns that voice. For commercial use, a paid plan is necessary: Pro, Subscriber or AppSumo Lifetime Tier 3.

## Problems and ideas

Open an [issue](https://github.com/vois-so/video-voiceover/issues). For a problem in Vois Studio, use [vois-so/vois-studio](https://github.com/vois-so/vois-studio/issues).

## License

MIT. See [LICENSE](LICENSE).
