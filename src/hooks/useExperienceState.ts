import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { animationDriver, ExperienceStage, useExperienceStore } from '../store/experienceStore';

/**
 * Orchestrates the 4-stage cinematic state machine matching the reference video:
 * SCATTER (combine streams) -> STEM (upright closed bud & stem) -> BLOOM (petals open) -> QUOTE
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
      animationDriver.stemProgress = 1;
      animationDriver.bloomProgress = 1;
      animationDriver.scatterGlow = 1;
      animationDriver.quoteOpacity = 1;
      setStage('QUOTE', true);
      setStageProgress(1);
      return;
    }

    animationDriver.stemProgress = 0;
    animationDriver.bloomProgress = 0;
    animationDriver.scatterGlow = 0.2;
    animationDriver.quoteOpacity = 0;
    setStageProgress(0);

    const tl = gsap.timeline({
      onUpdate: () => {
        setStageProgress(tl.progress());
      },
    });

    // STATE 01 — SCATTER -> COMBINING (0s -> 3.6s)
    tl.call(() => setStage('SCATTER', true), [], 0);
    tl.to(
      animationDriver,
      {
        stemProgress: 0.45,
        scatterGlow: 0.78,
        duration: 3.6,
        ease: 'power1.inOut',
      },
      0
    );

    // STATE 02 — STEM & CLOSED BUD FORMATION (3.6s -> 7.6s)
    tl.call(() => setStage('STEM', true), [], 3.6);
    tl.to(
      animationDriver,
      {
        stemProgress: 1.0,
        scatterGlow: 0.96,
        duration: 3.4,
        ease: 'power2.out',
      },
      3.6
    );

    // STATE 03 — BLOOM: PETALS OPEN LAYER BY LAYER + MACRO CLOSE-UP (7.6s -> 17.5s)
    tl.call(() => setStage('BLOOM', true), [], 7.6);
    tl.to(
      animationDriver,
      {
        bloomProgress: 1.0,
        scatterGlow: 1.0,
        duration: 5.4,
        ease: 'power2.inOut',
      },
      7.6
    );

    // STATE 04 — QUOTE: FULL OPEN ROSE PULL-BACK (17.5s -> 22.5s)
    tl.call(() => setStage('QUOTE', true), [], 17.5);
    tl.to(
      animationDriver,
      {
        quoteOpacity: 1.0,
        duration: 2.6,
        ease: 'power2.out',
      },
      17.8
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
      { stem: number; bloom: number; glow: number; quote: number; progress: number }
    > = {
      SCATTER: { stem: 0, bloom: 0, glow: 0.48, quote: 0, progress: 0.12 },
      STEM: { stem: 1, bloom: 0, glow: 0.92, quote: 0, progress: 0.42 },
      BLOOM: { stem: 1, bloom: 1, glow: 1.0, quote: 0, progress: 0.78 },
      QUOTE: { stem: 1, bloom: 1, glow: 1.0, quote: 1, progress: 1.0 },
    };

    const t = targets[stage];
    setStageProgress(t.progress);

    manualTweenRef.current = gsap.to(animationDriver, {
      stemProgress: t.stem,
      bloomProgress: t.bloom,
      scatterGlow: t.glow,
      quoteOpacity: t.quote,
      duration: reducedMotion ? 0.15 : 2.5,
      ease: 'power3.inOut',
    });

    return () => {
      manualTweenRef.current?.kill();
    };
  }, [hasEntered, autoPlay, stage, reducedMotion, setStageProgress]);
}
