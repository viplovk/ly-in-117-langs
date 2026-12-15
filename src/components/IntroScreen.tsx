import { useState } from 'react';
import { sharedAudioEngine } from '../lib/audioEngine';
import { useExperienceStore } from '../store/experienceStore';

export function IntroScreen() {
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const enterExperience = useExperienceStore((s) => s.enterExperience);
  const setAudioInitialized = useExperienceStore((s) => s.setAudioInitialized);
  const [exiting, setExiting] = useState(false);

  if (hasEntered && !exiting) return null;

  const handleEnter = () => {
    if (exiting) return;
    // Initialize Web Audio directly inside click gesture
    const ready = sharedAudioEngine.init();
    setAudioInitialized(ready);

    setExiting(true);
    enterExperience();
    window.setTimeout(() => {
      setExiting(false);
    }, 850);
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#050508] px-6 text-center transition-opacity duration-700 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle radial pink glow emerging in darkness */}
      <div className="relative mb-10 flex items-center justify-center">
        <div
          aria-hidden="true"
          className="h-28 w-28 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(255,133,162,0.34) 0%, rgba(255,77,141,0.12) 42%, rgba(5,5,8,0) 72%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute h-2.5 w-2.5 rounded-full bg-[#ffb3c6]"
          style={{
            boxShadow: '0 0 18px 4px rgba(255, 77, 141, 0.78)',
          }}
        />
      </div>

      <h1 className="font-display text-4xl sm:text-6xl font-light tracking-[0.14em] text-[#f7f4f8] uppercase text-balance">
        Language of Love
      </h1>

      <p className="mt-4 text-xs sm:text-sm tracking-[0.26em] text-[#b4a9b6] uppercase">
        22,186 Expressions · One Feeling
      </p>

      <button
        type="button"
        onClick={handleEnter}
        className="mt-12 inline-flex items-center gap-3 border border-white/20 bg-[#0d0d14] px-7 py-3.5 text-xs font-medium tracking-[0.22em] text-[#f7f4f8] uppercase transition-all duration-200 hover:border-[#ff85a2]/70 hover:bg-[#16121d] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ff85a2] cursor-pointer whitespace-nowrap min-h-[44px]"
      >
        <span>Enter the Experience</span>
        <span aria-hidden="true" className="text-[#ff85a2]">
          →
        </span>
      </button>

      <p className="mt-6 text-[11px] tracking-[0.14em] text-[#706773]">
        Sound &amp; 3D WebGL Spatial Installation
      </p>
    </div>
  );
}
