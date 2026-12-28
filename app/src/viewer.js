import { viewUrl } from './client.ts';
import './viewer.css';

const clamp = (v, min, max) => Math.max(min, Math.min(v, max));

export function createViewer(host) {
  const root = document.createElement('section');
  root.hidden = true;
  root.className = 'proof';
  root.setAttribute('aria-label', 'Image viewer');
  root.innerHTML = `
 <div class="proof-bar">
   <select aria-label="Comparison pair">
    <option value="render">Guide → Photo</option>
    <option value="upscale">Photo → 2× upscale</option>
    <option value="all">Guide → 2× upscale</option>
   </select>
   <div class="proof-modes" role="group" aria-label="Display mode">
    <button id="before" data-mode="before">Before</button>
    <button id="compare" data-mode="split"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"><rect x="1" y="3" width="14" height="10" rx="2"/><path d="M8 0v16M4 5v6M6 5v6"/></svg>Compare</button>
    <button id="after" data-mode="after">After</button>
   </div>
   <button id="proof-expand" title="Toggle full screen" aria-label="Toggle full screen">⛶</button>
   <button id="proof-close" title="Close viewer (Esc)" aria-label="Close viewer">×</button>
 </div>
 <div class="proof-stage">
  <div class="proof-frame">
    <div class="proof-layer proof-right"><img draggable="false"></div>
    <div class="proof-layer proof-left"><img draggable="false"></div>
    <div class="proof-caption proof-a"></div><div class="proof-caption proof-b"></div>
    <div class="proof-line"><span>‹ ›</span></div>
    <input type="range" min="0" max="100" step="0.1" value="50" aria-label="Before and after divider">
  </div>
  <div class="proof-error" role="status" hidden></div>
 </div>
 <div class="proof-tools">
  <span class="proof-hint"></span>
  <div><button id="zoom-out" aria-label="Zoom out">−</button><output></output><button id="zoom-in" aria-label="Zoom in">+</button></div>
  <button id="proof-fit">Fit</button><button id="proof-native" title="Show the selected side at native pixel resolution">1:1</button>
  <button id="proof-center" title="Reset divider">50 / 50</button>
 </div>`;
  host.append(root);
  const q = (s) => root.querySelector(s),
    frame = q('.proof-frame'),
    stage = q('.proof-stage'),
    range = q('input'),
    pair = q('select');
  const left = q('.proof-left img'),
    right = q('.proof-right img'),
    error = q('.proof-error');
  let mode = 'split',
    zoom = 1,
    x = 0,
    y = 0,
    pan = null,
    entry;
  function paint() {
    const limit = Math.max(0, (frame.clientWidth * (zoom - 1)) / 2);
    x = clamp(x, -limit, limit);
    y = clamp(y, -limit, limit);
    frame.style.setProperty('--transform', 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')');
    frame.classList.toggle('magnified', zoom > 1);
    q('output').textContent = Math.round(zoom * 100) + '%';
    q('#zoom-in').disabled = zoom >= 12;
    q('#zoom-out').disabled = zoom <= 0.1;
    q('.proof-hint').textContent = matchMedia('(pointer:coarse)').matches
      ? 'Pinch to zoom · Drag to pan'
      : zoom > 1
        ? 'Drag image to pan · Wheel to zoom'
        : mode === 'split'
          ? 'Drag divider · Wheel to zoom'
          : 'Wheel to zoom';
  }
  function resize() {
    const side = Math.min(stage.clientWidth, stage.clientHeight);
    if (!side) return;
    frame.style.width = side + 'px';
    frame.style.height = side + 'px';
    paint();
  }
  new ResizeObserver(resize).observe(stage);
  function magnify(value, px = 0, py = 0) {
    const next = clamp(value, 0.1, 12);
    x = px + ((x - px) * next) / zoom;
    y = py + ((y - py) * next) / zoom;
    zoom = next;
    paint();
  }
  function divide() {
    const value = Number(range.value);
    frame.style.setProperty('--split', value + '%');
    range.setAttribute('aria-valuetext', Math.round(value) + '% before, ' + Math.round(100 - value) + '% after');
  }
  range.oninput = divide;
  range.onkeydown = (e) => {
    const step = e.shiftKey ? 10 : 1;
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      range.value = Number(range.value) + (e.key === 'ArrowRight' ? step : -step);
      divide();
    }
  };
  // Keep the handle under the pointer all the way to either edge.
  function drag(e) {
    const rect = frame.getBoundingClientRect();
    range.value = ((e.clientX - rect.left) / rect.width) * 100;
    divide();
  }
  // A pinch can start on either the divider or the image. Keep the same
  // image point under the moving midpoint, including after a change of scale.
  const fingers = new Map();
  let pinch, touchMode;
  function geometry() {
    const [a, b] = fingers.values(),
      box = frame.getBoundingClientRect();
    return {
      cx: (a.x + b.x - box.width) / 2 - box.left,
      cy: (a.y + b.y - box.height) / 2 - box.top,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  function touch(e) {
    if (e.type === 'pointerdown' && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    if (e.type === 'pointerdown') {
      if (fingers.size >= 2) return;
      frame.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) {
        pinch = { ...geometry(), zoom, x, y };
        touchMode = 'pinch';
      } else {
        const box = frame.getBoundingClientRect();
        const nearDivider = Math.abs(e.clientX - box.left - (box.width * Number(range.value)) / 100) < 25;
        touchMode = mode === 'split' && (nearDivider || zoom <= 1) ? 'divide' : 'pan';
        pan = [e.clientX - x, e.clientY - y];
        if (touchMode === 'divide' && e.pointerType !== 'touch') {
          range.focus({ preventScroll: true });
          drag(e);
        }
      }
    } else if (fingers.has(e.pointerId)) {
      if (e.type === 'pointermove') {
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touchMode === 'pinch') {
          const { cx, cy, distance } = geometry();
          zoom = clamp((pinch.zoom * distance) / pinch.distance, 1, 12);
          x = cx + ((pinch.x - pinch.cx) * zoom) / pinch.zoom;
          y = cy + ((pinch.y - pinch.cy) * zoom) / pinch.zoom;
          paint();
        } else if (touchMode === 'divide') drag(e);
        else if (pan) {
          x = e.clientX - pan[0];
          y = e.clientY - pan[1];
          paint();
        }
      } else {
        fingers.delete(e.pointerId);
        const [remaining] = fingers.values();
        touchMode = 'pan';
        pan = remaining ? [remaining.x - x, remaining.y - y] : null;
      }
    }
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'])
    frame.addEventListener(type, touch, { capture: true, passive: false });

  frame.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = frame.getBoundingClientRect();
      magnify(
        zoom * Math.exp(-clamp(e.deltaY, -150, 150) * 0.0025),
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2,
      );
    },
    { passive: false },
  );
  q('#zoom-in').onclick = () => magnify(zoom * 1.5);
  q('#zoom-out').onclick = () => magnify(zoom / 1.5);
  q('#proof-native').onclick = () => {
    const image = mode === 'before' ? left : right;
    if (image.naturalWidth) magnify(image.naturalWidth / (frame.clientWidth * window.devicePixelRatio));
  };
  q('#proof-fit').onclick = () => magnify(1);
  q('#proof-center').onclick = () => {
    range.value = 50;
    divide();
    display('split');
  };
  function display(next) {
    mode = next;
    frame.dataset.mode = mode;
    for (const btn of root.querySelectorAll('button[data-mode]'))
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
    range.disabled = mode !== 'split';
    paint();
    check();
  }
  function check() {
    const missing = [left, right].some(
      (img) => img.complete && !img.naturalWidth && !(img === left ? mode === 'after' : mode === 'before'),
    );
    error.hidden = !missing;
    error.textContent = missing ? 'Image unavailable. Check the ComfyUI output or temporary guide.' : '';
  }
  function setImage(img, caption, ref, label) {
    img.alt = label;
    caption.textContent = label;
    img.onload = () => {
      caption.textContent = label + ' · ' + img.naturalWidth + ' px';
      check();
    };
    img.onerror = check;
    img.src = viewUrl(ref);
  }
  function loadPair() {
    const original = entry.settings.original;
    const up = pair.value === 'upscale',
      render = pair.value === 'render';
    setImage(left, q('.proof-a'), up ? original : entry.guide, up ? 'Original' : 'Guide');
    setImage(right, q('.proof-b'), render ? (original ?? entry.image) : entry.image, render ? 'Photo' : 'Upscaled');
    display('split');
  }
  pair.onchange = loadPair;
  for (const btn of root.querySelectorAll('button[data-mode]')) btn.onclick = () => display(btn.dataset.mode);
  function open(item) {
    entry = item;
    const upgraded = !!item.settings.upscaled,
      linked = !!item.settings.original;
    for (const option of pair.options) {
      option.hidden = option.disabled =
        option.value === 'render' ? upgraded && !linked : option.value === 'upscale' ? !linked : !upgraded;
    }
    pair.value = linked ? 'upscale' : upgraded ? 'all' : 'render';
    pair.disabled = [...pair.options].filter((o) => !o.disabled).length === 1;
    host.querySelector('#toast')?.classList.remove('show');
    root.hidden = false;
    resize();
    magnify(1);
    range.value = 50;
    divide();
    loadPair();
  }
  function close() {
    if (document.fullscreenElement === root) document.exitFullscreen();
    root.hidden = true;
    fingers.clear();
    pan = null;
  }
  q('#proof-close').onclick = close;
  q('#proof-expand').hidden = !document.fullscreenEnabled;
  q('#proof-expand').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen();
  document.addEventListener('keydown', (e) => {
    if (!root.hidden && e.key === 'Escape' && !document.fullscreenElement) close();
  });
  return { open, close };
}
