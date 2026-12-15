import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { animationDriver, ExperienceStage, useExperienceStore } from '../store/experienceStore';

/**
 * Orchestrates the 4-stage cinematic state machine (SCATTER -> STEM -> BLOOM -> QUOTE)
 * using GSAP timelines for automatic playback and smooth manual state transitions.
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

  // Automatic cinematic playback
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

    // Reset start values
    animationDriver.stemProgress = 0;
    animationDriver.bloomProgress = 0;
    animationDriver.scatterGlow = 0.08;
    animationDriver.quoteOpacity = 0;
    setStageProgress(0);

    const tl = gsap.timeline({
      onUpdate: () => {
        setStageProgress(tl.progress());
      },
    });

    // STATE 01 — SCATTER (0s -> 6.5s)
    tl.call(() => setStage('SCATTER', true), [], 0);
    tl.to(
      animationDriver,
      {
        scatterGlow: 0.72,
        duration: 6.2,
        ease: 'sine.inOut',
      },
      0
    );

    // STATE 02 — STEM (6.5s -> 13.5s)
    tl.call(() => setStage('STEM', true), [], 6.5);
    tl.to(
      animationDriver,
      {
        stemProgress: 1,
        scatterGlow: 0.95,
        duration: 6.4,
        ease: 'power2.inOut',
      },
      6.5
    );

    // STATE 03 — BLOOM (13.5s -> 22.8s)
    tl.call(() => setStage('BLOOM', true), [], 13.5);
    tl.to(
      animationDriver,
      {
        bloomProgress: 1,
        scatterGlow: 1.0,
        duration: 8.8,
        ease: 'power3.inOut',
      },
      13.5
    );

    // STATE 04 — QUOTE (22.8s -> 26.8s)
    tl.call(() => setStage('QUOTE', true), [], 22.8);
    tl.to(
      animationDriver,
      {
        quoteOpacity: 1,
        duration: 3.4,
        ease: 'power2.out',
      },
      23.1
    );

    masterTimelineRef.current = tl;

    return () => {
      tl.kill();
    };
  }, [hasEntered, autoPlay, replayCounter, reducedMotion, setStage, setStageProgress]);

  // Manual stage switching when autoPlay is false
  useEffect(() => {
    if (!hasEntered || autoPlay) return;

    masterTimelineRef.current?.kill();
    manualTweenRef.current?.kill();

    const targets: Record<
      ExperienceStage,
      { stem: number; bloom: number; glow: number; quote: number; progress: number }
    > = {
      SCATTER: { stem: 0, bloom: 0, glow: 0.48, quote: 0, progress: 0.12 },
      STEM: { stem: 1, bloom: 0, glow: 0.88, quote: 0, progress: 0.42 },
      BLOOM: { stem: 1, bloom: 1, glow: 1.0, quote: 0, progress: 0.76 },
      QUOTE: { stem: 1, bloom: 1, glow: 1.0, quote: 1, progress: 1.0 },
    };

    const t = targets[stage];
    setStageProgress(t.progress);

    manualTweenRef.current = gsap.to(animationDriver, {
      stemProgress: t.stem,
      bloomProgress: t.bloom,
      scatterGlow: t.glow,
      quoteOpacity: t.quote,
      duration: reducedMotion ? 0.15 : 2.6,
      ease: 'power3.inOut',
    });

    return () => {
      manualTweenRef.current?.kill();
    };
  }, [hasEntered, autoPlay, stage, reducedMotion, setStageProgress]);
}
