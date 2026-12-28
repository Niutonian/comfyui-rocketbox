import { thumbs } from './paths.js';
import { createPhotoPanel } from './photo.js';
// Rocketbox Studio — Main Application Controller
import catalog from 'virtual:catalog';
import { DEFAULT_LOD, filterAvatars, getAllAvatars, getProfessions, LOD_LEVELS } from './avatars.js';
import { applyExpressionPreset, EXPRESSION_PRESETS } from './expressions.js';
import { BACKDROPS, LIGHTING_PRESETS } from './lighting.js';
import { HistoryManager, LibraryManager } from './library.js';
import { CLAY_PALETTES } from './materials.js';
import { friendlyMorphLabel, groupMorphs } from './morphs.js';
import { MANUAL_JOINT_GROUPS, POSE_PRESETS, applyPosePreset, setJointAngle } from './posing.js';
import { DEFAULT_PROPORTIONS, PROPORTION_PRESETS } from './proportions.js';
import { Studio } from './studio.js';

// DOM elements
const $ = (id) => document.getElementById(id);
const canvasContainer = $('canvas-container');
const loadingOverlay = $('loading-overlay');
const loadingText = $('loading-text');
const loadingBar = $('loading-bar');
const toastEl = $('toast');
const panelTitle = $('panel-title');
const panelDesc = $('panel-desc');
const panelSearchBox = $('panel-search-box');
const panelSearchInput = $('panel-search-input');
const panelContent = $('panel-content');

// Status footer elements
const statusAvatarName = $('status-avatar-name');
const statusLodBadge = $('status-lod-badge');
const statusTriangles = $('status-triangles');
const statusBones = $('status-bones');
const statusActiveMorphs = $('status-active-morphs');

// Initialize Studio & Managers
const studio = new Studio(canvasContainer);
const library = new LibraryManager();
const photo = createPhotoPanel(studio, async (state) => {
  const record = allAvatars.find((a) => a.id === state.avatarId);
  if (!record || loading) return;
  if (currentAvatarRecord !== record || currentLod !== state.lod) await switchAvatar(record, state.lod, false);
  studio.restoreStateSnapshot(state);
  recordHistory();
  renderActiveTab();
});
let history = null;

// App State
let allAvatars = [];
let currentAvatarRecord = null;
let currentLod = DEFAULT_LOD;
let activeTab = 'avatar';
let avatarFilter = { query: '', gender: 'all', age: 'all', profession: 'all' };
let morphSearchQuery = '';

let compareStateBackup = null;
let isComparing = false;

// Toast helper
let toastTimeout = null;
function showToast(msg) {
  if (toastTimeout) clearTimeout(toastTimeout);
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  toastTimeout = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// Loading helper
function setLoading(visible, text = 'Loading…', progress = null) {
  if (visible) {
    loadingOverlay.style.display = 'flex';
    loadingText.textContent = text;
    if (progress !== null) {
      loadingBar.style.width = `${Math.round(progress * 100)}%`;
    }
  } else {
    loadingOverlay.style.display = 'none';
    loadingBar.style.width = '0%';
  }
}

// Update status bar
function updateStatusBar() {
  updateQuick();
  for (const key of ['mode', 'framing', 'angle']) {
    const value = { mode: studio.materials.mode, framing: studio.getPhotoFraming(), angle: studio.currentAngle }[key];
    document
      .querySelectorAll('button[data-' + key + ']')
      .forEach((b) => b.classList.toggle('active', b.dataset[key] === value));
  }
  if (!currentAvatarRecord) return;
  statusAvatarName.textContent = currentAvatarRecord.name;
  statusLodBadge.textContent = currentLod;
  const stats = studio.getStats();
  statusTriangles.textContent = stats.triangles.toLocaleString();
  statusBones.textContent = stats.bones.toString();
  statusActiveMorphs.textContent = stats.activeMorphs.toString();
}

// Record history step
function recordHistory() {
  if (history && !isComparing) {
    history.push(studio.getStateSnapshot());
    $('btn-undo').disabled = !history.canUndo();
    $('btn-redo').disabled = !history.canRedo();
  }
  updateStatusBar();
}

// Other detail levels are downloaded by ComfyUI the first time they are chosen.
const installed = new Set();
async function ensureLevel(lod) {
  if (import.meta.env.DEV || installed.has(lod)) return;
  const check = async (options) => {
    const res = await fetch('./setup', options);
    if (!res.ok) throw Error('Could not check the ' + lod + ' models');
    return (await res.json())[lod];
  };
  let level = await check();
  if (!level.ready)
    level = await check({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ levels: [lod] }),
    });
  while (!level.ready) {
    if (level.error && !level.active) throw Error('Download failed. ' + level.error);
    const mb = (n) => Math.round(n / 1e6);
    const text = `Downloading ${lod} models, ${mb(level.done)} of ${mb(level.total)} MB (one time)`;
    setLoading(true, text, level.done / level.total);
    await new Promise((r) => setTimeout(r, 600));
    level = await check();
  }
  installed.add(lod);
}

// Switch avatar
let loading = false;
async function switchAvatar(record, lod = currentLod, save = true) {
  if (loading) return;
  loading = true;
  const pose = studio.posing.poseId ?? 'rest';
  const keepScroll = activeTab === 'avatar' ? panelContent.scrollTop : 0;
  if (!record.lods.includes(lod)) lod = record.lods[0];
  setLoading(true, `Loading ${record.name} (${lod})…`);
  try {
    await ensureLevel(lod);
    await studio.loadAvatar(record, lod, (progress) => {
      setLoading(true, `Loading ${record.name} (${lod})…`, progress);
    });
    applyPosePreset(studio.currentAvatar, currentAvatarRecord ? pose : 'idle', studio.posing);
    studio.setFraming(studio.currentFraming);
    currentAvatarRecord = record;
    currentLod = lod;
    setLoading(false);
    updateQuick();
    if (save) recordHistory();
    renderActiveTab();
    if (activeTab === 'avatar') panelContent.scrollTop = keepScroll;
  } catch (err) {
    setLoading(false);
    console.error('Failed to load avatar:', err);
    showToast(`Failed to load ${record.name}. ${err.message}`);
  } finally {
    loading = false;
  }
}

