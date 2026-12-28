// Shading, clay sculpt materials, and appearance controls for Rocketbox Studio
import * as THREE from 'three';

export const CLAY_PALETTES = [
  { id: 'terracotta', label: 'Terracotta', color: '#c87a55', roughness: 0.82 },
  { id: 'plaster', label: "Sculptor's Plaster", color: '#e4ddd3', roughness: 0.75 },
  { id: 'classic', label: 'Classic Clay', color: '#bc8a68', roughness: 0.8 },
  { id: 'dark_slate', label: 'Dark Slate', color: '#3d4450', roughness: 0.7 },
  { id: 'warm_sand', label: 'Warm Sand', color: '#d5b58a', roughness: 0.8 },
  { id: 'marble', label: 'White Marble', color: '#f3f4f6', roughness: 0.45 },
];

export class MaterialManager {
  constructor() {
    this.mode = 'skin'; // 'clay' | 'skin' | 'wireframe' | 'normals'
    this.clayColor = '#c87a55';
    this.clayRoughness = 0.8;
    this.clayMetalness = 0.02;

    this.outfit = '#ffffff';
    this.skinTint = '#ffffff';
    this.roughnessFactor = 1.0;
    this.metalnessFactor = 1.0;
    this.hairAlphaTest = 0.02;

    // Cache original materials per mesh: mesh -> Material | Material[]
    this.originalMaterials = new Map();
    // Cache created clay materials per mesh: mesh -> MeshStandardMaterial
    this.clayMaterials = new Map();
    this.wireframeMaterials = new Map();
    this.normalMaterials = new Map();

    this.currentAvatar = null;
  }

  release() {
    this.applyMode('skin');
    for (const cache of [this.clayMaterials, this.normalMaterials, this.wireframeMaterials])
      for (const mat of cache.values()) mat.dispose();
  }

  setAvatar(avatar) {
    this.currentAvatar = avatar;
    this.originalMaterials.clear();
    this.clayMaterials.clear();
    this.wireframeMaterials.clear();
    this.normalMaterials.clear();

    if (!avatar?.scene) return;

    avatar.scene.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        this.originalMaterials.set(obj, obj.material);

        // Alpha-test tweak on original transparent hair/lashes
        if (obj.material.transparent) {
          obj.material.alphaTest = this.hairAlphaTest;
          obj.renderOrder = 1;
        }

        // Create specialized clay material cloned for skinning
        const clayMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(this.clayColor),
          roughness: this.clayRoughness,
          metalness: this.clayMetalness,
          flatShading: false,
        });

        const wireMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(0x384553),
          wireframe: true,
          roughness: 0.9,
        });

        const normMat = new THREE.MeshNormalMaterial({
          flatShading: false,
        });

        if (obj.material.transparent && obj.material.map) {
          clayMat.map = obj.material.map;
          clayMat.side = obj.material.side;
          clayMat.alphaTest = 0.35;
          clayMat.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <map_fragment>',
              'diffuseColor.a *= texture2D(map, vMapUv).a;',
            );
          };
        }
        this.clayMaterials.set(obj, clayMat);
        this.wireframeMaterials.set(obj, wireMat);
        this.normalMaterials.set(obj, normMat);
      }
    });

    this.setOutfit(this.outfit);
    this.applyMode(this.mode);
  }

  setMode(mode) {
    this.mode = mode;
    this.applyMode(mode);
  }

  setClayColor(colorHex, roughness = this.clayRoughness) {
    this.clayColor = colorHex;
    this.clayRoughness = roughness;

    for (const mat of this.clayMaterials.values()) {
      mat.color.set(colorHex);
      mat.roughness = roughness;
    }
  }

  setOutfit(color) {
    this.outfit = color;
    for (const material of this.originalMaterials.values()) {
      if (/body|cloth|shirt|pants|jacket/i.test(material.name)) material.color.set(color);
    }
  }

  setSkinTint(colorHex) {
    this.skinTint = colorHex;
    const tintColor = new THREE.Color(colorHex);
    for (const [mesh, origMat] of this.originalMaterials.entries()) {
      if (/head|skin/i.test(origMat.name) && origMat.color) {
        origMat.color.copy(tintColor);
      }
    }
  }

  setRoughnessFactor(factor) {
    this.roughnessFactor = factor;
    for (const origMat of this.originalMaterials.values()) {
      if (origMat.roughness !== undefined) {
        origMat.roughness = Math.min(1.0, Math.max(0.0, factor));
      }
    }
  }

  setHairAlphaTest(threshold) {
    this.hairAlphaTest = threshold;
    for (const [mesh, origMat] of this.originalMaterials.entries()) {
      if (origMat.transparent) {
        origMat.alphaTest = threshold;
        origMat.needsUpdate = true;
      }
    }
  }

  applyMode(mode) {
    if (!this.currentAvatar) return;

    this.currentAvatar.scene.traverse((obj) => {
      if (!obj.isMesh) return;

      if (mode === 'clay') {
        const mat = this.clayMaterials.get(obj);
        if (mat) {
          mat.color.set(this.clayColor);
          mat.roughness = this.clayRoughness;
          mat.metalness = this.clayMetalness;
          obj.material = mat;
        }
      } else if (mode === 'skin') {
        const orig = this.originalMaterials.get(obj);
        if (orig) {
          obj.material = orig;
        }
      } else if (mode === 'wireframe') {
        const wire = this.wireframeMaterials.get(obj);
        if (wire) obj.material = wire;
      } else if (mode === 'normals') {
        const norm = this.normalMaterials.get(obj);
        if (norm) obj.material = norm;
      }
    });
  }
}
