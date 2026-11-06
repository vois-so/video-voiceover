import React from 'react';
import { AbsoluteFill, Sequence, staticFile } from 'remotion';
import { Audio } from '@remotion/media';
import { Captions } from './Captions';
import { SceneView } from './scenes';
import { theme } from './theme';
import type { VoProps } from './voiceover';

// One Sequence for each scene, one audio clip for each line, and the captions on top.
// All times come from public/voiceover/voiceover.json.
export const Explainer: React.FC<VoProps> = ({ voiceover }) => {
  if (!voiceover) return <AbsoluteFill style={{ background: theme.bg }} />;
  return (
    <AbsoluteFill style={{ background: theme.bg, fontFamily: theme.font, color: theme.ink }}>
      <AbsoluteFill style={{ background: theme.glow }} />
      {voiceover.scenes.map((scene, i) => (
        <Sequence key={scene.id} from={scene.startFrame} durationInFrames={scene.durationFrames} name={scene.id}>
          <SceneView voiceover={voiceover} index={i} />
        </Sequence>
      ))}
      {voiceover.audio.map((clip) => (
        <Sequence key={clip.id} from={clip.startFrame} durationInFrames={clip.durationFrames} name={`voice ${clip.id}`} layout="none">
          <Audio src={staticFile(clip.src)} />
        </Sequence>
      ))}
      <Captions voiceover={voiceover} />
    </AbsoluteFill>
  );
};
