export type SoundCue = 'matchStart' | 'proximity' | 'gpsLost' | 'zoneShrink' | 'matchEnd' | 'click';

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.14,
  startOffset = 0
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function playSound(cue: SoundCue) {
  if (!soundEnabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  switch (cue) {
    case 'matchStart':
      playTone(ctx, 220, 0.22, 'sawtooth', 0.12, 0);
      playTone(ctx, 330, 0.28, 'sawtooth', 0.14, 0.24);
      playTone(ctx, 440, 0.45, 'triangle', 0.16, 0.54);
      break;
    case 'proximity':
      // Tense double-pulse heartbeat / sonar ping
      playTone(ctx, 88, 0.16, 'sine', 0.22, 0);
      playTone(ctx, 74, 0.22, 'sine', 0.18, 0.22);
      playTone(ctx, 980, 0.1, 'sine', 0.07, 0.05);
      break;
    case 'gpsLost':
      playTone(ctx, 640, 0.12, 'square', 0.09, 0);
      playTone(ctx, 480, 0.14, 'square', 0.09, 0.18);
      break;
    case 'zoneShrink':
      playTone(ctx, 300, 0.35, 'sawtooth', 0.09, 0);
      playTone(ctx, 180, 0.45, 'sawtooth', 0.1, 0.35);
      break;
    case 'matchEnd':
      playTone(ctx, 523.25, 0.18, 'triangle', 0.12, 0);
      playTone(ctx, 659.25, 0.18, 'triangle', 0.12, 0.18);
      playTone(ctx, 783.99, 0.4, 'triangle', 0.14, 0.36);
      break;
    case 'click':
    default:
      playTone(ctx, 820, 0.06, 'sine', 0.05, 0);
      break;
  }
}