// Initialize application
async function init() {
  // Setup History
  history = new HistoryManager(async (state) => {
    if (state.avatarId && (state.avatarId !== currentAvatarRecord?.id || state.lod !== currentLod)) {
      const rec = allAvatars.find((a) => a.id === state.avatarId);
      if (rec) await switchAvatar(rec, state.lod || currentLod, false);
    }
    studio.restoreStateSnapshot(state);
    $('btn-undo').disabled = !history.canUndo();
    $('btn-redo').disabled = !history.canRedo();
    renderActiveTab();
    updateStatusBar();
    showToast('Restored state');
  });

  allAvatars = getAllAvatars(catalog);

  // Pick initial avatar: Female_Adult_01 or first available
  const initial = allAvatars.find((a) => a.id === 'Female_Adult_01') || allAvatars[0];
  if (initial) {
    await switchAvatar(initial, DEFAULT_LOD);
  }

  setupEventListeners();
  if (window.parent !== window && location.search === '?node') {
    window.rocketboxEditor = {
      async restore(state) {
        const record = allAvatars.find((a) => a.id === state.avatarId);
        if (!record) return;
        if (record !== currentAvatarRecord || state.lod !== currentLod) await switchAvatar(record, state.lod, false);
        studio.restoreStateSnapshot(state);
        recordHistory();
        renderActiveTab();
      },
      capture(size) {
        if (loading || !studio.currentAvatar) throw Error('Wait for the avatar to load.');
        return { ...studio.getStateSnapshot(), ...studio.capture(size) };
      },
    };
    window.frameElement.dispatchEvent(new Event('editorready'));
  }
  renderActiveTab();
}

// Setup Header, Toolbar and Global Listeners
function updateQuick() {
  if (!currentAvatarRecord) return;
  $('character-name').textContent = currentAvatarRecord.name;
  $('quick-expression').value = studio.expressionId;
  $('quick-pose').value = studio.posing.poseId ?? '';
  $('quick-light').value = studio.lighting.preset;
  $('quick-spin').value = studio.lighting.rotationAngle;
  document.body.dataset.background = studio.lighting.backdrop;
  for (const btn of $('backdrops').children)
    btn.setAttribute('aria-pressed', String(btn.title === studio.lighting.backdrop));
}
function setupEventListeners() {
  const choices = (id, items, onChange) => {
    for (const item of items) $(id).add(new Option(item.label, item.id));
    $(id).onchange = (e) => {
      onChange(e.target.value);
      recordHistory();
      renderActiveTab();
    };
  };
  choices('quick-expression', EXPRESSION_PRESETS, (id) => {
    studio.expressionId = id;
    applyExpressionPreset(studio.currentAvatar, id, studio.expressionAmount, studio.morphWeights);
  });
  choices('quick-pose', POSE_PRESETS, (id) => {
    applyPosePreset(studio.currentAvatar, id, studio.posing);
    studio.setFraming(studio.currentFraming);
  });
  choices(
    'quick-light',
    Object.entries(LIGHTING_PRESETS).map(([id, p]) => ({ id, label: p.label })),
    (id) => studio.lighting.applyPreset(id),
  );
  $('quick-spin').oninput = (e) => studio.lighting.setRotation(Number(e.target.value));
  $('quick-spin').onchange = () => {
    recordHistory();
    if (activeTab === 'lighting') renderLightingTab();
  };
  for (const [name, colors] of Object.entries(BACKDROPS)) {
    const swatch = document.createElement('button');
    swatch.title = name;
    swatch.setAttribute('aria-label', name + ' background');
    swatch.style.background = 'linear-gradient(140deg,' + colors.join(',') + ')';
    swatch.onclick = () => {
      studio.lighting.setBackdrop(name);
      recordHistory();
    };
    $('backdrops').append(swatch);
  }
  $('quick-reset').onclick = () => {
    studio.lighting.applyPreset('studio');
    studio.lighting.setRotation(0);
    studio.lighting.setBackdrop('Mist');
    studio.lighting.setShadows(true);
    studio.materials.setMode('skin');
    recordHistory();
    renderActiveTab();
  };
  $('quick-fit').onclick = () => $('btn-reset-cam').click();
  $('random-avatar').onclick = () => {
    const choices = filterAvatars(allAvatars, avatarFilter.query, avatarFilter).filter(
      (a) => a !== currentAvatarRecord,
    );
    if (!choices.length) return showToast('No other characters match these filters');
    switchAvatar(choices[Math.floor(Math.random() * choices.length)]);
  };
  $('focus-mode').onclick = () => {
    const clean = document.body.classList.toggle('clean');
    $('focus-mode').setAttribute('aria-pressed', String(clean));
    $('focus-mode').querySelector('span').textContent = clean ? 'Show UI' : 'Hide UI';
  };
  // Touch users can reset a slider by tapping its numeric readout.
  panelContent.addEventListener('click', (event) => {
    const value = event.target.closest('.fc-slider-val');
    if (!value || !matchMedia('(pointer: coarse)').matches) return;
    const slider = value.closest('.fc-slider-row')?.querySelector('input.fc-slider');
    if (!slider || !slider.matches('#identity input,[id^="slider-prop-"],#morph-groups-container input')) return;
    event.preventDefault();
    slider.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  });
  canvasContainer.addEventListener('pointerdown', () => {
    document.body.classList.remove('show-studio');
    $('studio-toggle').setAttribute('aria-expanded', 'false');
  });
  $('studio-toggle').onclick = () =>
    $('studio-toggle').setAttribute('aria-expanded', String(document.body.classList.toggle('show-studio')));
  updateQuick();
  for (const button of document.querySelectorAll('.fc-header-center button,.fc-rail-btn'))
    button.setAttribute('aria-label', button.textContent.trim() || button.title);
  // Rail Tab Switching
  document.querySelectorAll('.fc-rail-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.fc-rail-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      if (activeTab === 'avatar') panelSearchInput.value = avatarFilter.query;
      if (activeTab === 'face') panelSearchInput.value = morphSearchQuery;
      document.body.classList.remove('show-studio');
      $('studio-toggle').setAttribute('aria-expanded', 'false');
      panelContent.scrollTop = 0;
      const frame = { face: 'face', expression: 'face', pose: 'body', proportions: 'body' }[activeTab];
      if (frame && frame !== studio.currentFraming) studio.setFraming(frame);
      updateStatusBar();
      if (activeTab !== 'photo') photo.hide();
      renderActiveTab();
    });
  });

  // Shading mode switcher
  document.querySelectorAll('#shading-modes button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#shading-modes button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      studio.materials.setMode(btn.dataset.mode);
      if (activeTab === 'look') renderLookTab();
      recordHistory();
      showToast(`Shading: ${btn.textContent}`);
    });
  });

  studio.controls.addEventListener('change', () => {
    const mode = studio.getPhotoFraming();
    for (const button of $('framing-group').children)
      button.classList.toggle('active', button.dataset.framing === mode);
  });
  // Framing buttons
  document.querySelectorAll('#framing-group button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#framing-group button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      studio.setFraming(btn.dataset.framing, studio.currentAngle);
      photo.refresh();
    });
  });

  // Angle buttons
  document.querySelectorAll('#angle-group button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#angle-group button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      studio.setFraming(studio.currentFraming, btn.dataset.angle);
      photo.refresh();
    });
  });

  // Reset Camera
  $('btn-reset-cam').addEventListener('click', () => {
    studio.resetCamera();
    document.querySelectorAll('#framing-group button').forEach((b) => b.classList.remove('active'));
    updateStatusBar();
    document.querySelectorAll('#angle-group button').forEach((b) => b.classList.remove('active'));
    document.querySelector('#angle-group button[data-angle="front"]')?.classList.add('active');
    photo.refresh();
    showToast('Camera centered');
  });

  // Undo / Redo
  $('btn-undo').addEventListener('click', () => history?.undo());
  $('btn-redo').addEventListener('click', () => history?.redo());

  // Compare Toggle
  $('btn-compare').addEventListener('click', () => {
    if (!isComparing) {
      compareStateBackup = studio.getStateSnapshot();
      studio.talkSimulator.stop();
      studio.identity = {};
      studio.faceRig?.apply({});
      studio.resetAllMorphs();
      studio.resetProportions();
      studio.materials.setMode('skin');
      isComparing = true;
      $('btn-compare').classList.add('active');
      $('btn-compare').style.background = 'var(--cyan-subtle)';
      $('btn-compare').style.borderColor = 'var(--cyan)';
      $('btn-compare').style.color = 'var(--cyan)';
      showToast('Viewing Original Base Avatar');
    } else {
      if (compareStateBackup) {
        studio.restoreStateSnapshot(compareStateBackup);
      }
      isComparing = false;
      $('btn-compare').classList.remove('active');
      $('btn-compare').style.background = '';
      $('btn-compare').style.borderColor = '';
      $('btn-compare').style.color = '';
      showToast('Restored Sculpted Character');
    }
    updateStatusBar();
  });

  // Snapshot PNG export
  $('btn-snapshot').addEventListener('click', async () => {
    showToast('Rendering snapshot…');
    await library.captureSnapshot(
      studio.renderer,
      studio.renderer.domElement,
      `${currentAvatarRecord?.id || 'rocketbox'}-snapshot.png`,
    );
    showToast('Snapshot downloaded');
  });

  // Export JSON
  $('btn-export').addEventListener('click', () => {
    const state = studio.getStateSnapshot();
    library.exportJson(state, `${currentAvatarRecord?.id || 'rocketbox'}-character.json`);
    showToast('Character JSON exported');
  });

  // Import JSON
  $('btn-import').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const state = await library.importJson(file);
      if (state.avatarId && (state.avatarId !== currentAvatarRecord?.id || state.lod !== currentLod)) {
        const match = allAvatars.find((a) => a.id === state.avatarId);
        if (match) await switchAvatar(match, state.lod || currentLod, false);
      }
      studio.restoreStateSnapshot(state);
      recordHistory();
      renderActiveTab();
      showToast('Character imported successfully');
    } catch (err) {
      console.error(err);
      showToast('Failed to import character JSON');
    }
    e.target.value = '';
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea,select')) return;
    if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
      $('focus-mode').click();
      return;
    }
    if (e.key === 'Escape' && document.body.classList.contains('clean')) $('focus-mode').click();
    if (activeTab === 'photo') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      if (e.shiftKey) history?.redo();
      else history?.undo();
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      history?.redo();
      e.preventDefault();
    } else if (e.key === '1') {
      studio.setFraming('face');
      updateStatusBar();
    } else if (e.key === '2') {
      studio.setFraming('bust');
      updateStatusBar();
    } else if (e.key === '3') {
      studio.setFraming('body');
      updateStatusBar();
    }
  });

  // Search input
  panelSearchInput.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    if (activeTab === 'avatar') {
      avatarFilter.query = q;
      renderAvatarTab();
    } else if (activeTab === 'face') {
      morphSearchQuery = q;
      renderFaceTab();
    }
  });
}

