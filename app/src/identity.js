// Head-space distances in metres. Only expose controls supported by this rig.
const pair = (name) => ['L' + name, 'R' + name];
const features = [
  ['jaw', 'Jaw width', 'z', 0.009, pair('Masseter')],
  ['cheeks', 'Cheek fullness', 'y', 0.008, pair('Cheek')],
  ['eyes', 'Eye spacing', 'z', 0.004, ['Eye', 'EyeBlinkTop', 'EyeBlinkBottom'].flatMap(pair)],
  ['brows', 'Brow height', 'x', 0.006, ['MMiddleEyebrow', ...pair('InnerEyebrow'), ...pair('OuterEyebrow')]],
  ['nose', 'Nose projection', 'y', 0.009, ['MNose']],
  ['noseHeight', 'Nose height', 'x', 0.005, ['MNose']],
  ['mouth', 'Mouth width', 'z', 0.006, pair('MouthCorner')],
];
export function bindIdentity(avatar) {
  const head = avatar.getBone('Bip01 Head');
  const controls = [];
  const rest = new Map();
  for (const [id, label, axis, amount, names] of features) {
    const bones = names.map((name) => avatar.getBone('Bip01 ' + name));
    if (!head || bones.some((b) => b?.parent !== head)) continue;
    for (const bone of bones) rest.set(bone, bone.position.clone());
    controls.push({ id, label, axis, amount, bones });
  }
  return {
    controls,
    apply(values) {
      for (const [bone, position] of rest) bone.position.copy(position);
      for (const { id, axis, amount, bones } of controls) {
        const value = Number.isFinite(values[id]) ? Math.max(-1, Math.min(1, values[id])) : 0;
        for (const bone of bones) {
          const direction = axis === 'z' ? Math.sign(rest.get(bone).z) : 1;
          bone.position[axis] += direction * amount * value;
        }
      }
    },
  };
}
