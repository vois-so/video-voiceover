import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from './theme';
import { cueAt, wordIndexAt, type Voiceover } from './voiceover';

// The caption line at the bottom. It shows the cue that the voice says now. The word
// that the voice says has the accent color. The times come from the transcript.
export const Captions: React.FC<{ voiceover: Voiceover }> = ({ voiceover }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const cue = cueAt(voiceover, t);
  if (!cue) return null;
  const now = wordIndexAt(voiceover, t);
  const words = voiceover.words.slice(cue.from, cue.to + 1);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 72, display: 'flex', justifyContent: 'center' }}>
      <div
        style={{
          maxWidth: 1400,
          padding: '18px 34px',
          borderRadius: 18,
          background: 'rgba(5, 9, 18, 0.72)',
          fontSize: 46,
          fontWeight: 600,
          lineHeight: 1.3,
          textAlign: 'center',
          letterSpacing: -0.3,
        }}
      >
        {words.map((w, k) => {
          const i = cue.from + k;
          const color = i === now && t < w.end + 0.25 ? theme.accent : i <= now ? theme.ink : theme.muted;
          return (
            <span key={i} style={{ color }}>
              {w.text}
              {k < words.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
};
