export type SoundCue = 'matchStart' | 'proximity' | 'gpsLost' | 'zoneShrink' | 'matchEnd' | 'click';

let audioCtx: AudioContext | null = null;
let soundEnabled = true;
let staticGain: GainNode | null = null;
let staticSource: AudioBufferSourceNode | null = null;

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
  if (!enabled && staticGain && audioCtx) {
    staticGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
  }
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

/** Synthesizes continuous radio static noise scaling from 100m (0.0) to 10m (1.0) */
export function setStaticLevel(intensity: number) {
  if (!soundEnabled || intensity <= 0.01) {
    if (staticGain && audioCtx) {
      staticGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.08);
    }
    return;
  }
  const ctx = getCtx();
  if (!ctx) return;

  if (!staticSource || !staticGain) {
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1450;
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    staticSource = source;
    staticGain = gain;
  }

  const clamped = Math.min(1, Math.max(0, intensity));
  staticGain.gain.setTargetAtTime(clamped * 0.16, ctx.currentTime, 0.1);
}

/** Female English Voice Announcer using Web Speech API */
export function announceVoice(text: string) {
  if (!soundEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.96;
    utter.pitch = 1.12;
    utter.volume = 1.0;

    const voices = synth.getVoices();
    const femaleVoice =
      voices.find((v) => /female|zira|samantha|aria|google us english|victoria|karen|moira/i.test(v.name)) ??
      voices.find((v) => v.lang.startsWith('en'));
    if (femaleVoice) utter.voice = femaleVoice;

    synth.speak(utter);
  } catch {
    // Ignore speech synthesis errors on restricted devices
  }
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
