'use client';

import * as React from 'react';

/**
 * Web Audio API synthesizer for KDS chime alerts.
 * Uses zero external mp3 files and works fully offline.
 */
export function useKdsAudio(initialEnabled = true) {
  const [audioEnabled, setAudioEnabled] = React.useState(initialEnabled);

  const playChime = React.useCallback(() => {
    if (!audioEnabled || typeof window === 'undefined') return;

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();

      // Play pleasant high chime (two harmonics 880Hz then 1320Hz)
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, ctx.currentTime); // A5

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1320, ctx.currentTime); // E6

      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();
      osc1.stop(ctx.currentTime + 0.8);
      osc2.stop(ctx.currentTime + 0.8);
    } catch {
      // AudioContext blocked by browser autoplay policy until user gesture
    }
  }, [audioEnabled]);

  const toggleAudio = React.useCallback(() => {
    setAudioEnabled((prev) => !prev);
  }, []);

  return {
    audioEnabled,
    toggleAudio,
    playChime,
  };
}
