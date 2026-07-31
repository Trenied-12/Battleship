/**
 * Sound effects, synthesised at runtime.
 *
 * No audio files. Every sound here is a few oscillators and a noise burst,
 * which buys three things that matter more than fidelity for a game like this:
 * the bundle stays the size it is, there is nothing to preload before the first
 * shot, and a new effect is a function rather than an asset pipeline.
 *
 * The AudioContext is created on the first *user-initiated* sound, because
 * browsers refuse to start one before a gesture — building it at import time
 * would produce a permanently suspended context and silence.
 */

export type SfxName =
  | 'select'
  | 'miss'
  | 'hit'
  | 'sunk'
  | 'mine'
  | 'radar'
  | 'torpedo'
  | 'weather'
  | 'victory'
  | 'defeat';

let context: AudioContext | null = null;
let master: GainNode | null = null;

function ensureContext(): AudioContext | null {
  if (context) return context;
  if (typeof window === 'undefined') return null;

  const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  context = new Ctor();
  master = context.createGain();
  // Headroom: several effects can overlap during a salvo, and clipping on a
  // laptop speaker sounds like a bug rather than like artillery.
  master.gain.value = 0.28;
  master.connect(context.destination);
  return context;
}

/** A short burst of filtered noise — the basis of every impact sound. */
function noise(
  ctx: AudioContext,
  destination: AudioNode,
  duration: number,
  frequency: number,
  q: number,
): void {
  const samples = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, samples, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < samples; i++) {
    // Fades as it goes, so the burst has a tail instead of a hard stop.
    data[i] = (Math.random() * 2 - 1) * (1 - i / samples);
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;

  source.connect(filter).connect(destination);
  source.start();
}

/** A pitched blip; `to` bends the pitch over the note's life. */
function tone(
  ctx: AudioContext,
  destination: AudioNode,
  options: {
    from: number;
    to?: number;
    duration: number;
    type?: OscillatorType;
    gain?: number;
    delay?: number;
  },
): void {
  const start = ctx.currentTime + (options.delay ?? 0);
  const osc = ctx.createOscillator();
  const envelope = ctx.createGain();

  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(options.from, start);
  if (options.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, options.to), start + options.duration);
  }

  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(options.gain ?? 0.6, start + 0.01);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);

  osc.connect(envelope).connect(destination);
  osc.start(start);
  osc.stop(start + options.duration + 0.05);
}

/**
 * Plays one effect. Silent and harmless if audio is unavailable — a blocked or
 * missing AudioContext must never take the game down with it.
 */
export function playSfx(name: SfxName): void {
  const ctx = ensureContext();
  if (!ctx || !master) return;
  // Autoplay policies suspend the context until a gesture; resuming here is
  // enough because every sound follows a click.
  if (ctx.state === 'suspended') void ctx.resume();

  const out = master;

  switch (name) {
    case 'select':
      tone(ctx, out, { from: 880, duration: 0.06, type: 'square', gain: 0.15 });
      break;

    case 'miss':
      // A flat slap on water, low and short.
      noise(ctx, out, 0.25, 420, 1.2);
      tone(ctx, out, { from: 180, to: 90, duration: 0.2, type: 'sine', gain: 0.3 });
      break;

    case 'hit':
      noise(ctx, out, 0.35, 900, 0.8);
      tone(ctx, out, { from: 320, to: 70, duration: 0.3, type: 'sawtooth', gain: 0.5 });
      break;

    case 'sunk':
      // Two stages: the blast, then the hull going under.
      noise(ctx, out, 0.6, 500, 0.5);
      tone(ctx, out, { from: 260, to: 45, duration: 0.9, type: 'sawtooth', gain: 0.55 });
      tone(ctx, out, { from: 120, to: 38, duration: 1.2, type: 'triangle', gain: 0.4, delay: 0.15 });
      break;

    case 'mine':
      noise(ctx, out, 0.5, 260, 0.4);
      tone(ctx, out, { from: 90, to: 40, duration: 0.6, type: 'square', gain: 0.5 });
      break;

    case 'radar':
      // The classic sweep: a rising ping with a second, quieter return.
      tone(ctx, out, { from: 620, to: 1400, duration: 0.28, type: 'sine', gain: 0.35 });
      tone(ctx, out, { from: 1400, to: 620, duration: 0.28, type: 'sine', gain: 0.18, delay: 0.3 });
      break;

    case 'torpedo':
      noise(ctx, out, 0.7, 700, 4);
      tone(ctx, out, { from: 200, to: 420, duration: 0.7, type: 'triangle', gain: 0.25 });
      break;

    case 'weather':
      noise(ctx, out, 1.1, 300, 0.6);
      break;

    case 'victory':
      [523, 659, 784, 1047].forEach((frequency, i) => {
        tone(ctx, out, { from: frequency, duration: 0.35, type: 'triangle', gain: 0.4, delay: i * 0.12 });
      });
      break;

    case 'defeat':
      [392, 330, 262].forEach((frequency, i) => {
        tone(ctx, out, { from: frequency, duration: 0.5, type: 'sine', gain: 0.35, delay: i * 0.18 });
      });
      break;
  }
}
