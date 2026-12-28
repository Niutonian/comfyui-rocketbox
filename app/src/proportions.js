// Parametric body proportions sculpting via bone transforms for Rocketbox Studio

export const DEFAULT_PROPORTIONS = {
  height: 1.0,
  build: 1.0,
  shoulders: 1.0,
  chestWidth: 1.0,
  chestDepth: 1.0,
  waistWidth: 1.0,
  hipsWidth: 1.0,
  armThickness: 1.0,
  armLength: 1.0,
  legThickness: 1.0,
  legLength: 1.0,
  neckScale: 1.0,
  headScale: 1.0,
};

export const PROPORTION_PRESETS = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Natural anatomically balanced proportions',
    values: { ...DEFAULT_PROPORTIONS },
  },
  {
    id: 'slender',
    label: 'Slender / Lean',
    description: 'Tall, elongated limbs with slender torso',
    values: {
      height: 1.06,
      build: 0.92,
      shoulders: 0.96,
      chestWidth: 0.94,
      chestDepth: 0.92,
      waistWidth: 0.9,
      hipsWidth: 0.92,
      armThickness: 0.92,
      armLength: 1.04,
      legThickness: 0.92,
      legLength: 1.06,
      neckScale: 1.02,
      headScale: 0.98,
    },
  },
  {
    id: 'athletic',
    label: 'Athletic / Heroic',
    description: 'Broad shoulders, pronounced chest and narrow waist (V-taper)',
    values: {
      height: 1.03,
      build: 1.1,
      shoulders: 1.14,
      chestWidth: 1.12,
      chestDepth: 1.08,
      waistWidth: 0.95,
      hipsWidth: 0.98,
      armThickness: 1.12,
      armLength: 1.02,
      legThickness: 1.08,
      legLength: 1.02,
      neckScale: 1.06,
      headScale: 0.97,
    },
  },
  {
    id: 'broad',
    label: 'Broad / Heavy',
    description: 'Sturdy, robust build with thick torso and limbs',
    values: {
      height: 0.98,
      build: 1.2,
      shoulders: 1.15,
      chestWidth: 1.18,
      chestDepth: 1.15,
      waistWidth: 1.18,
      hipsWidth: 1.16,
      armThickness: 1.18,
      armLength: 0.98,
      legThickness: 1.18,
      legLength: 0.98,
      neckScale: 1.12,
      headScale: 1.02,
    },
  },
  {
    id: 'petite',
    label: 'Petite / Compact',
    description: 'Compact frame with delicate proportions',
    values: {
      height: 0.93,
      build: 0.94,
      shoulders: 0.93,
      chestWidth: 0.94,
      chestDepth: 0.94,
      waistWidth: 0.92,
      hipsWidth: 0.94,
      armThickness: 0.93,
      armLength: 0.94,
      legThickness: 0.93,
      legLength: 0.94,
      neckScale: 0.96,
      headScale: 1.02,
    },
  },
];

/**
 * Applies parametric proportions to an avatar's skeleton and meshes.
 */
export function applyProportions(avatar, props) {
  if (!avatar || !avatar.scene) return;

  const p = { ...DEFAULT_PROPORTIONS, ...props };

  // Rocketbox bones run along local X. Torso depth is Y and width is Z.
  // Use ratios between adjacent sections so scales don't accumulate.
  const scale = (name, x, y, z) => avatar.getBone('Bip01 ' + name)?.scale.set(x, y, z);
  avatar.scene.scale.y = p.height;
  const hips = p.hipsWidth * p.build,
    waist = p.waistWidth * p.build;
  const chest = p.chestWidth * p.build,
    depth = p.chestDepth * p.build;
  scale('Pelvis', 1, p.build, hips);
  scale('Spine', 1, 1, waist / hips);
  scale('Spine1', 1, 1, 1);
  scale('Spine2', 1, depth / p.build, chest / waist);
  scale('Neck', 1, p.neckScale / depth, p.neckScale / chest);
  scale('Head', p.headScale, p.headScale / p.neckScale, p.headScale / p.neckScale);
  const arm = p.armThickness * p.build,
    leg = p.legThickness * p.build;
  for (const side of ['L ', 'R ']) {
    scale(side + 'Clavicle', p.shoulders / p.neckScale, 1 / p.neckScale, 1);
    scale(side + 'UpperArm', p.armLength / p.shoulders, arm, arm);
    scale(side + 'Forearm', 1, 1, 1);
    scale(side + 'Hand', 1 / p.armLength, 1 / arm, 1 / arm);
    scale(side + 'Thigh', p.legLength, leg / p.build, leg / waist);
    scale(side + 'Calf', 1, 1, 1);
    scale(side + 'Foot', 1 / p.legLength, 1 / leg, 1 / leg);
  }
  const thigh = avatar.getBone('Bip01 L Thigh');
  const foot = avatar.getBone('Bip01 L Foot');
  if (thigh && foot) {
    const length = foot.position.length() + foot.parent.position.length();
    avatar.scene.position.y = (p.legLength - 1) * length * p.height;
  }
  avatar.scene.updateMatrixWorld(true);
  for (const mesh of avatar.skinnedMeshes) mesh.boundingBox = null;
}
