import type { DrivableCarKind } from '../../shared/carKinds';

export interface CarEngineAudioParams {
  /** Base firing frequency in Hz */
  baseHz: number;
  /** Harmonic overtone frequency in Hz */
  harmonicHz: number;
  /** Low-pass warmth cutoff in Hz */
  filterHz: number;
  /** Gentle overall engine bus gain (kept low so voice chat always dominates!) */
  engineGain: number;
  /** Gentle tire/wind road roll gain */
  roadGain: number;
  /** Soft drift / handbrake skid gain */
  skidGain: number;
  /** Simulated forward gear (1..4) for natural pitch rise & shift drops */
  gear: number;
}

const CAR_TIMBRE: Record<
  DrivableCarKind,
  { idleHz: number; maxHz: number; warmHz: number; level: number }
> = {
  pride_car: { idleHz: 46, maxHz: 118, warmHz: 390, level: 0.92 },
  peugeot_pars: { idleHz: 39, maxHz: 106, warmHz: 340, level: 1.0 },
  samand: { idleHz: 37, maxHz: 102, warmHz: 320, level: 1.0 },
  tiba2: { idleHz: 44, maxHz: 115, warmHz: 380, level: 0.94 },
  l90: { idleHz: 40, maxHz: 108, warmHz: 350, level: 0.9 },
};

/**
 * Pure synthesizer curve mapping vehicle speed/throttle/slip into calm, realistic engine parameters.
 * Gain ceiling is deliberately low (~0.088 max before sfxVolume & voice ducking) so players can talk comfortably while driving.
 */
export function computeCarEngineParams(params: {
  kind: DrivableCarKind;
  speedMps: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  lateralSpeedMps: number;
}): CarEngineAudioParams {
  const { kind, speedMps, throttle, brake, handbrake, lateralSpeedMps } = params;
  const t = CAR_TIMBRE[kind] ?? CAR_TIMBRE.pride_car;
  const spd = Math.max(0, Math.min(26, Number.isFinite(speedMps) ? speedMps : 0));
  const load = Math.max(0, Math.min(1, Math.max(throttle, brake * 0.35)));

  // Smooth 4-speed simulated gearbox for organic RPM rise & shifts
  let gear = 1;
  let gearNorm = spd / 5.2;
  if (spd >= 13.5) {
    gear = 4;
    gearNorm = 0.34 + (spd - 13.5) / 10.0;
  } else if (spd >= 8.8) {
    gear = 3;
    gearNorm = 0.32 + (spd - 8.8) / 7.2;
  } else if (spd >= 4.6) {
    gear = 2;
    gearNorm = 0.28 + (spd - 4.6) / 6.2;
  }
  gearNorm = Math.max(0, Math.min(1, gearNorm));

  const rpmNorm = Math.max(0, Math.min(1, gearNorm * 0.8 + load * 0.24));
  const baseHz = t.idleHz + (t.maxHz - t.idleHz) * rpmNorm;
  const harmonicHz = baseHz * 2.01;
  const filterHz = t.warmHz * (0.58 + rpmNorm * 0.72 + load * 0.22);

  // Subtle engine presence: calm idle hum (~0.026) up to soft cruise (~0.082)
  const engineGain = (0.026 + rpmNorm * 0.036 + load * 0.02) * t.level;
  const roadGain = spd > 1.2 ? Math.min(0.032, ((spd - 1.2) / 18) * 0.032) : 0;

  const lat = Math.abs(Number.isFinite(lateralSpeedMps) ? lateralSpeedMps : 0);
  const slipRaw =
    spd > 2.2
      ? Math.max(handbrake ? (spd - 2.0) * 0.14 : 0, Math.max(0, lat - 1.35) * 0.26)
      : 0;
  const skidGain = Math.min(0.048, slipRaw * 0.048);

  return {
    baseHz,
    harmonicHz,
    filterHz,
    engineGain,
    roadGain,
    skidGain,
    gear,
  };
}

/**
 * Automatically lowers game SFX whenever any peer (or the local user) is actively speaking
 * so driving, footsteps, and doors never drown out voice chat.
 */
export function computeVoiceDuckGain(remoteMaxVoiceLevel: number, localMicLevel: number): number {
  const remote = Math.max(0, Number.isFinite(remoteMaxVoiceLevel) ? remoteMaxVoiceLevel : 0);
  const local = Math.max(0, Number.isFinite(localMicLevel) ? localMicLevel : 0);
  const peak = Math.max(remote * 1.15, local * 0.9);
  if (peak <= 0.035) return 1;
  const t = Math.min(1, (peak - 0.035) / 0.16);
  // Duck gently down to 0.46 while someone talks
  return 1 - t * 0.54;
}

