import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { sharedAudioEngine } from '../lib/audioEngine';
import { useExperienceStore } from '../store/experienceStore';

export function AudioController() {
  const soundEnabled = useExperienceStore((s) => s.soundEnabled);
  const volume = useExperienceStore((s) => s.volume);
  const ambientOnly = useExperienceStore((s) => s.ambientOnly);
  const toggleSound = useExperienceStore((s) => s.toggleSound);
  const setVolume = useExperienceStore((s) => s.setVolume);
  const setAmbientOnly = useExperienceStore((s) => s.setAmbientOnly);

  const [menuOpen, setMenuOpen] = useState(false);
  const [bars, setBars] = useState<number[]>([0.2, 0.45, 0.3, 0.55, 0.25]);
  const panelRef = useRef<HTMLDivElement>(null);

  // Real AnalyserNode waveform bars when sound is active
  useEffect(() => {
    let rafId = 0;
    let lastUpdate = 0;
    const sample = new Array<number>(5).fill(0.12);

    const update = (now: number) => {
      if (now - lastUpdate > 90) {
        lastUpdate = now;
        sharedAudioEngine.getWaveformLevels(sample);
        setBars([...sample]);
      }
      rafId = requestAnimationFrame(update);
    };

    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Close popover on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  return (
    <div ref={panelRef} className="relative flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggleSound}
        aria-label={soundEnabled ? 'Mute audio' : 'Enable audio'}
        className="inline-flex h-10 items-center gap-2.5 rounded-lg border border-white/12 bg-[#0a0a10]/90 px-3 text-xs font-medium tracking-wider text-[#ece6ee] transition-colors hover:border-[#ff85a2]/45 hover:text-white focus-visible:outline-2 focus-visible:outline-[#ff85a2] cursor-pointer whitespace-nowrap"
      >
        {soundEnabled ? (
          <Volume2 className="h-3.5 w-3.5 text-[#ff85a2]" aria-hidden="true" />
        ) : (
          <VolumeX className="h-3.5 w-3.5 text-[#8a808d]" aria-hidden="true" />
        )}

        {/* Minimal real-time sound-wave indicator */}
        <span className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
          {bars.map((val, idx) => (
            <span
              key={idx}
              className="w-[2px] rounded-full transition-transform duration-100"
              style={{
                height: '12px',
                transformOrigin: 'bottom',
                transform: `scaleY(${soundEnabled ? val : 0.14})`,
                backgroundColor: soundEnabled ? '#ff85a2' : 'rgba(255,255,255,0.28)',
              }}
            />
          ))}
        </span>

        <span className="hidden sm:inline text-[11px] uppercase tracking-[0.14em]">
          {soundEnabled ? 'Sound' : 'Muted'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-label="Audio settings"
        aria-expanded={menuOpen}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#0a0a10]/90 text-[#b7adb9] transition-colors hover:border-[#ff85a2]/45 hover:text-white focus-visible:outline-2 focus-visible:outline-[#ff85a2] cursor-pointer"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {menuOpen && (
        <div className="absolute right-0 top-12 z-40 w-60 rounded-lg border border-white/12 bg-[#0b0b12]/95 p-4 shadow-2xl">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-[#b7adb9]">
            <span>Master Volume</span>
            <span className="font-mono-code text-[#f5f3f7]">{Math.round(volume * 100)}%</span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
            aria-label="Master Volume"
            className="mt-2.5 h-1.5 w-full cursor-pointer accent-[#ff4d8d]"
          />

          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
            <span className="text-xs text-[#d6ced8]">Ambient Only</span>
            <button
              type="button"
              role="switch"
              aria-checked={ambientOnly}
              onClick={() => setAmbientOnly(!ambientOnly)}
              className={`h-6 w-11 rounded-full border transition-colors cursor-pointer ${
                ambientOnly
                  ? 'border-[#ff85a2]/60 bg-[#ff4d8d]/30'
                  : 'border-white/15 bg-white/5'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform duration-150 ${
                  ambientOnly ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#7f7682]">
            Mutes interactive chimes &amp; swells while preserving the evolving soundtrack.
          </p>
        </div>
      )}
    </div>
  );
}