// Tab Render Router
function renderActiveTab() {
  document.body.dataset.tab = activeTab;
  updateQuick();
  panelSearchBox.style.display = 'none';

  switch (activeTab) {
    case 'avatar':
      panelTitle.textContent = 'Character presets';
      panelDesc.textContent = 'Each preset includes its own outfit.';
      panelSearchBox.style.display = 'block';
      panelSearchInput.placeholder = 'Search by name or profession…';
      panelSearchInput.value = avatarFilter.query;
      renderAvatarTab();
      break;

    case 'face':
      panelTitle.textContent = 'Face sculpting';
      panelDesc.textContent = matchMedia('(pointer: coarse)').matches
        ? 'Tap a value to reset it.'
        : 'Double-click a slider to reset it.';
      panelSearchBox.style.display = 'block';
      panelSearchInput.placeholder = 'Find eyes, mouth, jaw…';
      panelSearchInput.value = morphSearchQuery;
      renderFaceTab();
      break;

    case 'expression':
      panelTitle.textContent = 'Expression & Emotion';
      panelDesc.textContent = '1-click facial emotions with continuous intensity slider';
      renderExpressionTab();
      break;

    case 'proportions':
      panelTitle.textContent = 'Body Proportions';
      panelDesc.textContent = 'Parametric skeletal scaling: height, build, shoulders & limbs';
      renderProportionsTab();
      break;

    case 'pose':
      panelTitle.textContent = 'Pose & Animation';
      panelDesc.textContent = '25 shared Rocketbox clips & manual joint rotators';
      renderPoseTab();
      break;

    case 'look':
      panelTitle.textContent = 'Look & Materials';
      panelDesc.textContent = 'Sculptor clay shader, palette swatches & skin surface';
      renderLookTab();
      break;

    case 'lighting':
      panelTitle.textContent = 'Studio Lighting';
      panelDesc.textContent = '4-point lighting rig, environment HDR & light angle';
      renderLightingTab();
      break;

    case 'photo':
      panelTitle.textContent = 'Generate photograph';
      panelDesc.textContent = 'ComfyUI · Uses the current camera view';
      panelContent.replaceChildren(photo.panel);
      photo.refresh();
      break;
    case 'library':
      panelTitle.textContent = 'Character Library';
      panelDesc.textContent = 'Saved sculpts, presets, and character state history';
      renderLibraryTab();
      break;
  }
}

