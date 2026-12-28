// Emotion and expression presets for Rocketbox Studio

export const EXPRESSION_PRESETS = [
  {
    id: 'neutral',
    label: 'Neutral',
    description: 'Relaxed resting facial expression',
    icon: '😐',
    morphs: {},
  },
  {
    id: 'smile',
    label: 'Smile / Happy',
    description: 'Warm, natural smile with eye crinkle',
    icon: '😊',
    morphs: {
      AK_44_MouthSmileLeft: 0.85,
      AK_45_MouthSmileRight: 0.85,
      AK_07_CheekSquintLeft: 0.5,
      AK_08_CheekSquintRight: 0.5,
      AK_19_EyeSquintLeft: 0.35,
      AK_20_EyeSquintRight: 0.35,
      AK_28_MouthDimpleLeft: 0.25,
      AK_29_MouthDimpleRight: 0.25,
    },
  },
  {
    id: 'sad',
    label: 'Sad',
    description: 'Melancholic expression with turned-down mouth corners and raised inner brows',
    icon: '😢',
    morphs: {
      AK_30_MouthFrownLeft: 0.75,
      AK_31_MouthFrownRight: 0.75,
      AK_03_BrowInnerUp: 0.8,
      AK_01_BrowDownLeft: 0.2,
      AK_02_BrowDownRight: 0.2,
      AK_42_MouthShrugLower: 0.4,
    },
  },
  {
    id: 'angry',
    label: 'Angry',
    description: 'Furrowed brow, tensed jaw and lips',
    icon: '😠',
    morphs: {
      AK_01_BrowDownLeft: 0.9,
      AK_02_BrowDownRight: 0.9,
      AK_50_NoseSneerLeft: 0.6,
      AK_51_NoseSneerRight: 0.6,
      AK_36_MouthPressLeft: 0.5,
      AK_37_MouthPressRight: 0.5,
      AK_19_EyeSquintLeft: 0.4,
      AK_20_EyeSquintRight: 0.4,
    },
  },
  {
    id: 'surprised',
    label: 'Surprised',
    description: 'Wide open eyes, high raised brows and open jaw',
    icon: '😲',
    morphs: {
      AK_03_BrowInnerUp: 0.9,
      AK_04_BrowOuterUpLeft: 0.85,
      AK_05_BrowOuterUpRight: 0.85,
      AK_21_EyeWideLeft: 0.85,
      AK_22_EyeWideRight: 0.85,
      AK_25_JawOpen: 0.65,
      AK_32_MouthFunnel: 0.45,
    },
  },
  {
    id: 'disgusted',
    label: 'Disgusted',
    description: 'Wrinkled nose, raised upper lip, lowered brows',
    icon: '🤢',
    morphs: {
      AK_50_NoseSneerLeft: 0.95,
      AK_51_NoseSneerRight: 0.95,
      AK_48_MouthUpperUpLeft: 0.7,
      AK_49_MouthUpperUpRight: 0.7,
      AK_01_BrowDownLeft: 0.5,
      AK_02_BrowDownRight: 0.5,
      AK_30_MouthFrownLeft: 0.5,
      AK_31_MouthFrownRight: 0.5,
    },
  },
  {
    id: 'fearful',
    label: 'Fearful',
    description: 'Wide tense eyes, pulled lips, high inner brows',
    icon: '😨',
    morphs: {
      AK_03_BrowInnerUp: 0.85,
      AK_21_EyeWideLeft: 0.9,
      AK_22_EyeWideRight: 0.9,
      AK_46_MouthStretchLeft: 0.7,
      AK_47_MouthStretchRight: 0.7,
      AK_25_JawOpen: 0.35,
    },
  },
  {
    id: 'smirk',
    label: 'Smirk / Playful',
    description: 'Asymmetric subtle smile with one raised brow',
    icon: '😏',
    morphs: {
      AK_45_MouthSmileRight: 0.8,
      AK_29_MouthDimpleRight: 0.6,
      AK_05_BrowOuterUpRight: 0.7,
      AK_20_EyeSquintRight: 0.35,
    },
  },
  {
    id: 'wink',
    label: 'Wink',
    description: 'Left eye wink with friendly smile',
    icon: '😉',
    morphs: {
      AK_09_EyeBlinkLeft: 1.0,
      AK_07_CheekSquintLeft: 0.65,
      AK_44_MouthSmileLeft: 0.65,
      AK_45_MouthSmileRight: 0.45,
    },
  },
  {
    id: 'skeptical',
    label: 'Skeptical / Puzzled',
    description: 'Raised one brow, asymmetric mouth pull',
    icon: '🤨',
    morphs: {
      AK_04_BrowOuterUpLeft: 0.9,
      AK_02_BrowDownRight: 0.75,
      AK_33_MouthLeft: 0.5,
      AK_36_MouthPressLeft: 0.4,
    },
  },
  {
    id: 'talking',
    label: 'Singing / Vowel O',
    description: 'Rounded open lips vocalizing',
    icon: '🗣️',
    morphs: {
      AA_VI_13_O: 0.85,
      AK_25_JawOpen: 0.45,
      AK_38_MouthPucker: 0.55,
    },
  },
  {
    id: 'shocked',
    label: 'Shocked / Scream',
    description: 'Extreme open jaw and wide eyes',
    icon: '😱',
    morphs: {
      AK_21_EyeWideLeft: 1.0,
      AK_22_EyeWideRight: 1.0,
      AK_25_JawOpen: 1.0,
      AK_32_MouthFunnel: 0.8,
      AK_03_BrowInnerUp: 1.0,
    },
  },
];

/**
 * Applies an expression preset to the avatar with an optional intensity factor.
 */
export function applyExpressionPreset(avatar, presetId, intensity = 1.0, existingWeights = new Map()) {
  if (!avatar) return;
  const preset = EXPRESSION_PRESETS.find((p) => p.id === presetId);
  if (!preset) return;

  // Clear existing ARKit morphs
  for (const name of avatar.morphs.keys()) {
    if (name.startsWith('AK_') || name.startsWith('AA_VI_')) {
      avatar.setMorph(name, 0);
      existingWeights.delete(name);
    }
  }

  // Set the preset morphs
  for (const [name, targetWeight] of Object.entries(preset.morphs)) {
    const finalWeight = Math.min(1.0, Math.max(0.0, targetWeight * intensity));
    if (!avatar.setMorph(name, finalWeight)) continue;
    if (finalWeight > 0) {
      existingWeights.set(name, finalWeight);
    }
  }
}
