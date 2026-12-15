import { useEffect } from 'react';
import { sharedAudioEngine } from '../lib/audioEngine';
import { useExperienceStore } from '../store/experienceStore';

export function useAudioSync() {
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);
  const soundEnabled = useExperienceStore((s) => s.soundEnabled);
  const volume = useExperienceStore((s) => s.volume);
  const ambientOnly = useExperienceStore((s) => s.ambientOnly);
  const setAudioInitialized = useExperienceStore((s) => s.setAudioInitialized);

  useEffect(() => {
    if (!hasEntered) return;
    const ready = sharedAudioEngine.init();
    setAudioInitialized(ready);
  }, [hasEntered, setAudioInitialized]);

  useEffect(() => {
    if (!hasEntered) return;
    sharedAudioEngine.onStageChange(stage);
  }, [hasEntered, stage]);

  useEffect(() => {
    sharedAudioEngine.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    sharedAudioEngine.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    sharedAudioEngine.setAmbientOnly(ambientOnly);
  }, [ambientOnly]);

  useEffect(() => {
    return () => {
      sharedAudioEngine.dispose();
    };
  }, []);
}
