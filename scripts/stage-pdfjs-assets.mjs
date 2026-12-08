import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const srcWorker = path.join(rootDir, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs');
const destDir = path.join(rootDir, 'public', 'pdfjs');
const destWorker = path.join(destDir, 'pdf.worker.min.mjs');

if (!fs.existsSync(srcWorker)) {
  console.error(`[stage-pdfjs-assets] Missing source worker: ${srcWorker}`);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(srcWorker, destWorker);

const stats = fs.statSync(destWorker);
console.log(`[stage-pdfjs-assets] Staged public/pdfjs/pdf.worker.min.mjs (${(stats.size / 1024).toFixed(1)} KB)`);
