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
  files[path] = { type, base64: data.toString('base64url') };
}

const [tag, src] = scripts[0];
const bundle = await readFile(new URL(src, dist), 'utf8');
const portable = html.replace(tag, () => [
  '<script type="application/json" id="portable-assets">' + JSON.stringify(files) + '</script>',
  '<script type="module">' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>',
].join('\n'));
await writeFile(new URL('human-puppet-sim.html', dist), portable);
const demos = {
  walk: 'view=5&motion=Walk',
  catwalk: 'view=5&motion=Catwalk',
  contact: 'view=6&motion=Contact',
  sway: 'view=7&motion=Sway',
  frame: 'view=7&motion=Sway&frame=562',
  upper: 'view=6&motion=Walk',
  motion: 'view=5&motion=Idle',
  liquid: 'liquid=water&rain=1&view=4',
  ink: 'preset=white&liquid=jade&rain=1&view=1',
  detail: 'preset=white&detail=1&view=4',
};
for (const [name, query] of Object.entries(demos)) {
  const demo = portable.replace('<body class="studio-slate">',
    `<body class="studio-slate" data-demo="${query.replaceAll('&','&amp;')}">`);
  if (demo === portable) throw new Error('Missing demo entry point');
  await writeFile(new URL(`human-puppet-${name}.html`, dist), demo);
}
console.log('Built the standard, walk, catwalk, contact, sway, frame, upper body, motion, liquid, ink and knit detail demos.');
