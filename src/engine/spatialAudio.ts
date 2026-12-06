import { PX_PER_METER, type AcousticLink } from './geometry';

export interface SpatialNodeHandle {
  input: GainNode;
  setVolumeMultiplier: (mult: number) => void;
  updateSpatial: (x: number, y: number, link: AcousticLink) => void;
  getLevel: () => number;
  dispose: () => void;
}

interface RemotePeerAudio {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  keepAliveAudio: HTMLAudioElement;
  handle: SpatialNodeHandle;
}

export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;

  private masterVolume = 0.85;
  private peerAudios = new Map<string, RemotePeerAudio>();
  private peerVolumeOverrides = new Map<string, number>();
  private pxPerMeter = PX_PER_METER;

  public setPxPerMeter(ppm: number) {
    if (Number.isFinite(ppm) && ppm >= 16) {
      this.pxPerMeter = ppm;
    }
  }

  // Local mic analyser (never routed to destination to prevent echo!)
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micData: Float32Array<ArrayBuffer> | null = null;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;

      this.reverbNode = this.createSoftRoomReverb(this.ctx, 0.78, 3.2);
      this.reverbReturn = this.ctx.createGain();
      this.reverbReturn.gain.value = 0.34;

      this.reverbNode.connect(this.reverbReturn);
      this.reverbReturn.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public async resume(): Promise<boolean> {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.5, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setPeerVolume(id: string, mult: number) {
    const clamped = Math.max(0, Math.min(2, mult));
    this.peerVolumeOverrides.set(id, clamped);
    const existing = this.peerAudios.get(id);
    if (existing) {
      existing.handle.setVolumeMultiplier(clamped);
    }
  }

  public getPeerVolume(id: string): number {
    return this.peerVolumeOverrides.get(id) ?? 1;
  }

  /** Updates the 3D Web Audio listener position and orientation smoothly */
  public updateListener(x: number, y: number, facing: number, headTracked: boolean) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    const lx = x / this.pxPerMeter;
    const lz = y / this.pxPerMeter;

    // Screen-aligned top-down default: forward = north (0, 0, -1), up = (0, 1, 0)
    // Cross product forward x up = (+1, 0, 0) -> right on map is RIGHT ear!
    const fx = headTracked ? Math.cos(facing) : 0;
    const fz = headTracked ? Math.sin(facing) : -1;

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(lx, now, 0.03);
      listener.positionY.setTargetAtTime(0, now, 0.03);
      listener.positionZ.setTargetAtTime(lz, now, 0.03);
      listener.forwardX.setTargetAtTime(fx, now, 0.04);
      listener.forwardY.setTargetAtTime(0, now, 0.04);
      listener.forwardZ.setTargetAtTime(fz, now, 0.04);
      listener.upX.setTargetAtTime(0, now, 0.04);
      listener.upY.setTargetAtTime(1, now, 0.04);
      listener.upZ.setTargetAtTime(0, now, 0.04);
    } else {
      listener.setPosition(lx, 0, lz);
      listener.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  /**
   * Builds a complete spatial audio chain:
   * input -> lowpass occlusion filter -> HRTF panner -> gain -> compressor + optional stage reverb send
   */
  public createSpatialHandle(initialMultiplier = 1): SpatialNodeHandle {
    const ctx = this.ensureContext();
    const input = ctx.createGain();
    input.gain.value = 1;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 20000;
    filter.Q.value = 0.7;

    // Gentle high-frequency air/room absorption shelf so farther voices feel physically deeper
    const airShelf = ctx.createBiquadFilter();
    airShelf.type = 'highshelf';
    airShelf.frequency.value = 4200;
    airShelf.gain.value = 0;

    const panner = ctx.createPanner();
    try {
      panner.panningModel = 'HRTF';
    } catch {
      panner.panningModel = 'equalpower';
    }
    // Handle attenuation strictly via gainNode so private rooms & maxDistance drop cleanly to 0
    panner.distanceModel = 'linear';
    panner.refDistance = 1;
    panner.maxDistance = 10000;
    panner.rolloffFactor = 0;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    const roomSend = ctx.createGain();
    roomSend.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const buf = new Float32Array(analyser.fftSize);
    const byteBuf = new Uint8Array(analyser.fftSize);

    input.connect(analyser);
    input.connect(filter);
    filter.connect(airShelf);
    airShelf.connect(panner);
    panner.connect(gain);
    gain.connect(this.compressor!);
    gain.connect(roomSend);
    roomSend.connect(this.reverbNode!);

    let multiplier = initialMultiplier;
    let lastLinkGain = 0;
    let disposed = false;

    return {
      input,
      setVolumeMultiplier(mult: number) {
        multiplier = Math.max(0, Math.min(2, mult));
        if (!disposed) {
          gain.gain.setTargetAtTime(lastLinkGain * multiplier, ctx.currentTime, 0.04);
        }
      },
      updateSpatial: (x: number, y: number, link: AcousticLink) => {
        if (disposed) return;
        const now = ctx.currentTime;
        // When sound diffracts around an open doorway, pan from the bent virtual position
        const sx = (link.virtualSourceX ?? x) / this.pxPerMeter;
        const sz = (link.virtualSourceY ?? y) / this.pxPerMeter;

        if (panner.positionX) {
          panner.positionX.setTargetAtTime(sx, now, 0.035);
          panner.positionY.setTargetAtTime(0, now, 0.035);
          panner.positionZ.setTargetAtTime(sz, now, 0.035);
        } else {
          panner.setPosition(sx, 0, sz);
        }

        lastLinkGain = link.audible ? link.gain : 0;
        gain.gain.setTargetAtTime(lastLinkGain * multiplier, now, 0.045);

        const targetHz = Math.max(260, Math.min(20000, link.filterHz));
        filter.frequency.setTargetAtTime(targetHz, now, 0.055);

        // Give occluded walls a warm solid chest bump; keep diffracted doorway edges smooth
        filter.Q.setTargetAtTime(link.occludedCount > 0 && !link.diffracted ? 1.15 : 0.65, now, 0.06);

        // Distance-based high-shelf air warmth (0 dB up close -> -5.5 dB far across room/hall)
        const airDb =
          link.occludedCount > 0
            ? 0
            : -Math.min(5.5, Math.max(0, link.distanceMeters - 1.0) * 0.72);
        airShelf.gain.setTargetAtTime(airDb, now, 0.06);

        // Continuous direct-to-reverberant room send for authentic depth inside the room
        const revAmt = link.audible ? Math.max(0, Math.min(0.45, link.roomReverb)) : 0;
        roomSend.gain.setTargetAtTime(revAmt, now, 0.07);
      },
      getLevel() {
        if (disposed) return 0;
        let sum = 0;
        if (typeof analyser.getFloatTimeDomainData === 'function') {
          analyser.getFloatTimeDomainData(buf);
          for (let i = 0; i < buf.length; i++) {
            sum += buf[i] * buf[i];
          }
          return Math.min(1, Math.sqrt(sum / buf.length) * 4.5);
        }
        analyser.getByteTimeDomainData(byteBuf);
        for (let i = 0; i < byteBuf.length; i++) {
          const v = (byteBuf[i] - 128) / 128;
          sum += v * v;
        }
        return Math.min(1, Math.sqrt(sum / byteBuf.length) * 4.5);
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        try {
          input.disconnect();
          analyser.disconnect();
          filter.disconnect();
          airShelf.disconnect();
          panner.disconnect();
          gain.disconnect();
          roomSend.disconnect();
        } catch {
          // ignore disconnect errors during teardown
        }
      },
    };
  }

  /** Attaches a remote WebRTC audio stream into the HRTF spatial pipeline */
  public attachPeerStream(peerId: string, stream: MediaStream) {
    const existing = this.peerAudios.get(peerId);
    if (existing && existing.stream === stream) return;
    if (existing) {
      this.detachPeerStream(peerId);
    }

    if (stream.getAudioTracks().length === 0) return;

    const ctx = this.ensureContext();
    const audioOnly = new MediaStream(stream.getAudioTracks());

    // Chromium workaround: keep a muted <audio> element playing so WebRTC feeds AudioContext
    const keepAliveAudio = document.createElement('audio');
    keepAliveAudio.srcObject = audioOnly;
    keepAliveAudio.muted = true;
    keepAliveAudio.autoplay = true;
    keepAliveAudio.setAttribute('playsinline', 'true');
    void keepAliveAudio.play().catch(() => {});

    const source = ctx.createMediaStreamSource(audioOnly);
    const mult = this.peerVolumeOverrides.get(peerId) ?? 1;
    const handle = this.createSpatialHandle(mult);
    source.connect(handle.input);

    this.peerAudios.set(peerId, {
      stream,
      source,
      keepAliveAudio,
      handle,
    });
  }

  public detachPeerStream(peerId: string) {
    const rec = this.peerAudios.get(peerId);
    if (!rec) return;
    this.peerAudios.delete(peerId);
    try {
      rec.source.disconnect();
    } catch {
      // ignore
    }
    rec.handle.dispose();
    rec.keepAliveAudio.pause();
    rec.keepAliveAudio.srcObject = null;
  }

  public updatePeerSpatial(peerId: string, x: number, y: number, link: AcousticLink) {
    const rec = this.peerAudios.get(peerId);
    if (!rec) return;
    rec.handle.updateSpatial(x, y, link);
  }

  public getPeerAudioLevel(peerId: string): number {
    return this.peerAudios.get(peerId)?.handle.getLevel() ?? 0;
  }

  /** Connects local mic solely to an AnalyserNode for speaking indicator & level bar */
  public attachLocalMic(stream: MediaStream | null) {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
      this.micAnalyser = null;
      this.micData = null;
    }

    if (!stream || stream.getAudioTracks().length === 0) return;
    const ctx = this.ensureContext();
    const audioOnly = new MediaStream(stream.getAudioTracks());
    this.micSource = ctx.createMediaStreamSource(audioOnly);
    this.micAnalyser = ctx.createAnalyser();
    this.micAnalyser.fftSize = 256;
    this.micAnalyser.smoothingTimeConstant = 0.6;
    this.micData = new Float32Array(this.micAnalyser.fftSize);
    this.micSource.connect(this.micAnalyser);
  }

  public getLocalMicLevel(): number {
    if (!this.micAnalyser || !this.micData) return 0;
    let sum = 0;
    if (typeof this.micAnalyser.getFloatTimeDomainData === 'function') {
      this.micAnalyser.getFloatTimeDomainData(this.micData);
      for (let i = 0; i < this.micData.length; i++) {
        sum += this.micData[i] * this.micData[i];
      }
      return Math.min(1, Math.sqrt(sum / this.micData.length) * 5.2);
    }
    const bytes = new Uint8Array(this.micAnalyser.fftSize);
    this.micAnalyser.getByteTimeDomainData(bytes);
    for (let i = 0; i < bytes.length; i++) {
      const v = (bytes[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / bytes.length) * 5.2);
  }

  /** Plays a gentle tactile wood/marimba UI cue */
  public playUiCue(kind: 'enter_private' | 'leave_private' | 'enter_stage' | 'wave') {
    if (!this.ctx || this.ctx.state !== 'running' || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const notes =
      kind === 'enter_private'
        ? [440, 554.37]
        : kind === 'leave_private'
          ? [523.25, 392]
          : kind === 'enter_stage'
            ? [392, 493.88, 587.33]
            : [587.33, 783.99];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.065);
      gain.gain.setValueAtTime(0.0001, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.045, now + i * 0.065 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.26);
    });
  }

  public dispose() {
    for (const id of Array.from(this.peerAudios.keys())) {
      this.detachPeerStream(id);
    }
    this.attachLocalMic(null);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.compressor = null;
    this.reverbNode = null;
    this.reverbReturn = null;
  }

  private createSoftRoomReverb(ctx: AudioContext, durationSec: number, decay: number): ConvolverNode {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const impulse = ctx.createBuffer(2, length, rate);
    // Natural early plaster-wall reflections matching an indoor room (~3m–5m bounce times)
    const earlyTaps: Array<[number, number, number]> = [
      [0.009, 0.42, 0.28],
      [0.0145, 0.26, 0.4],
      [0.021, 0.31, 0.22],
      [0.029, 0.19, 0.27],
      [0.041, 0.16, 0.18],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // Soft warm plaster/wood room damping
        lp = lp * 0.68 + white * 0.32;
        data[i] = lp * Math.pow(1 - i / length, decay) * 0.52;
      }
      for (const [sec, gainL, gainR] of earlyTaps) {
        const idx = Math.floor(sec * rate);
        if (idx > 0 && idx < length) {
          data[idx] += (ch === 0 ? gainL : gainR) * (ch === 0 ? 1 : -1);
        }
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
  }
}
