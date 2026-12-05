# Changelog

## 0.1.1 (2026-12-05)

These changes agree with Vois Studio 2.6.5. See the [Vois Studio changelog](https://vois.so/changelog?utm_source=github&utm_medium=video-voiceover&utm_campaign=oss).

- If Vois Studio cannot examine a paid plan online, `vois-cli status` gives `next_action: "connect_and_retry"`, and a command gives `data.reason: "plan_unconfirmed"`. Then `npm run voice` shows the `message` from `vois-cli status`, or tells the user to connect to the internet and try again. It does not show a purchase link. Before, it showed the pricing page to a user who has a paid plan.
- When `vois-cli status` gives `register`, `npm run voice` reads `vois-cli license status`. If `access` is `validation_unavailable` or `verification_required`, it shows the `message` of Vois Studio, for example for a deactivation that is not complete. It does not tell the user to get a license, and it does not show a purchase link.

## 0.1.0 (2026-11-06)

- Four templates: `remotion-app-explainer`, `remotion-short`, `hyperframes-tutorial` and `hyperframes-ad` (a test).
- `npm run voice` speaks each line with Vois Studio through vois-cli. A transcript check examines each take and makes a new take of a line with incorrect words, 3 takes at most.
- The captions show the script text at the times from the transcript.
- `npm run verify` examines the rendered video: the picture, the sound, the length and a transcript of the full video.
