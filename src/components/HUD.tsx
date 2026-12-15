import { Braces, ChevronDown, ChevronUp, RotateCcw, X } from 'lucide-react';
import { TOTAL_INSTANCES, TOTAL_LANGUAGES } from '../data/languageData';
import { ExperienceStage, useExperienceStore } from '../store/experienceStore';
import { AudioController } from './AudioController';

const STAGES: ExperienceStage[] = ['SCATTER', 'STEM', 'BLOOM', 'QUOTE'];

export function HUD() {
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);
  const stageProgress = useExperienceStore((s) => s.stageProgress);
  const inspectorOpen = useExperienceStore((s) => s.inspectorOpen);
  const hudCollapsed = useExperienceStore((s) => s.hudCollapsed);
  const selectedPhrase = useExperienceStore((s) => s.selectedPhrase);
  const hoveredPhrase = useExperienceStore((s) => s.hoveredPhrase);

  const setStage = useExperienceStore((s) => s.setStage);
  const replayExperience = useExperienceStore((s) => s.replayExperience);
  const toggleInspector = useExperienceStore((s) => s.toggleInspector);
  const toggleHudCollapsed = useExperienceStore((s) => s.toggleHudCollapsed);
  const setSelectedPhrase = useExperienceStore((s) => s.setSelectedPhrase);

  if (!hasEntered) return null;

  const activePhrase = selectedPhrase ?? hoveredPhrase;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar: Minimal Title Left + Controls Right */}
      <header className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto select-none">
          <h1 className="text-xs sm:text-sm font-medium tracking-[0.26em] text-[#f5f3f7] uppercase whitespace-nowrap">
            Language of Love
          </h1>
          <p className="mt-1 font-mono-code text-[11px] tracking-[0.14em] text-[#9b919f] uppercase whitespace-nowrap">
            {TOTAL_INSTANCES.toLocaleString()} Phrases · {TOTAL_LANGUAGES} Languages
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <AudioController />

          <button
            type="button"
            onClick={replayExperience}
            aria-label="Replay experience"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/12 bg-[#0a0a10]/90 px-3 text-xs font-medium tracking-[0.14em] text-[#ece6ee] uppercase transition-colors hover:border-[#ff85a2]/45 hover:text-white focus-visible:outline-2 focus-visible:outline-[#ff85a2] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#b7adb9]" aria-hidden="true" />
            <span className="hidden md:inline text-[11px]">Replay</span>
          </button>

          <button
            type="button"
            onClick={toggleInspector}
            aria-label="Toggle JSON inspector"
            aria-expanded={inspectorOpen}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-xs font-medium tracking-[0.14em] uppercase transition-colors focus-visible:outline-2 focus-visible:outline-[#ff85a2] cursor-pointer whitespace-nowrap ${
              inspectorOpen
                ? 'border-[#ff85a2]/65 bg-[#19111b]/95 text-white'
                : 'border-white/12 bg-[#0a0a10]/90 text-[#ece6ee] hover:border-[#ff85a2]/45 hover:text-white'
            }`}
          >
            <Braces className="h-3.5 w-3.5 text-[#ff85a2]" aria-hidden="true" />
            <span className="hidden sm:inline text-[11px]">JSON</span>
          </button>
        </div>
      </header>

      {/* Bottom Area: Phrase Inspection Label + Timeline Stage Controls */}
      <div className="flex flex-col items-center gap-3">
        {/* Interactive Close-Up / Clicked Phrase Inspection Label */}
        {activePhrase && (
          <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-white/12 bg-[#0a0a10]/92 px-4 py-2.5 shadow-xl max-w-[92vw]">
            <div className="min-w-0">
              <div
                className="text-base sm:text-lg font-medium text-[#fdf6f9] truncate"
                dir={activePhrase.language.rtl ? 'rtl' : 'ltr'}
              >
                {activePhrase.language.text}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#a79da9]">
                <span className="font-medium text-[#ffb3c6]">{activePhrase.language.lang}</span>
                <span aria-hidden="true">·</span>
                <span>{activePhrase.language.script}</span>
                <span aria-hidden="true">·</span>
                <span>{activePhrase.partName}</span>
              </div>
            </div>
            {selectedPhrase && (
              <button
                type="button"
                onClick={() => setSelectedPhrase(null)}
                aria-label="Clear selected phrase"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#9b919f] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Collapsible Bottom-Center Stage Switcher */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            type="button"
            onClick={toggleHudCollapsed}
            aria-label={hudCollapsed ? 'Show controls' : 'Hide controls'}
            className="mb-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] tracking-[0.18em] text-[#8d8390] uppercase transition-colors hover:text-[#f5f3f7] cursor-pointer"
          >
            {hudCollapsed ? (
              <>
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                <span>Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                <span>Hide</span>
              </>
            )}
          </button>

          {!hudCollapsed && (
            <nav
              aria-label="Animation timeline stages"
              className="relative overflow-hidden rounded-full border border-white/12 bg-[#0a0a10]/92 p-1 shadow-xl"
            >
              <div className="flex items-center gap-0.5 sm:gap-1">
                {STAGES.map((item) => {
                  const isActive = stage === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setStage(item, false)}
                      className={`relative rounded-full px-3.5 sm:px-5 py-2 text-[11px] font-medium tracking-[0.18em] uppercase transition-colors duration-200 cursor-pointer whitespace-nowrap min-h-[38px] ${
                        isActive
                          ? 'bg-[#ff4d8d]/18 text-[#fff5f8]'
                          : 'text-[#8e8492] hover:text-[#ece6ee]'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>

              {/* Subtle timeline progress hairline */}
              <div className="absolute inset-x-4 bottom-0 h-[1.5px] bg-white/8">
                <div
                  className="h-full bg-[#ff4d8d]/80 transition-all duration-150"
                  style={{ width: `${Math.round(stageProgress * 100)}%` }}
                />
              </div>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
