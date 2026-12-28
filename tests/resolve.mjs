// Lets node --test import the TypeScript loader in src/lib the way Vite does.
import { registerHooks } from 'node:module';
const lib = new URL('../src/lib/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'rocketbox-threejs') return next(lib + 'index.ts', context);
    if (context.parentURL?.startsWith(lib) && specifier.startsWith('.')) specifier = specifier.replace(/\.js$/, '.ts');
    return next(specifier, context);
  },
});
