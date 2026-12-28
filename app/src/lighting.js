// 4-point studio lighting rig and environment controls for Rocketbox Studio
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const LIGHTING_PRESETS = {
  studio: {
    label: 'Studio Balanced',
    bg: 0x141a22,
    ground: 0x1a222c,
    key: { color: 0xfff3e6, intensity: 2.2, pos: [1.5, 3.0, 2.5] },
    rim: { color: 0x8dc0d8, intensity: 1.4, pos: [-2.0, 2.5, -2.5] },
    fill: { color: 0xdde6ff, intensity: 0.8, pos: [-2.5, 1.5, 2.0] },
    hemi: { sky: 0xdde6ff, ground: 0x1a222c, intensity: 0.4 },
    env: 0.55,
  },
  warm: {
    label: 'Warm Sunset',
    bg: 0x221a17,
    ground: 0x2c221e,
    key: { color: 0xffd2a1, intensity: 2.5, pos: [2.0, 2.8, 2.2] },
    rim: { color: 0xffa366, intensity: 1.2, pos: [-2.2, 2.2, -2.5] },
    fill: { color: 0xffe6cc, intensity: 0.9, pos: [-2.0, 1.2, 2.0] },
    hemi: { sky: 0xffe6cc, ground: 0x2c221e, intensity: 0.45 },
    env: 0.5,
  },
  cool: {
    label: 'Cool Minimal',
    bg: 0x131820,
    ground: 0x1a202c,
    key: { color: 0xe4efff, intensity: 2.1, pos: [1.6, 3.0, 2.4] },
    rim: { color: 0x70b2ff, intensity: 1.8, pos: [-2.0, 2.5, -2.5] },
    fill: { color: 0xcfe0ff, intensity: 0.7, pos: [-2.5, 1.5, 1.8] },
    hemi: { sky: 0xcfe0ff, ground: 0x131820, intensity: 0.45 },
    env: 0.6,
  },
  dusk: {
    label: 'Dusk Noir',
    bg: 0x121017,
    ground: 0x1c1726,
    key: { color: 0xffb08a, intensity: 1.6, pos: [1.8, 2.5, 2.0] },
    rim: { color: 0x9d7fff, intensity: 2.2, pos: [-2.2, 2.2, -2.5] },
    fill: { color: 0x5a4878, intensity: 0.5, pos: [-2.0, 1.2, 2.0] },
    hemi: { sky: 0x8f8fd0, ground: 0x121017, intensity: 0.3 },
    env: 0.35,
  },
  dramatic: {
    label: 'Dramatic High-Contrast',
    bg: 0x0d0e12,
    ground: 0x161820,
    key: { color: 0xffffff, intensity: 3.2, pos: [3.0, 2.5, 1.2] },
    rim: { color: 0x66c2ff, intensity: 2.5, pos: [-3.0, 2.0, -2.0] },
    fill: { color: 0x222233, intensity: 0.2, pos: [-2.0, 1.0, 2.0] },
    hemi: { sky: 0x444455, ground: 0x050508, intensity: 0.2 },
    env: 0.2,
  },
  flat: {
    label: 'Neutral Flat',
    bg: 0x1b1f26,
    ground: 0x242a34,
    key: { color: 0xffffff, intensity: 1.5, pos: [0.0, 3.0, 3.0] },
    rim: { color: 0xffffff, intensity: 0.8, pos: [0.0, 3.0, -3.0] },
    fill: { color: 0xffffff, intensity: 1.0, pos: [-2.0, 1.5, 2.0] },
    hemi: { sky: 0xffffff, ground: 0x666666, intensity: 0.8 },
    env: 0.8,
  },
};

export const BACKDROPS = {
  Mist: ['#f2f4f4', '#c9ced3', '#8c949e'],
  Sand: ['#fff5df', '#d4c3b0', '#988673'],
  Rose: ['#fff1f4', '#d8c2c8', '#a08f9c'],
  Sky: ['#ebfaff', '#afc9df', '#70869e'],
  Sage: ['#f0f3e8', '#bacdc4', '#738a84'],
  Ink: ['#4b5360', '#262f3b', '#101620'],
};

