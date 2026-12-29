import { readFile, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');
const scripts = [...html.matchAll(/<script type="module"[^>]* src="([^"]+)"><\/script>/g)];
if (scripts.length !== 1 || html.includes('rel="modulepreload"')) {
  throw new Error('Portable build expects one self-contained entry module.');
}

const files = {};
for (const [path, type] of Object.entries({
  './models/character.glb': 'model/gltf-binary',
  './draco/draco_decoder.js': 'text/javascript',
  './draco/draco_wasm_wrapper.js': 'text/javascript',
  './draco/draco_decoder.wasm': 'application/wasm',
})) {
  const data = await readFile(new URL(path, dist));
  files[path] = { type, base64: data.toString('base64') };
}

const [tag, src] = scripts[0];
const bundle = await readFile(new URL(src, dist), 'utf8');
const portable = html.replace(tag, () => [
  '<script type="application/json" id="portable-assets">' + JSON.stringify(files) + '</script>',
  '<script type="module">' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>',
].join('\n'));
await writeFile(new URL('stocking-sim.html', dist), portable);
const demo = portable.replace('<body class="studio-slate">', '<body class="studio-slate" data-demo="liquid=water&amp;rain=1&amp;view=4">');
if (demo === portable) throw new Error('Missing liquid demo entry point');
await writeFile(new URL('stocking-liquid.html', dist), demo);
const ink = portable.replace('<body class="studio-slate">', '<body class="studio-slate" data-demo="preset=white&amp;liquid=jade&amp;rain=1&amp;view=1">');
await writeFile(new URL('stocking-ink.html', dist), ink);
console.log('Built stocking-sim.html, stocking-liquid.html and stocking-ink.html');
