import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { animationDriver, ExperienceStage, useExperienceStore } from '../store/experienceStore';

/**
 * Orchestrates the 5-phase cinematic timeline:
 * Phase 1 (SCATTER) -> Phase 2 (FORM: stem -> leaves -> closed bud) ->
 * Phase 3 & 4 (BLOOM: pivoted petals open layer by layer -> final bloom close-up) ->
 * Phase 5 (QUOTE)
 */
export function useExperienceTimeline() {
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);
  const autoPlay = useExperienceStore((s) => s.autoPlay);
  const replayCounter = useExperienceStore((s) => s.replayCounter);
  const reducedMotion = useExperienceStore((s) => s.reducedMotion);
  const setStage = useExperienceStore((s) => s.setStage);
  const setStageProgress = useExperienceStore((s) => s.setStageProgress);

  const masterTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const manualTweenRef = useRef<gsap.core.Tween | null>(null);

  useEffect(() => {
    if (!hasEntered || !autoPlay) return;

    masterTimelineRef.current?.kill();
    manualTweenRef.current?.kill();

    if (reducedMotion) {
      animationDriver.formProgress = 1;
      animationDriver.bloomProgress = 1;
      animationDriver.scatterGlow = 1;
      animationDriver.quoteOpacity = 1;
      setStage('QUOTE', true);
      setStageProgress(1);
      return;
    }

    animationDriver.formProgress = 0;
    animationDriver.bloomProgress = 0;
    animationDriver.scatterGlow = 0.14;
    animationDriver.quoteOpacity = 0;
    setStageProgress(0);

    const tl = gsap.timeline({
      onUpdate: () => {
        setStageProgress(tl.progress());
      },
    });

    // PHASE 1 — SCATTER (0s -> 4.2s)
    tl.call(() => setStage('SCATTER', true), [], 0);
    tl.to(
      animationDriver,
      {
        scatterGlow: 0.72,
        duration: 4.0,
        ease: 'sine.inOut',
      },
      0
    );

    // PHASE 2 — FORMING THE ROSE: stem -> leaves -> closed rosebud (4.2s -> 10.6s)
    tl.call(() => setStage('FORM', true), [], 4.2);
    tl.to(
      animationDriver,
      {
        formProgress: 1.0,
        scatterGlow: 0.96,
        duration: 6.2,
        ease: 'power2.inOut',
      },
      4.2
    );

    // PHASE 3 & 4 — THE ROSE BLOOMS (10.6s -> 19.6s):
    // Inner petals unfold first, mid rotate outward, outer expand & curl back, then close-up glide
    tl.call(() => setStage('BLOOM', true), [], 10.6);
    tl.to(
      animationDriver,
      {
        bloomProgress: 1.0,
        scatterGlow: 1.0,
        duration: 6.8,
        ease: 'power2.inOut',
      },
      10.6
    );

    // PHASE 5 — QUOTE (19.6s -> 23.6s)
    tl.call(() => setStage('QUOTE', true), [], 19.6);
    tl.to(
      animationDriver,
      {
        quoteOpacity: 1.0,
        duration: 2.6,
        ease: 'power2.out',
      },
      19.8
    );

    masterTimelineRef.current = tl;

    return () => {
      tl.kill();
    };
  }, [hasEntered, autoPlay, replayCounter, reducedMotion, setStage, setStageProgress]);

  useEffect(() => {
    if (!hasEntered || autoPlay) return;

    masterTimelineRef.current?.kill();
    manualTweenRef.current?.kill();

    const targets: Record<
      ExperienceStage,
      { form: number; bloom: number; glow: number; quote: number; progress: number }
    > = {
      SCATTER: { form: 0, bloom: 0, glow: 0.48, quote: 0, progress: 0.12 },
      FORM: { form: 1, bloom: 0, glow: 0.92, quote: 0, progress: 0.42 },
      BLOOM: { form: 1, bloom: 1, glow: 1.0, quote: 0, progress: 0.78 },
      QUOTE: { form: 1, bloom: 1, glow: 1.0, quote: 1, progress: 1.0 },
    };

    const t = targets[stage];
    setStageProgress(t.progress);

    manualTweenRef.current = gsap.to(animationDriver, {
      formProgress: t.form,
      bloomProgress: t.bloom,
      scatterGlow: t.glow,
      quoteOpacity: t.quote,
      duration: reducedMotion ? 0.15 : 2.8,
      ease: 'power3.inOut',
    });

    return () => {
      manualTweenRef.current?.kill();
    };
  }, [hasEntered, autoPlay, stage, reducedMotion, setStageProgress]);
}
