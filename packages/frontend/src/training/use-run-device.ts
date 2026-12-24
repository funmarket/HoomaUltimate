import { useEffect, useRef } from "react";

/** Keeps the screen on while training, where the phone allows it. */
export function useScreenAwake(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (granted) => {
          if (stopped) void granted.release();
          else lock = granted;
        },
        () => undefined,
      );
    };
    ask();
    // The phone drops the lock whenever the app is hidden.
    document.addEventListener("visibilitychange", ask);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [active]);
}

/** A short tone when a timer ends: the phone may be on the floor. Silent where sound is refused. */
export function useTone() {
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => () => void audio.current?.close().catch(() => undefined), []);
  return {
    /** Phones allow sound only after a tap. */
    unlock: () => {
      if (typeof AudioContext === "undefined") return;
      audio.current ??= new AudioContext();
      void audio.current.resume().catch(() => undefined);
    },
    play: () => {
      const context = audio.current;
      if (context?.state !== "running") return;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = 880;
      volume.gain.setValueAtTime(0.25, context.currentTime);
      volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.35);
      tone.connect(volume).connect(context.destination);
      tone.start();
      tone.stop(context.currentTime + 0.35);
    },
  };
}
