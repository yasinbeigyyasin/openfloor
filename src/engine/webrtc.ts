import type { SignalPayload } from '../../shared/protocol';

export type VoiceTransportMode = 'livekit' | 'turn' | 'p2p' | 'relay' | 'idle';

export interface VoiceTransportInfo {
  mode: VoiceTransportMode;
  hasLiveKit: boolean;
  hasTurn: boolean;
  connectedPeers: number;
  relayPeers: number;
  rttMs: number | null;
}

export interface RemoteMediaBundle {
  audioStream: MediaStream | null;
  screenAudioStream: MediaStream | null;
  camStream: MediaStream | null;
  screenStream: MediaStream | null;
  connectionState: RTCPeerConnectionState;
}

export interface OpusSdpOptions {
  /** Target average audio bitrate in bps (default 48000 for crisp Meet-grade speech). */
  maxAverageBitrate?: number;
  /** Target packetization time in ms (default 20). */
  ptime?: number;
  /** Maximum packetization time in ms (default 40). */
  maxptime?: number;
  /** Enable Opus in-band Forward Error Correction against packet loss (default true). */
  useInbandFec?: boolean;
  /** Enable Discontinuous Transmission to silence packets when not talking (default true). */
  useDtx?: boolean;
  /** Force mono Opus so full bitrate goes into spatialized voice (default true). */
  mono?: boolean;
}

/**
 * Enhances the Opus audio section of an SDP string for Meet-grade speech clarity,
 * packet-loss resilience (`useinbandfec=1`), silence savings (`usedtx=1`), mono
 * efficiency (3D spatializer creates stereo locally), and low 20 ms framing.
 *
 * Pure helper — safely returns the original SDP unchanged if Opus isn't present.
 */
