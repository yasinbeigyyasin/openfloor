import type {
  LocalTrackPublication,
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
  Room,
} from 'livekit-client';
import type { RemoteMediaBundle } from './webrtc';

export type LiveKitStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

type LiveKitModule = typeof import('livekit-client');

/**
 * Layer 1 (Meet-grade SFU) media transport powered by LiveKit.
 *
 * Key design choices:
 * - **Zero overhead when unconfigured**: `livekit-client` is dynamically imported ONLY after
 *   `/api/ice-config` reports `hasLiveKit: true`.
 * - **Single upstream per user**: Whether 2 or 60 people sit in the Café, each user uploads
 *   voice/cam/screen ONCE to the SFU (`Opus 48 kHz + RED + DTX` + adaptive video).
 * - **Proximity-aware selective subscriptions** (`autoSubscribe: false`): Subscribes ONLY to
 *   peers inside OpenFloor's spatial `desiredPeerIds` set, piping every remote audio track
 *   straight into `SpatialAudioEngine` (preserving full HRTF 3D audio, walls & private zones!).
 * - **Safe track ownership**: Never stops caller-owned `MediaStreamTrack`s on unpublish, so
 *   instant automatic fallback to Layer 2 (P2P WebRTC) / Layer 3 (binary WS relay) works cleanly.
 */
export class LiveKitVoiceClient {
  private lk: LiveKitModule | null = null;
  private room: Room | null = null;
  private status: LiveKitStatus = 'disconnected';
  private connectGen = 0;

  private activeRoomKey = '';
  private desiredPeers = new Set<string>();
  private publishedPeerIds = new Set<string>();

  private audioTrack: MediaStreamTrack | null = null;
  private camTrack: MediaStreamTrack | null = null;
  private screenTrack: MediaStreamTrack | null = null;
  private screenAudioTrack: MediaStreamTrack | null = null;

  private audioPub: LocalTrackPublication | null = null;
  private camPub: LocalTrackPublication | null = null;
  private screenPub: LocalTrackPublication | null = null;
  private screenAudioPub: LocalTrackPublication | null = null;

  private publishedAudioTrackId: string | null = null;
  private publishedCamTrackId: string | null = null;
  private publishedScreenTrackId: string | null = null;
  private publishedScreenAudioTrackId: string | null = null;

  private syncQueue: Promise<void> = Promise.resolve();

  private readonly onRemoteMedia: (peerId: string, bundle: RemoteMediaBundle) => void;
  private readonly onPeerClosed: (peerId: string) => void;
  private readonly onStatusChange: (status: LiveKitStatus) => void;

  constructor(opts: {
    onRemoteMedia: (peerId: string, bundle: RemoteMediaBundle) => void;
    onPeerClosed: (peerId: string) => void;
    onStatusChange: (status: LiveKitStatus) => void;
  }) {
    this.onRemoteMedia = opts.onRemoteMedia;
    this.onPeerClosed = opts.onPeerClosed;
    this.onStatusChange = opts.onStatusChange;
  }