// 1. Avatar Tab
function renderAvatarTab() {
  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 12px;">
      <!-- LOD Level Selector -->
      <div class="fc-slider-row">
        <label class="fc-slider-label">Model detail</label>
        <select id="lod-select" style="background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-subtle); padding: 7px 10px; border-radius: var(--radius-md); font-size: 12px; outline: none;">
          ${LOD_LEVELS.filter((l) => currentAvatarRecord?.lods.includes(l.id))
            .map((l) => `<option value="${l.id}" ${l.id === currentLod ? 'selected' : ''}>${l.label}</option>`)
            .join('')}
        </select>
      </div>

      <!-- Filters Row -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
        <select id="gender-filter" style="background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-subtle); padding: 6px 8px; border-radius: var(--radius-md); font-size: 11px;">
          <option value="all">Gender: All</option>
          <option value="female" ${avatarFilter.gender === 'female' ? 'selected' : ''}>Female</option>
          <option value="male" ${avatarFilter.gender === 'male' ? 'selected' : ''}>Male</option>
        </select>
        <select id="age-filter" style="background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-subtle); padding: 6px 8px; border-radius: var(--radius-md); font-size: 11px;">
          <option value="all">Age: All</option>
          <option value="adult" ${avatarFilter.age === 'adult' ? 'selected' : ''}>Adult</option>
          <option value="child" ${avatarFilter.age === 'child' ? 'selected' : ''}>Child</option>
        </select>
      </div>

      <select id="outfits" style="background:var(--bg-card);color:var(--text-main);padding:7px;border:1px solid var(--border-subtle);border-radius:6px">
        <option value="all">All outfits</option>
        <option value="none">Everyday</option>
      </select>
      <div class="grid-label"><span id="avatar-count"></span><button class="text-btn" id="clear-filters">Clear filters</button></div>
      <div class="fc-avatar-grid" id="avatar-grid"></div>
    </div>
  `;

  // LOD change
  $('lod-select').addEventListener('change', (e) => {
    if (currentAvatarRecord) {
      switchAvatar(currentAvatarRecord, e.target.value);
    }
  });

  // Filter changes
  $('gender-filter').addEventListener('change', (e) => {
    avatarFilter.gender = e.target.value;
    panelContent.scrollTop = 0;
    renderAvatarTab();
  });
  $('age-filter').addEventListener('change', (e) => {
    avatarFilter.age = e.target.value;
    renderAvatarTab();
  });

  for (const p of getProfessions(allAvatars)) $('outfits').add(new Option(p, p));
  $('outfits').value = avatarFilter.profession;
  $('outfits').onchange = (e) => {
    avatarFilter.profession = e.target.value;
    renderAvatarTab();
  };
  // Populate avatar cards
  const grid = $('avatar-grid');
  const filtered = filterAvatars(allAvatars, avatarFilter.query, avatarFilter);

  $('avatar-count').textContent = filtered.length + ' characters';
  $('clear-filters').onclick = () => {
    avatarFilter = { query: '', gender: 'all', age: 'all', profession: 'all' };
    panelSearchInput.value = '';
    renderAvatarTab();
  };
  if (filtered.length === 0) {
    grid.innerHTML =
      '<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); font-size: 12px; padding: 24px 0;">No avatars found</div>';
    return;
  }

  for (const avatar of filtered) {
    const card = document.createElement('button');
    card.title = avatar.name;
    card.setAttribute('aria-pressed', String(avatar === currentAvatarRecord));
    card.className = `fc-avatar-card ${avatar.id === currentAvatarRecord?.id ? 'active' : ''}`;
    card.innerHTML = `
      <div class="portrait"><img class="fc-avatar-thumb" src="${thumbs}${avatar.id}.webp" loading="lazy" onerror="this.hidden=true" alt="" /></div>
      <div class="fc-avatar-info">
        <span class="fc-avatar-name" title="${avatar.name}">${avatar.name.replace(' Adult', '').replace('Female', 'F').replace('Male', 'M')}</span>
        <div class="fc-avatar-tags">
          <span class="fc-tag">${avatar.gender}</span>
          <span class="fc-tag">${avatar.age}</span>
          ${avatar.profession ? `<span class="fc-tag">${avatar.profession}</span>` : ''}
        </div>
      </div>
    `;
    card.addEventListener('click', () => switchAvatar(avatar, currentLod));
    grid.appendChild(card);
  }
}

// 2. Face Tab
function renderFaceTab() {
  const morphNames = studio.currentAvatar ? [...studio.currentAvatar.morphs.keys()] : [];
  const groups = groupMorphs(morphNames);

  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 12px;">
      <!-- Quick Action Buttons -->
      <div style="display: flex; gap: 8px;">
        <button id="btn-talk" class="fc-btn fc-btn-gold" style="flex: 1; justify-content: center;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
          ${studio.talkSimulator.active ? 'Stop Speech' : 'Simulate Speech'}
        </button>
        <button id="btn-reset-face" class="fc-btn" style="flex: 1; justify-content: center;">
          Reset Face
        </button>
      </div>

<div id="identity" class="fc-accordion-body"></div>
      <div id="morph-groups-container" style="display: flex; flex-direction: column; gap: 10px;"></div>
    </div>
  `;

  for (const { id, label } of studio.faceRig?.controls ?? []) {
    if (!label.toLowerCase().includes(morphSearchQuery)) continue;
    const row = document.createElement('label');
    row.className = 'fc-slider-row';
    row.innerHTML =
      '<span class="fc-slider-header">' +
      label +
      '<output class="fc-slider-val"></output></span><input type="range" class="fc-slider" min="-1" max="1" step=".01">';
    const slider = row.querySelector('input'),
      out = row.querySelector('output');
    slider.id = 'identity-' + id;
    slider.value = studio.identity[id] ?? 0;
    out.value = Number(slider.value).toFixed(2);
    slider.oninput = () => {
      studio.identity[id] = Number(slider.value);
      out.value = studio.identity[id].toFixed(2);
      studio.faceRig.apply(studio.identity);
    };
    slider.onchange = recordHistory;
    slider.ondblclick = () => {
      slider.value = 0;
      slider.oninput();
      recordHistory();
    };
    $('identity').append(row);
  }
  if (!$('identity').childElementCount) $('identity').hidden = true;
  // Talk simulation button
  $('btn-talk').addEventListener('click', () => {
    if (studio.talkSimulator.active) {
      studio.talkSimulator.stop();
      studio.applyAllMorphs();
      $('btn-talk').textContent = 'Simulate Speech';
      showToast('Speech stopped');
    } else {
      studio.talkSimulator.start();
      $('btn-talk').textContent = 'Stop Speech';
      showToast('Simulating lip-sync speech');
    }
  });

  // Reset face
  $('btn-reset-face').addEventListener('click', () => {
    studio.expressionId = 'neutral';
    studio.expressionAmount = 1;
    studio.talkSimulator.stop();
    studio.identity = {};
    studio.faceRig?.apply({});
    studio.resetAllMorphs();
    recordHistory();
    renderFaceTab();
    showToast('Face reset to neutral');
  });

  const container = $('morph-groups-container');
  const q = morphSearchQuery.toLowerCase();

  for (const group of groups) {
    const filteredNames = group.names.filter((name) => {
      if (!q) return true;
      const friendly = friendlyMorphLabel(name).toLowerCase();
      return name.toLowerCase().includes(q) || friendly.includes(q);
    });

    if (filteredNames.length === 0) continue;

    const acc = document.createElement('details');
    acc.className = 'fc-accordion';
    acc.open = !!q;

    acc.innerHTML = `
      <summary>
        <span>${group.title}</span>
        <span class="count">(${filteredNames.length})</span>
      </summary>
      <div class="fc-accordion-body" id="group-body-${group.id}"></div>
    `;

    container.appendChild(acc);
    const body = acc.querySelector(`#group-body-${group.id}`);

    for (const name of filteredNames) {
      const row = document.createElement('div');
      row.className = 'fc-slider-row';
      const currentVal = studio.morphWeights.get(name) ?? 0;

      row.innerHTML = `
        <div class="fc-slider-header">
          <span class="fc-slider-label" title="${name} (Double-click to reset)">${friendlyMorphLabel(name)}</span>
          <span class="fc-slider-val" id="val-${name}">${currentVal.toFixed(2)}</span>
        </div>
        <input type="range" class="fc-slider" min="0" max="1" step="0.01" value="${currentVal}" id="slider-${name}" />
      `;

      const slider = row.querySelector(`#slider-${name}`);
      const valOutput = row.querySelector(`#val-${name}`);
      const label = row.querySelector('.fc-slider-label');

      slider.addEventListener('input', () => {
        const val = parseFloat(slider.value);
        valOutput.textContent = val.toFixed(2);
        studio.setMorph(name, val);
        updateStatusBar();
      });

      slider.addEventListener('change', () => recordHistory());

      // Double-click label or slider to reset
      const reset = () => {
        slider.value = '0';
        valOutput.textContent = '0.00';
        studio.setMorph(name, 0);
        recordHistory();
      };
      label.addEventListener('dblclick', reset);
      slider.addEventListener('dblclick', reset);

      body.appendChild(row);
    }
  }
}