export class LightingManager {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    this.preset = 'studio';
    this.rotationAngle = 0; // degrees
    this.shadowsEnabled = true;

    // Lights group to rotate around center
    this.lightRig = new THREE.Group();
    this.scene.add(this.lightRig);

    // Key Directional Light
    this.keyLight = new THREE.DirectionalLight();
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 10;
    this.keyLight.shadow.camera.left = -1.8;
    this.keyLight.shadow.camera.right = 1.8;
    this.keyLight.shadow.camera.top = 2.2;
    this.keyLight.shadow.camera.bottom = -0.4;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;
    this.lightRig.add(this.keyLight);

    // Rim Back Light
    this.rimLight = new THREE.DirectionalLight();
    this.lightRig.add(this.rimLight);

    // Soft Front Fill Light
    this.fillLight = new THREE.DirectionalLight();
    this.lightRig.add(this.fillLight);

    // Hemisphere Ambient Light
    this.hemiLight = new THREE.HemisphereLight();
    this.scene.add(this.hemiLight);

    // Ground shadow receiver
    this.ground = new THREE.Mesh(
      new THREE.CircleGeometry(2.0, 64),
      new THREE.ShadowMaterial({ opacity: 0.21, color: 0x151925 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.ground.position.y = -0.001; // avoid z-fighting with feet
    this.scene.add(this.ground);

    // Setup Room Environment HDR
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envMapTexture = pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = this.envMapTexture;
    room.dispose();
    pmrem.dispose();

    this.applyPreset(this.preset);
    this.setBackdrop('Mist');
  }

  setBackdrop(name) {
    if (!Object.hasOwn(BACKDROPS, name)) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(512, 525, 0, 512, 525, 765);
    BACKDROPS[name].forEach((color, i) => gradient.addColorStop(i / 2, color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1024, 1024);
    const floor = ctx.createLinearGradient(0, 760, 0, 1024);
    floor.addColorStop(0, '#ffffff00');
    floor.addColorStop(0.55, '#ffffff29');
    floor.addColorStop(1, '#ffffff13');
    ctx.fillStyle = floor;
    ctx.fillRect(0, 760, 1024, 264);
    this.background?.dispose();
    this.background = new THREE.CanvasTexture(canvas);
    this.background.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = this.background;
    this.backdrop = name;
    this.renderer.domElement.parentElement?.parentElement?.style.setProperty('--studio-edge', BACKDROPS[name][2]);
  }
  applyPreset(presetId) {
    const config = LIGHTING_PRESETS[presetId] ?? LIGHTING_PRESETS.studio;
    this.preset = presetId;

    this.keyLight.color.setHex(config.key.color);
    this.keyLight.intensity = config.key.intensity;
    this.keyLight.position.set(...config.key.pos);

    this.rimLight.color.setHex(config.rim.color);
    this.rimLight.intensity = config.rim.intensity;
    this.rimLight.position.set(...config.rim.pos);

    this.fillLight.color.setHex(config.fill.color);
    this.fillLight.intensity = config.fill.intensity;
    this.fillLight.position.set(...config.fill.pos);

    this.hemiLight.color.setHex(config.hemi.sky);
    this.hemiLight.groundColor.setHex(config.hemi.ground);
    this.hemiLight.intensity = config.hemi.intensity;

    this.scene.environmentIntensity = config.env;
  }

  setRotation(angleDegrees) {
    this.rotationAngle = angleDegrees;
    const rad = (angleDegrees * Math.PI) / 180;
    this.lightRig.rotation.y = rad;
  }

  setKeyIntensity(val) {
    this.keyLight.intensity = val;
  }

  setRimIntensity(val) {
    this.rimLight.intensity = val;
  }

  setEnvIntensity(val) {
    this.scene.environmentIntensity = val;
  }

  setShadows(enabled) {
    this.shadowsEnabled = enabled;
    this.keyLight.castShadow = enabled;
    this.renderer.shadowMap.enabled = enabled;
    this.ground.visible = enabled;
  }
}
