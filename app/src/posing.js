import {animations} from './paths.js';
// Posing presets, manual joint rotators, and shared animation player for Rocketbox Studio
import { AvatarAnimator, clipSetUrl, clipSkeletonFor, loadClipSet } from 'rocketbox-threejs';
import * as THREE from 'three';

export const POSE_PRESETS = [
  ['rest', 'Bind pose', 'Original rig'],
  ['idle', 'Standing', 'Relaxed'],
  ['walk', 'Walking', 'Mid-stride'],
  ['wave', 'Wave', 'Greeting'],
  ['sit_chair_idle', 'Seated', 'Chair height'],
  ['phone_text', 'Texting', 'Looking down'],
  ['talk', 'Speaking', 'Conversation'],
  ['listen', 'Listening', 'Attentive'],
  ['drink', 'Drinking', 'Hand to mouth'],
].map(([id, label, description]) => ({ id, label, description }));

export const MANUAL_JOINT_GROUPS = [
  {
    id: 'head_neck',
    label: 'Head & Neck',
    bones: [
      { name: 'Bip01 Head', label: 'Head Nod (Pitch)', axis: 'x', min: -0.8, max: 0.8 },
      { name: 'Bip01 Head', label: 'Head Turn (Yaw)', axis: 'y', min: -1.2, max: 1.2 },
      { name: 'Bip01 Head', label: 'Head Tilt (Roll)', axis: 'z', min: -0.6, max: 0.6 },
      { name: 'Bip01 Neck', label: 'Neck Pitch', axis: 'x', min: -0.5, max: 0.5 },
      { name: 'Bip01 Neck', label: 'Neck Turn', axis: 'y', min: -0.8, max: 0.8 },
    ],
  },
  {
    id: 'spine',
    label: 'Spine & Torso',
    bones: [
      { name: 'Bip01 Spine', label: 'Spine Bend (Forward/Back)', axis: 'x', min: -0.6, max: 0.6 },
      { name: 'Bip01 Spine', label: 'Spine Twist', axis: 'y', min: -0.7, max: 0.7 },
      { name: 'Bip01 Spine', label: 'Spine Lean (Side)', axis: 'z', min: -0.5, max: 0.5 },
      { name: 'Bip01 Spine2', label: 'Chest Bend', axis: 'x', min: -0.5, max: 0.5 },
      { name: 'Bip01 Spine2', label: 'Chest Twist', axis: 'y', min: -0.6, max: 0.6 },
    ],
  },
  {
    id: 'arms',
    label: 'Arms & Shoulders',
    bones: [
      { name: 'Bip01 L UpperArm', label: 'Left Arm Raise', axis: 'z', min: -0.5, max: 2.2 },
      { name: 'Bip01 L UpperArm', label: 'Left Arm Swing', axis: 'x', min: -1.5, max: 1.5 },
      { name: 'Bip01 L Forearm', label: 'Left Elbow Flex', axis: 'y', min: 0.0, max: 2.3 },
      { name: 'Bip01 R UpperArm', label: 'Right Arm Raise', axis: 'z', min: -2.2, max: 0.5 },
      { name: 'Bip01 R UpperArm', label: 'Right Arm Swing', axis: 'x', min: -1.5, max: 1.5 },
      { name: 'Bip01 R Forearm', label: 'Right Elbow Flex', axis: 'y', min: -2.3, max: 0.0 },
    ],
  },
  {
    id: 'legs',
    label: 'Legs & Hips',
    bones: [
      { name: 'Bip01 L Thigh', label: 'Left Hip Flex', axis: 'x', min: -1.6, max: 1.0 },
      { name: 'Bip01 L Thigh', label: 'Left Hip Spread', axis: 'z', min: -0.3, max: 1.2 },
      { name: 'Bip01 L Calf', label: 'Left Knee Flex', axis: 'x', min: 0.0, max: 2.2 },
      { name: 'Bip01 R Thigh', label: 'Right Hip Flex', axis: 'x', min: -1.6, max: 1.0 },
      { name: 'Bip01 R Thigh', label: 'Right Hip Spread', axis: 'z', min: -1.2, max: 0.3 },
      { name: 'Bip01 R Calf', label: 'Right Knee Flex', axis: 'x', min: 0.0, max: 2.2 },
    ],
  },
];

export class AnimationManager {
  constructor() {
    this.animator = null;
    this.clipSets = new Map(); // skeleton -> Promise<ClipSet>
    this.currentClip = 'idle';
    this.currentCategory = 'idle';
    this.playing = false;
    this.speed = 1.0;
    this.inPlace = true;
    this.loop = true;
    this.fade = 0.3;
    this.availableClips = [];
    this.set = null;
    this.skeleton = 'female';
    this.poseId = 'rest';
    this.joints = {};
    this.restRotations = new Map(); // boneName -> Quaternion
  }

