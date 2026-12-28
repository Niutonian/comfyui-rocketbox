import { app } from '/scripts/app.js';
function openRocketboxStudio(node) {
  const widget = (name) => node.widgets.find((w) => w.name === name);
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'width:96vw;height:94vh;padding:8px;background:#151921;color:white;border:1px solid #444';
  dialog.innerHTML =
    '<button disabled>Apply</button> <button>Cancel</button><span></span><iframe title="Rocketbox Studio" style="border:none;width:100%;height:calc(100% - 36px);display:block"></iframe>';
  const [apply, cancel] = dialog.querySelectorAll('button'),
    frame = dialog.querySelector('iframe');
  dialog.onclose = () => dialog.remove();
  cancel.onclick = () => dialog.close();
  frame.addEventListener('editorready', async () => {
    const editor = frame.contentWindow.rocketboxEditor;
    try {
      const json = widget('state_json')?.value;
      if (json) await editor.restore(JSON.parse(json));
    } catch (error) {
      dialog.querySelector('span').textContent = 'Could not restore saved state. ' + error.message;
    }
    apply.disabled = false;
    apply.onclick = () => {
      try {
        const state = editor.capture(Number(widget('size')?.value) || 512);
        for (const [key, value] of [
          ['state_json', JSON.stringify(state)],
          ['view', state.framing.angle],
        ]) {
          const w = widget(key);
          w.value = value;
          w.callback?.(value);
        }
        node.setDirtyCanvas?.(true, true);
        dialog.close();
      } catch (error) {
        dialog.querySelector('span').textContent = error.message;
      }
    };
  });
  frame.src = '/rocketbox/app/?node';
  document.body.append(dialog);
  dialog.showModal();
}
// Register ComfyUI Extension
app.registerExtension({
  name: 'rocketbox.studio',
  nodeCreated(node) {
    if (node.comfyClass !== 'RocketboxStudio' && node.type !== 'RocketboxStudio') return;

    node.addWidget(
      'button',
      'Open Studio',
      null,
      () => {
        openRocketboxStudio(node);
      },
      { serialize: false },
    );

    node.addWidget(
      'button',
      'Open Rocketbox App',
      null,
      () => {
        window.open('/rocketbox/app/', '_blank', 'noopener');
      },
      { serialize: false },
    );
  },
});
