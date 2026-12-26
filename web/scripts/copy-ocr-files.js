// Puts the files that read screenshots in public/ocr, so the app serves them itself. Runs before "dev" and "build".
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'public', 'ocr');

const tesseract = path.dirname(require.resolve('tesseract.js/package.json', { paths: [ROOT] }));
const core = path.dirname(require.resolve('tesseract.js-core/package.json', { paths: [tesseract] }));
const language = (code) =>
  path.join(path.dirname(require.resolve(`@tesseract.js-data/${code}/package.json`, { paths: [ROOT] })), '4.0.0_best_int', `${code}.traineddata.gz`);

const files = [
  path.join(tesseract, 'dist', 'worker.min.js'),
  // The worker takes the first one when the browser supports SIMD
  path.join(core, 'tesseract-core-simd-lstm.wasm.js'),
  path.join(core, 'tesseract-core-lstm.wasm.js'),
  language('eng'),
  language('fra'),
];

fs.rmSync(TARGET, { recursive: true, force: true });
fs.mkdirSync(TARGET, { recursive: true });
for (const file of files) fs.copyFileSync(file, path.join(TARGET, path.basename(file)));
