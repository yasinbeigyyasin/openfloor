import * as THREE from 'three';

export interface TimewarpStats {
  enabled: boolean;
  supported: boolean;
  fullFrames: number;
  generatedFrames: number;
  lastFrameWasGenerated: boolean;
}

/**
 * Pure decision helper deciding whether the current frame can safely be synthesized via
 * depth-reprojection Timewarp (2x frame generation) without visual stretching or ghosting.
 */
export function shouldReprojectFrame(opts: {
  enabled: boolean;
  hasValidHistory: boolean;
  lastWasGenerated: boolean;
  buildMode: boolean;
  angleDeltaRad: number;
  posDeltaM: number;
  fovChanged: boolean;
  sizeChanged: boolean;
}): boolean {
  if (!opts.enabled || !opts.hasValidHistory || opts.buildMode) return false;
  // Strict 2x cadence: alternate Full -> Generated -> Full -> Generated
  if (opts.lastWasGenerated) return false;
  if (opts.fovChanged || opts.sizeChanged) return false;
  // Discontinuity guards: sudden flick-turns (> 13°) or teleports (> 0.45m) trigger an immediate full render
  if (opts.angleDeltaRad > 0.227) return false;
  if (opts.posDeltaM > 0.45) return false;
  return true;
}

/**
 * Camera Timewarp / Depth-Reprojection Frame Generation (VR ASW-style 2x FPS booster for WebGL2):
 * - Even frames: renders the full 3D scene into a color + DepthTexture target (with subtle 4.5% FOV
 *   overscan so fast mouse/touch turns reveal real rendered pixels instead of black borders!), then blits.
 * - Odd frames: SKIPS `renderer.render(scene, camera)` completely and synthesizes an intermediate frame
 *   at the exact live camera orientation & position in ~0.25ms using a 1-triangle fullscreen depth-warp shader!
 *   Adds ZERO extra input latency while nearly doubling display fluidity on GPU-bound devices.
 */
export class CameraTimewarpFG {
  private enabled = false;
  private supported = true;
  private rt: THREE.WebGLRenderTarget | null = null;
  private rtW = 0;
  private rtH = 0;
  private hasHistory = false;
  private lastWasGenerated = false;
  private fullFrames = 0;
  private generatedFrames = 0;

  private readonly prevCamPos = new THREE.Vector3();
  private readonly prevCamQuat = new THREE.Quaternion();
  private readonly prevViewProj = new THREE.Matrix4();
  private readonly prevRotViewProj = new THREE.Matrix4();
  private readonly prevFovState = { fov: 0, aspect: 0, near: 0, far: 0 };

  private readonly tmpCurVP = new THREE.Matrix4();
  private readonly tmpInvCurVP = new THREE.Matrix4();
  private readonly tmpReproj = new THREE.Matrix4();
  private readonly tmpRotMat = new THREE.Matrix4();
  private readonly tmpInvCurRotVP = new THREE.Matrix4();
  private readonly tmpRotReproj = new THREE.Matrix4();
  private readonly tmpSize = new THREE.Vector2();

  private readonly postScene = new THREE.Scene();
  private readonly postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blitMat: THREE.ShaderMaterial;
  private readonly warpMat: THREE.ShaderMaterial;
  private readonly triMesh: THREE.Mesh;

  /** Slight FOV overscan (4.5%) rendered on full frames so reprojected camera edges stay filled with real pixels. */
  private static readonly OVERSCAN_SCALE = 1.045;

