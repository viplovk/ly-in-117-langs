import { Experience } from './components/Experience';
import { HUD } from './components/HUD';
import { IntroScreen } from './components/IntroScreen';
import { JSONInspector } from './components/JSONInspector';
import { QuoteOverlay } from './components/QuoteOverlay';
import { useAudioSync } from './hooks/useAudio';
import { useExperienceTimeline } from './hooks/useExperienceState';

export default function App() {
  useExperienceTimeline();
  useAudioSync();

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050508]">
      <Experience />
      <QuoteOverlay />
      <HUD />
      <JSONInspector />
      <IntroScreen />
    </main>
  );
}
