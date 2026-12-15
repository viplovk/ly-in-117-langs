import { useExperienceStore } from '../store/experienceStore';

export function QuoteOverlay() {
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);

  if (!hasEntered) return null;

  const visible = stage === 'QUOTE';

  return (
    <div
      aria-hidden={!visible}
      className={`pointer-events-none fixed inset-x-0 bottom-[15%] sm:bottom-[17%] z-10 flex justify-center px-6 transition-all duration-1000 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
      }`}
    >
      <div className="max-w-2xl text-center">
        <blockquote
          className="font-display text-2xl sm:text-4xl md:text-[2.6rem] font-light italic leading-[1.35] tracking-[0.02em] text-[#fdf8fa] text-balance"
          style={{
            textShadow: '0 2px 24px rgba(5, 5, 8, 0.95), 0 0 36px rgba(255, 77, 141, 0.22)',
          }}
        >
          “Love has no language, yet every language knows how to express it.”
        </blockquote>
      </div>
    </div>
  );
}
