import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';

const here = import.meta.dirname;
const root = resolve(here, '..');

function catalog() {
  const id = 'virtual:catalog';
  return {
    name: 'avatar-catalog',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null;
      const file = join(root, 'pipeline', 'avatars.json');
      this.addWatchFile(file);
      const { avatars } = JSON.parse(readFileSync(file, 'utf8'));
      const slim = avatars.map(({ id: name, category, gender, age, profession }) => ({
        id: name,
        lods: ['full', 'high', 'mid', 'low'],
        category,
        gender,
        age,
        profession,
      }));
      return `export default ${JSON.stringify(slim)};`;
    },
  };
}

// The dev server reads the same assets/ folder ComfyUI serves. Run "npm run assets" first.
function serveAssets() {
  return {
    name: 'serve-assets',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /^\/assets\/([A-Za-z0-9_-]+(?:\.(?:full|high|mid|low))?\.(glb|webp))(?:\?|$)/.exec(req.url ?? '');
        const file = match && join(root, 'assets', match[1]);
        if (!file || !existsSync(file)) return next();
        res.setHeader('Content-Type', match[2] === 'glb' ? 'model/gltf-binary' : 'image/webp');
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  root: here,
  base: './',
  server: { port: 5174 },
  resolve: { alias: { 'rocketbox-threejs': resolve(root, 'src/lib/index.ts') } },
  build: { outDir: resolve(root, 'dist'), emptyOutDir: true, chunkSizeWarningLimit: 900 },
  plugins: [catalog(), serveAssets()],
});
