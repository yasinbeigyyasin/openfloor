import * as THREE from 'three';

export interface FrustumCheckOptions {
  /** Maximum distance from camera (meters); beyond this the object is culled. */
  maxDistM?: number;
  /** Extra padding around the object's bounding volume (meters) to prevent edge pop-in on fast turns. */
  padM?: number;
  /** Keep objects within this distance of the camera visible even if slightly behind (shadows / close body). */
  nearKeepM?: number;
}

export interface ViewCullingStats {
  /** Tracked spatial groups/entities currently visible in front of the camera. */
  visible: number;
  /** Built groups/entities currently hidden because they are behind or outside the camera view. */
  hiddenOutOfView: number;
  /** Deferred heavy entities (closed rooms, cars, drift track, photo textures) not yet loaded at all. */
  deferredUnloaded: number;
  /** Total tracked cullable units. */
  total: number;
  /** Percentage (0..100) skipped (hidden + unloaded). */
  skippedPct: number;
}

export interface LazyStreamCandidate<T> {
  item: T;
  /** Smaller score streams first (closer + nearer center of screen). */
  priority: number;
  /** Frame budget cost (e.g. 1 = photo/room, 2 = full 3D car or drift circuit). */
  cost: number;
}

/**
 * Zero-allocation 3D camera frustum & behind-camera visibility tester.
 * Call `updateFromCamera(camera)` once per frame right after positioning the camera.
 */
export class ViewFrustumTester {
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  private readonly camPos = new THREE.Vector3();
  private readonly camFwd = new THREE.Vector3(0, 0, -1);
  private readonly tmpSphere = new THREE.Sphere();
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpClamped = new THREE.Vector3();
  private fwdX = 0;
  private fwdZ = -1;
  private ready = false;

  public get isReady(): boolean {
    return this.ready;
  }

  public get cameraX(): number {
    return this.camPos.x;
  }

  public get cameraY(): number {
    return this.camPos.y;
  }

  public get cameraZ(): number {
    return this.camPos.z;
  }

  public updateFromCamera(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.camFwd);
    const hLen = Math.hypot(this.camFwd.x, this.camFwd.z);
    if (hLen > 1e-4) {
      this.fwdX = this.camFwd.x / hLen;
      this.fwdZ = this.camFwd.z / hLen;
    }
    this.ready = true;
  }

  /** Resets readiness (e.g. before first valid camera frame). */
  public reset(): void {
    this.ready = false;
  }

  /**
   * Returns true if the world-space sphere lies inside (or within `padM` of) the active camera frustum
   * and within `maxDistM`. Objects directly hugging the camera (`nearKeepM`) stay visible.
   */
  public isSphereInView(
    cx: number,
    cy: number,
    cz: number,
    radiusM: number,
    opts?: FrustumCheckOptions,
  ): boolean {
    if (!this.ready) return true;
    const dx = cx - this.camPos.x;
    const dy = cy - this.camPos.y;
    const dz = cz - this.camPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    const maxDistM = opts?.maxDistM;
    if (maxDistM !== undefined) {
      const limit = maxDistM + radiusM;
      if (distSq > limit * limit) return false;
    }

    const nearKeepM = opts?.nearKeepM ?? 0;
    if (nearKeepM > 0) {
      const keep = nearKeepM + radiusM;
      if (distSq <= keep * keep) return true;
    }

    const padM = opts?.padM ?? 0;
    this.tmpSphere.center.set(cx, cy, cz);
    this.tmpSphere.radius = Math.max(0.05, radiusM + padM);
    return this.frustum.intersectsSphere(this.tmpSphere);
  }

  /**
   * Returns true if the world-space axis-aligned bounding box intersects the camera frustum
   * (expanded by `padM`) and its nearest point is within `maxDistM`.
   */
  public isBoxInView(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    opts?: FrustumCheckOptions,
  ): boolean {
    if (!this.ready) return true;
    const padM = opts?.padM ?? 0;
    this.tmpBox.min.set(minX - padM, minY - padM, minZ - padM);
    this.tmpBox.max.set(maxX + padM, maxY + padM, maxZ + padM);

    // Closest-point squared distance from camera to unpadded box
    const qx = Math.max(minX, Math.min(this.camPos.x, maxX));
    const qy = Math.max(minY, Math.min(this.camPos.y, maxY));
    const qz = Math.max(minZ, Math.min(this.camPos.z, maxZ));
    this.tmpClamped.set(qx - this.camPos.x, qy - this.camPos.y, qz - this.camPos.z);
    const nearestDistSq = this.tmpClamped.lengthSq();

    const maxDistM = opts?.maxDistM;
    if (maxDistM !== undefined && nearestDistSq > maxDistM * maxDistM) {
      return false;
    }

    const nearKeepM = opts?.nearKeepM ?? 0;
    if (nearKeepM > 0 && nearestDistSq <= nearKeepM * nearKeepM) {
      return true;
    }

    return this.frustum.intersectsBox(this.tmpBox);
  }

  /** Fast 2D horizontal check for whether a point/sphere sits clearly behind the camera look plane. */
  public isBehindCameraXZ(cx: number, cz: number, radiusM = 0, marginM = 0.5): boolean {
    if (!this.ready) return false;
    const dx = cx - this.camPos.x;
    const dz = cz - this.camPos.z;
    const alongFwd = dx * this.fwdX + dz * this.fwdZ;
    return alongFwd < -(radiusM + marginM);
  }

  /** Computes a lower-is-better streaming priority (favors close objects directly ahead of view). */
  public computeStreamPriority(cx: number, cz: number): number {
    if (!this.ready) return 0;
    const dx = cx - this.camPos.x;
    const dz = cz - this.camPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return 0;
    const dot = (dx * this.fwdX + dz * this.fwdZ) / dist; // +1 dead ahead, -1 behind
    // Penalty factor: 0.65 dead-center ahead, ~1.5 peripheral
    const anglePenalty = 1.15 - dot * 0.5;
    return dist * anglePenalty;
  }
}

/**
 * Picks the highest-priority (lowest `priority` score) deferred assets to materialize this frame
 * without blowing the per-frame `budget` (eliminates frame drops while spinning the camera!).
 * Always permits at least 1 item if `candidates` is non-empty and `budget > 0` so heavy objects
 * (like a full car or the drift circuit) are never starved.
 */
export function selectLazyStreamBatch<T>(
  candidates: readonly LazyStreamCandidate<T>[],
  budget: number,
): T[] {
  if (candidates.length === 0 || budget <= 0) return [];
  const sorted = [...candidates].sort((a, b) => a.priority - b.priority);
  const picked: T[] = [];
  let spent = 0;
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    const cost = Math.max(1, c.cost);
    if (picked.length > 0 && spent + cost > budget) continue;
    picked.push(c.item);
    spent += cost;
    if (spent >= budget) break;
  }
  return picked;
}

export function buildViewCullingStats(
  visible: number,
  hiddenOutOfView: number,
  deferredUnloaded: number,
): ViewCullingStats {
  const total = visible + hiddenOutOfView + deferredUnloaded;
  const skippedPct = total > 0 ? Math.round(((hiddenOutOfView + deferredUnloaded) / total) * 100) : 0;
  return { visible, hiddenOutOfView, deferredUnloaded, total, skippedPct };
}
