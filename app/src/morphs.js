// Facial blendshape classification, labels, and talk animation loop

export const MORPH_SECTIONS = [
  {
    id: 'visemes',
    title: 'Visemes (Speech Shapes)',
    icon: 'mouth',
    filter: (name) => name.startsWith('AA_VI_'),
  },
  {
    id: 'arkit_brow',
    title: 'ARKit · Eyebrows',
    icon: 'brow',
    filter: (name) => name.startsWith('AK_') && /Brow/i.test(name),
  },
  {
    id: 'arkit_eyes',
    title: 'ARKit · Eyes & Gaze',
    icon: 'eye',
    filter: (name) => name.startsWith('AK_') && /Eye/i.test(name),
  },
  {
    id: 'arkit_nose_cheek',
    title: 'ARKit · Nose & Cheeks',
    icon: 'nose',
    filter: (name) => name.startsWith('AK_') && /(Nose|Cheek)/i.test(name),
  },
  {
    id: 'arkit_jaw',
    title: 'ARKit · Jaw',
    icon: 'jaw',
    filter: (name) => name.startsWith('AK_') && /Jaw/i.test(name),
  },
  {
    id: 'arkit_mouth',
    title: 'ARKit · Mouth & Lips',
    icon: 'lips',
    filter: (name) => name.startsWith('AK_') && /(Mouth|Tongue)/i.test(name),
  },
  {
    id: 'action_units',
    title: 'FACS Action Units',
    icon: 'facs',
    filter: (name) => name.startsWith('AU_'),
  },
  {
    id: 'emotional_shapes',
    title: 'Emotion & Head Morphs',
    icon: 'emotion',
    filter: (name) => /^(SR|HB)_/.test(name),
  },
  {
    id: 'other',
    title: 'Other Morphs',
    icon: 'more',
    filter: (name) =>
      !name.startsWith('AA_VI_') && !name.startsWith('AK_') && !name.startsWith('AU_') && !/^(SR|HB)_/.test(name),
  },
];

export function friendlyMorphLabel(rawName) {
  // Strip prefixes
  let label = rawName
    .replace(/^AK_\d+_/, '')
    .replace(/^AA_VI_\d+_/, '')
    .replace(/^AU_\d+_/, '')
    .replace(/^(SR|HB)_\d+_/, '');

  // Add spaces before capital letters: "MouthSmileLeft" -> "Mouth Smile Left"
  label = label.replace(/([a-z])([A-Z])/g, '$1 $2');
  label = label.replace(/_/g, ' ');

  if (rawName.startsWith('AA_VI_')) {
    const viMap = {
      Sil: 'Silence',
      PP: 'P, B, M',
      FF: 'F, V',
      TH: 'TH',
      DD: 'T, D, S, Z',
      kk: 'K, G, NG',
      CH: 'CH, J, SH',
      SS: 'S, Z',
      nn: 'N, L',
      RR: 'R',
      aa: 'Vowel: AA',
      E: 'Vowel: EH, AE',
      I: 'Vowel: IH, IY',
      O: 'Vowel: OW, AO',
      U: 'Vowel: UW, UH',
    };
    for (const [code, desc] of Object.entries(viMap)) {
      if (rawName.endsWith(`_${code}`)) {
        return `Viseme · ${desc}`;
      }
    }
  }

  return label;
}

export function groupMorphs(availableNames) {
  const groups = [];
  const handled = new Set();

  for (const section of MORPH_SECTIONS) {
    const matched = availableNames.filter((name) => !handled.has(name) && section.filter(name));
    if (matched.length > 0) {
      matched.forEach((name) => handled.add(name));
      groups.push({
        id: section.id,
        title: section.title,
        icon: section.icon,
        names: matched.sort(),
      });
    }
  }

  return groups;
}

export const TALK_SEQUENCE = [
  'AA_VI_00_Sil',
  'AA_VI_10_aa',
  'AA_VI_04_DD',
  'AA_VI_11_E',
  'AA_VI_01_PP',
  'AA_VI_13_O',
  'AA_VI_02_FF',
  'AA_VI_12_I',
  'AA_VI_07_SS',
  'AA_VI_14_U',
  'AA_VI_08_nn',
  'AA_VI_03_TH',
];

export class TalkSimulator {
  constructor(avatar) {
    this.avatar = avatar;
    this.active = false;
    this.startTime = 0;
    this.stepDuration = 0.12; // seconds per viseme
    this.visemes = [];
    this.refresh();
  }

  setAvatar(avatar) {
    this.avatar = avatar;
    this.refresh();
  }

  refresh() {
    if (!this.avatar) {
      this.visemes = [];
      return;
    }
    this.visemes = [...this.avatar.morphs.keys()].filter((k) => k.startsWith('AA_VI_'));
  }

  start() {
    if (!this.avatar || this.visemes.length === 0) return false;
    this.active = true;
    this.startTime = performance.now() / 1000;
    return true;
  }

  stop() {
    this.active = false;
    if (this.avatar) {
      for (const v of this.visemes) {
        this.avatar.setMorph(v, 0);
      }
    }
  }

  update(now = performance.now() / 1000) {
    if (!this.active || !this.avatar || this.visemes.length === 0) return;

    const t = (now - this.startTime) / this.stepDuration;
    const index = Math.floor(t);
    const fraction = t - index;
    const currentName = TALK_SEQUENCE[index % TALK_SEQUENCE.length];
    const nextName = TALK_SEQUENCE[(index + 1) % TALK_SEQUENCE.length];

    // Smooth cubic easing: f * f * (3 - 2 * f)
    const ease = fraction * fraction * (3 - 2 * fraction);

    for (const name of this.visemes) {
      let weight = 0;
      if (name === currentName) weight += 1 - ease;
      if (name === nextName) weight += ease;
      this.avatar.setMorph(name, name === 'AA_VI_00_Sil' ? 0 : weight * 0.85);
    }
  }
}