export function mungeOpusSdp(sdp: string, opts: OpusSdpOptions = {}): string {
  if (!sdp || typeof sdp !== 'string') return sdp;
  const maxBitrate = Math.max(16_000, Math.min(128_000, Math.round(opts.maxAverageBitrate ?? 48_000)));
  const ptime = Math.max(10, Math.min(60, Math.round(opts.ptime ?? 20)));
  const maxptime = Math.max(ptime, Math.min(120, Math.round(opts.maxptime ?? 40)));
  const useFec = opts.useInbandFec !== false;
  const useDtx = opts.useDtx !== false;
  const mono = opts.mono !== false;

  const lineSep = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(/\r?\n/);

  // Locate m=audio section boundaries
  const audioStart = lines.findIndex((l) => l.startsWith('m=audio '));
  if (audioStart === -1) return sdp;
  let audioEnd = lines.length;
  for (let i = audioStart + 1; i < lines.length; i++) {
    if (lines[i].startsWith('m=')) {
      audioEnd = i;
      break;
    }
  }

  // Find Opus payload type inside m=audio (e.g. a=rtpmap:111 opus/48000/2)
  let opusPt: string | null = null;
  let rtpmapIdx = -1;
  for (let i = audioStart + 1; i < audioEnd; i++) {
    const m = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/i.exec(lines[i]);
    if (m) {
      opusPt = m[1];
      rtpmapIdx = i;
      break;
    }
  }
  if (!opusPt) return sdp;

  // Prefer Opus first in the m=audio payload list
  const mParts = lines[audioStart].split(' ');
  if (mParts.length > 3) {
    const header = mParts.slice(0, 3);
    const payloads = mParts.slice(3).filter((p) => p !== opusPt);
    lines[audioStart] = [...header, opusPt, ...payloads].join(' ');
  }

  const desiredParams: Record<string, string> = {
    minptime: '10',
    useinbandfec: useFec ? '1' : '0',
    usedtx: useDtx ? '1' : '0',
    maxaveragebitrate: String(maxBitrate),
    maxplaybackrate: '48000',
    cbr: '0',
  };
  if (mono) {
    desiredParams.stereo = '0';
    desiredParams['sprop-stereo'] = '0';
  }

  const fmtpPrefix = `a=fmtp:${opusPt} `;
  let fmtpIdx = -1;
  for (let i = audioStart + 1; i < audioEnd; i++) {
    if (lines[i].startsWith(fmtpPrefix)) {
      fmtpIdx = i;
      break;
    }
  }

  if (fmtpIdx !== -1) {
    const rawParams = lines[fmtpIdx].slice(fmtpPrefix.length).trim();
    const map = new Map<string, string>();
    const order: string[] = [];
    for (const token of rawParams.split(';')) {
      const cleaned = token.trim();
      if (!cleaned) continue;
      const eq = cleaned.indexOf('=');
      if (eq === -1) {
        if (!map.has(cleaned)) {
          map.set(cleaned, '');
          order.push(cleaned);
        }
      } else {
        const k = cleaned.slice(0, eq).trim().toLowerCase();
        const v = cleaned.slice(eq + 1).trim();
        if (!map.has(k)) order.push(k);
        map.set(k, v);
      }
    }
    for (const [k, v] of Object.entries(desiredParams)) {
      if (!map.has(k)) order.push(k);
      map.set(k, v);
    }
    const serialized = order
      .map((k) => {
        const v = map.get(k);
        return v === '' ? k : `${k}=${v}`;
      })
      .join(';');
    lines[fmtpIdx] = `${fmtpPrefix}${serialized}`;
  } else if (rtpmapIdx !== -1) {
    const serialized = Object.entries(desiredParams)
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
    lines.splice(rtpmapIdx + 1, 0, `${fmtpPrefix}${serialized}`);
    audioEnd++;
  }

  // Set low-latency ptime / maxptime (replace if already present inside m=audio)
  let ptimeIdx = -1;
  let maxptimeIdx = -1;
  for (let i = audioStart + 1; i < audioEnd; i++) {
    if (lines[i].startsWith('a=ptime:')) ptimeIdx = i;
    else if (lines[i].startsWith('a=maxptime:')) maxptimeIdx = i;
  }
  if (ptimeIdx !== -1) {
    lines[ptimeIdx] = `a=ptime:${ptime}`;
  } else {
    const insertAt = Math.min(audioEnd, (fmtpIdx !== -1 ? fmtpIdx : rtpmapIdx) + 1);
    lines.splice(insertAt, 0, `a=ptime:${ptime}`);
    audioEnd++;
  }
  if (maxptimeIdx !== -1) {
    lines[maxptimeIdx] = `a=maxptime:${maxptime}`;
  } else {
    const pIdx = lines.findIndex((l, i) => i > audioStart && i < audioEnd && l.startsWith('a=ptime:'));
    const insertAt = pIdx !== -1 ? pIdx + 1 : audioEnd;
    lines.splice(insertAt, 0, `a=maxptime:${maxptime}`);
  }

  return lines.join(lineSep);
}

/**
 * Adaptive per-peer video bitrate cap so P2P camera / 1080p screen casting
 * never starves Opus voice upstream in crowded rooms like the 24-seat Café.
 */
export function computeVideoBitrateCap(kind: 'cam' | 'screen', peerCount: number): number {
  const n = Math.max(1, Math.floor(peerCount));
  if (kind === 'cam') {
    if (n <= 2) return 450_000;
    if (n <= 5) return 280_000;
    if (n <= 9) return 190_000;
    return 130_000;
  }
  // Screen share: crisp when 1-2 viewers, scales gently as group grows
  if (n <= 2) return 1_800_000;
  if (n <= 4) return 1_150_000;
  if (n <= 8) return 750_000;
  return 480_000;
}

async function tuneSenderParameters(
  sender: RTCRtpSender | null,
  kind: 'audio' | 'screenAudio' | 'cam' | 'screen',
  peerCount: number,
): Promise<void> {
  if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
    return;
  }
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    const enc = params.encodings[0] as RTCRtpEncodingParameters & {
      networkPriority?: 'very-low' | 'low' | 'medium' | 'high';
    };
    if (kind === 'audio') {
      enc.maxBitrate = 52_000;
      enc.priority = 'high';
      enc.networkPriority = 'high';
    } else if (kind === 'screenAudio') {
      enc.maxBitrate = peerCount <= 4 ? 96_000 : 64_000;
      enc.priority = 'medium';
      enc.networkPriority = 'medium';
    } else if (kind === 'cam') {
      enc.maxBitrate = computeVideoBitrateCap('cam', peerCount);
      enc.priority = 'low';
      enc.networkPriority = 'low';
      params.degradationPreference = 'maintain-framerate';
    } else {
      enc.maxBitrate = computeVideoBitrateCap('screen', peerCount);
      enc.priority = 'medium';
      enc.networkPriority = 'low';
      params.degradationPreference = 'maintain-resolution';
    }
    await sender.setParameters(params);
  } catch {
    // Some browsers reject priority/degradationPreference fields; retry with maxBitrate only
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate =
        kind === 'audio'
          ? 52_000
          : kind === 'screenAudio'
            ? peerCount <= 4
              ? 96_000
              : 64_000
            : computeVideoBitrateCap(kind, peerCount);
      await sender.setParameters(params);
    } catch {
      // ignore unsupported setParameters
    }
  }
}

