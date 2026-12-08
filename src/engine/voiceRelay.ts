/**
 * Wideband HD G.711 µ-law (16 kHz) voice codec + automatic AudioWorklet WebSocket relay fallback.
 *
 * Layer 3 fallback: activates ONLY for nearby peers without LiveKit SFU or direct/TURN WebRTC
 * (e.g. strict symmetric NATs/VPNs with UDP blocked and no TURN/LiveKit configured).
 *
 * Key upgrades over legacy ScriptProcessor 12 kHz JSON relay:
 * - Dedicated off-main-thread `AudioWorkletNode` capture (zero stutter when 3D WebGL FPS dips!),
 *   with automatic fallback to `ScriptProcessorNode(2048)` on older browsers/WebViews
 * - 16 kHz wideband speech (85 Hz high-pass rumble removal + 7.0 kHz anti-aliasing low-pass)
 * - Short 40 ms frames (640 B raw binary, ~16 KB/s only while speaking; 0 B/s during silence)
 * - Emits raw `Uint8Array` payloads via `onBinaryChunk` (~35-40% smaller than Base64 JSON)
 * - 1-frame pre-roll buffer so first syllables are never clipped + monotonic `seq` numbers
 */

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32635;

export function linearToMuLawSample(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  let pcm = Math.round(clamped * 32767);
  let sign = 0;
  if (pcm < 0) {
    sign = 0x80;
    pcm = -pcm;
  }
  if (pcm > MULAW_CLIP) pcm = MULAW_CLIP;
  pcm += MULAW_BIAS;

  let exponent = 7;
  for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {
    // find highest bit
  }
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

export function muLawToLinearSample(byte: number): number {
  const inv = ~byte & 0xff;
  const sign = inv & 0x80;
  const exponent = (inv >> 4) & 0x07;
  const mantissa = inv & 0x0f;
  let pcm = ((mantissa << 3) + MULAW_BIAS) << exponent;
  pcm -= MULAW_BIAS;
  return (sign ? -pcm : pcm) / 32768;
}

export function encodeMuLaw(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = linearToMuLawSample(samples[i]);
  }
  return out;
}

export function decodeMuLaw(bytes: Uint8Array): Float32Array {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = muLawToLinearSample(bytes[i]);
  }
  return out;
}

/**
 * Boxcar-averaged downsampler (acts as a linear-phase anti-aliasing FIR filter)
 * with optional stateful gentle low-pass smoothing to remove high-frequency hiss.
 */
export function downsampleToRate(
  input: Float32Array,
  inRate: number,
  outRate: number,
  lpState?: { y: number },
): Float32Array {
  if (inRate <= outRate || input.length === 0) return input;
  const ratio = inRate / outRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  // Gentle single-pole smoothing tuned right below Nyquist (~0.44 * outRate)
  const alpha = 0.78;
  let prev = lpState ? lpState.y : 0;

  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const avg = count > 0 ? sum / count : input[start] ?? 0;
    if (lpState) {
      prev = prev + alpha * (avg - prev);
      out[i] = prev;
    } else {
      out[i] = avg;
    }
  }
  if (lpState) lpState.y = prev;
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export const RELAY_SAMPLE_RATE = 16000; // Crisp HD wideband speech (~7.2 kHz bandwidth)
export const RELAY_FRAME_SAMPLES = 640; // 40 ms @ 16 kHz (640 B raw binary, 25 fps while talking)
const VAD_THRESHOLD = 0.0042;
const VAD_HANGOVER_MS = 560;

const WORKLET_PROCESSOR_NAME = 'openfloor-voice-relay-capture';

/**
 * Self-contained AudioWorkletProcessor code that batches 128-sample WebAudio quanta
 * into ~20 ms Float32 chunks off the main thread and transfers them with zero copy.
 */
const WORKLET_SOURCE = `
class OpenFloorVoiceRelayProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._batchSize = Math.max(512, Math.round((sampleRate || 48000) * 0.02));
    this._buf = new Float32Array(this._batchSize);
    this._offset = 0;
    this._stopped = false;
    this.port.onmessage = (e) => {
      if (e.data === 'stop') this._stopped = true;
    };
  }
  process(inputs) {
    if (this._stopped) return false;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch = input[0];
    if (!ch || ch.length === 0) return true;
    let src = 0;
    while (src < ch.length) {
      const take = Math.min(ch.length - src, this._batchSize - this._offset);
      this._buf.set(ch.subarray(src, src + take), this._offset);
      this._offset += take;
      src += take;
      if (this._offset >= this._batchSize) {
        const out = this._buf;
        this.port.postMessage(out, [out.buffer]);
        this._buf = new Float32Array(this._batchSize);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', OpenFloorVoiceRelayProcessor);
`;

