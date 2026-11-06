import React from 'react';
import { Composition } from 'remotion';
import { Explainer } from './Explainer';
import { loadVoiceover, type VoProps } from './voiceover';

// The length and the frame rate come from public/voiceover/voiceover.json.
// Run "npm run voice" to make it.
export const RemotionRoot: React.FC = () => (
  <Composition
    id="Explainer"
    component={Explainer}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={300}
    defaultProps={{ voiceover: null } satisfies VoProps}
    calculateMetadata={loadVoiceover}
  />
);