/**
 * Lightweight procedural Web Audio synthesizer for gentle, immersive world SFX:
 * - Driving engine hum (4-speed gearbox + per-car timbre), road roll, drift skid, start/stop, horn, bumps
 * - Soft distance-attenuated hum for nearby moving remote cars
 * - Quiet footsteps & hinged door open/close clicks
 * Zero external audio assets; auto-ducks politely whenever voice chat is active.
 */
export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private duckBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private sfxVolume = 0.48;
  private masterVolume = 0.85;
  private currentDuck = 1;

  // Local driving continuous loop nodes
  private drivingActive = false;
  private engOscSub: OscillatorNode | null = null;
  private engOscMain: OscillatorNode | null = null;
  private engOscHarm: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;
  private roadSrc: AudioBufferSourceNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private skidSrc: AudioBufferSourceNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;

  // Gentle horn loop
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  // Single pooled hum for the loudest nearby moving remote car (super cheap CPU!)
  private remoteOsc: OscillatorNode | null = null;
  private remoteFilter: BiquadFilterNode | null = null;
  private remoteGain: GainNode | null = null;

  private footstepAccum = 0;
  private footstepParity = 0;
  private lastCarSpeed = 0;
  private lastBumpAt = 0;

  public attachContext(ctx: AudioContext | null) {
    if (!ctx || this.ctx === ctx) return;
    this.ctx = ctx;
    try {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;

      this.duckBus = ctx.createGain();
      this.duckBus.gain.value = this.currentDuck;

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume;

      this.sfxBus.connect(this.duckBus);
      this.duckBus.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      // 1.5s reusable soft pink-ish noise buffer for tires, footsteps & doors
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        ch[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.14) * 0.65));
      }
      this.noiseBuf = buf;
    } catch {
      // Headless / mock AudioContext fallback
      this.ctx = null;
      this.sfxBus = null;
      this.duckBus = null;
      this.masterGain = null;
    }
  }

  public setSfxVolume(vol: number) {
    this.sfxVolume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.48));
    if (this.ctx && this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.5, Number.isFinite(vol) ? vol : 0.85));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public updateVoiceDucking(remoteMaxVoiceLevel: number, localMicLevel: number) {
    const target = computeVoiceDuckGain(remoteMaxVoiceLevel, localMicLevel);
    if (Math.abs(target - this.currentDuck) < 0.01) return;
    this.currentDuck = target;
    if (this.ctx && this.duckBus && this.ctx.state === 'running') {
      const tc = target < this.duckBus.gain.value ? 0.06 : 0.35;
      this.duckBus.gain.setTargetAtTime(target, this.ctx.currentTime, tc);
    }
  }

  private ensureEngineNodes() {
    if (!this.ctx || !this.sfxBus || this.engGain) return;
    const ctx = this.ctx;

    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 240;
    this.engFilter.Q.value = 1.4;

    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;

    this.engOscSub = ctx.createOscillator();
    this.engOscSub.type = 'sine';
    this.engOscSub.frequency.value = 42;
    const subG = ctx.createGain();
    subG.gain.value = 0.58;

    this.engOscMain = ctx.createOscillator();
    this.engOscMain.type = 'triangle';
    this.engOscMain.frequency.value = 42;
    const mainG = ctx.createGain();
    mainG.gain.value = 0.42;

    this.engOscHarm = ctx.createOscillator();
    this.engOscHarm.type = 'sawtooth';
    this.engOscHarm.frequency.value = 84;
    const harmG = ctx.createGain();
    harmG.gain.value = 0.16;

    this.engOscSub.connect(subG);
    this.engOscMain.connect(mainG);
    this.engOscHarm.connect(harmG);
    subG.connect(this.engFilter);
    mainG.connect(this.engFilter);
    harmG.connect(this.engFilter);
    this.engFilter.connect(this.engGain);
    this.engGain.connect(this.sfxBus);

    this.engOscSub.start();
    this.engOscMain.start();
    this.engOscHarm.start();

    if (this.noiseBuf) {
      // Soft road / wind texture
      this.roadSrc = ctx.createBufferSource();
      this.roadSrc.buffer = this.noiseBuf;
      this.roadSrc.loop = true;
      this.roadFilter = ctx.createBiquadFilter();
      this.roadFilter.type = 'bandpass';
      this.roadFilter.frequency.value = 260;
      this.roadFilter.Q.value = 0.7;
      this.roadGain = ctx.createGain();
      this.roadGain.gain.value = 0;
      this.roadSrc.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.sfxBus);
      this.roadSrc.start();

      // Soft drift / tire scrub
      this.skidSrc = ctx.createBufferSource();
      this.skidSrc.buffer = this.noiseBuf;
      this.skidSrc.loop = true;
      this.skidFilter = ctx.createBiquadFilter();
      this.skidFilter.type = 'bandpass';
      this.skidFilter.frequency.value = 1040;
      this.skidFilter.Q.value = 3.6;
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(this.skidFilter);
      this.skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.sfxBus);
      this.skidSrc.start();
    }
  }

  public playCarStart() {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.linearRampToValueAtTime(108, now + 0.14);
    osc.frequency.linearRampToValueAtTime(76, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.42);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(320, now);
    flt.frequency.exponentialRampToValueAtTime(190, now + 0.42);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.07, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playCarStop() {
    this.setHorn(false);
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(58, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.22);
    g.gain.setValueAtTime(0.045, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public updateDriving(
    active: {
      kind: DrivableCarKind;
      speedMps: number;
      throttle: number;
      brake: number;
      handbrake: boolean;
      lateralSpeedMps: number;
    } | null,
    nowMs: number,
  ) {
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    if (!active || this.sfxVolume <= 0.005) {
      if (this.drivingActive) {
        this.drivingActive = false;
        this.lastCarSpeed = 0;
        this.setHorn(false);
        this.engGain?.gain.setTargetAtTime(0, t, 0.09);
        this.roadGain?.gain.setTargetAtTime(0, t, 0.08);
        this.skidGain?.gain.setTargetAtTime(0, t, 0.06);
      }
      return;
    }

    this.ensureEngineNodes();
    this.drivingActive = true;
    const p = computeCarEngineParams(active);

    // Detect sudden impact slowdown for a gentle muffled bumper thud
    const drop = this.lastCarSpeed - active.speedMps;
    if (drop > 2.9 && active.brake < 0.8 && !active.handbrake && nowMs - this.lastBumpAt > 360) {
      this.lastBumpAt = nowMs;
      this.playCarBump(Math.min(1, (drop - 2.5) / 8));
    }
    this.lastCarSpeed = active.speedMps;

    this.engOscSub?.frequency.setTargetAtTime(p.baseHz * 0.99, t, 0.055);
    this.engOscMain?.frequency.setTargetAtTime(p.baseHz, t, 0.05);
    this.engOscHarm?.frequency.setTargetAtTime(p.harmonicHz, t, 0.05);
    this.engFilter?.frequency.setTargetAtTime(p.filterHz, t, 0.06);
    this.engGain?.gain.setTargetAtTime(p.engineGain, t, 0.07);

    this.roadFilter?.frequency.setTargetAtTime(190 + active.speedMps * 22, t, 0.08);
    this.roadGain?.gain.setTargetAtTime(p.roadGain, t, 0.09);

    this.skidFilter?.frequency.setTargetAtTime(920 + Math.min(480, active.speedMps * 28), t, 0.05);
    this.skidGain?.gain.setTargetAtTime(p.skidGain, t, 0.045);
  }

  public setHorn(on: boolean) {
    if (!this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    if (on && this.sfxVolume > 0.005 && this.ctx.state === 'running') {
      if (!this.hornGain) {
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = 1150;
        this.hornGain = this.ctx.createGain();
        this.hornGain.gain.value = 0;

        this.hornOscA = this.ctx.createOscillator();
        this.hornOscA.type = 'sawtooth';
        this.hornOscA.frequency.value = 408;

        this.hornOscB = this.ctx.createOscillator();
        this.hornOscB.type = 'sawtooth';
        this.hornOscB.frequency.value = 512;

        this.hornOscA.connect(flt);
        this.hornOscB.connect(flt);
        flt.connect(this.hornGain);
        this.hornGain.connect(this.sfxBus);
        this.hornOscA.start();
        this.hornOscB.start();
      }
      // Friendly moderate horn volume (clear but never ear-splitting)
      this.hornGain.gain.setTargetAtTime(0.058, t, 0.015);
    } else if (this.hornGain) {
      this.hornGain.gain.setTargetAtTime(0, t, 0.025);
    }
  }

  /** Soft synthesized motorsport cue for 3-2-1-GO start lights, sector ticks & lap completion. */
  public playRaceTone(kind: 'tick' | 'go' | 'cp' | 'lap' | 'best') {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const beep = (freq: number, startOff: number, dur: number, vol: number, type: OscillatorType = 'triangle') => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOff);
      g.gain.setValueAtTime(0.0001, now + startOff);
      g.gain.exponentialRampToValueAtTime(vol, now + startOff + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, now + startOff + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now + startOff);
      osc.stop(now + startOff + dur + 0.02);
    };
    if (kind === 'tick') beep(520, 0, 0.16, 0.055);
    else if (kind === 'go') {
      beep(880, 0, 0.34, 0.075);
      beep(1175, 0.02, 0.34, 0.045, 'sine');
    } else if (kind === 'cp') beep(740, 0, 0.09, 0.032, 'sine');
    else if (kind === 'lap') {
      beep(660, 0, 0.13, 0.05);
      beep(880, 0.11, 0.22, 0.055);
    } else if (kind === 'best') {
      beep(660, 0, 0.11, 0.055);
      beep(880, 0.09, 0.12, 0.06);
      beep(1175, 0.19, 0.3, 0.065);
    }
  }

  private playCarBump(intensity: number) {
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    g.gain.setValueAtTime(0.02 + intensity * 0.065, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Soft proximity hum for the closest moving remote player's car. */
  public updateRemoteCar(speedMps: number, distanceM: number) {
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const maxDistM = 28;
    if (speedMps < 0.35 || distanceM >= maxDistM || this.sfxVolume <= 0.005) {
      this.remoteGain?.gain.setTargetAtTime(0, t, 0.12);
      return;
    }
    if (!this.remoteGain) {
      this.remoteFilter = this.ctx.createBiquadFilter();
      this.remoteFilter.type = 'lowpass';
      this.remoteFilter.frequency.value = 260;
      this.remoteGain = this.ctx.createGain();
      this.remoteGain.gain.value = 0;
      this.remoteOsc = this.ctx.createOscillator();
      this.remoteOsc.type = 'triangle';
      this.remoteOsc.frequency.value = 54;
      this.remoteOsc.connect(this.remoteFilter);
      this.remoteFilter.connect(this.remoteGain);
      this.remoteGain.connect(this.sfxBus);
      this.remoteOsc.start();
    }
    const falloff = Math.pow(Math.max(0, 1 - distanceM / maxDistM), 1.6);
    const hz = 44 + Math.min(62, speedMps * 3.8);
    this.remoteOsc?.frequency.setTargetAtTime(hz, t, 0.08);
    this.remoteFilter?.frequency.setTargetAtTime(170 + falloff * 180, t, 0.1);
    this.remoteGain.gain.setTargetAtTime(0.042 * falloff * Math.min(1, speedMps / 4), t, 0.1);
  }

  /** Gentle footsteps while walking or sprinting on foot. */
  public stepFootsteps(distM: number, sprinting: boolean, indoor: boolean) {
    if (!this.ctx || !this.sfxBus || !this.noiseBuf || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') {
      return;
    }
    if (distM <= 0.001 || distM > 2.0) return;
    this.footstepAccum += distM;
    const stride = sprinting ? 1.02 : 0.78;
    if (this.footstepAccum < stride) return;
    this.footstepAccum %= stride;
    this.footstepParity ^= 1;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    const baseF = indoor ? 520 : 320;
    flt.frequency.value = baseF + (this.footstepParity ? 35 : -25) + (Math.random() * 24 - 12);
    flt.Q.value = indoor ? 2.1 : 1.1;

    const g = this.ctx.createGain();
    const amp = sprinting ? 0.028 : 0.017;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    src.start(now, Math.random() * 0.9, 0.08);
  }

  /** Soft wooden/metal latch click when opening or closing a hinged door. */
  public playDoor(open: boolean, metal: boolean, distanceM = 0) {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') return;
    if (distanceM > 18) return;
    const falloff = Math.max(0, 1 - distanceM / 18);
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = metal ? 'triangle' : 'sine';
    const fStart = open ? (metal ? 220 : 155) : metal ? 175 : 120;
    const fEnd = open ? (metal ? 310 : 195) : metal ? 88 : 66;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + 0.09);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.048 * falloff * falloff, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Soft procedural jump takeoff whoosh/thump (obeys voice-ducked sfxVolume). */
  public playJump() {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(235, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.036, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Soft procedural landing thud scaled gently by downward impact velocity (m/s). */
  public playLand(impactSpeed = 5.5) {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.005 || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const strength = Math.max(0.25, Math.min(1, impactSpeed / 7.2));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(108, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.052 * strength, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  public dispose() {
    const safeStop = (node: { stop: () => void; disconnect: () => void } | null) => {
      if (!node) return;
      try {
        node.stop();
      } catch {
        // already stopped
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    };
    safeStop(this.engOscSub);
    safeStop(this.engOscMain);
    safeStop(this.engOscHarm);
    safeStop(this.roadSrc);
    safeStop(this.skidSrc);
    safeStop(this.hornOscA);
    safeStop(this.hornOscB);
    safeStop(this.remoteOsc);
    this.engOscSub = null;
    this.engOscMain = null;
    this.engOscHarm = null;
    this.roadSrc = null;
    this.skidSrc = null;
    this.hornOscA = null;
    this.hornOscB = null;
    this.remoteOsc = null;
    this.engGain = null;
    this.roadGain = null;
    this.skidGain = null;
    this.hornGain = null;
    this.remoteGain = null;
    this.sfxBus?.disconnect();
    this.duckBus?.disconnect();
    this.masterGain?.disconnect();
    this.sfxBus = null;
    this.duckBus = null;
    this.masterGain = null;
    this.ctx = null;
    this.noiseBuf = null;
    this.drivingActive = false;
  }
}