const workletReadyByCtx = new WeakMap<AudioContext, Promise<boolean>>();

function ensureWorkletModule(ctx: AudioContext): Promise<boolean> {
  const existing = workletReadyByCtx.get(ctx);
  if (existing) return existing;

  const canWorklet =
    typeof AudioWorkletNode !== 'undefined' &&
    Boolean(ctx.audioWorklet?.addModule) &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function';

  if (!canWorklet) {
    const nope = Promise.resolve(false);
    workletReadyByCtx.set(ctx, nope);
    return nope;
  }

  const p = (async () => {
    let url: string | null = null;
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
      url = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(url);
      return true;
    } catch {
      return false;
    } finally {
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    }
  })();

  workletReadyByCtx.set(ctx, p);
  return p;
}

/**
 * Captures local mic frames on a dedicated AudioWorklet thread into 40 ms 16 kHz µ-law chunks
 * and emits them ONLY when speech is detected AND at least one nearby peer requires WS relay.
 */
export class VoiceRelayCapture {
  private source: MediaStreamAudioSourceNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentSink: GainNode | null = null;
  private trackId: string | null = null;
  private attachGen = 0;
  private ring = new Float32Array(RELAY_FRAME_SAMPLES * 6);
  private ringLen = 0;
  private preRoll = new Float32Array(RELAY_FRAME_SAMPLES);
  private hasPreRoll = false;
  private inSpeech = false;
  private lastSpeechAt = 0;
  private lastEmitAt = 0;
  private seq = 1;
  private lpState = { y: 0 };

  private readonly getRelayTargets: () => string[];
  private readonly isMicActive: () => boolean;
  private readonly onChunk?: (targets: string[], sr: number, seq: number, b64: string) => void;
  private readonly onBinaryChunk?: (
    targets: string[],
    sr: number,
    seq: number,
    bytes: Uint8Array,
  ) => void;

  constructor(opts: {
    getRelayTargets: () => string[];
    isMicActive: () => boolean;
    onChunk?: (targets: string[], sr: number, seq: number, b64: string) => void;
    onBinaryChunk?: (targets: string[], sr: number, seq: number, bytes: Uint8Array) => void;
  }) {
    this.getRelayTargets = opts.getRelayTargets;
    this.isMicActive = opts.isMicActive;
    this.onChunk = opts.onChunk;
    this.onBinaryChunk = opts.onBinaryChunk;
  }

  /** True when AudioWorklet off-main-thread capture is active. */
  public isUsingWorklet(): boolean {
    return this.workletNode !== null;
  }

  /** True while actively sending fallback voice packets over TCP (helps throttle JPEG board frames). */
  public isTransmitting(): boolean {
    return this.inSpeech && performance.now() - this.lastEmitAt < 500;
  }

