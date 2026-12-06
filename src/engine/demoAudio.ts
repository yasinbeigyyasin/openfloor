import type { DemoSourceDef } from '../maps/types';
import type { AcousticLink } from './geometry';
import type { SpatialAudioEngine, SpatialNodeHandle } from './spatialAudio';

interface ActiveDemo {
  def: DemoSourceDef;
  handle: SpatialNodeHandle;
  stop: () => void;
  getSpeaking: () => boolean;
}

/**
 * Generates pleasant, rich synthesized spatial audio beacons (Lo-Fi Rhodes vinyl,
 * courtyard fountain, crackling firepit, and vocal-cadence formant bots) routed
 * directly through the exact same HRTF PannerNode + wall-occlusion pipeline as real peers.
 */
export class DemoAudioController {
  private readonly engine: SpatialAudioEngine;
  private active = new Map<string, ActiveDemo>();
  private enabled = false;

  constructor(engine: SpatialAudioEngine) {
    this.engine = engine;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public start(sources: DemoSourceDef[]) {
    this.stop();
    this.enabled = true;
    let ctx: AudioContext;
    try {
      ctx = this.engine.ensureContext();
    } catch {
      this.enabled = false;
      return;
    }

    for (const def of sources) {
      try {
        const mult = this.engine.getPeerVolume(def.id);
        const handle = this.engine.createSpatialHandle(mult);

        let instance: { stop: () => void; getSpeaking: () => boolean };
        switch (def.kind) {
          case 'vinyl':
            instance = buildVinylLoop(ctx, handle.input);
            break;
          case 'fountain':
            instance = buildFountainLoop(ctx, handle.input);
            break;
          case 'firepit':
            instance = buildFirepitLoop(ctx, handle.input);
            break;
          case 'bot_voice_a':
            instance = buildVocalCadenceBot(ctx, handle.input, 'warm', 400);
            break;
          case 'bot_voice_b': {
            const stagger = def.id.includes('back') ? 2150 : 1200;
            const pitchShift = def.id.includes('back') ? 0.86 : 1;
            instance = buildVocalCadenceBot(ctx, handle.input, 'bright', stagger, pitchShift);
            break;
          }
        }

        this.active.set(def.id, {
          def,
          handle,
          stop: instance.stop,
          getSpeaking: instance.getSpeaking,
        });
      } catch {
        // Keep floorplan & other beacons running if a single audio node fails
      }
    }
  }

  public stop() {
    this.enabled = false;
    for (const item of this.active.values()) {
      try {
        item.stop();
      } catch {
        // ignore
      }
      item.handle.dispose();
    }
    this.active.clear();
  }

  public setVolume(id: string, mult: number) {
    this.engine.setPeerVolume(id, mult);
    const item = this.active.get(id);
    if (item) {
      item.handle.setVolumeMultiplier(mult);
    }
  }

  public updateSpatial(id: string, link: AcousticLink) {
    const item = this.active.get(id);
    if (!item) return;
    item.handle.updateSpatial(item.def.x, item.def.y, link);
  }

  public isSpeaking(id: string): boolean {
    const item = this.active.get(id);
    return item ? item.getSpeaking() : false;
  }

  public getLevel(id: string): number {
    const item = this.active.get(id);
    return item ? item.handle.getLevel() : 0;
  }
}

/** Warm lo-fi Fender Rhodes chord progression + delicate vinyl crackle */
function buildVinylLoop(ctx: AudioContext, dest: AudioNode) {
  const chords = [
    [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
    [164.81, 196.0, 246.94, 293.66, 392.0], // Em7
    [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
    [130.81, 164.81, 196.0, 246.94, 329.63], // Cmaj7
  ];

  const melody = [523.25, 493.88, 440.0, 392.0, 329.63, 392.0, 440.0, 493.88];

  const out = ctx.createGain();
  out.gain.value = 0.24;
  out.connect(dest);

  // Subtle warm vinyl surface hiss
  const noiseBuf = createNoiseBuffer(ctx, 2, 'pink');
  const hiss = ctx.createBufferSource();
  hiss.buffer = noiseBuf;
  hiss.loop = true;
  const hissFilter = ctx.createBiquadFilter();
  hissFilter.type = 'bandpass';
  hissFilter.frequency.value = 2600;
  hissFilter.Q.value = 0.7;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0.025;
  hiss.connect(hissFilter);
  hissFilter.connect(hissGain);
  hissGain.connect(out);
  hiss.start();

  let step = 0;
  let alive = true;
  let playingNote = true;

  const playChord = () => {
    if (!alive) return;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const chord = chords[step % chords.length];

    chord.forEach((freq, idx) => {
      const start = now + idx * 0.035;
      const osc = ctx.createOscillator();
      const tine = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.setValueAtTime((idx - 2) * 2.5, start);

      tine.type = 'sine';
      tine.frequency.setValueAtTime(freq * 2, start);
      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(0.14, start);
      tineGain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.14, start + 0.045);
      env.gain.exponentialRampToValueAtTime(0.04, start + 1.4);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 2.55);

      osc.connect(env);
      tine.connect(tineGain);
      tineGain.connect(env);
      env.connect(out);

      osc.start(start);
      tine.start(start);
      osc.stop(start + 2.65);
      tine.stop(start + 2.65);
    });

    // Soft off-beat Rhodes bell note (adds bright harmonics that noticeably muffle behind walls!)
    const mFreq = melody[step % melody.length];
    const mStart = now + 1.15;
    const mOsc = ctx.createOscillator();
    const mEnv = ctx.createGain();
    mOsc.type = 'sine';
    mOsc.frequency.setValueAtTime(mFreq * 2, mStart);
    mEnv.gain.setValueAtTime(0.0001, mStart);
    mEnv.gain.linearRampToValueAtTime(0.07, mStart + 0.02);
    mEnv.gain.exponentialRampToValueAtTime(0.0001, mStart + 1.0);
    mOsc.connect(mEnv);
    mEnv.connect(out);
    mOsc.start(mStart);
    mOsc.stop(mStart + 1.05);

    playingNote = true;
    step++;
  };

  playChord();
  const timer = window.setInterval(playChord, 2400);

  return {
    getSpeaking: () => playingNote,
    stop: () => {
      alive = false;
      window.clearInterval(timer);
      try {
        hiss.stop();
        out.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

/** Gentle filtered water fountain shimmer */
function buildFountainLoop(ctx: AudioContext, dest: AudioNode) {
  const out = ctx.createGain();
  out.gain.value = 0.16;
  out.connect(dest);

  const buf = createNoiseBuffer(ctx, 3, 'pink');
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;

  const bp1 = ctx.createBiquadFilter();
  bp1.type = 'bandpass';
  bp1.frequency.value = 980;
  bp1.Q.value = 0.6;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 340;

  // Slow organic flow modulation
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.38;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 260;
  lfo.connect(lfoGain);
  lfoGain.connect(bp1.frequency);

  src.connect(hp);
  hp.connect(bp1);
  bp1.connect(out);
  src.start();
  lfo.start();

  return {
    getSpeaking: () => true,
    stop: () => {
      try {
        src.stop();
        lfo.stop();
        out.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

/** Warm cozy firepit rumble + sporadic soft crackles */
function buildFirepitLoop(ctx: AudioContext, dest: AudioNode) {
  const out = ctx.createGain();
  out.gain.value = 0.22;
  out.connect(dest);

  const buf = createNoiseBuffer(ctx, 3, 'brown');
  const rumble = ctx.createBufferSource();
  rumble.buffer = buf;
  rumble.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 220;
  rumble.connect(lp);
  lp.connect(out);
  rumble.start();

  let alive = true;
  const crackleBuf = createNoiseBuffer(ctx, 0.1, 'white');
  const timer = window.setInterval(() => {
    if (!alive || ctx.state !== 'running') return;
    if (Math.random() > 0.65) return;
    const now = ctx.currentTime;
    const pop = ctx.createBufferSource();
    pop.buffer = crackleBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 2400;
    bp.Q.value = 2.5;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.18 + Math.random() * 0.16, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.035 + Math.random() * 0.03);
    pop.connect(bp);
    bp.connect(env);
    env.connect(out);
    pop.start(now);
    pop.stop(now + 0.08);
  }, 190);

  return {
    getSpeaking: () => true,
    stop: () => {
      alive = false;
      window.clearInterval(timer);
      try {
        rumble.stop();
        out.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Friendly conversational-cadence formant synthesizer (rich mid & high harmonics
 * so left/right HRTF panning and behind-the-wall low-pass muffling are super vivid!).
 */
function buildVocalCadenceBot(
  ctx: AudioContext,
  dest: AudioNode,
  voice: 'warm' | 'bright',
  initialDelayMs = 800,
  pitchMult = 1,
) {
  const out = ctx.createGain();
  out.gain.value = voice === 'bright' ? 0.36 : 0.3;
  out.connect(dest);

  const baseFreqs = (
    voice === 'warm'
      ? [146.8, 164.8, 138.6, 174.6, 155.6, 130.8]
      : [233.1, 261.6, 293.7, 246.9, 311.1, 220.0]
  ).map((f) => f * pitchMult);

  // Vowel-like formant pairs (F1, F2)
  const formants: Array<[number, number]> =
    voice === 'warm'
      ? [
          [680, 1180],
          [460, 1920],
          [520, 960],
          [740, 1380],
        ]
      : [
          [820, 1420],
          [520, 2320],
          [610, 1120],
          [780, 1880],
        ];

  let alive = true;
  let speaking = false;
  let speakTimeout: number | undefined;
  let phraseTimer: number | undefined;

  const schedulePhrase = () => {
    if (!alive) return;
    if (ctx.state === 'running') {
      const now = ctx.currentTime;
      const syllables = 4 + Math.floor(Math.random() * 3);
      let cursor = now + 0.05;

      speaking = true;

      for (let i = 0; i < syllables; i++) {
        const dur = 0.16 + Math.random() * 0.11;
        const gap = 0.05 + Math.random() * 0.05;
        const pitch = baseFreqs[(i + Math.floor(Math.random() * baseFreqs.length)) % baseFreqs.length];
        const [f1Hz, f2Hz] = formants[i % formants.length];

        // Rich sawtooth glottal source shaped by two vocal formant filters
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(pitch, cursor);
        // Natural slight intonation glide
        osc.frequency.linearRampToValueAtTime(
          pitch * (i === syllables - 1 ? 0.91 : 1.04),
          cursor + dur,
        );

        const f1 = ctx.createBiquadFilter();
        f1.type = 'bandpass';
        f1.frequency.setValueAtTime(f1Hz, cursor);
        f1.Q.value = 3.1;

        const f2 = ctx.createBiquadFilter();
        f2.type = 'bandpass';
        f2.frequency.setValueAtTime(f2Hz, cursor);
        f2.Q.value = 3.8;

        // Delicate crisp harmonic chime so wall low-pass drop is unmistakable
        const overtone = ctx.createOscillator();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(pitch * (voice === 'warm' ? 6 : 5), cursor);
        const otGain = ctx.createGain();
        otGain.gain.setValueAtTime(0.06, cursor);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, cursor);
        env.gain.linearRampToValueAtTime(0.55, cursor + 0.025);
        env.gain.exponentialRampToValueAtTime(0.28, cursor + dur * 0.72);
        env.gain.exponentialRampToValueAtTime(0.0001, cursor + dur);

        osc.connect(f1);
        osc.connect(f2);
        f1.connect(env);
        f2.connect(env);
        overtone.connect(otGain);
        otGain.connect(env);
        env.connect(out);

        osc.start(cursor);
        overtone.start(cursor);
        osc.stop(cursor + dur + 0.02);
        overtone.stop(cursor + dur + 0.02);

        cursor += dur + gap;
      }

      const phraseMs = Math.round((cursor - now) * 1000);
      window.clearTimeout(speakTimeout);
      speakTimeout = window.setTimeout(() => {
        speaking = false;
      }, phraseMs);
    }

    const pauseMs = voice === 'warm' ? 2100 + Math.random() * 800 : 2500 + Math.random() * 900;
    phraseTimer = window.setTimeout(schedulePhrase, pauseMs);
  };

  phraseTimer = window.setTimeout(schedulePhrase, initialDelayMs);

  return {
    getSpeaking: () => speaking,
    stop: () => {
      alive = false;
      speaking = false;
      window.clearTimeout(speakTimeout);
      window.clearTimeout(phraseTimer);
      try {
        out.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

function createNoiseBuffer(
  ctx: AudioContext,
  seconds: number,
  color: 'white' | 'pink' | 'brown',
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buffer.getChannelData(0);

  if (color === 'white') {
    for (let i = 0; i < length; i++) out[i] = Math.random() * 2 - 1;
    return buffer;
  }

  if (color === 'brown') {
    let last = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      out[i] = (last + 0.02 * w) / 1.02;
      last = out[i];
      out[i] *= 3.2;
    }
    return buffer;
  }

  // Paul Kellet's fast pink noise filter
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.09;
    b6 = w * 0.115926;
  }
  return buffer;
}