// 3. Expression Tab
function renderExpressionTab() {
  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- Intensity Slider -->
      <div class="fc-slider-row">
        <div class="fc-slider-header">
          <span class="fc-slider-label">Expression Intensity</span>
          <span class="fc-slider-val" id="val-expr-intensity">${Math.round(studio.expressionAmount * 100)}%</span>
        </div>
        <input type="range" class="fc-slider" min="0.1" max="1.5" step="0.05" value="${studio.expressionAmount}" id="slider-expr-intensity" />
      </div>

      <!-- Emotion Presets Grid -->
      <div class="fc-preset-grid">
        ${EXPRESSION_PRESETS.map(
          (p) => `
          <button class="fc-preset-card ${p.id === studio.expressionId ? 'active' : ''}" data-preset="${p.id}">
            <span class="icon">${p.icon ?? ''}</span>
            <span class="title">${p.label}</span>
            <span class="desc">${p.description}</span>
          </button>
        `,
        ).join('')}
      </div>
    </div>
  `;

  // Intensity slider
  $('slider-expr-intensity').addEventListener('input', (e) => {
    studio.expressionAmount = parseFloat(e.target.value);
    $('val-expr-intensity').textContent = `${Math.round(studio.expressionAmount * 100)}%`;
    applyExpressionPreset(studio.currentAvatar, studio.expressionId, studio.expressionAmount, studio.morphWeights);
    updateStatusBar();
  });
  $('slider-expr-intensity').addEventListener('change', () => recordHistory());

  // Preset buttons
  document.querySelectorAll('.fc-preset-card[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.fc-preset-card[data-preset]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      studio.expressionId = btn.dataset.preset;
      applyExpressionPreset(studio.currentAvatar, studio.expressionId, studio.expressionAmount, studio.morphWeights);
      recordHistory();
      showToast(`Applied ${btn.querySelector('.title').textContent}`);
    });
  });
}

// 4. Proportions Tab
function renderProportionsTab() {
  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- Proportion Presets -->
      <div class="fc-preset-grid" style="grid-template-columns: repeat(2, 1fr);">
        ${PROPORTION_PRESETS.map(
          (p) => `
          <button class="fc-preset-card" data-prop-preset="${p.id}">
            <span class="title">${p.label}</span>
            <span class="desc">${p.description}</span>
          </button>
        `,
        ).join('')}
      </div>

      <div style="display: flex; justify-content: flex-end;">
        <button id="btn-reset-proportions" class="fc-btn" style="font-size: 11px;">Reset Proportions</button>
      </div>

      <!-- Continuous Sliders -->
      <div style="display: flex; flex-direction: column; gap: 12px;">
        ${[
          { key: 'height', label: 'Overall Height', min: 0.85, max: 1.15, step: 0.01 },
          { key: 'build', label: 'Muscle Mass / Build', min: 0.8, max: 1.3, step: 0.01 },
          { key: 'shoulders', label: 'Shoulder Width', min: 0.85, max: 1.25, step: 0.01 },
          { key: 'chestWidth', label: 'Chest Width', min: 0.85, max: 1.25, step: 0.01 },
          { key: 'chestDepth', label: 'Chest Depth', min: 0.85, max: 1.25, step: 0.01 },
          { key: 'waistWidth', label: 'Waist Width', min: 0.8, max: 1.25, step: 0.01 },
          { key: 'hipsWidth', label: 'Hips Width', min: 0.8, max: 1.25, step: 0.01 },
          { key: 'armThickness', label: 'Arm Thickness', min: 0.8, max: 1.3, step: 0.01 },
          { key: 'armLength', label: 'Arm Length', min: 0.85, max: 1.15, step: 0.01 },
          { key: 'legThickness', label: 'Leg Thickness', min: 0.8, max: 1.3, step: 0.01 },
          { key: 'legLength', label: 'Leg Length', min: 0.85, max: 1.15, step: 0.01 },
          { key: 'neckScale', label: 'Neck Thickness', min: 0.85, max: 1.25, step: 0.01 },
          { key: 'headScale', label: 'Head Scale', min: 0.85, max: 1.15, step: 0.01 },
        ]
          .map(
            (prop) => `
          <div class="fc-slider-row">
            <div class="fc-slider-header">
              <span class="fc-slider-label" title="${prop.label} (Double-click to reset 1.0)">${prop.label}</span>
              <span class="fc-slider-val" id="val-prop-${prop.key}">${studio.proportions[prop.key].toFixed(2)}</span>
            </div>
            <input type="range" class="fc-slider" min="${prop.min}" max="${prop.max}" step="${prop.step}" value="${studio.proportions[prop.key]}" id="slider-prop-${prop.key}" />
          </div>
        `,
          )
          .join('')}
      </div>
    </div>
  `;

  // Attach slider events
  Object.keys(DEFAULT_PROPORTIONS).forEach((key) => {
    const slider = $(`slider-prop-${key}`);
    const valOut = $(`val-prop-${key}`);
    if (!slider) return;

    slider.addEventListener('input', () => {
      const v = parseFloat(slider.value);
      valOut.textContent = v.toFixed(2);
      studio.setProportions({ [key]: v });
    });
    slider.addEventListener('change', () => recordHistory());
    slider.addEventListener('dblclick', () => {
      slider.value = '1.0';
      valOut.textContent = '1.00';
      studio.setProportions({ [key]: 1.0 });
      recordHistory();
    });
  });

  // Proportion presets
  document.querySelectorAll('[data-prop-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PROPORTION_PRESETS.find((p) => p.id === btn.dataset.propPreset);
      if (preset) {
        studio.setProportions(preset.values);
        recordHistory();
        renderProportionsTab();
        showToast(`Applied ${preset.label} proportions`);
      }
    });
  });

  // Reset
  $('btn-reset-proportions').addEventListener('click', () => {
    studio.resetProportions();
    recordHistory();
    renderProportionsTab();
    showToast('Proportions reset to default');
  });
}