interface PeerConnEntry {
  peerId: string;
  pc: RTCPeerConnection;
  createdAt: number;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  audioSender: RTCRtpSender | null;
  audioTransceiver: RTCRtpTransceiver | null;
  screenAudioSender: RTCRtpSender | null;
  camSender: RTCRtpSender | null;
  screenSender: RTCRtpSender | null;
  remoteAudioTracks: Map<string, MediaStreamTrack>;
  remoteAudioTrackId: string | null;
  remoteAudioStream: MediaStream | null;
  /** `undefined` = not signaled yet (allow secondary audio track); `null` = explicitly stopped by presenter */
  remoteScreenAudioTrackId: string | null | undefined;
  remoteScreenAudioStreamTrackId: string | null;
  remoteScreenAudioStream: MediaStream | null;
  remoteVideoTracks: Map<string, MediaStreamTrack>;
  remoteScreenTrackId: string | null;
  pendingCandidates: RTCIceCandidateInit[];
  disconnectTimer: number | null;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

/**
 * Proximity-aware P2P WebRTC Mesh using the W3C Perfect Negotiation pattern.
 * Acts as Layer 2 (automatically stepped down whenever Layer 1 LiveKit SFU is active,
 * and seamlessly backed by Layer 3 binary WebSocket relay when UDP is blocked).
 *
 * Includes Opus SDP tuning (`useinbandfec=1`, `usedtx=1`, mono 48 kbps, 20 ms ptime)
 * and adaptive video bitrate caps so speech always gets top network priority.
 */
export class WebRTCMesh {
  private selfId = '';
  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private entries = new Map<string, PeerConnEntry>();

  private audioTrack: MediaStreamTrack | null = null;
  private screenAudioTrack: MediaStreamTrack | null = null;
  private camTrack: MediaStreamTrack | null = null;
  private screenTrack: MediaStreamTrack | null = null;

  private readonly sendSignal: (targetId: string, payload: SignalPayload) => void;
  private readonly onRemoteMedia: (peerId: string, bundle: RemoteMediaBundle) => void;
  private readonly onPeerClosed: (peerId: string) => void;

  constructor(opts: {
    sendSignal: (targetId: string, payload: SignalPayload) => void;
    onRemoteMedia: (peerId: string, bundle: RemoteMediaBundle) => void;
    onPeerClosed: (peerId: string) => void;
  }) {
    this.sendSignal = opts.sendSignal;
    this.onRemoteMedia = opts.onRemoteMedia;
    this.onPeerClosed = opts.onPeerClosed;
  }

  public setSelfId(id: string) {
    this.selfId = id;
  }

  public setIceServers(servers: RTCIceServer[]) {
    if (Array.isArray(servers) && servers.length > 0) {
      this.iceServers = servers;
      // Apply freshly fetched TURN/STUN config to any peer still trying to connect
      for (const entry of this.entries.values()) {
        if (
          entry.pc.signalingState !== 'closed' &&
          entry.pc.connectionState !== 'connected' &&
          entry.pc.iceConnectionState !== 'connected'
        ) {
          try {
            entry.pc.setConfiguration({ iceServers: this.iceServers, iceCandidatePoolSize: 2 });
            entry.pc.restartIce();
          } catch {
            // ignore unsupported setConfiguration
          }
        }
      }
    }
  }

  public isPeerConnected(peerId: string): boolean {
    const e = this.entries.get(peerId);
    if (!e) return false;
    return (
      e.pc.connectionState === 'connected' ||
      e.pc.iceConnectionState === 'connected' ||
      e.pc.iceConnectionState === 'completed'
    );
  }