  public attach(ctx: AudioContext, track: MediaStreamTrack | null) {
    if (!track || track.readyState !== 'live') {
      this.detach();
      return;
    }
    if (this.trackId === track.id && (this.workletNode || this.processor)) return;
    this.detach();

    const gen = ++this.attachGen;
    this.trackId = track.id;

    try {
      const stream = new MediaStream([track]);
      const source = ctx.createMediaStreamSource(stream);

      // Remove low-frequency desk rumble, fan hum & breath pops below 85 Hz
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 85;
      highpass.Q.value = 0.707;

      // Crisp wideband anti-aliasing lowpass at 7.0 kHz before 16 kHz downsampling
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 7000;
      lowpass.Q.value = 0.707;

      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      source.connect(highpass);
      highpass.connect(lowpass);

      this.source = source;
      this.highpass = highpass;
      this.lowpass = lowpass;
      this.silentSink = silentSink;

      const inRate = ctx.sampleRate || 48000;

      void ensureWorkletModule(ctx).then((ok) => {
        if (gen !== this.attachGen || this.lowpass !== lowpass || track.readyState !== 'live') {
          return;
        }
        if (ok) {
          try {
            const node = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              channelCount: 1,
            });
            node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
              if (gen !== this.attachGen) return;
              if (ev.data instanceof Float32Array) {
                this.ingestSamples(ev.data, inRate, track);
              }
            };
            lowpass.connect(node);
            node.connect(silentSink);
            silentSink.connect(ctx.destination);
            this.workletNode = node;
            return;
          } catch {
            // Fall back smoothly to ScriptProcessorNode below
          }
        }
        this.attachScriptProcessorFallback(ctx, lowpass, silentSink, inRate, track, gen);
      });
    } catch {
      this.detach();
    }
  }

  private attachScriptProcessorFallback(
    ctx: AudioContext,
    lowpass: BiquadFilterNode,
    silentSink: GainNode,
    inRate: number,
    track: MediaStreamTrack,
    gen: number,
  ) {
    if (gen !== this.attachGen || typeof ctx.createScriptProcessor !== 'function') return;
    try {
      // 2048 samples @ 48 kHz = 42.6 ms cadence (half the latency of legacy 4096!)
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      processor.onaudioprocess = (ev) => {
        if (gen !== this.attachGen) return;
        this.ingestSamples(ev.inputBuffer.getChannelData(0), inRate, track);
      };
      lowpass.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(ctx.destination);
      this.processor = processor;
    } catch {
      this.detach();
    }
  }

  private emitEncoded(targets: string[], seq: number, samples: Float32Array) {
    const encoded = encodeMuLaw(samples);
    this.lastEmitAt = performance.now();
    if (this.onBinaryChunk) {
      this.onBinaryChunk(targets, RELAY_SAMPLE_RATE, seq, encoded);
    } else if (this.onChunk) {
      this.onChunk(targets, RELAY_SAMPLE_RATE, seq, bytesToBase64(encoded));
    }
  }

  private ingestSamples(ch: Float32Array, inRate: number, track: MediaStreamTrack) {
    if (!this.isMicActive() || !track.enabled || track.readyState !== 'live') {
      this.ringLen = 0;
      this.hasPreRoll = false;
      this.inSpeech = false;
      return;
    }
    const targets = this.getRelayTargets();
    if (targets.length === 0) {
      this.ringLen = 0;
      this.hasPreRoll = false;
      this.inSpeech = false;
      return;
    }

    const down = downsampleToRate(ch, inRate, RELAY_SAMPLE_RATE, this.lpState);

    const space = this.ring.length - this.ringLen;
    if (down.length > space) {
      this.ringLen = 0;
    }
    this.ring.set(down, this.ringLen);
    this.ringLen += down.length;

    const now = performance.now();
    while (this.ringLen >= RELAY_FRAME_SAMPLES) {
      const frame = this.ring.subarray(0, RELAY_FRAME_SAMPLES);
      let sumSq = 0;
      for (let i = 0; i < frame.length; i++) {
        sumSq += frame[i] * frame[i];
      }
      const rms = Math.sqrt(sumSq / frame.length);
      if (rms >= VAD_THRESHOLD) {
        this.lastSpeechAt = now;
      }
      const active = now - this.lastSpeechAt <= VAD_HANGOVER_MS;

      if (active) {
        if (!this.inSpeech) {
          // Start of a new utterance: skip a seq gap & emit 1 pre-roll frame so first syllables stay crisp
          this.seq += 2;
          this.inSpeech = true;
          if (this.hasPreRoll) {
            this.emitEncoded(targets, this.seq++, this.preRoll);
            this.hasPreRoll = false;
          }
        }
        this.emitEncoded(targets, this.seq++, frame);
      } else {
        this.inSpeech = false;
        this.preRoll.set(frame);
        this.hasPreRoll = true;
      }

      const rem = this.ringLen - RELAY_FRAME_SAMPLES;
      if (rem > 0) {
        this.ring.copyWithin(0, RELAY_FRAME_SAMPLES, this.ringLen);
      }
      this.ringLen = rem;
    }
  }

  public detach() {
    this.attachGen++;
    this.trackId = null;
    this.ringLen = 0;
    this.hasPreRoll = false;
    this.inSpeech = false;
    this.lpState.y = 0;
    try {
      if (this.workletNode) {
        try {
          this.workletNode.port.postMessage('stop');
        } catch {
          // ignore
        }
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      }
      if (this.processor) {
        this.processor.onaudioprocess = null;
        this.processor.disconnect();
      }
      this.lowpass?.disconnect();
      this.highpass?.disconnect();
      this.source?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // ignore
    }
    this.source = null;
    this.highpass = null;
    this.lowpass = null;
    this.workletNode = null;
    this.processor = null;
    this.silentSink = null;
  }
}
