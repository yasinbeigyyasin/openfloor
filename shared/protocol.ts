export type MapId = 'studio' | 'classroom' | 'garden' | 'blank';

export type LightingMood = 'day' | 'sunset' | 'night';

export type UserStatus = 'available' | 'busy' | 'away';

export type ChatScope = 'nearby' | 'zone' | 'all';

export type LiveBoardMode = 'url' | 'screen';

export interface LiveBoardState {
  boardId: string;
  mode: LiveBoardMode;
  /** Safe http/https URL when mode === 'url' */
  url?: string;
  /** Optional display label / site title */
  label?: string;
  presenterId: string;
  presenterName: string;
  updatedAt: number;
}

export interface CustomMapPatch {
  baseMapId: MapId;
  nameFa: string;
  nameEn: string;
  lighting: LightingMood;
  background: string;
  floors: Array<{
    id?: string;
    x: number;
    y: number;
    w: number;
    h: number;
    surface: string;
    color: string;
    accentColor?: string;
    rounded?: number;
    level?: 0 | 1 | 2;
    elevM?: number;
  }>;
  zones: Array<{
    id: string;
    nameFa: string;
    nameEn: string;
    kind: 'private' | 'stage' | 'ambient';
    x: number;
    y: number;
    w: number;
    h: number;
    color: string;
    borderColor: string;
    labelPos?: { x: number; y: number };
    rounded?: number;
  }>;
  walls: Array<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    thickness: number;
    material: 'solid' | 'brick' | 'cement' | 'glass' | 'hedge' | 'half';
    occlusionHz: number;
    attenuation: number;
    color?: string;
    heightM?: number;
    level?: 0 | 1 | 2;
    plasters?: Array<{
      side: 'front' | 'back';
      u1: number;
      u2: number;
      v1?: number;
      v2?: number;
      color: string;
      finish?: 'plaster' | 'brick';
    }>;
    winSillM?: number;
    winHeightM?: number;
    winBaseMaterial?: 'solid' | 'brick' | 'cement';
    winFrameColor?: string;
    baseElevM?: number;
  }>;
  furniture: Array<{
    id: string;
    kind: string;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation?: number;
    color?: string;
    accent?: string;
    solid: boolean;
    level?: 0 | 1 | 2;
    baseElevM?: number;
    heightM?: number;
    mountY?: number;
    doorOpen?: boolean;
    /** Optional safe raster data URL or https image URL for custom wall-mounted `photo_frame` items */
    imageUrl?: string;
  }>;
  seats: Array<{
    id: string;
    x: number;
    y: number;
    facing: number;
    color?: string;
    style?: 'office' | 'stool' | 'lounge' | 'cushion' | 'wood';
    level?: 0 | 1 | 2;
  }>;
}

export interface PeerState {
  id: string;
  name: string;
  color: string;
  emoji: string;
  x: number;
  y: number;
  elevM?: number; // continuous walkable elevation in meters (syncs stairs, landings & upper stories)
  jumpY?: number; // transient vertical jump offset above walkable floor (meters, >= 0)
  facing: number; // radians
  zoneId: string | null;
  status: UserStatus;
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  speaking: boolean;
  handRaised: boolean;
  sittingSeatId: string | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  scope: ChatScope;
  zoneId: string | null;
  timestamp: number;
}

export interface ReactionEvent {
  id: string;
  peerId: string;
  emoji: string;
  x: number;
  y: number;
  timestamp: number;
}

export interface SignalPayload {
  description?: {
    type: 'offer' | 'answer' | 'pranswer' | 'rollback';
    sdp?: string;
  };
  candidate?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
    usernameFragment?: string | null;
  };
  screenTrackId?: string | null;
  screenAudioTrackId?: string | null;
}