  constructor(renderer: THREE.WebGLRenderer) {
    const isWebGL2 = renderer.capabilities.isWebGL2;
    const hasDepthTex = isWebGL2 || Boolean(renderer.extensions.get('WEBGL_depth_texture'));
    this.supported = hasDepthTex;

    // Single fullscreen triangle covering NDC [-1, 1] with zero diagonal seam
    const triGeo = new THREE.BufferGeometry();
    triGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    triGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

    const vertSrc = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    // Direct blit for full frames (crops out the 4.5% overscan margin & runs scene ACESFilmic + sRGB output!)
    this.blitMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null },
        uCropScale: { value: 1 / CameraTimewarpFG.OVERSCAN_SCALE },
      },
      vertexShader: vertSrc,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tColor;
        uniform float uCropScale;
        varying vec2 vUv;
        void main() {
          vec2 uv = (vUv - 0.5) * uCropScale + 0.5;
          gl_FragColor = texture2D(tColor, clamp(uv, 0.0005, 0.9995));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    // Depth-guided 2-tap iterative reverse reprojection shader (~0.25ms on mobile GPUs!)
    this.warpMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uReproj: { value: new THREE.Matrix4() },
        uRotReproj: { value: new THREE.Matrix4() },
      },
      vertexShader: vertSrc,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform mat4 uReproj;
        uniform mat4 uRotReproj;
        varying vec2 vUv;

        vec2 projectRot(vec2 uv) {
          vec4 ndc = vec4(uv * 2.0 - 1.0, 0.9999, 1.0);
          vec4 prev = uRotReproj * ndc;
          return (prev.xy / max(prev.w, 1e-5)) * 0.5 + 0.5;
        }

        vec2 projectWithDepth(vec2 uv, float d) {
          vec4 ndc = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          vec4 prev = uReproj * ndc;
          return (prev.xy / max(prev.w, 1e-5)) * 0.5 + 0.5;
        }

        void main() {
          // Step 1: initial rotation-warped lookup to fetch a very close depth estimate
          vec2 rotUv = projectRot(vUv);
          vec2 clampedRot = clamp(rotUv, 0.001, 0.999);
          float d0 = texture2D(tDepth, clampedRot).r;

          // Sky / far horizon: pure rotational reprojection is mathematically exact!
          if (d0 >= 0.99985) {
            gl_FragColor = texture2D(tColor, clampedRot);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }

          // Step 2: refine UV with depth-aware parallax (handles walking & driving motion smoothly!)
          vec2 uv1 = projectWithDepth(vUv, d0);
          vec2 c1 = clamp(uv1, 0.001, 0.999);
          float d1 = texture2D(tDepth, c1).r;
          // Prefer closer foreground depth when crossing an edge to avoid background bleed
          float dBest = min(d0, d1);
          vec2 uv2 = projectWithDepth(vUv, mix(d1, dBest, 0.55));
          vec2 finalUv = clamp(uv2, 0.001, 0.999);

          gl_FragColor = texture2D(tColor, finalUv);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.triMesh = new THREE.Mesh(triGeo, this.blitMat);
    this.triMesh.frustumCulled = false;
    this.postScene.add(this.triMesh);
  }

  public setEnabled(val: boolean) {
    if (this.enabled === val) return;
    this.enabled = val;
    this.hasHistory = false;
    this.lastWasGenerated = false;
    if (!val && this.rt) {
      // Free VRAM immediately when user switches Frame Generation off
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
      this.rt = null;
      this.rtW = 0;
      this.rtH = 0;
    }
  }

  public isEnabled(): boolean {
    return this.enabled && this.supported;
  }

  public invalidate() {
    this.hasHistory = false;
    this.lastWasGenerated = false;
  }

  public getStats(): TimewarpStats {
    return {
      enabled: this.enabled,
      supported: this.supported,
      fullFrames: this.fullFrames,
      generatedFrames: this.generatedFrames,
      lastFrameWasGenerated: this.lastWasGenerated,
    };
  }

  private ensureTarget(w: number, h: number): boolean {
    const tw = Math.max(16, Math.round(w));
    const th = Math.max(16, Math.round(h));
    if (this.rt && this.rtW === tw && this.rtH === th) return false;
    if (this.rt) {
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
      this.rt = null;
    }
    try {
      const depthTex = new THREE.DepthTexture(tw, th);
      depthTex.type = THREE.UnsignedIntType;
      depthTex.format = THREE.DepthFormat;
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      const rt = new THREE.WebGLRenderTarget(tw, th, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: THREE.HalfFloatType,
        depthBuffer: true,
        stencilBuffer: false,
        depthTexture: depthTex,
      });
      rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
      this.rt = rt;
      this.rtW = tw;
      this.rtH = th;
      this.hasHistory = false;
      return true;
    } catch {
      this.supported = false;
      this.rt = null;
      return false;
    }
  }

  /**
   * Renders the scene directly (when disabled/unsupported), or runs full+depth / timewarp-reprojected
   * alternating frames when enabled. Returns `true` if this frame was generated via Timewarp.
   */
  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    buildMode: boolean,
  ): boolean {
    if (!this.enabled || !this.supported || buildMode) {
      this.lastWasGenerated = false;
      this.hasHistory = false;
      this.fullFrames++;
      renderer.render(scene, camera);
      return false;
    }

    renderer.getDrawingBufferSize(this.tmpSize);
    if (this.tmpSize.x < 16 || this.tmpSize.y < 16) {
      renderer.render(scene, camera);
      return false;
    }

    const sizeChanged = this.ensureTarget(this.tmpSize.x, this.tmpSize.y);
    if (!this.rt || !this.supported) {
      renderer.render(scene, camera);
      return false;
    }

    camera.updateMatrixWorld(true);
    const angleDeltaRad = this.hasHistory ? camera.quaternion.angleTo(this.prevCamQuat) : 99;
    const posDeltaM = this.hasHistory ? camera.position.distanceTo(this.prevCamPos) : 99;
    const fovChanged =
      !this.hasHistory ||
      Math.abs(camera.fov - this.prevFovState.fov) > 0.05 ||
      Math.abs(camera.aspect - this.prevFovState.aspect) > 0.002 ||
      Math.abs(camera.near - this.prevFovState.near) > 0.001 ||
      Math.abs(camera.far - this.prevFovState.far) > 1;

    const doWarp = shouldReprojectFrame({
      enabled: this.enabled,
      hasValidHistory: this.hasHistory,
      lastWasGenerated: this.lastWasGenerated,
      buildMode,
      angleDeltaRad,
      posDeltaM,
      fovChanged,
      sizeChanged,
    });

    const prevAutoClear = renderer.autoClear;

    if (doWarp) {
      // GENERATED FRAME (~0.25ms): depth-reproject previous overscanned render into the LIVE camera matrix!
      this.tmpCurVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.tmpInvCurVP.copy(this.tmpCurVP).invert();
      this.tmpReproj.multiplyMatrices(this.prevViewProj, this.tmpInvCurVP);

      // Pure rotational matrix (translation stripped) for artifact-free infinite sky/clouds
      this.tmpRotMat.copy(camera.matrixWorldInverse);
      this.tmpRotMat.elements[12] = 0;
      this.tmpRotMat.elements[13] = 0;
      this.tmpRotMat.elements[14] = 0;
      this.tmpInvCurRotVP.multiplyMatrices(camera.projectionMatrix, this.tmpRotMat).invert();
      this.tmpRotReproj.multiplyMatrices(this.prevRotViewProj, this.tmpInvCurRotVP);

      this.warpMat.uniforms.tColor.value = this.rt.texture;
      this.warpMat.uniforms.tDepth.value = this.rt.depthTexture;
      (this.warpMat.uniforms.uReproj.value as THREE.Matrix4).copy(this.tmpReproj);
      (this.warpMat.uniforms.uRotReproj.value as THREE.Matrix4).copy(this.tmpRotReproj);
      this.triMesh.material = this.warpMat;

      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.render(this.postScene, this.postCam);
      renderer.autoClear = prevAutoClear;

      this.lastWasGenerated = true;
      this.generatedFrames++;
      return true;
    }

    // FULL FRAME: render with subtle 4.5% wider FOV overscan into linear HDR color+depth target, then crop-blit
    const origFov = camera.fov;
    const overscanFov =
      2 *
      Math.atan(Math.tan((origFov * Math.PI) / 360) * CameraTimewarpFG.OVERSCAN_SCALE) *
      (180 / Math.PI);
    camera.fov = Math.min(115, overscanFov);
    camera.updateProjectionMatrix();

    renderer.setRenderTarget(this.rt);
    renderer.render(scene, camera);

    // Record exact overscanned matrices for the upcoming generated frame
    this.prevCamPos.copy(camera.position);
    this.prevCamQuat.copy(camera.quaternion);
    this.prevViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.tmpRotMat.copy(camera.matrixWorldInverse);
    this.tmpRotMat.elements[12] = 0;
    this.tmpRotMat.elements[13] = 0;
    this.tmpRotMat.elements[14] = 0;
    this.prevRotViewProj.multiplyMatrices(camera.projectionMatrix, this.tmpRotMat);

    // Restore original exact camera FOV before exiting
    camera.fov = origFov;
    camera.updateProjectionMatrix();
    this.prevFovState.fov = origFov;
    this.prevFovState.aspect = camera.aspect;
    this.prevFovState.near = camera.near;
    this.prevFovState.far = camera.far;

    // Crop-blit the center exact-FOV region cleanly onto the main framebuffer with ACESFilmic + sRGB output
    this.blitMat.uniforms.tColor.value = this.rt.texture;
    this.triMesh.material = this.blitMat;
    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    renderer.render(this.postScene, this.postCam);
    renderer.autoClear = prevAutoClear;

    this.hasHistory = true;
    this.lastWasGenerated = false;
    this.fullFrames++;
    return false;
  }

  public dispose() {
    if (this.rt) {
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
      this.rt = null;
    }
    this.triMesh.geometry.dispose();
    this.blitMat.dispose();
    this.warpMat.dispose();
  }
}