  captureRestPose(avatar) {
    if (!avatar?.skeleton) return;
    this.restRotations.clear();
    for (const bone of avatar.skeleton.bones) {
      this.restRotations.set(bone.name, bone.quaternion.clone());
    }
  }

  restoreRestPose(avatar) {
    if (!avatar?.skeleton) return;
    for (const bone of avatar.skeleton.bones) {
      const rest = this.restRotations.get(bone.name);
      if (rest) bone.quaternion.copy(rest);
    }
  }

  async loadSet(skeleton) {
    if (!this.clipSets.has(skeleton)) {
      const promise = loadClipSet(clipSetUrl(skeleton, animations));
      promise.catch(() => this.clipSets.delete(skeleton));
      this.clipSets.set(skeleton, promise);
    }
    return this.clipSets.get(skeleton);
  }

  async attachAvatar(avatar, gender = 'female') {
    if (this.animator) {
      this.animator.dispose();
      this.animator = null;
    }

    this.basePose = null;
    this.captureRestPose(avatar);
    this.poseId = 'rest';
    this.joints = {};

    const own = clipSkeletonFor(avatar);
    this.skeleton = own ?? (gender === 'male' ? 'male' : 'female');

    try {
      this.set = await this.loadSet(this.skeleton);
      this.availableClips = this.set.names;
    } catch (e) {
      console.warn('Could not load animation clip set:', e);
      this.set = null;
      this.availableClips = [];
      return;
    }

    this.animator = new AvatarAnimator(avatar, { fade: this.fade, inPlace: this.inPlace });
  }

  playClip(name, options = {}) {
    if (!this.animator || !this.set) return null;
    const clipName = name ?? this.currentClip;
    this.joints = {};
    this.poseId = null;
    this.currentClip = clipName;

    const clip = this.set.clipFor(clipName, this.animator.root);
    if (!clip) return null;

    const action = this.animator.play(clip, {
      fade: options.fade ?? this.fade,
      loop: options.loop ?? this.loop,
      inPlace: options.inPlace ?? this.inPlace,
      timeScale: options.speed ?? this.speed,
      restart: options.restart ?? false,
    });

    this.playing = true;
    return action;
  }

  stop(fade = this.fade) {
    if (this.animator) {
      this.animator.stop(fade);
    }
    this.playing = false;
  }

  setSpeed(speed) {
    this.speed = speed;
    if (this.animator?.current) {
      this.animator.current.timeScale = speed;
    }
  }

  setInPlace(inPlace) {
    this.inPlace = inPlace;
    if (this.playing) {
      this.playClip(this.currentClip, { restart: true });
    }
  }

  setLoop(loop) {
    this.loop = loop;
    if (this.animator?.current) {
      this.animator.current.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce);
    }
  }

  update(delta) {
    if (this.animator && this.playing) {
      this.animator.update(delta);
    }
  }
}

/**
 * Applies a pose preset to the avatar's skeleton.
 */
export function applyPosePreset(avatar, presetId, animManager) {
  if (!avatar) return;
  const preset = POSE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return;

  // Stop any running animations
  if (animManager) {
    animManager.stop(0);
  }

  // Restore rest pose first
  if (animManager) {
    animManager.restoreRestPose(avatar);
  }

  animManager.joints = {};
  if (presetId !== 'rest') {
    const action = animManager.playClip(presetId, { fade: 0, restart: true });
    if (action) {
      action.time = action.getClip().duration * 0.45;
      animManager.animator.update(0);
      animManager.playing = false;
    }
  }
  animManager.poseId = presetId;
  animManager.basePose = new Map(avatar.skeleton.bones.map((b) => [b.name, b.quaternion.clone()]));
}

export function setJointAngle(avatar, name, axis, angle, manager) {
  const bone = avatar?.getBone(name);
  if (!bone) return;
  if (!manager.poseId) applyPosePreset(avatar, 'rest', manager);
  const angles = (manager.joints[name] ??= { x: 0, y: 0, z: 0 });
  angles[axis] = angle;
  const { x, y, z } = angles;
  const rotation = name.includes('UpperArm')
    ? new THREE.Euler(0, z, -x)
    : name.includes('Forearm')
      ? new THREE.Euler(0, 0, -Math.abs(y))
      : new THREE.Euler(y, z, x);
  const base = manager.basePose?.get(bone.name) ?? manager.restRotations.get(bone.name);
  bone.quaternion.copy(base).multiply(new THREE.Quaternion().setFromEuler(rotation));
}