  public getStatus(): LiveKitStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === 'connected' && this.room !== null;
  }

  public isPeerConnected(peerId: string): boolean {
    if (!this.isConnected() || !this.room) return false;
    return this.room.remoteParticipants.has(peerId);
  }

  public getConnectedCount(): number {
    if (!this.isConnected() || !this.room) return 0;
    let n = 0;
    for (const id of this.desiredPeers) {
      if (this.room.remoteParticipants.has(id)) n++;
    }
    return n;
  }

  public async connect(params: {
    roomId: string;
    peerId: string;
    name: string;
    tokenEndpoint?: string;
  }): Promise<boolean> {
    const key = `${params.roomId}::${params.peerId}`;
    if (this.activeRoomKey === key && (this.status === 'connected' || this.status === 'connecting')) {
      return this.status === 'connected';
    }

    await this.disconnect();
    const gen = ++this.connectGen;
    this.activeRoomKey = key;
    this.setStatus('connecting');

    try {
      const endpoint = params.tokenEndpoint || '/api/livekit-token';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: params.roomId,
          peerId: params.peerId,
          name: params.name,
        }),
      });
      if (!resp.ok || gen !== this.connectGen) {
        if (gen === this.connectGen) this.setStatus('disconnected');
        return false;
      }
      const data = (await resp.json()) as { url?: string; token?: string };
      if (!data?.url || !data?.token || gen !== this.connectGen) {
        if (gen === this.connectGen) this.setStatus('disconnected');
        return false;
      }

      // Lazy-load livekit-client strictly when SFU is enabled & ready
      const lk = this.lk ?? (await import('livekit-client'));
      this.lk = lk;
      if (gen !== this.connectGen) return false;

      const room = new lk.Room({
        adaptiveStream: true,
        dynacast: true,
        stopLocalTrackOnUnpublish: false,
        publishDefaults: {
          dtx: true,
          red: true,
          audioPreset: {
            maxBitrate: 48_000,
            priority: 'high',
          },
          videoEncoding: {
            maxBitrate: 550_000,
            maxFramerate: 24,
          },
          screenShareEncoding: {
            maxBitrate: 2_500_000,
            maxFramerate: 24,
          },
        },
      });

      this.room = room;
      this.bindRoomEvents(room, lk, gen);

      await room.connect(data.url, data.token, {
        autoSubscribe: false,
        maxRetries: 3,
      });

      if (gen !== this.connectGen) {
        await room.disconnect(false).catch(() => {});
        return false;
      }

      this.setStatus('connected');
      this.reconcileSubscriptions();
      this.enqueueTrackSync();
      return true;
    } catch {
      if (gen === this.connectGen) {
        await this.cleanupRoom(false);
        this.setStatus('disconnected');
      }
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    this.connectGen++;
    this.activeRoomKey = '';
    await this.cleanupRoom(true);
    this.setStatus('disconnected');
  }

  public setLocalTracks(tracks: {
    audio?: MediaStreamTrack | null;
    cam?: MediaStreamTrack | null;
    screen?: MediaStreamTrack | null;
    screenAudio?: MediaStreamTrack | null;
  }): Promise<void> {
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
    return this.enqueueTrackSync();
  }

  public syncDesiredPeers(desiredPeerIds: Set<string>) {
    this.desiredPeers = new Set(desiredPeerIds);
    if (this.isConnected()) {
      this.reconcileSubscriptions();
    }
  }

  /** Lightweight RTT sample (ms) from LiveKit's publisher or subscriber RTCPeerConnection. */
  public async sampleRttMs(): Promise<number | null> {
    if (!this.isConnected() || !this.room) return null;
    try {
      const engine = (this.room as unknown as {
        engine?: {
          pcManager?: {
            publisher?: { getStats?: () => Promise<RTCStatsReport> };
            subscriber?: { getStats?: () => Promise<RTCStatsReport> };
          };
        };
      }).engine;
      const target = engine?.pcManager?.publisher ?? engine?.pcManager?.subscriber;
      if (!target?.getStats) return null;
      const report = await target.getStats();
      let rtt: number | null = null;
      report.forEach((stat) => {
        if (
          stat.type === 'candidate-pair' &&
          (stat.nominated || stat.state === 'succeeded') &&
          typeof stat.currentRoundTripTime === 'number' &&
          Number.isFinite(stat.currentRoundTripTime)
        ) {
          rtt = Math.round(stat.currentRoundTripTime * 1000);
        }
      });
      return rtt;
    } catch {
      return null;
    }
  }

  private setStatus(next: LiveKitStatus) {
    if (this.status === next) return;
    this.status = next;
    this.onStatusChange(next);
  }

  private bindRoomEvents(room: Room, lk: LiveKitModule, gen: number) {
    const isStale = () => gen !== this.connectGen || this.room !== room;

    room.on(lk.RoomEvent.ConnectionStateChanged, (state) => {
      if (isStale()) return;
      if (state === lk.ConnectionState.Connected) {
        this.setStatus('connected');
        this.reconcileSubscriptions();
        this.enqueueTrackSync();
      } else if (
        state === lk.ConnectionState.Reconnecting ||
        state === lk.ConnectionState.SignalReconnecting
      ) {
        this.setStatus('reconnecting');
      } else if (state === lk.ConnectionState.Connecting) {
        this.setStatus('connecting');
      } else {
        this.clearRemotePeers();
        this.setStatus('disconnected');
      }
    });

    room.on(lk.RoomEvent.ParticipantConnected, (participant) => {
      if (isStale()) return;
      this.applyParticipantSubscription(participant);
    });

    room.on(lk.RoomEvent.ParticipantDisconnected, (participant) => {
      if (isStale()) return;
      const id = participant.identity;
      if (this.publishedPeerIds.delete(id)) {
        this.onPeerClosed(id);
      }
    });

    room.on(lk.RoomEvent.TrackPublished, (pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (isStale()) return;
      const want = this.desiredPeers.has(participant.identity);
      try {
        pub.setSubscribed(want);
      } catch {
        // ignore
      }
    });

    room.on(lk.RoomEvent.TrackUnpublished, (_pub, participant) => {
      if (isStale()) return;
      this.emitParticipantBundle(participant);
    });

    room.on(
      lk.RoomEvent.TrackSubscribed,
      (_track: RemoteTrack, _pub: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (isStale()) return;
        this.emitParticipantBundle(participant);
      },
    );

    room.on(
      lk.RoomEvent.TrackUnsubscribed,
      (_track: RemoteTrack, _pub: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (isStale()) return;
        this.emitParticipantBundle(participant);
      },
    );

    room.on(lk.RoomEvent.TrackMuted, (_pub, participant) => {
      if (isStale() || participant === room.localParticipant) return;
      this.emitParticipantBundle(participant as RemoteParticipant);
    });

    room.on(lk.RoomEvent.TrackUnmuted, (_pub, participant) => {
      if (isStale() || participant === room.localParticipant) return;
      this.emitParticipantBundle(participant as RemoteParticipant);
    });

    room.on(lk.RoomEvent.Disconnected, () => {
      if (isStale()) return;
      this.audioPub = null;
      this.camPub = null;
      this.screenPub = null;
      this.screenAudioPub = null;
      this.publishedAudioTrackId = null;
      this.publishedCamTrackId = null;
      this.publishedScreenTrackId = null;
      this.publishedScreenAudioTrackId = null;
      this.clearRemotePeers();
      this.setStatus('disconnected');
    });
  }

  private reconcileSubscriptions() {
    if (!this.room) return;
    for (const participant of this.room.remoteParticipants.values()) {
      this.applyParticipantSubscription(participant);
    }
    for (const id of Array.from(this.publishedPeerIds)) {
      if (!this.desiredPeers.has(id) || !this.room.remoteParticipants.has(id)) {
        this.publishedPeerIds.delete(id);
        this.onPeerClosed(id);
      }
    }
  }

  private applyParticipantSubscription(participant: RemoteParticipant) {
    const want = this.desiredPeers.has(participant.identity);
    for (const pub of participant.trackPublications.values()) {
      if (pub.isDesired !== want) {
        try {
          pub.setSubscribed(want);
        } catch {
          // ignore
        }
      }
    }
    if (want) {
      this.emitParticipantBundle(participant);
    } else if (this.publishedPeerIds.delete(participant.identity)) {
      this.onPeerClosed(participant.identity);
    }
  }

  private emitParticipantBundle(participant: RemoteParticipant) {
    const lk = this.lk;
    if (!lk) return;
    const peerId = participant.identity;
    if (!this.desiredPeers.has(peerId)) return;

    let audioTrack: MediaStreamTrack | null = null;
    let screenAudioTrack: MediaStreamTrack | null = null;
    let camTrack: MediaStreamTrack | null = null;
    let screenTrack: MediaStreamTrack | null = null;

    for (const pub of participant.trackPublications.values()) {
      const mTrack = pub.track?.mediaStreamTrack;
      if (!mTrack || mTrack.readyState !== 'live') continue;
      if (pub.kind === lk.Track.Kind.Audio) {
        if (pub.source === lk.Track.Source.ScreenShareAudio) {
          if (!pub.isMuted) screenAudioTrack = mTrack;
        } else if (!audioTrack || pub.source === lk.Track.Source.Microphone) {
          audioTrack = mTrack;
        }
      } else if (pub.kind === lk.Track.Kind.Video) {
        if (pub.isMuted || mTrack.muted) continue;
        if (pub.source === lk.Track.Source.ScreenShare) {
          screenTrack = mTrack;
        } else if (!camTrack) {
          camTrack = mTrack;
        }
      }
    }

    this.publishedPeerIds.add(peerId);
    this.onRemoteMedia(peerId, {
      audioStream: audioTrack ? new MediaStream([audioTrack]) : null,
      screenAudioStream: screenAudioTrack ? new MediaStream([screenAudioTrack]) : null,
      camStream: camTrack ? new MediaStream([camTrack]) : null,
      screenStream: screenTrack ? new MediaStream([screenTrack]) : null,
      connectionState: 'connected',
    });
  }

  private enqueueTrackSync(): Promise<void> {
    this.syncQueue = this.syncQueue
      .then(() => this.flushLocalTracks())
      .catch(() => {
        // swallow transient publish error during disconnect/reconnect
      });
    return this.syncQueue;
  }

  private async flushLocalTracks(): Promise<void> {
    const room = this.room;
    const lk = this.lk;
    if (!room || !lk || this.status !== 'connected') return;
    const lp = room.localParticipant;

    // 1. Microphone audio (Opus 48 kHz + RED + DTX)
    const wantAudio =
      this.audioTrack && this.audioTrack.readyState === 'live' ? this.audioTrack : null;
    if (wantAudio?.id !== this.publishedAudioTrackId) {
      if (this.audioPub?.track) {
        await lp.unpublishTrack(this.audioPub.track, false).catch(() => {});
        this.audioPub = null;
        this.publishedAudioTrackId = null;
      }
      if (wantAudio && this.room === room && this.status === 'connected') {
        try {
          this.audioPub = await lp.publishTrack(wantAudio, {
            source: lk.Track.Source.Microphone,
            dtx: true,
            red: true,
            audioPreset: {
              maxBitrate: 48_000,
              priority: 'high',
            },
          });
          this.publishedAudioTrackId = wantAudio.id;
        } catch {
          this.audioPub = null;
          this.publishedAudioTrackId = null;
        }
      }
    }

    // 2. Camera video
    const wantCam = this.camTrack && this.camTrack.readyState === 'live' ? this.camTrack : null;
    if (wantCam?.id !== this.publishedCamTrackId) {
      if (this.camPub?.track) {
        await lp.unpublishTrack(this.camPub.track, false).catch(() => {});
        this.camPub = null;
        this.publishedCamTrackId = null;
      }
      if (wantCam && this.room === room && this.status === 'connected') {
        try {
          this.camPub = await lp.publishTrack(wantCam, {
            source: lk.Track.Source.Camera,
            videoEncoding: {
              maxBitrate: 550_000,
              maxFramerate: 24,
            },
          });
          this.publishedCamTrackId = wantCam.id;
        } catch {
          this.camPub = null;
          this.publishedCamTrackId = null;
        }
      }
    }

    // 3. Screen share (1080p/720p single upload to SFU!)
    const wantScreen =
      this.screenTrack && this.screenTrack.readyState === 'live' ? this.screenTrack : null;
    if (wantScreen?.id !== this.publishedScreenTrackId) {
      if (this.screenPub?.track) {
        await lp.unpublishTrack(this.screenPub.track, false).catch(() => {});
        this.screenPub = null;
        this.publishedScreenTrackId = null;
      }
      if (wantScreen && this.room === room && this.status === 'connected') {
        try {
          this.screenPub = await lp.publishTrack(wantScreen, {
            source: lk.Track.Source.ScreenShare,
            screenShareEncoding: {
              maxBitrate: 2_500_000,
              maxFramerate: 24,
            },
          });
          this.publishedScreenTrackId = wantScreen.id;
        } catch {
          this.screenPub = null;
          this.publishedScreenTrackId = null;
        }
      }
    }
    // 4. Screen share tab/system audio (music-grade 96 kbps Opus + RED, DTX off so quiet passages stay smooth!)
    const wantScreenAudio =
      this.screenAudioTrack && this.screenAudioTrack.readyState === 'live'
        ? this.screenAudioTrack
        : null;
    if (wantScreenAudio?.id !== this.publishedScreenAudioTrackId) {
      if (this.screenAudioPub?.track) {
        await lp.unpublishTrack(this.screenAudioPub.track, false).catch(() => {});
        this.screenAudioPub = null;
        this.publishedScreenAudioTrackId = null;
      }
      if (wantScreenAudio && this.room === room && this.status === 'connected') {
        try {
          this.screenAudioPub = await lp.publishTrack(wantScreenAudio, {
            source: lk.Track.Source.ScreenShareAudio,
            dtx: false,
            red: true,
            audioPreset: {
              maxBitrate: 96_000,
              priority: 'medium',
            },
          });
          this.publishedScreenAudioTrackId = wantScreenAudio.id;
        } catch {
          // Retry with minimal publish options in case the browser rejects custom audioPreset/priority
          try {
            this.screenAudioPub = await lp.publishTrack(wantScreenAudio, {
              source: lk.Track.Source.ScreenShareAudio,
              dtx: false,
            });
            this.publishedScreenAudioTrackId = wantScreenAudio.id;
          } catch {
            this.screenAudioPub = null;
            this.publishedScreenAudioTrackId = null;
          }
        }
      }
    }
  }

  private clearRemotePeers() {
    for (const id of Array.from(this.publishedPeerIds)) {
      this.publishedPeerIds.delete(id);
      this.onPeerClosed(id);
    }
  }

  private async cleanupRoom(notifyClose: boolean) {
    const room = this.room;
    this.room = null;
    this.audioPub = null;
    this.camPub = null;
    this.screenPub = null;
    this.screenAudioPub = null;
    this.publishedAudioTrackId = null;
    this.publishedCamTrackId = null;
    this.publishedScreenTrackId = null;
    this.publishedScreenAudioTrackId = null;
    if (room) {
      try {
        room.removeAllListeners();
        await room.disconnect(false);
      } catch {
        // ignore disconnect errors
      }
    }
    if (notifyClose) {
      this.clearRemotePeers();
    } else {
      this.publishedPeerIds.clear();
    }
  }
}
