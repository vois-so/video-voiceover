import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from './theme';
import { cueTime, type Voiceover } from './voiceover';

// The picture of each scene. script.json gives each scene a "kind" and its screen text.
// Add a kind here, and use it in script.json.

type Item = { label: string; detail?: string; cue?: string };
type Visual = {
  kind?: 'hook' | 'brand' | 'feature' | 'cta';
  title?: string;
  subtitle?: string;
  name?: string;
  tagline?: string;
  heading?: string;
  items?: Item[];
  headline?: string;
  action?: string;
};

const useEnter = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay * fps, fps, config: { damping: 200 } });
};

const Rise: React.FC<{ delay?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ delay = 0, children, style }) => {
  const p = useEnter(delay);
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * 40}px)`, ...style }}>{children}</div>;
};

const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ padding: '120px 160px 220px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>{children}</AbsoluteFill>
);

const Hook: React.FC<{ v: Visual }> = ({ v }) => (
  <Stage>
    <Rise>
      <div style={{ fontSize: 132, fontWeight: 800, letterSpacing: -4, lineHeight: 1.02, maxWidth: 1400 }}>{v.title}</div>
    </Rise>
    {v.subtitle ? (
      <Rise delay={0.35}>
        <div style={{ marginTop: 36, fontSize: 56, color: theme.muted, fontWeight: 500 }}>{v.subtitle}</div>
      </Rise>
    ) : null}
  </Stage>
);

const AppIcon: React.FC<{ name: string; size: number }> = ({ name, size }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.24,
      background: `linear-gradient(140deg, ${theme.accent}, ${theme.accent2})`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: size * 0.52,
      fontWeight: 800,
      color: theme.bg,
      boxShadow: '0 30px 80px rgba(0, 0, 0, 0.35)',
    }}
  >
    {name.slice(0, 1)}
  </div>
);

const Brand: React.FC<{ v: Visual }> = ({ v }) => {
  const p = useEnter();
  return (
    <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', paddingBottom: 120 }}>
      <div style={{ transform: `scale(${0.7 + 0.3 * p})`, opacity: p }}>
        <AppIcon name={v.name ?? 'App'} size={220} />
      </div>
      <Rise delay={0.2}>
        <div style={{ marginTop: 48, fontSize: 120, fontWeight: 800, letterSpacing: -3 }}>{v.name}</div>
      </Rise>
      <Rise delay={0.45}>
        <div style={{ marginTop: 12, fontSize: 52, color: theme.muted }}>{v.tagline}</div>
      </Rise>
    </AbsoluteFill>
  );
};

// Each item comes on screen when the voice says its cue word.
const Feature: React.FC<{ v: Visual; voiceover: Voiceover; index: number }> = ({ v, voiceover, index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const items = v.items ?? [];
  return (
    <Stage>
      <div style={{ display: 'flex', gap: 120, alignItems: 'center' }}>
        <div style={{ flex: 1 }}>
          <Rise>
            <div style={{ fontSize: 96, fontWeight: 800, letterSpacing: -3, lineHeight: 1.05 }}>{v.heading}</div>
          </Rise>
        </div>
        <div
          style={{
            width: 520,
            padding: 36,
            borderRadius: 48,
            background: theme.panel,
            border: `2px solid ${theme.line}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 22,
          }}
        >
          <div style={{ fontSize: 30, color: theme.muted, fontWeight: 600 }}>Today</div>
          {items.map((item, i) => {
            const at = cueTime(voiceover, index, item.cue, 0.3 + i * 0.4);
            const p = spring({ frame: frame - at * fps, fps, config: { damping: 200 } });
            return (
              <div
                key={item.label}
                style={{
                  opacity: p,
                  transform: `translateX(${(1 - p) * 60}px)`,
                  padding: '26px 28px',
                  borderRadius: 24,
                  background: 'rgba(255, 255, 255, 0.07)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 40,
                  fontWeight: 600,
                }}
              >
                <span>{item.label}</span>
                <span style={{ color: theme.accent }}>{item.detail}</span>
              </div>
            );
          })}
        </div>
      </div>
    </Stage>
  );
};

const Cta: React.FC<{ v: Visual }> = ({ v }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pulse = interpolate(Math.sin((frame / fps) * Math.PI * 1.5), [-1, 1], [1, 1.04]);
  return (
    <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', paddingBottom: 140 }}>
      <Rise>
        <div style={{ fontSize: 112, fontWeight: 800, letterSpacing: -3 }}>{v.headline}</div>
      </Rise>
      <Rise delay={0.3}>
        <div
          style={{
            marginTop: 56,
            padding: '28px 64px',
            borderRadius: 999,
            background: theme.accent,
            color: theme.bg,
            fontSize: 52,
            fontWeight: 800,
            transform: `scale(${pulse})`,
          }}
        >
          {v.action}
        </div>
      </Rise>
    </AbsoluteFill>
  );
};

export const SceneView: React.FC<{ voiceover: Voiceover; index: number }> = ({ voiceover, index }) => {
  const scene = voiceover.scenes[index];
  const v = scene.visual as Visual;
  switch (v.kind) {
    case 'brand':
      return <Brand v={v} />;
    case 'feature':
      return <Feature v={v} voiceover={voiceover} index={index} />;
    case 'cta':
      return <Cta v={v} />;
    default:
      return <Hook v={{ title: v.title ?? scene.text, subtitle: v.subtitle }} />;
  }
};
