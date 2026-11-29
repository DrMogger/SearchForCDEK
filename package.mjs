import {readFile,writeFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
const root=dirname(fileURLToPath(import.meta.url));
const html=await readFile(join(root,'dist/index.html'),'utf8');
const css=await readFile(join(root,'dist/style.css'),'utf8');
const js=await readFile(join(root,'dist/app.js'),'utf8');
const font=await readFile(join(root,'dist/onest.ttf'));
// Replacement callbacks insert code literally, including $&, $` and $'.
// Escaping raw-text HTML terminators is separate from JavaScript escaping.
const inlineCss=css.replace("url(onest.ttf)",()=>`url('data:font/ttf;base64,${font.toString('base64')}')`);
const embeddedJs=js.replace(/<\/script/gi,()=>'<\\/script');
const output=html.replace('<link rel="stylesheet" href="style.css">',()=>`<style>${inlineCss}</style>`).replace('<script src="app.js"></script>',()=>`<script>${embeddedJs}</script>`);
const scripts=[...output.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)];
assert.equal(scripts.length,1,'Standalone must contain exactly one complete script');
assert.equal(scripts[0][1],embeddedJs,'Standalone script changed during packaging');
new Script(scripts[0][1],{filename:'gruzopotok.html'});
assert.ok(!output.includes('<script src="app.js">'),'External script left in standalone');
await writeFile(join(root,'gruzopotok.html'),output);
console.log('Standalone application: '+join(root,'gruzopotok.html'));