export type ClientMessage =
  | {
      type: 'join';
      roomId: string;
      mapId: MapId;
      name: string;
      color: string;
      emoji: string;
      x: number;
      y: number;
      elevM?: number;
      micOn: boolean;
      camOn: boolean;
    }
  | {
      type: 'move';
      x: number;
      y: number;
      elevM?: number;
      jumpY?: number;
      facing: number;
      zoneId: string | null;
      sittingSeatId: string | null;
    }
  | {
      type: 'state';
      micOn?: boolean;
      camOn?: boolean;
      screenOn?: boolean;
      speaking?: boolean;
      handRaised?: boolean;
      status?: UserStatus;
      name?: string;
      color?: string;
      emoji?: string;
    }
  | {
      type: 'chat';
      text: string;
      scope: ChatScope;
    }
  | {
      type: 'reaction';
      emoji: string;
    }
  | {
      type: 'wave';
      targetId: string;
    }
  | {
      type: 'change_map';
      mapId: MapId;
    }
  | {
      type: 'update_map';
      customMap: CustomMapPatch;
    }
  | {
      type: 'car_pose';
      carId: string;
      x: number;
      y: number;
      rotation: number;
      vx: number;
      vy: number;
      steerAngle: number;
      speedMps: number;
      driftIntensity: number;
      driving: boolean;
    }
  | {
      type: 'door_toggle';
      doorId: string;
      open: boolean;
    }
  | {
      type: 'board_set';
      boardId: string;
      mode: LiveBoardMode;
      url?: string;
      label?: string;
    }
  | {
      type: 'board_clear';
      boardId: string;
    }
  | {
      type: 'board_frame';
      boardId: string;
      dataUrl: string;
    }
  | {
      type: 'signal';
      targetId: string;
      payload: SignalPayload;
    }
  | {
      type: 'voice_chunk';
      targets: string[];
      sr: number;
      seq?: number;
      data: string;
    }
  | {
      type: 'ping';
    };

export type ServerMessage =
  | {
      type: 'welcome';
      selfId: string;
      roomId: string;
      mapId: MapId;
      customMap: CustomMapPatch | null;
      peers: PeerState[];
      recentChat: ChatMessage[];
      liveBoards?: Record<string, LiveBoardState>;
    }
  | {
      type: 'peer_joined';
      peer: PeerState;
    }
  | {
      type: 'peer_left';
      peerId: string;
    }
  | {
      type: 'peer_moved';
      peerId: string;
      x: number;
      y: number;
      elevM?: number;
      jumpY?: number;
      facing: number;
      zoneId: string | null;
      sittingSeatId: string | null;
    }
  | {
      type: 'peer_state';
      peerId: string;
      patch: Partial<
        Pick<
          PeerState,
          | 'micOn'
          | 'camOn'
          | 'screenOn'
          | 'speaking'
          | 'handRaised'
          | 'status'
          | 'name'
          | 'color'
          | 'emoji'
        >
      >;
    }
  | {
      type: 'chat';
      message: ChatMessage;
    }
  | {
      type: 'reaction';
      event: ReactionEvent;
    }
  | {
      type: 'wave';
      fromId: string;
      fromName: string;
      x: number;
      y: number;
    }
  | {
      type: 'map_changed';
      mapId: MapId;
      byName: string;
    }
  | {
      type: 'map_updated';
      customMap: CustomMapPatch;
      byId: string;
      byName: string;
    }
  | {
      type: 'car_pose';
      carId: string;
      driverId: string | null;
      x: number;
      y: number;
      rotation: number;
      vx: number;
      vy: number;
      steerAngle: number;
      speedMps: number;
      driftIntensity: number;
    }
  | {
      type: 'door_toggle';
      doorId: string;
      open: boolean;
      byId: string;
    }
  | {
      type: 'board_updated';
      boardId: string;
      state: LiveBoardState | null;
    }
  | {
      type: 'board_frame';
      boardId: string;
      presenterId: string;
      dataUrl: string;
    }
  | {
      type: 'signal';
      fromId: string;
      payload: SignalPayload;
    }
  | {
      type: 'voice_chunk';
      fromId: string;
      sr: number;
      seq?: number;
      data: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
    };

export const AVATAR_COLORS = [
  '#D97757', // Warm Terracotta
  '#4A7C59', // Sage Moss
  '#3B6E8C', // Coastal Slate
  '#C48B3F', // Ochre Honey
  '#7A5C8E', // Dusty Plum
  '#B85450', // Clay Rose
  '#2E8B7A', // Deep Eucalyptus
  '#5A6B7C', // Architectural Steel
] as const;

export const AVATAR_EMOJIS = [
  '',
  '🎧',
  '☕',
  '💻',
  '🎨',
  '🌿',
  '🚀',
  '✨',
  '🦊',
  '🐱',
] as const;

export const QUICK_REACTIONS = ['👋', '❤️', '😂', '👏', '🔥', '💡'] as const;

export const NEARBY_CHAT_RADIUS = 440;
