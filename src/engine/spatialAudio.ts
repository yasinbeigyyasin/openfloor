import { PX_PER_METER, type AcousticLink } from './geometry';

export interface SpatialNodeHandle {
  input: GainNode;
  setVolumeMultiplier: (mult: number) => void;
  updateSpatial: (x: number, y: number, link: AcousticLink) => void;
  getLevel: () => number;
  dispose: () => void;
}

interface RemotePeerAudio {
  trackId: string;
  stream: MediaStream;
  source: MediaStreamAudioSourceNode | null;
  keepAliveAudio: HTMLAudioElement;
  handle: SpatialNodeHandle;
  directFallback: boolean;
}

interface RelayPeerAudio {
  handle: SpatialNodeHandle;
  nextPlayTime: number;
  lastChunkAt: number;
  lastLevel: number;
  lastSeq: number | null;
  jitterBufSec: number;
  smoothCount: number;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1)
  );
}

function isLowPowerMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return isIOSDevice() || (coarse && Math.min(window.innerWidth, window.innerHeight) <= 950);
}

export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;

  private masterVolume = 0.85;
  private peerAudios = new Map<string, RemotePeerAudio>();
  private screenAudios = new Map<string, RemotePeerAudio>();
  private relayAudios = new Map<string, RelayPeerAudio>();
  private peerVolumeOverrides = new Map<string, number>();
  private screenVolumeOverrides = new Map<string, number>();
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
      this.compressor.threshold.value = -18;
      this.compressor.knee.value = 20;
      this.compressor.ratio.value = 3.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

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

    if ((this.ctx.state as string) !== 'running') {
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
      if ((ctx.state as string) !== 'running') {
        await ctx.resume();
      }
      // Also kick any <audio> element whose autoplay was deferred prior to a touch gesture
      for (const rec of this.peerAudios.values()) {
        if (rec.keepAliveAudio.paused) {
          void rec.keepAliveAudio.play().catch(() => {});
        }
      }
      for (const rec of this.screenAudios.values()) {
        if (rec.keepAliveAudio.paused) {
          void rec.keepAliveAudio.play().catch(() => {});
        }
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
    const relay = this.relayAudios.get(id);
    if (relay) {
      relay.handle.setVolumeMultiplier(clamped);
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
   * input -> highpass (85Hz voice / 35Hz media) -> lowpass occlusion filter -> air shelf -> HRTF panner -> gain -> compressor + optional stage reverb send
   */
  public createSpatialHandle(
    initialMultiplier = 1,
    opts?: { isMedia?: boolean },
  ): SpatialNodeHandle {
    const isMedia = Boolean(opts?.isMedia);
    const ctx = this.ensureContext();
    const input = ctx.createGain();
    input.gain.value = 1;

    // 85 Hz cuts mic rumble/desk bumps for speech; 35 Hz preserves full bass for shared tab movies & music
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = isMedia ? 35 : 85;
    highpass.Q.value = 0.707;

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
      // Equal-power stereo panning is ~10x lighter than HRTF binaural convolution on mobile CPUs alongside 3D WebGL (zero audio crackle!)
      panner.panningModel = isLowPowerMobile() ? 'equalpower' : 'HRTF';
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
    input.connect(highpass);
    highpass.connect(filter);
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

        // Continuous direct-to-reverberant room send for authentic depth inside the room (kept tighter for media/movies)
        const baseRev = link.audible ? Math.max(0, Math.min(0.45, link.roomReverb)) : 0;
        const revAmt = isMedia ? baseRev * 0.42 : baseRev;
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
          highpass.disconnect();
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

  /** Attaches a remote WebRTC audio stream into the HRTF spatial pipeline (with iOS direct <audio> fallback) */
  public attachPeerStream(peerId: string, stream: MediaStream) {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    const primaryTrack = audioTracks[0];
    const existing = this.peerAudios.get(peerId);
    // Deduplicate by track ID (not MediaStream wrapper identity!) so ICE state changes never drop audio
    if (existing && existing.trackId === primaryTrack.id && primaryTrack.readyState === 'live') {
      if (existing.keepAliveAudio.paused) {
        void existing.keepAliveAudio.play().catch(() => {});
      }
      return;
    }
    if (existing) {
      this.detachPeerStream(peerId);
    }

    const ctx = this.ensureContext();
    const audioOnly = new MediaStream([primaryTrack]);
    // iOS Safari silently drops WebRTC remote streams routed strictly through AudioContext + HRTF
    const directFallback = isIOSDevice();

    // Attach hidden <audio> element into document.body (needed by Chromium WebRTC pipeline AND iOS direct playback)
    const keepAliveAudio = document.createElement('audio');
    keepAliveAudio.srcObject = audioOnly;
    keepAliveAudio.muted = !directFallback;
    keepAliveAudio.volume = directFallback ? 0 : 1;
    keepAliveAudio.autoplay = true;
    keepAliveAudio.setAttribute('playsinline', 'true');
    keepAliveAudio.setAttribute('webkit-playsinline', 'true');
    keepAliveAudio.style.display = 'none';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(keepAliveAudio);
    }
    void keepAliveAudio.play().catch(() => {});

    const mult = this.peerVolumeOverrides.get(peerId) ?? 1;
    const handle = this.createSpatialHandle(mult);
    let source: MediaStreamAudioSourceNode | null = null;
    if (!directFallback) {
      try {
        source = ctx.createMediaStreamSource(audioOnly);
        source.connect(handle.input);
      } catch {
        // Fallback to direct <audio> element if MediaStreamSource creation fails
        keepAliveAudio.muted = false;
        keepAliveAudio.volume = 0;
        source = null;
      }
    }

    this.peerAudios.set(peerId, {
      trackId: primaryTrack.id,
      stream,
      source,
      keepAliveAudio,
      handle,
      directFallback: directFallback || source === null,
    });
  }

  public detachPeerStream(peerId: string) {
    const rec = this.peerAudios.get(peerId);
    if (rec) {
      this.peerAudios.delete(peerId);
      try {
        rec.source?.disconnect();
      } catch {
        // ignore
      }
      rec.handle.dispose();
      rec.keepAliveAudio.pause();
      rec.keepAliveAudio.srcObject = null;
      try {
        rec.keepAliveAudio.remove();
      } catch {
        // ignore
      }
    }
    this.detachPeerRelay(peerId);
  }

  public detachPeerRelay(peerId: string) {
    const relay = this.relayAudios.get(peerId);
    if (!relay) return;
    this.relayAudios.delete(peerId);
    relay.handle.dispose();
  }

  /**
   * Attaches a remote presenter's live tab/screen audio track into its own full-range (35 Hz highpass)
   * 3D spatial handle so viewers hear shared videos/music emanating from the 3D board or presenter.
   * Never call this for the local presenter's own track (keeps their own board silent in-game!).
   */
  public attachScreenAudio(peerId: string, stream: MediaStream) {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    const primaryTrack = audioTracks[0];
    try {
      primaryTrack.enabled = true;
    } catch {
      // ignore read-only tracks
    }
    const existing = this.screenAudios.get(peerId);
    if (existing && existing.trackId === primaryTrack.id && primaryTrack.readyState === 'live') {
      if (existing.keepAliveAudio.paused) {
        void existing.keepAliveAudio.play().catch(() => {});
      }
      return;
    }
    if (existing) {
      this.detachScreenAudio(peerId);
    }

    const ctx = this.ensureContext();
    const audioOnly = new MediaStream([primaryTrack]);
    const directFallback = isIOSDevice();

    const keepAliveAudio = document.createElement('audio');
    keepAliveAudio.srcObject = audioOnly;
    keepAliveAudio.muted = !directFallback;
    keepAliveAudio.volume = directFallback ? 0 : 1;
    keepAliveAudio.autoplay = true;
    keepAliveAudio.setAttribute('playsinline', 'true');
    keepAliveAudio.setAttribute('webkit-playsinline', 'true');
    keepAliveAudio.style.display = 'none';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(keepAliveAudio);
    }
    void keepAliveAudio.play().catch(() => {});

    const mult = this.screenVolumeOverrides.get(peerId) ?? 1;
    const handle = this.createSpatialHandle(mult, { isMedia: true });
    let source: MediaStreamAudioSourceNode | null = null;
    if (!directFallback) {
      try {
        source = ctx.createMediaStreamSource(audioOnly);
        source.connect(handle.input);
      } catch {
        keepAliveAudio.muted = false;
        keepAliveAudio.volume = 0;
        source = null;
      }
    }

    this.screenAudios.set(peerId, {
      trackId: primaryTrack.id,
      stream,
      source,
      keepAliveAudio,
      handle,
      directFallback: directFallback || source === null,
    });
  }

  public detachScreenAudio(peerId: string) {
    const rec = this.screenAudios.get(peerId);
    if (!rec) return;
    this.screenAudios.delete(peerId);
    try {
      rec.source?.disconnect();
    } catch {
      // ignore
    }
    rec.handle.dispose();
    rec.keepAliveAudio.pause();
    rec.keepAliveAudio.srcObject = null;
    try {
      rec.keepAliveAudio.remove();
    } catch {
      // ignore
    }
  }

  public hasScreenAudio(peerId: string): boolean {
    return this.screenAudios.has(peerId);
  }

  public setScreenAudioVolume(peerId: string, mult: number) {
    const clamped = Math.max(0, Math.min(2, mult));
    this.screenVolumeOverrides.set(peerId, clamped);
    const rec = this.screenAudios.get(peerId);
    if (rec) {
      rec.handle.setVolumeMultiplier(clamped);
    }
  }

  private lastScreenPlayKick = new Map<string, number>();

  public updateScreenAudioSpatial(peerId: string, x: number, y: number, link: AcousticLink) {
    const rec = this.screenAudios.get(peerId);
    if (!rec) return;
    const mult = this.screenVolumeOverrides.get(peerId) ?? 1;
    // Periodically retry paused keepAliveAudio when audible (recovers cleanly after autoplay unlock)
    if (link.audible && rec.keepAliveAudio.paused) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const prev = this.lastScreenPlayKick.get(peerId) ?? 0;
      if (nowMs - prev > 1400) {
        this.lastScreenPlayKick.set(peerId, nowMs);
        void rec.keepAliveAudio.play().catch(() => {});
      }
    }
    const ctxRunning = this.ctx && this.ctx.state === 'running';
    if (rec.directFallback || !ctxRunning) {
      rec.keepAliveAudio.muted = false;
      const targetVol = link.audible
        ? Math.max(0, Math.min(1, link.gain * mult * this.masterVolume))
        : 0;
      rec.keepAliveAudio.volume = targetVol;
    } else {
      if (!rec.keepAliveAudio.muted) {
        rec.keepAliveAudio.muted = true;
      }
      rec.handle.updateSpatial(x, y, link);
    }
  }

  /**
   * Plays a decoded WebSocket voice-relay PCM frame through the exact same spatial + wall-occlusion
   * pipeline used by LiveKit / WebRTC streams (Layer 3 fallback when UDP is blocked).
   *
   * Uses a tight adaptive jitter buffer (75–220 ms for 40 ms binary frames, scaling cleanly for
   * legacy 80 ms frames) with sample-contiguous scheduling and NO per-frame fade-to-zero.
   */
  public pushRelayAudio(peerId: string, samples: Float32Array, sampleRate: number, seq?: number) {
    if (samples.length === 0) return;
    const ctx = this.ensureContext();
    if ((ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
      return;
    }

    const safeSr = Math.max(6000, Math.min(48000, Math.round(sampleRate)));
    const frameDurSec = samples.length / safeSr;
    const minJitterSec = frameDurSec >= 0.065 ? 0.14 : 0.075;
    const initJitterSec = frameDurSec >= 0.065 ? 0.17 : 0.095;
    const maxJitterSec = frameDurSec >= 0.065 ? 0.28 : 0.22;
    const maxDriftSec = frameDurSec >= 0.065 ? 0.52 : 0.34;

    let relay = this.relayAudios.get(peerId);
    if (!relay) {
      const mult = this.peerVolumeOverrides.get(peerId) ?? 1;
      relay = {
        handle: this.createSpatialHandle(mult),
        nextPlayTime: 0,
        lastChunkAt: 0,
        lastLevel: 0,
        lastSeq: null,
        jitterBufSec: initJitterSec,
        smoothCount: 0,
      };
      this.relayAudios.set(peerId, relay);
    }

    // Track lightweight RMS level for speaking ring feedback
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      sumSq += samples[i] * samples[i];
    }
    relay.lastLevel = Math.min(1, Math.sqrt(sumSq / samples.length) * 4.5);

    const buf = ctx.createBuffer(1, samples.length, safeSr);
    const data = buf.getChannelData(0);
    data.set(samples);

    const nowMs = performance.now();
    const now = ctx.currentTime;
    const isSeqContiguous =
      seq === undefined || relay.lastSeq === null ? nowMs - relay.lastChunkAt < 400 : seq === relay.lastSeq + 1;
    const isOutOfOrderDup =
      seq !== undefined && relay.lastSeq !== null && seq <= relay.lastSeq && nowMs - relay.lastChunkAt < 2000;
    if (isOutOfOrderDup) return;

    const hadUnderrun = relay.nextPlayTime <= now + 0.006;
    const driftedTooFar = relay.nextPlayTime > now + maxDriftSec;
    const isNewUtterance = relay.lastChunkAt === 0 || nowMs - relay.lastChunkAt > 560 || !isSeqContiguous;

    if (isNewUtterance || hadUnderrun || driftedTooFar) {
      // Adapt jitter buffer gently when network stalls mid-utterance, and relax when delivery is steady
      if (hadUnderrun && !isNewUtterance) {
        relay.jitterBufSec = Math.min(maxJitterSec, relay.jitterBufSec + 0.025);
        relay.smoothCount = 0;
      } else if (driftedTooFar) {
        relay.jitterBufSec = initJitterSec;
        relay.smoothCount = 0;
      }
      relay.nextPlayTime = now + relay.jitterBufSec;

      // Soft 4ms fade-in ONLY on discontinuity / start of utterance (never between contiguous frames!)
      const fadeInN = Math.min(Math.round(safeSr * 0.004), Math.floor(data.length / 4));
      for (let i = 0; i < fadeInN; i++) {
        data[i] *= i / fadeInN;
      }
    } else {
      relay.smoothCount += 1;
      if (relay.smoothCount >= 32) {
        relay.jitterBufSec = Math.max(minJitterSec, relay.jitterBufSec - 0.008);
        relay.smoothCount = 0;
      }
    }

    relay.lastChunkAt = nowMs;
    if (seq !== undefined) relay.lastSeq = seq;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(relay.handle.input);
    src.start(relay.nextPlayTime);
    relay.nextPlayTime += buf.duration;
  }

  public updatePeerSpatial(peerId: string, x: number, y: number, link: AcousticLink) {
    const rec = this.peerAudios.get(peerId);
    const mult = this.peerVolumeOverrides.get(peerId) ?? 1;
    if (rec) {
      const ctxRunning = this.ctx && this.ctx.state === 'running';
      if (rec.directFallback || !ctxRunning) {
        // Direct <audio> output (iOS Safari or suspended AudioContext) scaled by distance & wall attenuation
        rec.keepAliveAudio.muted = false;
        const targetVol = link.audible
          ? Math.max(0, Math.min(1, link.gain * mult * this.masterVolume))
          : 0;
        rec.keepAliveAudio.volume = targetVol;
      } else {
        if (!rec.keepAliveAudio.muted) {
          rec.keepAliveAudio.muted = true;
        }
        rec.handle.updateSpatial(x, y, link);
      }
    }
    const relay = this.relayAudios.get(peerId);
    if (relay) {
      relay.handle.updateSpatial(x, y, link);
      // Clean up idle relay handles after 12s of silence
      if (performance.now() - relay.lastChunkAt > 12_000) {
        this.detachPeerRelay(peerId);
      }
    }
  }

  public getPeerAudioLevel(peerId: string): number {
    const webrtcLvl = this.peerAudios.get(peerId)?.handle.getLevel() ?? 0;
    const relay = this.relayAudios.get(peerId);
    const relayLvl =
      relay && performance.now() - relay.lastChunkAt < 350 ? relay.lastLevel : 0;
    return Math.max(webrtcLvl, relayLvl);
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
    for (const id of Array.from(this.screenAudios.keys())) {
      this.detachScreenAudio(id);
    }
    for (const id of Array.from(this.relayAudios.keys())) {
      this.detachPeerRelay(id);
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