  /**
   * Returns desired peer IDs whose direct P2P WebRTC connection is NOT connected yet
   * (either failed/disconnected or still stuck after `graceMs`), so WebSocket voice relay
   * can bridge them seamlessly without requiring a paid TURN server.
   */
  public getRelayNeededPeerIds(desiredPeerIds: Set<string>, graceMs = 2200): string[] {
    if (!this.selfId || desiredPeerIds.size === 0) return [];
    const now = performance.now();
    const out: string[] = [];
    for (const peerId of desiredPeerIds) {
      if (peerId === this.selfId) continue;
      const entry = this.entries.get(peerId);
      if (!entry) {
        out.push(peerId);
        continue;
      }
      const connected =
        entry.pc.connectionState === 'connected' ||
        entry.pc.iceConnectionState === 'connected' ||
        entry.pc.iceConnectionState === 'completed';
      if (connected) continue;
      const hardFailed =
        entry.pc.connectionState === 'failed' ||
        entry.pc.connectionState === 'disconnected' ||
        entry.pc.iceConnectionState === 'failed' ||
        entry.pc.iceConnectionState === 'disconnected';
      if (hardFailed || now - entry.createdAt >= graceMs) {
        out.push(peerId);
      }
    }
    return out;
  }

  public getConnectedCount(): number {
    let n = 0;
    for (const e of this.entries.values()) {
      if (
        e.pc.connectionState === 'connected' ||
        e.pc.iceConnectionState === 'connected' ||
        e.pc.iceConnectionState === 'completed'
      ) {
        n++;
      }
    }
    return n;
  }

  /**
   * Lightweight periodic probe of connected peer candidate pairs to distinguish
   * direct P2P UDP vs TURN-relayed UDP and compute average round-trip time (ms).
   */
  public async sampleTransportStats(): Promise<{ usingTurn: boolean; rttMs: number | null }> {
    let usingTurn = false;
    let rttSum = 0;
    let rttCount = 0;

    for (const entry of this.entries.values()) {
      if (entry.pc.connectionState !== 'connected' && entry.pc.iceConnectionState !== 'connected') {
        continue;
      }
      try {
        const report = await entry.pc.getStats();
        let activePair: {
          localCandidateId?: string;
          remoteCandidateId?: string;
          currentRoundTripTime?: number;
        } | null = null;

        report.forEach((stat) => {
          if (
            stat.type === 'candidate-pair' &&
            (stat.nominated || stat.state === 'succeeded') &&
            typeof stat.currentRoundTripTime === 'number'
          ) {
            if (!activePair || stat.nominated) {
              activePair = stat;
            }
          }
        });

        if (activePair) {
          const pair = activePair as {
            localCandidateId?: string;
            remoteCandidateId?: string;
            currentRoundTripTime?: number;
          };
          if (typeof pair.currentRoundTripTime === 'number' && Number.isFinite(pair.currentRoundTripTime)) {
            rttSum += pair.currentRoundTripTime * 1000;
            rttCount++;
          }
          const localCand = pair.localCandidateId ? report.get(pair.localCandidateId) : undefined;
          const remoteCand = pair.remoteCandidateId ? report.get(pair.remoteCandidateId) : undefined;
          if (localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay') {
            usingTurn = true;
          }
        }
      } catch {
        // ignore transient stats error on closing peer
      }
    }

    return {
      usingTurn,
      rttMs: rttCount > 0 ? Math.round(rttSum / rttCount) : null,
    };
  }

  public async setLocalTracks(tracks: {
    audio?: MediaStreamTrack | null;
    screenAudio?: MediaStreamTrack | null;
    cam?: MediaStreamTrack | null;
    screen?: MediaStreamTrack | null;
  }) {
    if (tracks.audio !== undefined) {
      this.audioTrack = tracks.audio;
      if (tracks.audio) {
        try {
          if ('contentHint' in tracks.audio) tracks.audio.contentHint = 'speech';
        } catch {
          // ignore
        }
      }
    }
    if (tracks.screenAudio !== undefined) {
      this.screenAudioTrack = tracks.screenAudio;
      if (tracks.screenAudio) {
        try {
          if ('contentHint' in tracks.screenAudio) tracks.screenAudio.contentHint = 'music';
        } catch {
          // ignore
        }
      }
    }
    if (tracks.cam !== undefined) this.camTrack = tracks.cam;
    if (tracks.screen !== undefined) {
      this.screenTrack = tracks.screen;
      if (tracks.screen) {
        try {
          if ('contentHint' in tracks.screen) tracks.screen.contentHint = 'detail';
        } catch {
          // ignore
        }
      }
    }

    for (const entry of this.entries.values()) {
      await this.syncLocalTracksToPeer(entry, tracks);
    }
  }

