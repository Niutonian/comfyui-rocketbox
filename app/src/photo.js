import { createViewer } from './viewer.js';
import { ComfyClient, viewUrl } from './client.ts';
import modes from './modes.json';
import upscale from './upscale.json';
import './photo.css';

import { buildEditPrompt, buildPhotoPrompt } from './prompts.js';
function guideNode(state, size) {
  return {
    class_type: 'RocketboxStudio',
    inputs: { state_json: JSON.stringify(state), size, edit_intent: '', edit_region: 'all', view: state.framing.angle },
  };
}
export function createPhotoPanel(studio, restore) {
  const client = new ComfyClient();
  const panel = document.createElement('form');
  panel.className = 'photo-form';
  panel.innerHTML = `
 <div class="photo-basics"><label>Mode<select name="engine"><option value="Fast">Fast · Fibo 2</option><option selected value="Quality">Quality · MiniMax H3</option><option value="Creative">Creative · MiniMax H3 + Krea 2</option><option value="Flux">Legacy · Flux 3 Klein</option></select></label>
 <label>Size<select name="size"><option>512</option><option selected>1024</option><option>1536</option></select></label>
 </div><details class="photo-options"><summary>Sampling settings</summary><div class="photo-grid">
 <label>Steps<input required name="steps" type="number" min="1" max="100"></label>
 <label>Guidance<input required name="cfg" type="number" min="1" max="10" step=".1"></label>
 <label>Transformation<input required name="denoise" type="number" min=".1" max="1" step=".01"></label>
 <label>Seed<input required name="seed" type="number" min="0" max="4294967295" value="42"></label>
 <label><span>Randomize</span><input type="checkbox" checked name="random"></label>
 </div>
 </details>
 <div class="prompt-editor">
   <label for="style-text">Custom prompt</label>
   <textarea rows="3" spellcheck="false" name="extra" id="style-text" placeholder="Optional. For example: blue hair, pale skin, blue jacket…" aria-describedby="prompt-help"></textarea>
   <div class="prompt-actions"><button type="button" class="text-btn" id="example-style">Try example</button><button type="button" class="text-btn" id="clear-style">Clear</button></div>
   <label class="prompt-check"><input type="checkbox" name="customOnly">Use only my prompt</label>
   <small id="prompt-help"></small>
 </div>
 <details class="photo-options"><summary>Prompt preview</summary><small id="framing-note"></small></details>
 <button id="generate" class="fc-btn fc-btn-gold">Generate photograph</button>
 <button type="button" class="fc-btn" id="cancel" hidden>Cancel generation</button>
 <progress max="1" value="0"></progress><span role="status">Ready</span>
 <div class="photo-grid" id="results" hidden>
 <button type="button" class="fc-btn" id="inspect">View comparison</button><button type="button" class="fc-btn" id="edit">Back to sculpt</button>
 <button type="button" class="fc-btn" id="upscale">Upscale 2×</button><a class="fc-btn" id="save-photo">Save image</a></div>
 <button type="button" id="reuse-style" class="fc-btn" hidden>Reuse selected prompt</button>
 <strong>Session gallery</strong><div id="photos"></div>`;
  const field = (name) => panel.elements.namedItem(name);
  const q = (selector) => panel.querySelector(selector);
  const status = q('[role=status]'),
    progress = q('progress');
  const viewer = createViewer(document.getElementById('viewport'));
  const overlay = document.createElement('div');
  overlay.className = 'photo-preview';
  overlay.hidden = true;
  document.getElementById('viewport').append(overlay);
  let current, controller, preview;
  const hide = () => {
    viewer.close();
    overlay.hidden = true;
    overlay.replaceChildren();
    if (preview) URL.revokeObjectURL(preview);
    preview = null;
  };
  const show = (...urls) => {
    hide();
    overlay.hidden = false;
    for (const url of urls) {
      const img = new Image();
      if (url instanceof Blob) preview = URL.createObjectURL(url);
      img.src = url instanceof Blob ? preview : url;
      img.alt = 'Rocketbox photograph preview';
      overlay.append(img);
    }
  };
  const custom = field('extra'),
    only = field('customOnly');
  function updatePrompt() {
    const text = custom.value.trim();
    if (!text) only.checked = false;
    const creative = field('engine').value === 'Creative';
    q('#prompt-help').textContent = creative
      ? 'Creative makes the photo first, then applies your changes. Describe an outfit, a place or a style.'
      : only.checked
      ? 'Only your text and the 3D image guide will be sent. Include the framing and style you want.'
      : 'Your changes override the guide’s appearance. Leave blank to match the character.';
    const note = q('#framing-note');
    const state = studio.getStateSnapshot();
    note.textContent = creative ? buildEditPrompt(text, only.checked) : buildPhotoPrompt(state, text, only.checked);
    note.previousElementSibling.textContent =
      'Prompt preview · ' +
      (only.checked
        ? 'Custom only'
        : { face: 'Face', bust: 'Bust', body: 'Full body', crop: 'Custom crop' }[state.framing.mode]);
  }
  studio.controls.addEventListener('change', () => {
    if (panel.isConnected && !controller) updatePrompt();
  });
  custom.oninput = updatePrompt;
  only.onchange = () => {
    if (!custom.value.trim() && only.checked) custom.value = q('#framing-note').textContent;
    updatePrompt();
  };
  function editPrompt(text, exact = false) {
    custom.value = text;
    only.checked = exact;
    updatePrompt();
    custom.focus();
  }
  q('#example-style').onclick = () => editPrompt('Blue hair, pale skin, wearing a blue jacket over a white T-shirt.');
  q('#clear-style').onclick = () => editPrompt('');
  q('#reuse-style').onclick = () =>
    editPrompt(current.settings.customPrompt ?? current.settings.prompt, current.settings.customOnly ?? true);
  const refresh = () => {
    updatePrompt();
    if (!controller) hide();
  };
  const select = (entry) => {
    current = entry;
    q('#results').hidden = false;
    q('#reuse-style').hidden = !entry.settings.prompt;
    q('#save-photo').href = viewUrl(entry.image);
    q('#save-photo').download = entry.image.filename;
    q('#upscale').disabled = !!entry.settings.upscaled;
    hide();
    viewer.open(entry);
    for (const button of q('#photos').children)
      button.setAttribute('aria-pressed', String(button.dataset.image === viewUrl(entry.image)));
  };
  const add = (entry) => {
    const button = document.createElement('button');
    button.type = 'button';
    const image = new Image();
    image.src = viewUrl(entry.image);
    image.loading = 'lazy';
    image.alt = entry.image.filename;
    button.dataset.image = viewUrl(entry.image);
    const caption = document.createElement('span');
    caption.textContent = entry.settings.upscaled ? '2×' : entry.settings.engine;
    button.append(image, caption);
    button.onclick = () => {
      if (!controller) select(entry);
    };
    button.title = entry.settings.engine + ' · Seed ' + entry.settings.seed;
    q('#photos').prepend(button);
  };
  async function gallery() {
    if (!location.pathname.startsWith('/rocketbox/app/')) return;
    const res = await fetch('./gallery');
    if (!res.ok) return;
    const entries = (await res.json()).entries.filter((e) => e.image && e.guide && e.state && e.settings);
    for (const entry of entries.reverse()) {
      // Older upscales stored the shared guide but no source photo.
      if (entry.settings.upscaled && !entry.settings.original) {
        const matches = entries.filter(
          (e) =>
            !e.settings.upscaled &&
            viewUrl(e.guide) === viewUrl(entry.guide) &&
            e.settings.seed === entry.settings.seed,
        );
        if (matches.length === 1) entry.settings.original = matches[0].image;
      }
      add(entry);
    }
  }
  gallery().catch(() => {
    status.textContent = 'Gallery unavailable';
  });
  const defaults = () => {
    const inputs = modes[field('engine').value][7].inputs;
    for (const key of ['steps', 'cfg', 'denoise']) field(key).value = inputs[key];
  };
  field('engine').onchange = () => {
    defaults();
    updatePrompt();
  };
  defaults();
  q('#inspect').onclick = () => viewer.open(current);
  q('#edit').onclick = async () => {
    hide();
    await restore(current.state);
  };
  q('#cancel').onclick = () => controller?.abort();
  q('#upscale').onclick = () => run(true);
  panel.onsubmit = (e) => {
    e.preventDefault();
    run(false);
  };
  async function run(enlarge) {
    if (controller || !studio.currentAvatar) return;
    if (!enlarge && field('engine').value === 'Creative' && !custom.value.trim()) {
      status.textContent = 'Describe what to change first, or use Quality to match the character.';
      custom.focus();
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    const locks = [
      ...panel.querySelectorAll('input,select,textarea,button:not(#cancel)'),
      ...document.querySelectorAll('.fc-rail-btn,.studio-quick :is(button,input,select),.fc-header button,#focus-mode'),
    ].filter((el) => !el.disabled);
    for (const el of locks) el.disabled = true;
    q('#cancel').hidden = false;
    progress.value = 0;
    try {
      const hooks = {
        onPreview: (blob) => show(blob),
        onProgress: (v, max) => {
          progress.value = v / max;
          status.textContent = 'Sampling ' + v + ' / ' + max;
        },
      };
      let graph, state, guide, settings;
      if (enlarge) {
        status.textContent = 'Upscaling 2×…';
        graph = structuredClone(upscale);
        graph[1].inputs.image =
          [current.image.subfolder, current.image.filename].filter(Boolean).join('/') + ' [output]';
        state = current.state;
        guide = current.guide;
        settings = { ...current.settings, upscaled: true, original: current.image };
        show(viewUrl(current.image));
      } else {
        status.textContent = 'Rendering Rocketbox guide…';
        const engine = field('engine').value,
          size = Number(field('size').value);
        if (field('random').checked) field('seed').value = crypto.getRandomValues(new Uint32Array(1))[0];
        state = studio.getStateSnapshot();
        const capture = studio.capture(size, true);
        show(capture.snapshot);
        graph = structuredClone(modes[engine]);
        graph[60] = guideNode({ ...state, ...capture }, size);
        const guideResult = await client.run(
          { 60: graph[60], 63: { class_type: 'PreviewImage', inputs: { images: ['60', 2] } } },
          {},
          signal,
        );
        guide = guideResult[63]?.images?.[0];
        if (!guide) throw Error('Missing Rocketbox guide');
        show(viewUrl(guide));
        status.textContent = 'Loading ' + engine + ' model…';
        const customPrompt = custom.value.trim(),
          customOnly = only.checked;
        const creative = engine === 'Creative';
        const prompt = creative ? buildEditPrompt(customPrompt, customOnly) : buildPhotoPrompt(state, customPrompt, customOnly);
        if (engine === 'Quality' || creative) {
          const compact = 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors';
          const info = await fetch('/object_info/CLIPLoader', { signal }).then((r) => r.json());
          if (info.CLIPLoader?.input?.required?.clip_name?.[0]?.includes(compact))
            graph[creative ? 102 : 2].inputs.clip_name = compact;
        }
        if (engine === 'Flux') graph[4].inputs.text = prompt;
        else {
          Object.assign(graph[creative ? 10 : 4].inputs, { width: size, height: size });
          graph[4].inputs.prompt = prompt;
        }
        if (creative) {
          Object.assign(graph[104].inputs, { width: size, height: size, prompt: buildPhotoPrompt(state) });
          graph[107].inputs.seed = Number(field('seed').value);
        }
        settings = { engine, size, prompt, customPrompt, customOnly };
        for (const key of ['seed', 'steps', 'cfg', 'denoise'])
          settings[key] = graph[7].inputs[key] = Number(field(key).value);
      }
      const result = await client.run(graph, hooks, signal);
      const image = result[enlarge ? 5 : 9]?.images?.[0];
      if (!image) throw Error('No saved image returned by ComfyUI.');
      const entry = { image, guide, state, settings };
      add(entry);
      select(entry);
      progress.value = 1;
      status.textContent = 'Saved · ' + image.filename;
      try {
        const res = await fetch('./gallery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
        if (!res.ok) throw Error();
      } catch {
        status.textContent = 'Image saved. Session gallery unavailable.';
      }
    } catch (error) {
      hide();
      if (enlarge) viewer.open(current);
      status.textContent = signal.aborted ? 'Cancelled' : error.message;
    } finally {
      for (const el of locks) el.disabled = false;
      q('#upscale').disabled = !!current?.settings.upscaled;
      q('#cancel').hidden = true;
      controller = null;
    }
  }
  return { panel, refresh, hide };
}