// 5. Pose & Animation Tab
function renderPoseTab() {
  const clips = studio.posing.availableClips;

  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- Animation Player Card -->
      <div class="fc-accordion" style="background: var(--bg-card);">
        <summary style="background: var(--bg-card); font-size: 13px;">
          <span>Shared Animation Player</span>
          <span class="count">${clips.length} clips</span>
        </summary>
        <div class="fc-accordion-body">
          <div style="display: flex; gap: 8px;">
            <button id="btn-anim-play" class="fc-btn fc-btn-gold" style="flex: 1; justify-content: center;">
              ${studio.posing.playing ? 'Pause' : 'Play Clip'}
            </button>
            <button id="btn-anim-stop" class="fc-btn" style="flex: 1; justify-content: center;">
              Stop
            </button>
          </div>

          <div class="fc-slider-row" style="margin-top: 6px;">
            <div class="fc-slider-header">
              <span class="fc-slider-label">Speed</span>
              <span class="fc-slider-val" id="val-anim-speed">${studio.posing.speed.toFixed(1)}x</span>
            </div>
            <input type="range" class="fc-slider" min="0.2" max="2.0" step="0.1" value="${studio.posing.speed}" id="slider-anim-speed" />
          </div>

          <div style="display: flex; gap: 16px; margin-top: 4px; font-size: 11px;">
            <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
              <input type="checkbox" id="chk-anim-inplace" ${studio.posing.inPlace ? 'checked' : ''} />
              In-Place Walk
            </label>
            <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
              <input type="checkbox" id="chk-anim-loop" ${studio.posing.loop ? 'checked' : ''} />
              Loop
            </label>
          </div>

          <div class="fc-slider-row" style="margin-top: 4px;">
            <label class="fc-slider-label">Select Shared Clip</label>
            <select id="clip-select" style="background: var(--bg-darkest); color: var(--text-main); border: 1px solid var(--border-subtle); padding: 6px 10px; border-radius: var(--radius-md); font-size: 11px;">
              ${clips.map((c) => `<option value="${c}" ${c === studio.posing.currentClip ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <!-- Pose Presets Grid -->
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <span style="font-size: 12px; font-weight: 600; color: var(--text-main);">Pose Presets</span>
        <div class="fc-preset-grid">
          ${POSE_PRESETS.map(
            (p) => `
            <button class="fc-preset-card ${p.id === studio.posing.poseId ? 'active' : ''}" data-pose-preset="${p.id}">
              <span class="title">${p.label}</span>
              <span class="desc">${p.description}</span>
            </button>
          `,
          ).join('')}
        </div>
      </div>

      <!-- Manual Joint Rotators -->
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <span style="font-size: 12px; font-weight: 600; color: var(--text-main);">Manual Bone Rotators</span>
        ${MANUAL_JOINT_GROUPS.map(
          (grp) => `
          <details class="fc-accordion">
            <summary><span>${grp.label}</span></summary>
            <div class="fc-accordion-body">
              ${grp.bones
                .map(
                  (b) => `
                <div class="fc-slider-row">
                  <div class="fc-slider-header">
                    <span class="fc-slider-label">${b.label}</span>
                    <span class="fc-slider-val" id="val-joint-${b.name}-${b.axis}">${(studio.posing.joints[b.name]?.[b.axis] ?? 0).toFixed(2)}</span>
                  </div>
                  <input type="range" class="fc-slider" min="${b.min}" max="${b.max}" step="0.02" value="${studio.posing.joints[b.name]?.[b.axis] ?? 0}" data-bone="${b.name}" data-axis="${b.axis}" />
                </div>
              `,
                )
                .join('')}
            </div>
          </details>
        `,
        ).join('')}
      </div>
    </div>
  `;

  // Anim play/pause
  $('btn-anim-play').addEventListener('click', () => {
    if (studio.posing.playing) {
      studio.posing.playing = false;
      $('btn-anim-play').textContent = 'Play Clip';
    } else {
      if (studio.posing.animator?.current && !studio.posing.poseId) studio.posing.playing = true;
      else studio.posing.playClip();
      $('btn-anim-play').textContent = 'Pause';
    }
  });

  $('btn-anim-stop').addEventListener('click', () => {
    studio.posing.stop(0);
    applyPosePreset(studio.currentAvatar, 'rest', studio.posing);
    studio.setFraming(studio.currentFraming);
    renderPoseTab();
    $('btn-anim-play').textContent = 'Play Clip';
    showToast('Animation stopped, rest pose restored');
  });

  $('slider-anim-speed').addEventListener('input', (e) => {
    const s = parseFloat(e.target.value);
    studio.posing.setSpeed(s);
    $('val-anim-speed').textContent = `${s.toFixed(1)}x`;
  });

  $('chk-anim-inplace').addEventListener('change', (e) => {
    studio.posing.setInPlace(e.target.checked);
  });

  $('chk-anim-loop').addEventListener('change', (e) => {
    studio.posing.setLoop(e.target.checked);
  });

  $('clip-select').addEventListener('change', (e) => {
    studio.posing.playClip(e.target.value, { restart: true });
    $('btn-anim-play').textContent = 'Pause';
  });

  // Pose Presets
  document.querySelectorAll('[data-pose-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-pose-preset]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const activePosePresetId = btn.dataset.posePreset;
      applyPosePreset(studio.currentAvatar, activePosePresetId, studio.posing);
      recordHistory();
      studio.setFraming(studio.currentFraming);
      renderPoseTab();
      showToast(`Posed in ${btn.querySelector('.title').textContent}`);
    });
  });

  // Manual bone rotators
  document.querySelectorAll('input[data-bone]').forEach((input) => {
    input.addEventListener('input', (e) => {
      const bone = e.target.dataset.bone;
      const axis = e.target.dataset.axis;
      const angle = parseFloat(e.target.value);
      $(`val-joint-${bone}-${axis}`).textContent = angle.toFixed(2);
      setJointAngle(studio.currentAvatar, bone, axis, angle, studio.posing);
    });
    input.addEventListener('change', () => recordHistory());
  });
}

