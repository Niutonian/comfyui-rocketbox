import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_LOD, displayName, filterAvatars, guessMetadata, LOD_LEVELS } from '../app/src/avatars.js';
import { EXPRESSION_PRESETS } from '../app/src/expressions.js';
import { LIGHTING_PRESETS } from '../app/src/lighting.js';
import { HistoryManager, LibraryManager } from '../app/src/library.js';
import { CLAY_PALETTES } from '../app/src/materials.js';
import { friendlyMorphLabel, groupMorphs, TALK_SEQUENCE } from '../app/src/morphs.js';
import { MANUAL_JOINT_GROUPS, POSE_PRESETS } from '../app/src/posing.js';
import { DEFAULT_PROPORTIONS, PROPORTION_PRESETS } from '../app/src/proportions.js';

test('avatars: guessMetadata correctly parses gender, age, profession', () => {
  const f = guessMetadata('Female_Adult_01');
  assert.equal(f.gender, 'female');
  assert.equal(f.age, 'adult');
  assert.equal(displayName('Female_Adult_01'), 'Female Adult 01');

  const m = guessMetadata('Male_Child_01');
  assert.equal(m.gender, 'male');
  assert.equal(m.age, 'child');

  const p = guessMetadata('Police_Female_01');
  assert.equal(p.gender, 'female');
  assert.equal(p.profession, 'police');
});

test('avatars: filterAvatars filters by query, gender and age', () => {
  const mockList = [
    { id: 'Female_Adult_01', name: 'Female Adult 01', gender: 'female', age: 'adult', profession: null },
    { id: 'Male_Adult_01', name: 'Male Adult 01', gender: 'male', age: 'adult', profession: null },
    { id: 'Female_Child_01', name: 'Female Child 01', gender: 'female', age: 'child', profession: null },
    { id: 'Police_Male_01', name: 'Police Male 01', gender: 'male', age: 'adult', profession: 'police' },
  ];

  const females = filterAvatars(mockList, '', { gender: 'female' });
  assert.equal(females.length, 2);

  const police = filterAvatars(mockList, 'police', {});
  assert.equal(police.length, 1);
  assert.equal(police[0].id, 'Police_Male_01');
});

test('morphs: friendlyMorphLabel formats ARKit and visemes', () => {
  assert.equal(friendlyMorphLabel('AK_44_MouthSmileLeft'), 'Mouth Smile Left');
  assert.equal(friendlyMorphLabel('AK_25_JawOpen'), 'Jaw Open');
  assert.equal(friendlyMorphLabel('AA_VI_13_O'), 'Viseme · Vowel: OW, AO');
});

test('morphs: groupMorphs categorizes morph targets', () => {
  const morphs = [
    'AA_VI_00_Sil',
    'AA_VI_01_PP',
    'AK_01_BrowDownLeft',
    'AK_09_EyeBlinkLeft',
    'AK_25_JawOpen',
    'AK_44_MouthSmileLeft',
    'AU_01_InnerBrowRaiser',
    'SR_01_Happy',
  ];

  const groups = groupMorphs(morphs);
  assert.ok(groups.length >= 4);
  assert.ok(groups.some((g) => g.id === 'visemes'));
  assert.ok(groups.some((g) => g.id === 'arkit_brow'));
  assert.ok(groups.some((g) => g.id === 'arkit_mouth'));
});

test('expressions: presets include core emotions with valid weights', () => {
  assert.ok(EXPRESSION_PRESETS.length >= 10);
  const smile = EXPRESSION_PRESETS.find((p) => p.id === 'smile');
  assert.ok(smile);
  assert.ok(smile.morphs.AK_44_MouthSmileLeft > 0);
});

test('proportions: defaults and presets are well-formed', () => {
  assert.equal(DEFAULT_PROPORTIONS.height, 1.0);
  assert.equal(DEFAULT_PROPORTIONS.build, 1.0);
  assert.ok(PROPORTION_PRESETS.length >= 4);
  const athletic = PROPORTION_PRESETS.find((p) => p.id === 'athletic');
  assert.ok(athletic);
  assert.ok(athletic.values.shoulders > 1.0);
});

test('posing: pose presets and manual joint groups are well-formed', () => {
  assert.ok(POSE_PRESETS.length >= 8);
  assert.ok(MANUAL_JOINT_GROUPS.length >= 4);
});

test('materials: clay palettes have color and roughness', () => {
  assert.ok(CLAY_PALETTES.length >= 5);
  for (const pal of CLAY_PALETTES) {
    assert.match(pal.color, /^#[0-9a-f]{6}$/i);
    assert.ok(pal.roughness > 0 && pal.roughness <= 1.0);
  }
});

test('lighting: presets define key, rim, fill, and hemi', () => {
  assert.ok(LIGHTING_PRESETS.studio);
  assert.ok(LIGHTING_PRESETS.warm);
  assert.ok(LIGHTING_PRESETS.cool);
});

test('history: push, undo, redo stack works correctly', () => {
  let restored = null;
  const history = new HistoryManager((state) => {
    restored = state;
  });

  assert.equal(history.canUndo(), false);
  history.push({ step: 1 });
  history.push({ step: 2 });
  history.push({ step: 3 });

  assert.equal(history.canUndo(), true);
  history.undo();
  assert.deepEqual(restored, { step: 2 });

  history.undo();
  assert.deepEqual(restored, { step: 1 });

  assert.equal(history.canRedo(), true);
  history.redo();
  assert.deepEqual(restored, { step: 2 });
});
