// Character state serialization, localStorage management, JSON import/export, and Undo/Redo

const STORAGE_KEY = 'rocketbox.characters.v1';
const OLD_STORAGE_KEY = 'faceclay.rocketbox.characters.v1'; // keeps sculpts saved before the rename
const HISTORY_LIMIT = 30;

export class HistoryManager {
  constructor(onRestore) {
    this.stack = [];
    this.index = -1;
    this.onRestore = onRestore;
    this.locked = false;
  }

  push(state) {
    if (this.locked) return;
    const json = JSON.stringify(state);
    // Don't push duplicate states
    if (this.index >= 0 && this.stack[this.index] === json) return;

    // Truncate any redo branch
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(json);
    if (this.stack.length > HISTORY_LIMIT) {
      this.stack.shift();
    } else {
      this.index++;
    }
  }

  canUndo() {
    return this.index > 0;
  }

  canRedo() {
    return this.index < this.stack.length - 1;
  }

  undo() {
    if (!this.canUndo()) return;
    this.index--;
    this.locked = true;
    try {
      this.onRestore(JSON.parse(this.stack[this.index]));
    } finally {
      this.locked = false;
    }
  }

  redo() {
    if (!this.canRedo()) return;
    this.index++;
    this.locked = true;
    try {
      this.onRestore(JSON.parse(this.stack[this.index]));
    } finally {
      this.locked = false;
    }
  }

  clear() {
    this.stack = [];
    this.index = -1;
  }
}

export class LibraryManager {
  constructor() {
    this.characters = this.loadFromStorage();
  }

  loadFromStorage() {
    try {
      const data = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(OLD_STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.characters));
    } catch (e) {
      console.warn('Could not save to localStorage:', e);
    }
  }

  saveCharacter(name, state) {
    const entry = {
      id: `char_${Date.now()}`,
      name: name || `Sculpt ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      createdAt: new Date().toISOString(),
      avatarId: state.avatarId,
      lod: state.lod,
      state,
    };
    this.characters.unshift(entry);
    this.saveToStorage();
    return entry;
  }

  deleteCharacter(id) {
    this.characters = this.characters.filter((c) => c.id !== id);
    this.saveToStorage();
  }

  exportJson(state, filename) {
    const payload = {
      schema: 'rocketbox.v1',
      exportedAt: new Date().toISOString(),
      ...state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `rocketbox-${state.avatarId || 'character'}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async importJson(file) {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data.avatarId && !data.morphs) {
      throw new Error('Invalid Rocketbox character JSON file');
    }
    return data;
  }

  captureSnapshot(renderer, canvas, filename = 'rocketbox-portrait.png') {
    return new Promise((resolve) => {
      renderer.render(renderer.scene || renderer.currentScene, renderer.camera || renderer.currentCamera);
      canvas.toBlob((blob) => {
        if (!blob) return resolve(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        resolve(true);
      }, 'image/png');
    });
  }
}
