import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';

const distribution = new URL('../dist/', import.meta.url);
const read = (name) => readFile(new URL(name, distribution), 'utf8');
const write = (name, value) => writeFile(new URL(name, distribution), value, 'utf8');
const [index, icon, worker, assetNames] = await Promise.all([
  read('index.html'), read('icon.svg'), read('sw.js'), readdir(new URL('assets/', distribution)),
]);
const files = ['index.html', 'manifest.webmanifest', 'icon.svg', ...assetNames.sort().map((name) => `assets/${name}`)];

const hash = createHash('sha256');
for (const name of files) {
  hash.update(name);
  hash.update(await readFile(new URL(name, distribution)));
}
const hostedWorker = worker
  .replace('/* @shell-assets */ []', JSON.stringify(files))
  .replace("/* @shell-revision */ 'development'", JSON.stringify(hash.digest('hex').slice(0, 16)));

const scripts = [...index.matchAll(/<script\b[^>]*\bsrc="(\.\/assets\/[^\"]+\.js)"[^>]*><\/script>/g)];
const styles = [...index.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="(\.\/assets\/[^\"]+\.css)"[^>]*>/g)];
if (scripts.length !== 1 || !styles.length) {
  throw new Error('Portable game expected one JavaScript bundle and at least one stylesheet.');
}

const inlineAsset = (source, tag) => source.replace(new RegExp(`</${tag}`, 'gi'), (match) => `<\\/${match.slice(2)}`);
let portable = index
  .replace(/^\s*<link\b[^>]*\brel="manifest"[^>]*>\r?\n/m, '')
  .replace(/(<link\b[^>]*\brel="icon"[^>]*\bhref=")[^\"]+/, (_, start) =>
    `${start}data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}`);
const [scriptTag, scriptPath] = scripts[0];
const script = inlineAsset(await read(scriptPath), 'script');
portable = portable.replace(scriptTag, () => `<script type="module">\n${script}\n</script>`);
for (const [styleTag, stylePath] of styles) {
  const css = inlineAsset(await read(stylePath), 'style');
  portable = portable.replace(styleTag, () => `<style>\n${css}\n</style>`);
}

const rootHtml = new URL('../play.html', import.meta.url);
await Promise.all([
  write('play.html', portable),
  writeFile(rootHtml, portable, 'utf8'),
  write('sw.js', hostedWorker),
]);
console.log(`Built offline standalone dist/play.html and root play.html (${Math.round(Buffer.byteLength(portable) / 1024)} kB).`);
