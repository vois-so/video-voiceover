import React from 'react';
import { AbsoluteFill, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import { cueAt, wordIndexAt, type Voiceover, type VoProps } from './voiceover';

// A vertical Short: one voice track from time 0, a label for each line, and large
// captions of one to three words. The word that the voice says has the accent color.
// Text stays out of the bottom 20 percent and the right edge, where the apps put buttons.

const font = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const accent = '#facc15';
const palettes = [
  ['#1e1b4b', '#4c1d95'],
  ['#0c4a6e', '#1e3a8a'],
  ['#134e4a', '#065f46'],
  ['#4a044e', '#831843'],
  ['#422006', '#7c2d12'],
];

type Visual = { label?: string };

const Background: React.FC<{ voiceover: Voiceover }> = ({ voiceover }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const scene = Math.max(0, voiceover.scenes.findIndex((s) => t >= s.start && t < s.start + s.duration));
  const [a, b] = palettes[scene % palettes.length];
  const drift = interpolate(frame, [0, voiceover.totalFrames], [0, 40]);
  return <AbsoluteFill style={{ background: `linear-gradient(${160 + drift}deg, ${a}, ${b})` }} />;
};

const Progress: React.FC<{ total: number }> = ({ total }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: 'absolute', top: 120, left: 90, right: 180, height: 10, borderRadius: 5, background: 'rgba(255,255,255,0.18)' }}>
      <div style={{ width: `${Math.min(100, (frame / Math.max(1, total)) * 100)}%`, height: '100%', borderRadius: 5, background: accent }} />
    </div>
  );
};

const Label: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 200 } });
  return (
    <div style={{ position: 'absolute', top: 300, left: 90, right: 180, display: 'flex' }}>
      <div
        style={{
          padding: '16px 34px',
          borderRadius: 999,
          background: 'rgba(0,0,0,0.35)',
          color: accent,
          fontSize: 48,
          fontWeight: 800,
          letterSpacing: 1,
          textTransform: 'uppercase',
          opacity: p,
          transform: `translateY(${(1 - p) * 30}px)`,
        }}
      >
        {text}
      </div>
    </div>
  );
};

const Captions: React.FC<{ voiceover: Voiceover }> = ({ voiceover }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const cue = cueAt(voiceover, t);
  if (!cue) return null;
  const now = wordIndexAt(voiceover, t);
  const pop = spring({ frame: frame - cue.start * fps, fps, config: { damping: 14, stiffness: 220 } });
  const words = voiceover.words.slice(cue.from, cue.to + 1);
  return (
    <div style={{ position: 'absolute', top: 760, left: 90, right: 180, display: 'flex', justifyContent: 'center' }}>
      <div
        style={{
          fontSize: 116,
          fontWeight: 900,
          lineHeight: 1.08,
          textAlign: 'center',
          letterSpacing: -2,
          transform: `scale(${0.85 + 0.15 * pop})`,
          textShadow: '0 8px 30px rgba(0,0,0,0.45)',
        }}
      >
        {words.map((w, k) => {
          const i = cue.from + k;
          return (
            <span key={i} style={{ color: i === now ? accent : '#ffffff' }}>
              {w.text}
              {k < words.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
};

export const Short: React.FC<VoProps> = ({ voiceover }) => {
  if (!voiceover) return <AbsoluteFill style={{ background: '#111' }} />;
  return (
    <AbsoluteFill style={{ fontFamily: font, color: 'white' }}>
      <Background voiceover={voiceover} />
      <Progress total={voiceover.totalFrames} />
      {voiceover.scenes.map((scene) => {
        const label = (scene.visual as Visual).label;
        return (
          <Sequence key={scene.id} from={scene.startFrame} durationInFrames={scene.durationFrames} name={scene.id} layout="none">
            {label ? <Label text={label} /> : null}
          </Sequence>
        );
      })}
      <Captions voiceover={voiceover} />
      {voiceover.audio.map((clip) => (
        <Sequence key={clip.id} from={clip.startFrame} durationInFrames={clip.durationFrames} name={`voice ${clip.id}`} layout="none">
          <Audio src={staticFile(clip.src)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