// 6. Look & Materials Tab
function renderLookTab() {
  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- Shading Mode Cards -->
      <div class="fc-preset-grid" style="grid-template-columns: repeat(2, 1fr);">
        <button class="fc-preset-card ${studio.materials.mode === 'clay' ? 'active' : ''}" data-mat-mode="clay">
          <span class="title">Clay Sculpt</span>
          <span class="desc">Matte clay shader</span>
        </button>
        <button class="fc-preset-card ${studio.materials.mode === 'skin' ? 'active' : ''}" data-mat-mode="skin">
          <span class="title">Realistic Skin</span>
          <span class="desc">PBR textures</span>
        </button>
        <button class="fc-preset-card ${studio.materials.mode === 'wireframe' ? 'active' : ''}" data-mat-mode="wireframe">
          <span class="title">Wireframe</span>
          <span class="desc">Mesh topology</span>
        </button>
        <button class="fc-preset-card ${studio.materials.mode === 'normals' ? 'active' : ''}" data-mat-mode="normals">
          <span class="title">Normals</span>
          <span class="desc">Surface normals</span>
        </button>
      </div>

<label class="fc-slider-label">Outfit / body texture tint <input type="color" id="outfit-color" value="${studio.materials.outfit}"></label>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <span style="font-size: 12px; font-weight: 600; color: var(--text-main);">Clay Palette Swatches</span>
        <div class="fc-swatch-grid">
          ${CLAY_PALETTES.map(
            (pal) => `
            <button class="fc-swatch-btn ${pal.color === studio.materials.clayColor ? 'active' : ''}" data-clay-color="${pal.color}" data-clay-rough="${pal.roughness}">
              <div class="fc-swatch-color" style="background-color: ${pal.color}"></div>
              <span class="fc-swatch-label">${pal.label}</span>
            </button>
          `,
          ).join('')}
        </div>
      </div>

      <!-- Fine-tune Sliders -->
      <div style="display: flex; flex-direction: column; gap: 12px;">
        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Clay Roughness</span>
            <span class="fc-slider-val" id="val-clay-roughness">${studio.materials.clayRoughness.toFixed(2)}</span>
          </div>
          <input type="range" class="fc-slider" min="0.2" max="1.0" step="0.05" value="${studio.materials.clayRoughness}" id="slider-clay-roughness" />
        </div>

        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Custom Clay Color</span>
          </div>
          <input type="color" value="${studio.materials.clayColor}" id="input-clay-color" style="width: 100%; height: 32px; border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); background: var(--bg-card); cursor: pointer;" />
        </div>

        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Hair Card Transparency Cutoff</span>
            <span class="fc-slider-val" id="val-alpha-test">${studio.materials.hairAlphaTest.toFixed(2)}</span>
          </div>
          <input type="range" class="fc-slider" min="0.0" max="0.5" step="0.01" value="${studio.materials.hairAlphaTest}" id="slider-alpha-test" />
        </div>
      </div>
    </div>
  `;

  $('outfit-color').oninput = (e) => {
    studio.materials.setOutfit(e.target.value);
    studio.materials.setMode('skin');
  };
  $('outfit-color').onchange = () => {
    recordHistory();
    renderLookTab();
  };
  // Shading mode clicks
  document.querySelectorAll('[data-mat-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.matMode;
      studio.materials.setMode(mode);
      document.querySelectorAll('#shading-modes button').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === mode);
      });
      renderLookTab();
      recordHistory();
    });
  });

  // Clay palette swatches
  document.querySelectorAll('[data-clay-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = btn.dataset.clayColor;
      const r = parseFloat(btn.dataset.clayRough);
      studio.materials.setClayColor(c, r);
      studio.materials.setMode('clay');
      renderLookTab();
      recordHistory();
    });
  });

  // Clay roughness
  $('slider-clay-roughness').addEventListener('input', (e) => {
    const r = parseFloat(e.target.value);
    studio.materials.setClayColor(studio.materials.clayColor, r);
    $('val-clay-roughness').textContent = r.toFixed(2);
  });
  $('slider-clay-roughness').addEventListener('change', () => recordHistory());

  // Clay color input
  $('input-clay-color').addEventListener('input', (e) => {
    studio.materials.setClayColor(e.target.value);
  });
  $('input-clay-color').addEventListener('change', () => recordHistory());

  // Hair alpha test
  $('slider-alpha-test').addEventListener('input', (e) => {
    const a = parseFloat(e.target.value);
    studio.materials.setHairAlphaTest(a);
    $('val-alpha-test').textContent = a.toFixed(2);
  });
}

// 7. Lighting Tab
function renderLightingTab() {
  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- Presets Grid -->
      <div class="fc-preset-grid">
        ${Object.entries(LIGHTING_PRESETS)
          .map(
            ([id, p]) => `
          <button class="fc-preset-card ${id === studio.lighting.preset ? 'active' : ''}" data-light-preset="${id}">
            <span class="title">${p.label}</span>
          </button>
        `,
          )
          .join('')}
      </div>

      <!-- Controls -->
      <div style="display: flex; flex-direction: column; gap: 12px;">
        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Light Rig Rotation Angle</span>
            <span class="fc-slider-val" id="val-light-rot">${studio.lighting.rotationAngle}°</span>
          </div>
          <input type="range" class="fc-slider" min="0" max="360" step="5" value="${studio.lighting.rotationAngle}" id="slider-light-rot" />
        </div>

        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Key Light Intensity</span>
            <span class="fc-slider-val" id="val-key-light">${studio.lighting.keyLight.intensity.toFixed(1)}</span>
          </div>
          <input type="range" class="fc-slider" min="0.5" max="5.0" step="0.1" value="${studio.lighting.keyLight.intensity}" id="slider-key-light" />
        </div>

        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Rim Light Intensity</span>
            <span class="fc-slider-val" id="val-rim-light">${studio.lighting.rimLight.intensity.toFixed(1)}</span>
          </div>
          <input type="range" class="fc-slider" min="0.0" max="4.0" step="0.1" value="${studio.lighting.rimLight.intensity}" id="slider-rim-light" />
        </div>

        <div class="fc-slider-row">
          <div class="fc-slider-header">
            <span class="fc-slider-label">Room HDR Environment</span>
            <span class="fc-slider-val" id="val-env-light">${studio.scene.environmentIntensity.toFixed(2)}</span>
          </div>
          <input type="range" class="fc-slider" min="0.0" max="1.5" step="0.05" value="${studio.scene.environmentIntensity}" id="slider-env-light" />
        </div>

        <div style="display: flex; align-items: center; gap: 8px; margin-top: 4px;">
          <input type="checkbox" id="chk-shadows" ${studio.lighting.shadowsEnabled ? 'checked' : ''} />
          <label for="chk-shadows" style="font-size: 12px; color: var(--text-main); cursor: pointer;">Cast Ground Soft Shadows</label>
        </div>
      </div>
    </div>
  `;

  // Presets
  document.querySelectorAll('[data-light-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      studio.lighting.applyPreset(btn.dataset.lightPreset);
      renderLightingTab();
      recordHistory();
      showToast(`Applied ${btn.querySelector('.title').textContent}`);
    });
  });

  // Rotation
  $('slider-light-rot').addEventListener('input', (e) => {
    const a = parseInt(e.target.value);
    studio.lighting.setRotation(a);
    $('val-light-rot').textContent = `${a}°`;
  });
  $('slider-light-rot').addEventListener('change', () => recordHistory());

  // Key light
  $('slider-key-light').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    studio.lighting.setKeyIntensity(v);
    $('val-key-light').textContent = v.toFixed(1);
  });

  // Rim light
  $('slider-rim-light').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    studio.lighting.setRimIntensity(v);
    $('val-rim-light').textContent = v.toFixed(1);
  });

  // Env
  $('slider-env-light').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    studio.lighting.setEnvIntensity(v);
    $('val-env-light').textContent = v.toFixed(2);
  });

  // Shadows
  $('chk-shadows').addEventListener('change', (e) => {
    studio.lighting.setShadows(e.target.checked);
    recordHistory();
  });
}

