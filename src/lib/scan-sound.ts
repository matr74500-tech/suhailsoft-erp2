export type BeepKind = "ok" | "repeat" | "error";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a short, unobtrusive synthesized beep for barcode scanning feedback.
 * Gracefully no-ops in unsupported browsers, SSR, or test environments.
 */
export function playScanBeep(kind: BeepKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);

    if (kind === "ok") {
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(1180, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      oscillator.start(now);
      oscillator.stop(now + 0.095);
    } else if (kind === "repeat") {
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(1480, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      oscillator.start(now);
      oscillator.stop(now + 0.08);
    } else {
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(280, now);
      oscillator.frequency.setValueAtTime(210, now + 0.11);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      oscillator.start(now);
      oscillator.stop(now + 0.25);
    }
  } catch {
    // Ignore audio playback errors when blocked by browser autoplay policy.
  }
}
