import { models } from './paths.js';
import { bindIdentity } from './identity.js';
// Core 3D studio viewport, camera framing, scene management and avatar loader
import { loadAvatar } from 'rocketbox-threejs';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LightingManager } from './lighting.js';
import { MaterialManager } from './materials.js';
import { TalkSimulator } from './morphs.js';
import { AnimationManager, applyPosePreset, setJointAngle } from './posing.js';
import { DEFAULT_PROPORTIONS, applyProportions } from './proportions.js';

export const FRAMING_MODES = {
  face: { label: 'Face', targetOffset: 0.12, camOffset: [0.08, -0.06, 0.65], fov: 32 },
  bust: { label: 'Bust', targetOffset: 0.32, camOffset: [0.15, -0.05, 1.25], fov: 34 },
  body: { label: 'Body', targetOffset: 0.52, camOffset: [0.55, 0.15, 3.2], fov: 38 },
};

export class Studio {
  constructor(canvasContainer) {
    this.container = canvasContainer;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.5 : 2),
    );

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // Scene
    this.scene = new THREE.Scene();
    this.renderer.currentScene = this.scene;

    // Camera
    const aspect = w > 0 && h > 0 ? w / h : 1.33;
    this.camera = new THREE.PerspectiveCamera(35, aspect, 0.05, 50);
    this.camera.position.set(0.2, 1.55, 1.2);
    this.renderer.currentCamera = this.camera;

    // Orbit Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.target.set(0, 1.5, 0);
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 12.0;
    this.controls.maxPolarAngle = Math.PI / 2 + 0.05; // allow looking slightly up from ground

    // Subsystems
    this.lighting = new LightingManager(this.scene, this.renderer);
    this.materials = new MaterialManager();
    this.posing = new AnimationManager();
    this.talkSimulator = new TalkSimulator(null);

    // Avatar state
    this.currentAvatar = null;
    this.currentMeta = null;
    this.currentLod = 'mid';
    this.currentFraming = 'body';
    this.currentAngle = 'front'; // 'front' | 'three_quarter' | 'profile' | 'back'
    this.morphWeights = new Map(); // morphName -> weight
    this.proportions = { ...DEFAULT_PROPORTIONS };
    this.expressionId = 'neutral';
    this.expressionAmount = 1;
    this.identity = {};

    // Clock
    this.clock = new THREE.Timer();

    // Resize handler
    this.handleResize = () => {
      if (!this.container) return;
      const curW = this.container.clientWidth;
      const curH = this.container.clientHeight;
      if (!curW || !curH || curW <= 0 || curH <= 0) return;
      this.camera.aspect = curW / curH;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(curW, curH);
    };
    window.addEventListener('resize', this.handleResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    // Start render loop
    this.animating = true;
    this.renderLoop = () => {
      if (!this.animating) return;
      requestAnimationFrame(this.renderLoop);

      this.clock.update();
      const delta = this.clock.getDelta();
      const now = performance.now() / 1000;

      this.controls.update();
      this.talkSimulator.update(now);
      this.posing.update(delta);

      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(this.renderLoop);
  }

  async loadAvatar(record, lod = 'mid', onProgress = null) {
    const avatarId = record.id;
    const avatar = await loadAvatar(
      { id: avatarId, lod, baseUrl: models },
      {
        castShadow: true,
        receiveShadow: true,
        onProgress: (e) => {
          if (e.lengthComputable) onProgress?.(e.loaded / e.total);
        },
      },
    );
    if (this.currentAvatar) {
      this.posing.stop(0);
      this.materials.release();
      this.currentAvatar.dispose();
    }
    this.currentMeta = record;
    this.currentLod = lod;
    this.currentAvatar = avatar;
    this.faceRig = bindIdentity(avatar);
    this.faceRig.apply(this.identity);
    this.scene.add(avatar.scene);

    // Initialize subsystems for loaded avatar
    this.materials.setAvatar(avatar);
    this.talkSimulator.setAvatar(avatar);
    await this.posing.attachAvatar(avatar, record.gender || 'female');

    // Re-apply preserved state
    this.applyAllMorphs();
    applyProportions(this.currentAvatar, this.proportions);

    // Frame camera on subject
    this.setFraming(this.currentFraming, this.currentAngle);

    // Ensure size is up to date
    this.handleResize();

    return avatar;
  }

  setMorph(name, weight) {
    if (!this.currentAvatar) return;
    if (weight === 0) {
      this.morphWeights.delete(name);
    } else {
      this.morphWeights.set(name, weight);
    }
    this.currentAvatar.setMorph(name, weight);
  }

  applyAllMorphs() {
    if (!this.currentAvatar) return;
    this.currentAvatar.resetMorphs();
    for (const [name, weight] of this.morphWeights) {
      this.currentAvatar.setMorph(name, weight);
    }
  }

  resetAllMorphs() {
    this.morphWeights.clear();
    if (this.currentAvatar) {
      this.currentAvatar.resetMorphs();
    }
  }

  setProportions(props) {
    this.proportions = { ...this.proportions, ...props };
    if (this.currentAvatar) {
      applyProportions(this.currentAvatar, this.proportions);
      this.setFraming(this.currentFraming);
    }
  }

  resetProportions() {
    this.proportions = { ...DEFAULT_PROPORTIONS };
    if (this.currentAvatar) {
      applyProportions(this.currentAvatar, this.proportions);
      this.setFraming(this.currentFraming);
    }
  }

  setFraming(mode = 'face', angle = this.currentAngle) {
    this.currentFraming = mode;
    this.currentAngle = angle;

    if (!this.currentAvatar) return;

    for (const mesh of this.currentAvatar.skinnedMeshes) mesh.boundingBox = null;
    const box = new THREE.Box3().setFromObject(this.currentAvatar.scene, true);

    const center = new THREE.Vector3();
    box.getCenter(center);

    const cfg = FRAMING_MODES[mode] || FRAMING_MODES.face;
    const head = this.currentAvatar.getBone('Bip01 Head')?.getWorldPosition(new THREE.Vector3()) ?? center;
    const targetY = mode === 'body' ? center.y : head.y + (mode === 'face' ? 0.075 : -0.1) * this.proportions.headScale;
    const targetX = mode === 'body' ? center.x : head.x;
    const targetZ = mode === 'body' ? center.z : head.z + 0.07;
    this.controls.target.set(targetX, targetY, targetZ);

    let angleRad = 0;
    if (angle === 'three_quarter') angleRad = Math.PI * 0.25;
    else if (angle === 'profile') angleRad = Math.PI * 0.5;
    else if (angle === 'back') angleRad = Math.PI;

    const size = box.getSize(new THREE.Vector3());
    const span =
      mode === 'body'
        ? Math.max(size.y, size.x / Math.min(1, this.camera.aspect)) *
          (matchMedia('(pointer:coarse)').matches ? 1.39 : 1.32)
        : (mode === 'face' ? 0.38 * this.proportions.headScale : 0.81) * Math.max(1, 0.8 / this.camera.aspect);
    const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(cfg.fov / 2)));
    this.camera.position.set(targetX + Math.sin(angleRad) * dist, targetY, targetZ + Math.cos(angleRad) * dist);
    this.presetDistance = dist;
    this.presetTarget = this.controls.target.clone();
    this.camera.fov = cfg.fov;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  resetCamera() {
    this.setFraming(this.currentFraming, 'front');
  }

  // Match the square guide's projection without changing the viewport camera.
  projectFace() {
    const head = this.currentAvatar?.getBone('Bip01 Head')?.getWorldPosition(new THREE.Vector3());
    if (!head) return;
    head.y += 0.075 * this.proportions.headScale;
    head.z += 0.07;
    this.camera.updateMatrixWorld();
    head.applyMatrix4(this.camera.matrixWorldInverse);
    if (head.z >= 0) return;
    const scale = this.camera.projectionMatrix.elements[5] / (-2 * head.z);
    return [0.5 + head.x * scale, 0.5 - head.y * scale, 0.12 * this.proportions.headScale * scale];
  }

  getPhotoFraming() {
    // OrbitControls changes distance and target independently of the preset.
    if (
      !this.presetTarget ||
      (Math.abs(this.controls.getDistance() / this.presetDistance - 1) < 0.001 &&
        this.controls.target.distanceTo(this.presetTarget) < 0.001)
    )
      return this.currentFraming;
    const face = this.projectFace();
    if (!face) return 'crop';
    const [x, y, radius] = face;
    if (x < 0 || x > 1 || y < 0 || y > 1) return 'crop';
    if (radius >= 0.205) return 'face';
    if (radius >= 0.105) return 'bust';
    const feet = ['L', 'R'].map((side) => this.currentAvatar.getBone('Bip01 ' + side + ' Foot'));
    const visible = feet.every((bone) => {
      if (!bone) return false;
      const foot = bone.getWorldPosition(new THREE.Vector3()).project(this.camera);
      return Math.abs(foot.x * this.camera.aspect) < 1 && Math.abs(foot.y) < 1 && Math.abs(foot.z) < 1;
    });
    return visible && y >= radius ? 'body' : 'crop';
  }

  capture(size, photo = false) {
    const r = this.renderer,
      ratio = r.getPixelRatio(),
      aspect = this.camera.aspect;
    const original = r.getSize(new THREE.Vector2());
    const ground = this.lighting.ground,
      visible = ground.visible,
      background = this.scene.background;
    try {
      r.setPixelRatio(1);
      r.setSize(size, size, false);
      this.camera.aspect = 1;
      this.camera.updateProjectionMatrix();
      ground.visible = false;
      if (!photo) this.scene.background = null;
      r.setClearAlpha(0);
      r.render(this.scene, this.camera);
      const face = this.projectFace();
      return { snapshot: r.domElement.toDataURL('image/png'), face };
    } finally {
      ground.visible = visible;
      this.scene.background = background;
      r.setPixelRatio(ratio);
      r.setSize(original.x, original.y);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  getStats() {
    if (!this.currentAvatar) return { triangles: 0, bones: 0, morphTargets: 0 };
    let tris = 0;
    let bones = this.currentAvatar.skeleton?.bones?.length ?? 0;
    let morphs = this.currentAvatar.morphs?.size ?? 0;

    this.currentAvatar.scene.traverse((o) => {
      if (o.isMesh && o.geometry) {
        tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      }
    });

    return {
      triangles: Math.round(tris),
      bones,
      morphTargets: morphs,
      activeMorphs: this.morphWeights.size,
    };
  }

  getStateSnapshot() {
    const morphsObj = {};
    for (const [k, v] of this.morphWeights.entries()) {
      morphsObj[k] = v;
    }

    return {
      avatarId: this.currentMeta?.id,
      lod: this.currentLod,
      expressionId: this.expressionId,
      expressionAmount: this.expressionAmount,
      identity: { ...this.identity },
      morphs: morphsObj,
      pose: this.posing.poseId,
      joints: structuredClone(this.posing.joints),
      camera: { position: this.camera.position.toArray(), target: this.controls.target.toArray() },
      proportions: { ...this.proportions },
      appearance: {
        hair: this.materials.hairAlphaTest,
        outfit: this.materials.outfit,
        mode: this.materials.mode,
        clayColor: this.materials.clayColor,
        clayRoughness: this.materials.clayRoughness,
        skinTint: this.materials.skinTint,
        roughness: this.materials.roughnessFactor,
      },
      lighting: {
        preset: this.lighting.preset,
        backdrop: this.lighting.backdrop,
        key: this.lighting.keyLight.intensity,
        rim: this.lighting.rimLight.intensity,
        env: this.scene.environmentIntensity,
        rotation: this.lighting.rotationAngle,
        shadows: this.lighting.shadowsEnabled,
      },
      framing: {
        mode: this.getPhotoFraming(),
        preset: this.currentFraming,
        angle: this.currentAngle,
      },
    };
  }

  restoreStateSnapshot(state) {
    if (!state) return;

    this.expressionId = state.expressionId ?? 'neutral';
    this.expressionAmount = state.expressionAmount ?? 1;
    this.identity = { ...state.identity };
    this.faceRig?.apply(this.identity);
    // Restore morphs
    this.morphWeights.clear();
    if (state.morphs) {
      for (const [k, v] of Object.entries(state.morphs)) {
        this.morphWeights.set(k, v);
      }
    }
    this.applyAllMorphs();

    // Restore proportions
    if (state.proportions) {
      this.setProportions(state.proportions);
    }

    applyPosePreset(this.currentAvatar, state.pose || 'rest', this.posing);
    for (const [bone, axes] of Object.entries(state.joints ?? {}))
      for (const [axis, value] of Object.entries(axes))
        setJointAngle(this.currentAvatar, bone, axis, value, this.posing);
    // Restore appearance
    if (state.appearance) {
      this.materials.setOutfit(state.appearance.outfit ?? '#ffffff');
      this.materials.setHairAlphaTest(state.appearance.hair ?? 0.02);
      if (state.appearance.clayColor) {
        this.materials.setClayColor(state.appearance.clayColor, state.appearance.clayRoughness);
      }
      if (state.appearance.skinTint) {
        this.materials.setSkinTint(state.appearance.skinTint);
      }
      if (state.appearance.mode) {
        this.materials.setMode(state.appearance.mode);
      }
    }

    // Restore lighting
    if (state.lighting) {
      this.lighting.setBackdrop(state.lighting.backdrop ?? 'Mist');
      if (state.lighting.preset) this.lighting.applyPreset(state.lighting.preset);
      if (state.lighting.key != null) this.lighting.setKeyIntensity(state.lighting.key);
      if (state.lighting.rim != null) this.lighting.setRimIntensity(state.lighting.rim);
      if (state.lighting.env != null) this.lighting.setEnvIntensity(state.lighting.env);
      if (state.lighting.rotation !== undefined) this.lighting.setRotation(state.lighting.rotation);
      if (state.lighting.shadows !== undefined) this.lighting.setShadows(state.lighting.shadows);
    }

    // Restore camera
    if (state.framing) {
      this.setFraming(state.framing.preset ?? state.framing.mode, state.framing.angle);
      if (state.camera) {
        this.camera.position.fromArray(state.camera.position);
        this.controls.target.fromArray(state.camera.target);
        this.controls.update();
      }
    }
  }

  dispose() {
    this.animating = false;
    window.removeEventListener('resize', this.handleResize);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.posing.stop(0);
    if (this.currentAvatar) {
      this.materials.release();
      this.currentAvatar.dispose();
    }
    this.clock.dispose();
    this.lighting.background?.dispose();
    this.renderer.dispose();
  }
}