// 8. Library Tab
function renderLibraryTab() {
  const chars = library.characters;

  panelContent.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- Save Current Character -->
      <div style="display: flex; gap: 8px;">
        <input type="text" id="input-char-name" class="fc-search-input" placeholder="Character Name…" />
        <button id="btn-save-char" class="fc-btn fc-btn-gold" style="white-space: nowrap;">
          Save Sculpt
        </button>
      </div>

      <!-- Saved Characters List -->
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <span style="font-size: 12px; font-weight: 600; color: var(--text-main);">Saved Character Presets</span>
        ${chars.length === 0 ? '<div style="font-size: 11px; color: var(--text-dim); text-align: center; padding: 18px 0;">No saved sculpts in library yet.</div>' : ''}
        ${chars
          .map(
            (c) => `
          <div style="background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; flex-direction: column; gap: 2px;">
              <strong style="font-size: 12px; color: var(--text-main);">${c.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</strong>
              <span style="font-size: 10px; color: var(--text-dim);">${c.avatarId} (${c.lod}) · ${new Date(c.createdAt).toLocaleDateString()}</span>
            </div>
            <div style="display: flex; gap: 6px;">
              <button class="fc-btn" data-load-char="${c.id}" style="font-size: 10px; padding: 4px 8px;">Load</button>
              <button class="fc-btn" data-del-char="${c.id}" style="font-size: 10px; padding: 4px 8px; color: #ff7878;">Delete</button>
            </div>
          </div>
        `,
          )
          .join('')}
      </div>
    </div>
  `;

  // Save character
  $('btn-save-char').addEventListener('click', () => {
    const name = $('input-char-name').value.trim();
    const state = studio.getStateSnapshot();
    library.saveCharacter(name, state);
    showToast(`Saved "${name || 'Sculpt'}" to library`);
    renderLibraryTab();
  });

  // Load character
  document.querySelectorAll('[data-load-char]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const entry = chars.find((c) => c.id === btn.dataset.loadChar);
      if (!entry) return;
      if (entry.avatarId && (entry.avatarId !== currentAvatarRecord?.id || entry.lod !== currentLod)) {
        const match = allAvatars.find((a) => a.id === entry.avatarId);
        if (match) await switchAvatar(match, entry.lod || currentLod, false);
      }
      studio.restoreStateSnapshot(entry.state);
      recordHistory();
      showToast(`Loaded "${entry.name}"`);
    });
  });

  // Delete character
  document.querySelectorAll('[data-del-char]').forEach((btn) => {
    btn.addEventListener('click', () => {
      library.deleteCharacter(btn.dataset.delChar);
      renderLibraryTab();
      showToast('Character removed from library');
    });
  });
}

// Start Application
window.addEventListener('DOMContentLoaded', init);
