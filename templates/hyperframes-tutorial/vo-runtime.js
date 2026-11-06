// vo-runtime.js: reads the voiceover data that scripts/voiceover.mjs writes into
// index.html (<script type="application/json" id="vo-data">) and adds the captions to a
// GSAP timeline. All times come from the data, so each frame can be made again.
// This file is a copy of shared/hyperframes/vo-runtime.js in vois-so/video-voiceover.
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Vois Studio.

(function () {
  function data() {
    var el = document.getElementById('vo-data');
    if (!el || !el.textContent.trim()) return { total: 0, scenes: [], words: [], cues: [] };
    var d = JSON.parse(el.textContent);
    return {
      total: d.total,
      scenes: d.scenes,
      words: d.words.map(function (w) { return { text: w[0], start: w[1], end: w[2], scene: w[3] }; }),
      cues: d.cues.map(function (c) { return { from: c[0], to: c[1], start: c[2], end: c[3] }; }),
    };
  }

  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9À-ɏ]+/g, ''); }

  // Composition time (seconds) of the first `word` in the scene `sceneId`.
  function wordTime(d, sceneId, word, fallback) {
    var si = d.scenes.findIndex(function (s) { return s.id === sceneId; });
    var w = d.words.find(function (x) { return x.scene === si && norm(x.text) === norm(word); });
    if (w) return w.start;
    return fallback !== undefined ? fallback : si >= 0 ? d.scenes[si].start : 0;
  }

  // Builds one element for each cue in `container`, and one span for each word.
  // A cue shows from its start to its end. Each word has the `next` color until the
  // voice says it, the `now` color while the voice says it, then the `done` color.
  // GSAP set() tweens hold these states, so a seek to any time shows the correct state.
  function captions(tl, container, d, opts) {
    opts = opts || {};
    var fade = opts.fade !== undefined ? opts.fade : 0.08;
    var colors = { next: opts.next || 'rgba(255,255,255,0.55)', now: opts.now || '#ffffff', done: opts.done || '#ffffff' };
    d.cues.forEach(function (c, n) {
      var cue = document.createElement('div');
      cue.className = 'vo-cue';
      cue.id = 'vo-cue-' + n;
      for (var i = c.from; i <= c.to; i++) {
        var w = document.createElement('span');
        w.className = 'vo-word';
        w.textContent = d.words[i].text;
        cue.appendChild(w);
        if (i < c.to) cue.appendChild(document.createTextNode(' '));
      }
      container.appendChild(cue);
      tl.set(cue, { opacity: 0 }, 0);
      tl.to(cue, { opacity: 1, duration: fade, ease: 'none' }, c.start);
      tl.to(cue, { opacity: 0, duration: fade, ease: 'none' }, Math.max(c.start + fade, c.end - fade));
      cue.querySelectorAll('.vo-word').forEach(function (span, k) {
        var w = d.words[c.from + k];
        var next = c.from + k < c.to ? d.words[c.from + k + 1].start : c.end;
        tl.set(span, { color: colors.next }, 0);
        tl.set(span, { color: colors.now }, w.start);
        if (next > w.start) tl.set(span, { color: colors.done }, next);
      });
    });
  }

  window.VoisVoiceover = { data: data, wordTime: wordTime, captions: captions };
})();
