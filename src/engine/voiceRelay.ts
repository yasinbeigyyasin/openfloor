/**
 * Clean Wideband G.711 µ-law (12 kHz) voice codec + automatic WebSocket relay fallback.
 *
 * Only activates for nearby peers whose direct P2P WebRTC connection is NOT yet `connected`
 * (e.g. strict mobile 4G/5G symmetric NAT, VPNs, or deployments without a TURN server).
 * Features:
 * - Anti-aliasing low-pass filter before downsampling (eliminates harsh metallic hiss)
 * - Continuous 80 ms frames (960 B raw = ~12 KB/s only while talking; 0 B/s when silent)
 * - 1-frame pre-roll buffer so the first syllable of every word is never clipped
 * - Monotonic sequence numbers (`seq`) so the receiver schedules frames seamlessly with zero gaps/clicks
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
  // Gentle single-pole smoothing tuned right below Nyquist (~0.42 * outRate)
  const alpha = 0.72;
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

export const RELAY_SAMPLE_RATE = 12000; // Crisp wideband speech (~6kHz bandwidth)
const RELAY_FRAME_SAMPLES = 960; // 80ms @ 12kHz (960B raw -> 1280 base64 chars, 12.5 fps while talking)
const VAD_THRESHOLD = 0.0045;
const VAD_HANGOVER_MS = 680;

/**
 * Captures local mic frames into continuous 12kHz µ-law chunks and invokes `onChunk`
 * ONLY when there is speech activity AND at least one nearby peer needs WebSocket relay.
 */
export class VoiceRelayCapture {
  private source: MediaStreamAudioSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentSink: GainNode | null = null;
  private trackId: string | null = null;
  private ring = new Float32Array(RELAY_FRAME_SAMPLES * 4);
  private ringLen = 0;
  private preRoll = new Float32Array(RELAY_FRAME_SAMPLES);
  private hasPreRoll = false;
  private inSpeech = false;
  private lastSpeechAt = 0;
  private seq = 1;
  private lpState = { y: 0 };

  private readonly getRelayTargets: () => string[];
  private readonly isMicActive: () => boolean;
  private readonly onChunk: (targets: string[], sr: number, seq: number, b64: string) => void;

  constructor(opts: {
    getRelayTargets: () => string[];
    isMicActive: () => boolean;
    onChunk: (targets: string[], sr: number, seq: number, b64: string) => void;
  }) {
    this.getRelayTargets = opts.getRelayTargets;
    this.isMicActive = opts.isMicActive;
    this.onChunk = opts.onChunk;
  }

  public attach(ctx: AudioContext, track: MediaStreamTrack | null) {
    if (!track || track.readyState !== 'live') {
      this.detach();
      return;
    }
    if (this.trackId === track.id && this.processor) return;
    this.detach();

    try {
      const stream = new MediaStream([track]);
      const source = ctx.createMediaStreamSource(stream);
      // Native hardware/WebAudio anti-aliasing lowpass at 5.2 kHz before 12 kHz downsampling
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 5200;
      filter.Q.value = 0.707;

      // 4096 samples @ 48kHz = 85.3ms callback cadence (ultra-low CPU overhead on mobile!)
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      const inRate = ctx.sampleRate || 48000;
      processor.onaudioprocess = (ev) => {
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

        const ch = ev.inputBuffer.getChannelData(0);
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
                this.onChunk(
                  targets,
                  RELAY_SAMPLE_RATE,
                  this.seq++,
                  bytesToBase64(encodeMuLaw(this.preRoll)),
                );
                this.hasPreRoll = false;
              }
            }
            this.onChunk(targets, RELAY_SAMPLE_RATE, this.seq++, bytesToBase64(encodeMuLaw(frame)));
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
      };

      source.connect(filter);
      filter.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(ctx.destination);

      this.source = source;
      this.filter = filter;
      this.processor = processor;
      this.silentSink = silentSink;
      this.trackId = track.id;
    } catch {
      this.detach();
    }
  }

  public detach() {
    this.trackId = null;
    this.ringLen = 0;
    this.hasPreRoll = false;
    this.inSpeech = false;
    this.lpState.y = 0;
    try {
      if (this.processor) {
        this.processor.onaudioprocess = null;
        this.processor.disconnect();
      }
      this.filter?.disconnect();
      this.source?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // ignore
    }
    this.source = null;
    this.filter = null;
    this.processor = null;
    this.silentSink = null;
  }
}
