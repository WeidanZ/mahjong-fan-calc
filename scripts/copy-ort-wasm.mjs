import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist');
const destDir = path.join(rootDir, 'public', 'ort');

if (!fs.existsSync(srcDir)) {
  console.warn('[copy-ort] onnxruntime-web/dist not found, skipping copy.');
  process.exit(0);
}

fs.mkdirSync(destDir, { recursive: true });

for (const entry of fs.readdirSync(srcDir)) {
  if (/^ort-wasm.*\.(wasm|mjs)$/.test(entry)) {
    fs.copyFileSync(path.join(srcDir, entry), path.join(destDir, entry));
  }
}

console.log('[copy-ort] Copied onnxruntime-web WASM assets to public/ort/');