  /** Reconciles open peer connections against the proximity target set */
  public syncDesiredPeers(desiredPeerIds: Set<string>) {
    if (!this.selfId) return;
    const prevSize = this.entries.size;

    // Open connections for peers who entered range
    for (const peerId of desiredPeerIds) {
      if (peerId === this.selfId) continue;
      if (!this.entries.has(peerId)) {
        const entry = this.createEntry(peerId);
        // Pre-allocate a bidirectional audio transceiver on the impolite peer so:
        // (1) ICE warms up immediately even when both users join muted, and
        // (2) later unmuting uses instant replaceTrack() without renegotiation races!
        if (!entry.polite && !this.audioTrack && typeof entry.pc.addTransceiver === 'function') {
          try {
            const tx = entry.pc.addTransceiver('audio', { direction: 'sendrecv' });
            entry.audioTransceiver = tx;
            entry.audioSender = tx.sender;
            void tuneSenderParameters(tx.sender, 'audio', Math.max(1, desiredPeerIds.size));
          } catch {
            // fallback to keepalive channel below
          }
        }
        void this.syncLocalTracksToPeer(entry, {
          audio: this.audioTrack,
          screenAudio: this.screenAudioTrack,
          cam: this.camTrack,
          screen: this.screenTrack,
        });
        if (
          !entry.polite &&
          !entry.audioSender &&
          !this.audioTrack &&
          !this.screenAudioTrack &&
          !this.camTrack &&
          !this.screenTrack
        ) {
          try {
            entry.pc.createDataChannel('keepalive');
          } catch {
            // ignore
          }
        }
      }
    }

    // Close connections for peers who moved far out of range
    for (const peerId of Array.from(this.entries.keys())) {
      if (!desiredPeerIds.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    // Rebalance video bitrate caps when group size changes so voice stays crystal clear
    if (this.entries.size !== prevSize && (this.camTrack || this.screenTrack)) {
      const count = Math.max(1, this.entries.size);
      for (const entry of this.entries.values()) {
        if (entry.camSender && this.camTrack) {
          void tuneSenderParameters(entry.camSender, 'cam', count);
        }
        if (entry.screenSender && this.screenTrack) {
          void tuneSenderParameters(entry.screenSender, 'screen', count);
        }
      }
    }
  }

  public async handleSignal(fromId: string, payload: SignalPayload) {
    if (!this.selfId || fromId === this.selfId) return;

    let entry = this.entries.get(fromId);
    if (!entry) {
      entry = this.createEntry(fromId);
      void this.syncLocalTracksToPeer(entry, {
        audio: this.audioTrack,
        screenAudio: this.screenAudioTrack,
        cam: this.camTrack,
        screen: this.screenTrack,
      });
    }

    let metaChanged = false;
    if (payload.screenTrackId !== undefined) {
      entry.remoteScreenTrackId = payload.screenTrackId;
      metaChanged = true;
    }
    if (payload.screenAudioTrackId !== undefined) {
      entry.remoteScreenAudioTrackId = payload.screenAudioTrackId;
      metaChanged = true;
    }
    if (metaChanged) {
      this.emitBundle(entry);
    }

    const { pc } = entry;

    try {
      if (payload.description) {
        const rawDesc = payload.description as RTCSessionDescriptionInit;
        const offerCollision =
          rawDesc.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;

        // Apply Opus FEC/DTX/bitrate preference to remote description safely
        const tunedRemote: RTCSessionDescriptionInit = rawDesc.sdp
          ? { type: rawDesc.type, sdp: mungeOpusSdp(rawDesc.sdp) }
          : rawDesc;
        try {
          await pc.setRemoteDescription(tunedRemote);
        } catch {
          await pc.setRemoteDescription(rawDesc);
        }

        // Drain queued ICE candidates now that remote description is applied
        while (entry.pendingCandidates.length > 0) {
          const cand = entry.pendingCandidates.shift()!;
          await pc.addIceCandidate(cand).catch(() => {});
        }

        if (rawDesc.type === 'offer') {
          // Bind polite peer's existing audio transceiver to `entry.audioSender` so unmuting later uses instant replaceTrack()
          if (!entry.audioSender && typeof pc.getTransceivers === 'function') {
            const audioTx = pc.getTransceivers().find((tx) => tx.receiver?.track?.kind === 'audio');
            if (audioTx) {
              entry.audioTransceiver = audioTx;
              entry.audioSender = audioTx.sender;
              if (this.audioTrack) {
                try {
                  audioTx.direction = 'sendrecv';
                  await audioTx.sender.replaceTrack(this.audioTrack);
                } catch {
                  // ignore
                }
              }
              void tuneSenderParameters(audioTx.sender, 'audio', Math.max(1, this.entries.size));
            }
          }
          await this.setTunedLocalDescription(pc, 'answer');
          if (pc.localDescription) {
            this.sendSignal(fromId, {
              description: {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp ? mungeOpusSdp(pc.localDescription.sdp) : pc.localDescription.sdp,
              },
              screenTrackId: this.screenTrack ? this.screenTrack.id : null,
              screenAudioTrackId: this.screenAudioTrack ? this.screenAudioTrack.id : null,
            });
          }
        }
      } else if (payload.candidate) {
        try {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(payload.candidate);
          } else {
            entry.pendingCandidates.push(payload.candidate);
          }
        } catch (err) {
          if (!entry.ignoreOffer) throw err;
        }
      }
    } catch {
      // Transient signaling race — self-heals on next ICE restart / proximity sync
    }
  }

  public closePeer(peerId: string) {
    const entry = this.entries.get(peerId);
    if (!entry) return;
    this.entries.delete(peerId);
    if (entry.disconnectTimer !== null) {
      window.clearTimeout(entry.disconnectTimer);
    }
    try {
      entry.pc.onnegotiationneeded = null;
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.close();
    } catch {
      // ignore
    }
    this.onPeerClosed(peerId);
  }

  public closeAll() {
    for (const id of Array.from(this.entries.keys())) {
      this.closePeer(id);
    }
  }

  private async setTunedLocalDescription(pc: RTCPeerConnection, kind: 'offer' | 'answer') {
    try {
      const desc = kind === 'offer' ? await pc.createOffer() : await pc.createAnswer();
      const tuned: RTCSessionDescriptionInit = desc.sdp
        ? { type: desc.type, sdp: mungeOpusSdp(desc.sdp) }
        : desc;
      try {
        await pc.setLocalDescription(tuned);
      } catch {
        await pc.setLocalDescription(desc);
      }
    } catch {
      await pc.setLocalDescription();
    }
  }

  private createEntry(peerId: string): PeerConnEntry {
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 2,
    });

