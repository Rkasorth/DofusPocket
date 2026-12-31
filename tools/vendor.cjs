// The desktop program never downloads models or JavaScript at runtime.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const out = 'app/vendor';
fs.mkdirSync(out, {recursive:true});
const version = require('../package.json').version.replace(/\.0$/, '');
fs.writeFileSync(path.join(out, 'version.js'), 'const PocketVersion = '+JSON.stringify(version)+';\n');
for (const name of ['tesseract.min.js', 'worker.min.js']) {
  for (const suffix of ['', '.LICENSE.txt']) {
    fs.copyFileSync('node_modules/tesseract.js/dist/' + name + suffix, path.join(out, name + suffix));
  }
}
for (const variant of ['lstm', 'simd-lstm']) {
  const name = 'tesseract-core-' + variant + '.wasm.js';
  fs.copyFileSync('node_modules/tesseract.js-core/' + name, path.join(out, name));
}
const data = fs.readFileSync('node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz');
fs.writeFileSync(path.join(out, 'fra.traineddata'), zlib.gunzipSync(data));
fs.copyFileSync('node_modules/tesseract.js/LICENSE.md', path.join(out,'LICENSE-Tesseract.js.md'));
fs.copyFileSync('node_modules/tesseract.js-core/LICENSE', path.join(out,'LICENSE-Tesseract-core.txt'));
fs.copyFileSync('node_modules/qrcode-generator/dist/qrcode.js', path.join(out,'qrcode.js'));
