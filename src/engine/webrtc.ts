import type { SignalPayload } from '../../shared/protocol';

export interface RemoteMediaBundle {
  audioStream: MediaStream | null;
  camStream: MediaStream | null;
  screenStream: MediaStream | null;
  connectionState: RTCPeerConnectionState;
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
  camSender: RTCRtpSender | null;
  screenSender: RTCRtpSender | null;
  remoteAudioTrack: MediaStreamTrack | null;
  remoteAudioTrackId: string | null;
  remoteAudioStream: MediaStream | null;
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
 * Connects strictly to peers inside `desiredPeerIds` with hysteresis so even
 * large maps remain completely free (zero media server bandwidth).
 */
export class WebRTCMesh {
  private selfId = '';
  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private entries = new Map<string, PeerConnEntry>();

  private audioTrack: MediaStreamTrack | null = null;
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

  public async setLocalTracks(tracks: {
    audio?: MediaStreamTrack | null;
    cam?: MediaStreamTrack | null;
    screen?: MediaStreamTrack | null;
  }) {
    if (tracks.audio !== undefined) this.audioTrack = tracks.audio;
    if (tracks.cam !== undefined) this.camTrack = tracks.cam;
    if (tracks.screen !== undefined) this.screenTrack = tracks.screen;

    for (const entry of this.entries.values()) {
      await this.syncLocalTracksToPeer(entry, tracks);
    }
  }

  /** Reconciles open peer connections against the proximity target set */
  public syncDesiredPeers(desiredPeerIds: Set<string>) {
    if (!this.selfId) return;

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
          } catch {
            // fallback to keepalive channel below
          }
        }
        void this.syncLocalTracksToPeer(entry, {
          audio: this.audioTrack,
          cam: this.camTrack,
          screen: this.screenTrack,
        });
        if (!entry.polite && !entry.audioSender && !this.audioTrack && !this.camTrack && !this.screenTrack) {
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
  }

  public async handleSignal(fromId: string, payload: SignalPayload) {
    if (!this.selfId || fromId === this.selfId) return;

    let entry = this.entries.get(fromId);
    if (!entry) {
      entry = this.createEntry(fromId);
      void this.syncLocalTracksToPeer(entry, {
        audio: this.audioTrack,
        cam: this.camTrack,
        screen: this.screenTrack,
      });
    }

    if (payload.screenTrackId !== undefined) {
      entry.remoteScreenTrackId = payload.screenTrackId;
      this.emitBundle(entry);
    }

    const { pc } = entry;

    try {
      if (payload.description) {
        const desc = payload.description as RTCSessionDescriptionInit;
        const offerCollision =
          desc.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;

        await pc.setRemoteDescription(desc);

        // Drain queued ICE candidates now that remote description is applied
        while (entry.pendingCandidates.length > 0) {
          const cand = entry.pendingCandidates.shift()!;
          await pc.addIceCandidate(cand).catch(() => {});
        }

        if (desc.type === 'offer') {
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
            }
          }
          await pc.setLocalDescription();
          if (pc.localDescription) {
            this.sendSignal(fromId, {
              description: {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              },
              screenTrackId: this.screenTrack ? this.screenTrack.id : null,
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
      camSender: null,
      screenSender: null,
      remoteAudioTrack: null,
      remoteAudioTrackId: null,
      remoteAudioStream: null,
      remoteVideoTracks: new Map(),
      remoteScreenTrackId: null,
      pendingCandidates: [],
      disconnectTimer: null,
    };

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.sendSignal(peerId, {
            description: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
            screenTrackId: this.screenTrack ? this.screenTrack.id : null,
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
        entry.remoteAudioTrack = track;
        if (entry.remoteAudioTrackId !== track.id) {
          entry.remoteAudioTrackId = track.id;
          entry.remoteAudioStream = event.streams?.[0] ?? new MediaStream([track]);
        }
        track.onended = () => {
          if (entry.remoteAudioTrack?.id === track.id) {
            entry.remoteAudioTrack = null;
            entry.remoteAudioTrackId = null;
            entry.remoteAudioStream = null;
            this.emitBundle(entry);
          }
        };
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
      cam?: MediaStreamTrack | null;
      screen?: MediaStreamTrack | null;
    },
  ) {
    const { pc } = entry;
    if (pc.signalingState === 'closed') return;

    try {
      if (tracks.audio !== undefined) {
        if (!entry.audioSender && typeof pc.getTransceivers === 'function') {
          const existingTx = pc.getTransceivers().find((tx) => tx.receiver?.track?.kind === 'audio');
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
      }

      if (tracks.cam !== undefined) {
        if (entry.camSender) {
          await entry.camSender.replaceTrack(tracks.cam);
        } else if (tracks.cam) {
          entry.camSender = pc.addTrack(tracks.cam);
        }
      }

      if (tracks.screen !== undefined) {
        if (entry.screenSender) {
          await entry.screenSender.replaceTrack(tracks.screen);
        } else if (tracks.screen) {
          entry.screenSender = pc.addTrack(tracks.screen);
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
    let audioStream: MediaStream | null = null;
    if (entry.remoteAudioTrack && entry.remoteAudioTrack.readyState === 'live') {
      if (!entry.remoteAudioStream || entry.remoteAudioTrackId !== entry.remoteAudioTrack.id) {
        entry.remoteAudioTrackId = entry.remoteAudioTrack.id;
        entry.remoteAudioStream = new MediaStream([entry.remoteAudioTrack]);
      }
      audioStream = entry.remoteAudioStream;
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
      camStream,
      screenStream,
      connectionState: entry.pc.connectionState,
    });
  }
}