    const polite = this.selfId.localeCompare(peerId) > 0;

    const entry: PeerConnEntry = {
      peerId,
      pc,
      createdAt: performance.now(),
      polite,
      makingOffer: false,
      ignoreOffer: false,
      audioSender: null,
      audioTransceiver: null,
      screenAudioSender: null,
      camSender: null,
      screenSender: null,
      remoteAudioTracks: new Map(),
      remoteAudioTrackId: null,
      remoteAudioStream: null,
      remoteScreenAudioTrackId: undefined,
      remoteScreenAudioStreamTrackId: null,
      remoteScreenAudioStream: null,
      remoteVideoTracks: new Map(),
      remoteScreenTrackId: null,
      pendingCandidates: [],
      disconnectTimer: null,
    };

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await this.setTunedLocalDescription(pc, 'offer');
        if (pc.localDescription) {
          this.sendSignal(peerId, {
            description: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp ? mungeOpusSdp(pc.localDescription.sdp) : pc.localDescription.sdp,
            },
            screenTrackId: this.screenTrack ? this.screenTrack.id : null,
            screenAudioTrackId: this.screenAudioTrack ? this.screenAudioTrack.id : null,
          });
        }
      } catch {
        // ignore negotiation races
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.sendSignal(peerId, {
          candidate: {
            candidate: candidate.candidate,
            sdpMid: candidate.sdpMid,
            sdpMLineIndex: candidate.sdpMLineIndex,
            usernameFragment: candidate.usernameFragment,
          },
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        pc.restartIce();
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        if (entry.disconnectTimer !== null) {
          window.clearTimeout(entry.disconnectTimer);
          entry.disconnectTimer = null;
        }
        // Re-apply sender bitrates & audio priority once transport negotiates
        const count = Math.max(1, this.entries.size);
        void tuneSenderParameters(entry.audioSender, 'audio', count);
        if (entry.screenAudioSender && this.screenAudioTrack) {
          void tuneSenderParameters(entry.screenAudioSender, 'screenAudio', count);
        }
        if (entry.camSender && this.camTrack) void tuneSenderParameters(entry.camSender, 'cam', count);
        if (entry.screenSender && this.screenTrack) void tuneSenderParameters(entry.screenSender, 'screen', count);
      } else if (pc.connectionState === 'failed') {
        pc.restartIce();
      } else if (pc.connectionState === 'disconnected') {
        if (entry.disconnectTimer === null) {
          entry.disconnectTimer = window.setTimeout(() => {
            entry.disconnectTimer = null;
            if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
              pc.restartIce();
            }
          }, 4500);
        }
      }
      this.emitBundle(entry);
    };

    pc.ontrack = (event) => {
      const track = event.track;
      if (track.kind === 'audio') {
        entry.remoteAudioTracks.set(track.id, track);
        track.onended = () => {
          entry.remoteAudioTracks.delete(track.id);
          if (entry.remoteAudioTrackId === track.id) {
            entry.remoteAudioTrackId = null;
            entry.remoteAudioStream = null;
          }
          if (entry.remoteScreenAudioStreamTrackId === track.id) {
            entry.remoteScreenAudioStreamTrackId = null;
            entry.remoteScreenAudioStream = null;
          }
          this.emitBundle(entry);
        };
        track.onmute = () => this.emitBundle(entry);
        track.onunmute = () => this.emitBundle(entry);
      } else if (track.kind === 'video') {
        entry.remoteVideoTracks.set(track.id, track);
        track.onended = () => {
          entry.remoteVideoTracks.delete(track.id);
          this.emitBundle(entry);
        };
        track.onmute = () => this.emitBundle(entry);
        track.onunmute = () => this.emitBundle(entry);
      }
      this.emitBundle(entry);
    };

    this.entries.set(peerId, entry);
    return entry;
  }

  private async syncLocalTracksToPeer(
    entry: PeerConnEntry,
    tracks: {
      audio?: MediaStreamTrack | null;
      screenAudio?: MediaStreamTrack | null;
      cam?: MediaStreamTrack | null;
      screen?: MediaStreamTrack | null;
    },
  ) {
    const { pc } = entry;
    if (pc.signalingState === 'closed') return;
    const count = Math.max(1, this.entries.size);

    try {
      if (tracks.audio !== undefined) {
        if (!entry.audioSender && typeof pc.getTransceivers === 'function') {
          const existingTx = pc
            .getTransceivers()
            .find((tx) => tx.receiver?.track?.kind === 'audio' && tx.sender !== entry.screenAudioSender);
          if (existingTx) {
            entry.audioTransceiver = existingTx;
            entry.audioSender = existingTx.sender;
          }
        }
        if (entry.audioSender) {
          if (entry.audioTransceiver && tracks.audio && entry.audioTransceiver.direction !== 'sendrecv') {
            try {
              entry.audioTransceiver.direction = 'sendrecv';
            } catch {
              // ignore
            }
          }
          await entry.audioSender.replaceTrack(tracks.audio);
        } else if (tracks.audio) {
          const localStream = new MediaStream([tracks.audio]);
          entry.audioSender = pc.addTrack(tracks.audio, localStream);
        }
        if (entry.audioSender) {
          void tuneSenderParameters(entry.audioSender, 'audio', count);
        }
      }

      if (tracks.screenAudio !== undefined) {
        if (entry.screenAudioSender) {
          await entry.screenAudioSender.replaceTrack(tracks.screenAudio);
        } else if (tracks.screenAudio) {
          const screenAudioStream = new MediaStream([tracks.screenAudio]);
          entry.screenAudioSender = pc.addTrack(tracks.screenAudio, screenAudioStream);
        }
        if (entry.screenAudioSender && tracks.screenAudio) {
          void tuneSenderParameters(entry.screenAudioSender, 'screenAudio', count);
        }
        this.sendSignal(entry.peerId, {
          screenAudioTrackId: tracks.screenAudio ? tracks.screenAudio.id : null,
        });
      }

      if (tracks.cam !== undefined) {
        if (entry.camSender) {
          await entry.camSender.replaceTrack(tracks.cam);
        } else if (tracks.cam) {
          entry.camSender = pc.addTrack(tracks.cam);
        }
        if (entry.camSender && tracks.cam) {
          void tuneSenderParameters(entry.camSender, 'cam', count);
        }
      }

      if (tracks.screen !== undefined) {
        if (entry.screenSender) {
          await entry.screenSender.replaceTrack(tracks.screen);
        } else if (tracks.screen) {
          entry.screenSender = pc.addTrack(tracks.screen);
        }
        if (entry.screenSender && tracks.screen) {
          void tuneSenderParameters(entry.screenSender, 'screen', count);
        }
        // Let remote peer explicitly know which video track is the screen share
        this.sendSignal(entry.peerId, {
          screenTrackId: tracks.screen ? tracks.screen.id : null,
        });
      }
    } catch {
      // ignore if peer closed mid-replace
    }
  }

  private emitBundle(entry: PeerConnEntry) {
    let micTrack: MediaStreamTrack | null = null;
    let scrAudioTrack: MediaStreamTrack | null = null;
    const primaryRecvId = entry.audioTransceiver?.receiver?.track?.id ?? null;

    for (const [id, tr] of entry.remoteAudioTracks.entries()) {
      if (tr.readyState !== 'live') continue;
      if (entry.remoteScreenAudioTrackId && id === entry.remoteScreenAudioTrackId) {
        scrAudioTrack = tr;
      } else if (primaryRecvId && id === primaryRecvId) {
        micTrack = tr;
      } else if (!micTrack) {
        micTrack = tr;
      } else if (!scrAudioTrack) {
        scrAudioTrack = tr;
      }
    }

    // Only drop secondary audio track if the presenter EXPLICITLY signaled `screenAudioTrackId: null`
    if (entry.remoteScreenAudioTrackId === null) {
      scrAudioTrack = null;
    }

    let audioStream: MediaStream | null = null;
    if (micTrack) {
      if (!entry.remoteAudioStream || entry.remoteAudioTrackId !== micTrack.id) {
        entry.remoteAudioTrackId = micTrack.id;
        entry.remoteAudioStream = new MediaStream([micTrack]);
      }
      audioStream = entry.remoteAudioStream;
    }

    // Do NOT gate on `!scrAudioTrack.muted`: Chromium often leaves new WebRTC audio tracks
    // flagged `muted` until attached to a live playing `<audio>` element!
    let screenAudioStream: MediaStream | null = null;
    if (scrAudioTrack) {
      if (!entry.remoteScreenAudioStream || entry.remoteScreenAudioStreamTrackId !== scrAudioTrack.id) {
        entry.remoteScreenAudioStreamTrackId = scrAudioTrack.id;
        entry.remoteScreenAudioStream = new MediaStream([scrAudioTrack]);
      }
      screenAudioStream = entry.remoteScreenAudioStream;
    }

    let camTrack: MediaStreamTrack | null = null;
    let screenTrack: MediaStreamTrack | null = null;

    for (const [id, tr] of entry.remoteVideoTracks.entries()) {
      if (tr.readyState !== 'live') continue;
      if (entry.remoteScreenTrackId && id === entry.remoteScreenTrackId) {
        screenTrack = tr;
      } else if (!camTrack) {
        camTrack = tr;
      } else if (!screenTrack) {
        screenTrack = tr;
      }
    }

    const camStream = camTrack && !camTrack.muted ? new MediaStream([camTrack]) : null;
    const screenStream = screenTrack && !screenTrack.muted ? new MediaStream([screenTrack]) : null;

    this.onRemoteMedia(entry.peerId, {
      audioStream,
      screenAudioStream,
      camStream,
      screenStream,
      connectionState: entry.pc.connectionState,
    });
  }
}
