/**
 * Lightweight G.711 µ-law voice codec + automatic WebSocket relay fallback.
 *
 * Only activates for nearby peers whose P2P WebRTC connection is NOT yet `connected`
 * (e.g. strict mobile 4G/5G symmetric NAT, VPNs, or deployments without a TURN server).
 * Once direct WebRTC reaches `connected`, zero audio bytes flow over WebSocket.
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

export function downsampleToRate(
  input: Float32Array,
  inRate: number,
  outRate: number,
): Float32Array {
  if (inRate <= outRate || input.length === 0) return input;
  const ratio = inRate / outRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : input[start] ?? 0;
  }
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

export const RELAY_SAMPLE_RATE = 8000;
const RELAY_FRAME_SAMPLES = 512; // 64ms @ 8kHz (~512B raw / ~684 chars base64 = ~8 KB/s only while talking!)
const VAD_THRESHOLD = 0.008;
const VAD_HANGOVER_MS = 480;

/**
 * Captures local mic frames into compact 8kHz µ-law chunks and invokes `onChunk`
 * ONLY when there is speech activity AND at least one nearby peer needs WebSocket relay.
 */
export class VoiceRelayCapture {
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentSink: GainNode | null = null;
  private trackId: string | null = null;
  private ring = new Float32Array(RELAY_FRAME_SAMPLES * 4);
  private ringLen = 0;
  private lastSpeechAt = 0;

  private readonly getRelayTargets: () => string[];
  private readonly isMicActive: () => boolean;
  private readonly onChunk: (targets: string[], sr: number, b64: string) => void;

  constructor(opts: {
    getRelayTargets: () => string[];
    isMicActive: () => boolean;
    onChunk: (targets: string[], sr: number, b64: string) => void;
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
      // ScriptProcessorNode works reliably across 100% of browsers (incl. iOS Safari) with zero extra worker files
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      const inRate = ctx.sampleRate || 48000;
      processor.onaudioprocess = (ev) => {
        if (!this.isMicActive() || !track.enabled || track.readyState !== 'live') {
          this.ringLen = 0;
          return;
        }
        const targets = this.getRelayTargets();
        if (targets.length === 0) {
          this.ringLen = 0;
          return;
        }

        const ch = ev.inputBuffer.getChannelData(0);
        const down = downsampleToRate(ch, inRate, RELAY_SAMPLE_RATE);

        // Append into ring buffer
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
          if (now - this.lastSpeechAt <= VAD_HANGOVER_MS) {
            const encoded = encodeMuLaw(frame);
            this.onChunk(targets, RELAY_SAMPLE_RATE, bytesToBase64(encoded));
          }
          const rem = this.ringLen - RELAY_FRAME_SAMPLES;
          if (rem > 0) {
            this.ring.copyWithin(0, RELAY_FRAME_SAMPLES, this.ringLen);
          }
          this.ringLen = rem;
        }
      };

      source.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(ctx.destination);

      this.source = source;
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
    try {
      if (this.processor) {
        this.processor.onaudioprocess = null;
        this.processor.disconnect();
      }
      this.source?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // ignore
    }
    this.source = null;
    this.processor = null;
    this.silentSink = null;
  }
}
