import React from 'react';
import { Composition } from 'remotion';
import { Short } from './Short';
import { loadVoiceover, type VoProps } from './voiceover';

// The length and the frame rate come from public/voiceover/voiceover.json.
// Run "npm run voice" to make it.
export const RemotionRoot: React.FC = () => (
  <Composition
    id="Short"
    component={Short}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={900}
    defaultProps={{ voiceover: null } satisfies VoProps}
    calculateMetadata={loadVoiceover}
  />
);
