const crop =
  'Match the exact camera crop of the supplied guide. Keep only the visible parts of the subject in frame, at the same scale and position. Do not zoom out or extend the scene.';
const framing = {
  crop,
  face: 'Close-up face photograph. Match the exact face crop, hairline, eye direction, expression and facial proportions.',
  bust: 'Upper-body photograph. Keep the head, neck, shoulders and upper torso in frame. Preserve the neckline and visible garment details.',
  body: 'Full-body photograph from head to toe. Show the entire person, both feet and footwear, with space above the head and below the feet. Preserve limb placement, hand gestures, body proportions, clothing, accessories and stance. Do not zoom in or crop the figure.',
};
const composition = {
  crop,
  face: 'Keep the same close-up face crop, eye direction and expression.',
  bust: 'Keep the upper-body framing, including the head, shoulders and upper torso.',
  body: 'Keep the full body in frame from head to toe, with room above the head and below both feet. Preserve the stance and hand positions.',
};

// Creative mode edits a finished photograph, so it only needs the change and what to keep.
export function buildEditPrompt(text, customOnly = false) {
  const request = text.trim();
  if (!request || customOnly) return request;
  return request + '\nKeep the same person, face, hairstyle, expression, pose and framing unless asked to change them.';
}

export function buildPhotoPrompt(state, text = '', customOnly = false) {
  const request = text.trim();
  if (request && customOnly) return request;
  if (request) {
    return [
      'Edit the supplied character guide to create a realistic photograph with these changes:',
      request,
      'The requested changes take priority over the reference appearance. Keep the same person, facial structure, expression, pose and camera angle. Retain details that were not requested to change.',
      composition[state.framing.mode],
      'Render natural skin, individual strands of hair and detailed fabric in place of the 3D surfaces.',
    ].join('\n');
  }
  const id = state.avatarId;
  const subject = (id.includes('Child') ? 'child' : 'adult') + ' ' + (id.includes('Female') ? 'female' : 'male');
  return (
    framing[state.framing.mode] +
    ' Transform the supplied 3D guide into a natural, unretouched photograph of the same ' +
    subject +
    ' subject. Match the camera viewpoint, pose, silhouette, expression, outfit colors, light direction and background. Render lifelike skin, individual hair strands and realistic fabric folds. Replace all synthetic surfaces, polygon edges and clay shading with photographic detail.'
  );
}
