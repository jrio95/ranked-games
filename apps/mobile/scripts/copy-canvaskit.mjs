// Skia on the web runs on CanvasKit. Publish the WebAssembly file that matches
// the installed Skia at /canvaskit.wasm (Expo serves public/ at the site root).
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';

const fromApp = createRequire(import.meta.url);
const fromSkia = createRequire(fromApp.resolve('@shopify/react-native-skia/package.json'));
// LoadSkiaWeb imports the "full" build, so the WebAssembly must come from the same folder.
const source = fromSkia.resolve('canvaskit-wasm/bin/full/canvaskit.wasm');
const target = new URL('../public/canvaskit.wasm', import.meta.url);

const size = (file) => {
  try {
    return statSync(file).size;
  } catch {
    return -1;
  }
};

if (size(source) !== size(target)) {
  mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
  copyFileSync(source, target);
}
