import { useExperienceStore } from '../store/experienceStore';

export function QuoteOverlay() {
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);

  if (!hasEntered) return null;

  const visible = stage === 'QUOTE';

  return (
    <div
      aria-hidden={!visible}
      className={`pointer-events-none fixed inset-x-0 bottom-[14%] sm:bottom-[15%] z-10 flex justify-center px-6 transition-all duration-1000 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
      }`}
    >
      <div className="max-w-xl text-center">
        <blockquote
          className="font-display text-2xl sm:text-3xl md:text-[2.35rem] font-light italic leading-[1.35] tracking-[0.02em] text-[#fdf8fa]"
          style={{
            textShadow: '0 2px 24px rgba(5, 5, 8, 0.95), 0 0 36px rgba(255, 77, 141, 0.2)',
          }}
        >
          Love has no language,
          <br />
          yet every language knows how to express it.
        </blockquote>
      </div>
    </div>
  );
}
