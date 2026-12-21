// The page as a person uses it, in a real Edge or Chrome: open the ROM, look around, save and export textures, replace one, change a colour, build a ROM,
// and compare it byte for byte with the command-line tool's. Then what an earlier version left behind: a working folder and the browser's own storage,
// each refused or offered back as it is, never read as edits.
//
//   ELTALE_ROM=<your ROM> deno run -A tests/test_page.js [FOLDER]
//
// FOLDER: the application to check, such as an unpacked release ZIP (its page, app/ and python/); by default this repository's.
// Part A runs from file:// with no folder chosen: browser storage and downloads. Part B runs over a local server with the browser's private folder
// standing in for the folder a person chooses, because a headless browser cannot answer the folder dialog. Output stays in tests/out/page.
import { launch, serve, checker, sleep } from './lib/browser.js';
import { REPO, romPath, loadApp, fresh, python, same, walk, csv } from './lib/setup.js';

const I = await loadApp();
const ROM_PATH = romPath(), OUT = fresh('page'), rom = Deno.readFileSync(ROM_PATH);
const APPDIR = Deno.args[0] ? Deno.args[0].replaceAll('\\', '/').replace(/\/$/, '') : REPO;      // the page and python/ under test
I.use(rom);
const check = checker();
const PAGE = 'file:///' + encodeURI(APPDIR.replace(/^\//, '') + '/Eltale Asset Explorer.html') + '?nopicker=1';
const PORT = 9350, HTTP = 9351;

// ---- what the command-line tool says
const pyx = OUT + '/py_export';
let r = python([APPDIR + '/python/export_images.py', ROM_PATH, '--out', pyx]);
if (!r.ok) throw new Error(r.err);
const manifest = csv(Deno.readTextFileSync(pyx + '/manifest.csv'));
const owned = name => manifest.filter(m => m.used_by.split('; ').includes(name)).map(m => m.path).sort();
const houndFiles = owned('Hell Hound');
Deno.writeFileSync(OUT + '/wrong size.png', await I.writePng(3, 3, { type: 6, samples: new Uint8Array(36) }));
Deno.writeTextFileSync(OUT + '/not a picture.png', 'nope');
// the edit both sides make, to a texture the page shows drawn whole (chosen once the page shows Hell Hound)
let row, paintedPng, pythonRom, pythonReport;
const pyMod = OUT + '/py_mod';
async function prepare(path) {
    row = I.records.find(t => t.path === path);
    const painted = I.decode(rom, row);
    for (let i = 0; i < painted.length; i += 4) { painted[i] = 255 - painted[i]; painted[i + 3] = 255; }
    paintedPng = await I.writePng(row.w, row.h, { type: 6, samples: painted });
    Deno.writeFileSync(OUT + '/My painting.png', paintedPng);
    Deno.mkdirSync(pyMod + '/' + row.path.slice(0, row.path.lastIndexOf('/')), { recursive: true });
    Deno.writeFileSync(pyMod + '/' + row.path, paintedPng);
    const p = python([APPDIR + '/python/build_rom.py', pyMod, '--rom', ROM_PATH, '--out', OUT + '/python.z64']);
    if (!p.ok) throw new Error(p.err);
    pythonRom = Deno.readFileSync(OUT + '/python.z64');
    pythonReport = Deno.readTextFileSync(OUT + '/python.z64.report.txt').replaceAll('\r\n', '\n');
}

const server = serve(APPDIR, HTTP);
const b = await launch(OUT, PORT);
const viewHash = `(() => { const c = document.querySelector('#gl'); return c.toDataURL().length + ':' + c.toDataURL().slice(-400); })()`;
const status = () => b.text('#status');
async function open(url) {
    await b.go(url);
    await b.until(`document.querySelector('#status').textContent !== 'No ROM open' || document.readyState === 'complete'`, 3000);
    if (await status() === 'No ROM open') {
        await b.feed('#romInput', [ROM_PATH]);
        if (!await b.until(`document.querySelector('#status').textContent.startsWith('Brian')`)) throw new Error('the ROM did not open');
    }
    await b.until(`document.querySelector('#status').textContent.startsWith('Brian')`);
}
async function hound() {
    await b.click('#leftTabs [data-side=models]');
    await b.select('#source', 'monster');
    await b.clickText('#models .row', 'Hell Hound');
    await b.until(`document.querySelector('#status').textContent.startsWith('Hell Hound')`);
    await b.click('#tabs [data-tab=tex]');
    await b.until(`document.querySelectorAll('#texGrid canvas').length > 0`);
    await b.js(`document.querySelector('#play').textContent === 'Pause' && document.querySelector('#play').click()`);
}
const pick = path => b.js(`(() => { const i = window.eltaleSeen().findIndex(s => s.file === ${JSON.stringify(path)} && s.whole); if (i >= 0) document.querySelectorAll('#texGrid canvas')[i].id = 'thisthumb'; return i; })()`);
async function replaceWith(path) {
    // the button opens a dialog a test cannot answer, so the file goes straight to the input it fills
    await b.js(`(() => { const inp = document.querySelector('#replaceInput'); inp.click = () => {}; [...document.querySelectorAll('#texPreview button')].find(x => x.textContent.startsWith('Replace')).click(); })()`);
    await b.feed('#replaceInput', [path]);
    await sleep(300);
    if (await b.until(`!document.querySelector('#ask').hidden`, 1500)) await b.click('#askGo');     // a change that reaches further asks first
}

try {
    // ---------------------------------------------------------------- what Texture Tool 2 left in this browser
    await b.go(PAGE);
    await b.js(`new Promise((ok, no) => { const q = indexedDB.open('eltale-tool', 2); q.onupgradeneeded = () => { q.result.createObjectStore('files'); q.result.createObjectStore('imports'); }; q.onsuccess = () => { const db = q.result, t = db.transaction(['files', 'imports'], 'readwrite'); t.objectStore('imports').put(new Uint8Array([137, 80, 78, 71]), 'tex_86F770_16x1_rgba16.png'); t.objectStore('files').put({ ad74e8: [16, 160, 64] }, 'tints'); t.oncomplete = () => { db.close(); ok(); }; t.onerror = () => no(t.error); }; q.onerror = () => no(q.error); })`);

    // ---------------------------------------------------------------- A: no folder chosen
    console.log('--- browser storage and downloads');
    await b.go(PAGE);
    check(await status() === 'No ROM open', 'a fresh browser asks for the ROM');
    await open(PAGE);
    check(await b.until(`!document.querySelector('#forget').hidden`), 'the ROM opens and is remembered');
    check(/Export all 3,466 files/.test(await b.text('#exportWhole')), 'the Textures tab offers ' + await b.text('#exportWhole'));
    await b.click('#tabs [data-tab=edits]');
    check(await b.until(`document.querySelector('#editList').textContent.includes('Texture Tool 1 or 2 kept')`, 5000), 'the old version\u2019s storage is named: ' + (await b.text('#editList')).slice(0, 90));
    const old = await b.download('.zip', () => b.clickText('#editList button', 'Download them'));
    const oldFiles = old ? await I.readZip(Deno.readFileSync(`${OUT}/downloads/${old}`)) : [];
    check(oldFiles.map(f => f.path).sort().join() === 'textures/tex_86F770_16x1_rgba16.png,tints.json', 'and offered back as it was: ' + oldFiles.map(f => f.path).join(', '));
    check(await b.text('#tabEdits') === 'Edits', 'none of it counts as an edit');

    // the models' textures are the files that hold what they draw
    await hound();
    const seen = await b.js(`window.eltaleSeen()`), seenFiles = [...new Set(seen.map(s => s.file).filter(Boolean))].sort();
    check(JSON.stringify(seenFiles) === JSON.stringify(houndFiles), `Hell Hound draws the files the index gives it: ${seenFiles.length} and ${houndFiles.length}; missing ${houndFiles.filter(f => !seenFiles.includes(f)).slice(0, 3)}; extra ${seenFiles.filter(f => !houndFiles.includes(f)).slice(0, 3)}`);
    const own = manifest.filter(m => m.used_by === 'Hell Hound').map(m => m.path), drawnWhole = seen.filter(s => s.whole && s.fmt === 'RGBA' && s.w >= 16 && own.includes(s.file));
    check(drawnWhole.length > 0, `${seen.filter(s => s.whole).length} of its ${seen.length} textures are drawn as their files store them; ${drawnWhole.length} of those are its own alone`);
    await prepare(drawnWhole[0].file);
    check(await pick(row.path) >= 0, 'the test texture is in the grid');
    await b.click('#thisthumb');
    await b.until(`document.querySelector('#texPreview dl') !== null`);
    check((await b.text('#texPreview dl')).includes(row.path), 'its panel names its file: ' + (await b.text('#texPreview dl')).slice(0, 110));
    let name = await b.download('.png', () => b.clickText('#texPreview button', 'Save this texture'));
    check(name === row.file && same((await I.readPng(Deno.readFileSync(`${OUT}/downloads/${name}`))).samples, I.content(rom, row).samples), 'Save this texture: ' + name + ', the content the decompilation writes');
    name = await b.download('.zip', () => b.click('#exportAll'));
    const zip = name ? await I.readZip(Deno.readFileSync(`${OUT}/downloads/${name}`)) : [];
    check(JSON.stringify(zip.map(f => f.path).sort()) === JSON.stringify(houndFiles), `Export all: ${zip.length} files at their paths in the decompilation`);
    let sameContent = zip.length > 0;
    for (const f of zip) { const t = I.records.find(x => x.path === f.path), a = await I.readPng(f.bytes), c = I.content(rom, t); if (!same(a.samples, c.samples)) sameContent = false; }
    check(sameContent, 'each with the content the decompilation writes');

    // refused replacements leave everything alone
    await replaceWith(OUT + '/wrong size.png');
    check(await b.until(`document.querySelector('#texNote').textContent.includes('must stay')`, 8000), 'a picture of the wrong size: ' + (await b.text('#texNote')).slice(0, 80));
    await replaceWith(OUT + '/not a picture.png');
    check(await b.until(`document.querySelector('#texNote').textContent.includes('not a PNG')`, 8000), 'something not a picture: ' + (await b.text('#texNote')).slice(0, 80));
    check(await b.text('#tabEdits') === 'Edits', 'neither was kept');

    // a real one, under a name of the person's own
    const before = await b.js(viewHash);
    await replaceWith(OUT + '/My painting.png');
    check(await b.until(`document.querySelector('#tabEdits').textContent === 'Edits (1)'`, 10000), 'Replace: ' + await b.text('#tabEdits'));
    await sleep(800);
    check(before !== await b.js(viewHash), 'the model on screen changed');
    check(await b.js(`document.querySelector('#texGrid canvas.edited') !== null`), 'its thumbnail is marked');
    await b.click('#tabs [data-tab=edits]');
    name = await b.download('.z64', () => b.click('#buildRom'));
    const built = name ? Deno.readFileSync(`${OUT}/downloads/${name}`) : new Uint8Array(0);
    check(name === 'my_mod.z64' && same(built, pythonRom), 'Build ROM: the same ROM as the command-line tool, byte for byte');
    check((await b.text('#report')).trim() === pythonReport.trim(), 'and the same report: ' + (await b.text('#report')).split('\n')[0]);
    check(same(Deno.readFileSync(ROM_PATH), rom), 'the ROM file you opened is untouched');
    await b.go(PAGE);
    check(await b.until(`document.querySelector('#status').textContent.startsWith('Brian') && document.querySelector('#tabEdits').textContent === 'Edits (1)'`), 'a reload keeps the ROM and the edit');

    // the Textures tab
    await b.click('#leftTabs [data-side=textures]');
    await b.type('#modelFilter', 'hell hound');
    await sleep(200);
    const folders = await b.js(`[...document.querySelectorAll('#models .row')].map(d => d.textContent)`);
    check(folders.some(f => f.startsWith('hell_hound')), 'Textures, searched by the monster\u2019s name, finds its folder: ' + folders.slice(0, 4).join(', '));
    await b.clickText('#models .row', 'hell_hound');
    await b.until(`document.querySelector('#status').textContent.includes('hell_hound')`, 5000);
    await b.click(`#texCells figure[data-path="${row.path}"]`);
    check(await b.until(`document.querySelector('#texPreview').textContent.includes('Undo replace')`, 5000), 'the replaced file is known here too');
    await b.clickText('#texPreview button', 'Undo replace');
    check(await b.until(`document.querySelector('#tabEdits').textContent === 'Edits'`, 8000), 'Undo replace takes it out');

    // a folder of edits: the export, one file painted, and a file named the way Texture Tool 2 named them
    const bulk = OUT + '/bulk';
    for (const f of zip) { Deno.mkdirSync(bulk + '/' + f.path.slice(0, f.path.lastIndexOf('/')), { recursive: true }); Deno.writeFileSync(bulk + '/' + f.path, f.bytes); }
    Deno.writeFileSync(bulk + '/' + row.path, paintedPng);
    const bulkZip = OUT + '/bulk.zip';
    Deno.writeFileSync(bulkZip, (await import('file:///' + REPO.replace(/^\//, '') + '/app/model_export.js'), globalThis.ModelExport.makeZip(walk(bulk).map(f => [f.path, f.bytes]).concat([['old/tex_86F770_16x1_rgba16.png', paintedPng]]))));
    await b.click('#tabs [data-tab=edits]');
    await b.feed('#addFilesInput', [bulkZip]);
    check(await b.until(`document.querySelector('#tabEdits').textContent === 'Edits (1)'`, 20000), `adding ${zip.length + 1} files keeps the one that changed: ${(await status()).slice(0, 80)}`);
    check((await b.text('#editNote')).includes('Texture Tool 1 and 2'), 'and refuses the old name, saying why: ' + (await b.text('#editNote')).split('\n')[1]?.slice(0, 100));
    for (let i = 0; i < 10 && await b.js(`document.querySelector('#editList button') !== null && document.querySelector('#editList button').textContent === '×'`); i++) { await b.click('#editList button'); await sleep(250); }

    // a grey texture's colour
    await b.click('#leftTabs [data-side=models]');
    await b.select('#source', 'brian');
    await b.until(`document.querySelector('#status').textContent.startsWith('Brian')`);
    await b.click('#tabs [data-tab=tex]');
    await b.until(`document.querySelectorAll('#texGrid canvas').length > 0`);
    await b.js(`document.querySelector('#play').textContent === 'Pause' && document.querySelector('#play').click()`);
    const greys = await b.js(`window.eltaleSeen().map((s, i) => [s.fmt, s.rom, i]).filter(s => s[0] === 'I' || s[0] === 'IA')`);
    const hair = greys.find(g => g[1] === 0x869A50);
    check(!!hair, `Brian has ${greys.length} grey textures, his hair among them`);
    await b.js(`document.querySelectorAll('#texGrid canvas')[${hair[2]}].id = 'hairthumb'`);
    await b.click('#hairthumb');
    check(await b.until(`document.querySelector('#texPreview .tintrow input') !== null`, 5000), 'a grey texture shows its colour');
    const look = await b.js(viewHash);
    await b.js(`(() => { const e = document.querySelector('#texPreview .tintrow input'); e.value = '#10a040'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    if (await b.until(`!document.querySelector('#ask').hidden`, 2000)) await b.click('#askGo');
    check(await b.until(`/^Edits \\(\\d+\\)$/.test(document.querySelector('#tabEdits').textContent)`, 10000), 'changing it counts as an edit: ' + await b.text('#tabEdits'));
    await sleep(800);
    check(await b.js(viewHash) !== look, 'Brian on screen changed');
    await b.click('#tabs [data-tab=edits]');
    name = await b.download('.z64', () => b.click('#buildRom'));
    const coloured = name ? Deno.readFileSync(`${OUT}/downloads/${name}`) : new Uint8Array(0), diffs = [];
    for (let i = 0; i < rom.length; i++) if (coloured[i] !== rom[i]) diffs.push(i);
    const sites = new Set(diffs.filter(i => i >= 0x1000).map(i => i - 4 - (coloured[i - 4] === 0xFA ? 0 : coloured[i - 5] === 0xFA ? 1 : 2)));
    check(diffs.length > 0 && [...sites].every(o => rom[o] === 0xFA && coloured[o + 4] === 0x10 && coloured[o + 5] === 0xA0 && coloured[o + 6] === 0x40), `the ROM changes only those colour commands: ${sites.size} of them`);
    Deno.writeFileSync(OUT + '/coloured.z64', coloured);
    check(python([APPDIR + '/python/n64crc.py', OUT + '/coloured.z64']).out.includes('OK'), 'and its header checksum is right');
    // the same colours, from the page's colours.json, through the command-line tool
    const colours = await b.js(`(async () => { const q = indexedDB.open('eltale-asset-explorer'); const db = await new Promise(ok => { q.onsuccess = () => ok(q.result); }); return await new Promise(ok => { const g = db.transaction('settings').objectStore('settings').get('colours'); g.onsuccess = () => { db.close(); ok(g.result); }; }); })()`);
    Deno.mkdirSync(OUT + '/py_colours', { recursive: true });
    Deno.writeTextFileSync(OUT + '/py_colours/colours.json', JSON.stringify(colours));
    r = python([APPDIR + '/python/build_rom.py', OUT + '/py_colours', '--rom', ROM_PATH, '--out', OUT + '/python_colours.z64']);
    check(r.ok && same(Deno.readFileSync(OUT + '/python_colours.z64'), coloured), 'the command-line tool builds the same ROM from the page\u2019s colours.json');
    for (let i = 0; i < 20 && await b.js(`document.querySelector('#editList button') !== null && document.querySelector('#editList button').textContent === '×'`); i++) { await b.click('#editList button'); await sleep(250); }
    check(await b.until(`document.querySelector('#tabEdits').textContent === 'Edits'`, 8000), 'taking the colours out leaves nothing to build');

    // everything
    await b.click('#leftTabs [data-side=textures]');
    await b.until(`document.querySelectorAll('#texCells figure').length > 0`);
    name = await b.download('.zip', () => b.click('#exportWhole'));
    const all = name ? await I.readZip(Deno.readFileSync(`${OUT}/downloads/${name}`)) : [];
    const pyAll = walk(pyx);
    check(all.length === pyAll.length && all.map(f => f.path).sort().join() === pyAll.map(f => f.path).sort().join(), `Export all: the same ${all.length} files as the command-line tool`);
    const manifestSame = all.find(f => f.path === 'manifest.csv'), pyManifest = pyAll.find(f => f.path === 'manifest.csv');
    check(!!manifestSame && same(manifestSame.bytes, pyManifest.bytes), 'and the same manifest.csv, byte for byte');

    // only the original ROM is remembered: a ROM you built opens, and the next visit opens the original again
    const origName = ROM_PATH.replaceAll('\\', '/').split('/').pop();
    // its catalogue: the page's own, with the painted texture's new bytes, as a build of the decompilation would write it
    const builtCat = structuredClone(globalThis.ELTALE_CATALOGUE), asset = builtCat.assets.find(x => x.id === row.id);
    asset.build.sha1 = I.sha1(pythonRom.subarray(Number(asset.build.rom), Number(asset.build.rom) + Number(asset.build.size)));
    asset.build.changed = true;
    Deno.writeTextFileSync(OUT + '/python.catalogue.json', JSON.stringify(builtCat));
    await b.feed('#catInput', [OUT + '/python.catalogue.json']);
    await sleep(500);
    await b.feed('#romInput', [OUT + '/python.z64']);
    check(await b.until(`document.querySelector('#romName').textContent.startsWith('python.z64')`, 15000), 'a ROM you built opens with its catalogue: ' + (await b.text('#romName') || await b.text('#err')).slice(0, 90));
    // what the browser keeps, read from its store once a write of 16 MB would have finished
    const keptRom = `(async () => { const q = indexedDB.open('eltale-asset-explorer'); const db = await new Promise(ok => { q.onsuccess = () => ok(q.result); }); return await new Promise(ok => { const g = db.transaction('settings').objectStore('settings').get('rom'); g.onsuccess = () => { ok(g.result ? g.result.name : null); db.close(); }; }); })()`;
    await sleep(4000);
    check(await b.js(keptRom) === origName, 'and isn\u2019t remembered: the browser keeps the original');
    await b.go(PAGE);
    check(await b.until(`document.querySelector('#romName').textContent.startsWith(${JSON.stringify(origName)})`, 15000), 'the next visit opens the original: ' + (await b.text('#romName')).slice(0, 50));

    // ---------------------------------------------------------------- B: a folder
    console.log('--- a working folder');
    const LOCAL = `http://127.0.0.1:${HTTP}/Eltale%20Asset%20Explorer.html?opfs=1`;
    await open(LOCAL);
    // a folder Texture Tool 2 worked in is refused, and left as it is
    await b.js(`(async () => { const d = await navigator.storage.getDirectory(); await d.getDirectoryHandle('import', { create: true }); const w = await (await d.getFileHandle('tints.json', { create: true })).createWritable(); await w.write('{}'); await w.close(); })()`);
    const listing = `(async () => { const d = await navigator.storage.getDirectory(), out = []; for await (const [n] of d.entries()) out.push(n); return out.sort().join(); })()`;
    const was = await b.js(listing);
    await b.click('#tabs [data-tab=edits]');
    await b.click('#workChoose');
    check(await b.until(`!document.querySelector('#ask').hidden && document.querySelector('#askLines').textContent.includes('Texture Tool 1 or 2')`, 8000), 'an old working folder is refused: ' + (await b.text('#askLines')).slice(0, 90));
    await b.click('#askNo');
    check(await b.js(listing) === was && !(await b.text('#workInfo')).startsWith('Using'), 'and left exactly as it was: ' + was);
    await b.js(`(async () => { const d = await navigator.storage.getDirectory(); await d.removeEntry('import', { recursive: true }); await d.removeEntry('tints.json'); })()`);
    await b.click('#workChoose');
    check(await b.until(`document.querySelector('#workInfo').textContent.startsWith('Using')`, 8000), 'an empty folder is used: ' + (await b.text('#workInfo')).slice(0, 70));
    await hound();
    await pick(row.path);
    await b.click('#thisthumb');
    await b.until(`document.querySelector('#texPreview dl') !== null`);
    await replaceWith(OUT + '/My painting.png');
    await b.until(`document.querySelector('#tabEdits').textContent === 'Edits (1)'`, 10000);
    // a file in the browser's private folder, by its SHA-1 (a ROM is too large to hand over whole)
    const read = p => `(async () => { let d = await navigator.storage.getDirectory(); const parts = ${JSON.stringify(p)}.split('/'), last = parts.pop(); for (const x of parts) d = await d.getDirectoryHandle(x); const b = await (await (await d.getFileHandle(last)).getFile()).arrayBuffer(); return [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].map(v => v.toString(16).padStart(2, '0')).join(''); })()`;
    check(await b.js(read('edits/' + row.path)) === I.sha1(paintedPng), 'the edit is a file at edits/' + row.path);
    await b.click('#tabs [data-tab=edits]');
    await b.click('#buildRom');
    await b.until(`document.querySelector('#status').textContent.startsWith('Built')`, 15000);
    check(await b.js(read('build/my_mod.z64')) === I.sha1(pythonRom), 'Build ROM wrote build/my_mod.z64, the command-line tool\u2019s bytes');
    // edited in an image editor while the page was open
    const other = I.decode(rom, row);
    for (let i = 0; i < other.length; i += 4) { other[i + 1] = 255 - other[i + 1]; other[i + 3] = 255; }
    const otherPng = await I.writePng(row.w, row.h, { type: 6, samples: other });
    await b.js(`(async () => { let d = await navigator.storage.getDirectory(); for (const x of ${JSON.stringify(('edits/' + row.path).split('/').slice(0, -1))}) d = await d.getDirectoryHandle(x); const w = await (await d.getFileHandle(${JSON.stringify(row.file)})).createWritable(); await w.write(Uint8Array.from(${JSON.stringify([...otherPng])})); await w.close(); window.dispatchEvent(new Event('focus')); })()`);
    await sleep(1500);
    await b.click('#buildRom');
    await b.until(`document.querySelector('#status').textContent.startsWith('Built')`, 15000);
    Deno.writeFileSync(pyMod + '/' + row.path, otherPng);
    r = python([APPDIR + '/python/build_rom.py', pyMod, '--rom', ROM_PATH, '--out', OUT + '/python2.z64']);
    check(r.ok && await b.js(read('build/my_mod.z64')) === I.sha1(Deno.readFileSync(OUT + '/python2.z64')), 'changed behind its back, the page reads it again: the next ROM is the command-line tool\u2019s again');
    // the folder's edits are a folder the command-line tool builds from
    const edits = await b.js(`(async () => { const out = []; const walk = async (d, p) => { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') await walk(h, p + n + '/'); else out.push([p + n, [...new Uint8Array(await (await h.getFile()).arrayBuffer())]]); } }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('edits'), ''); return out; })()`);
    for (const [p, bytes] of edits) { Deno.mkdirSync(OUT + '/folder_edits/' + p.slice(0, p.lastIndexOf('/') + 1), { recursive: true }); Deno.writeFileSync(OUT + '/folder_edits/' + p, Uint8Array.from(bytes)); }
    r = python([APPDIR + '/python/build_rom.py', OUT + '/folder_edits', '--rom', ROM_PATH, '--out', OUT + '/python3.z64']);
    check(r.ok && same(Deno.readFileSync(OUT + '/python3.z64'), Deno.readFileSync(OUT + '/python2.z64')), 'the edits folder, as it is, builds the same ROM with build_rom.py');
    // Export into the folder: a file in export/ that differs from the game's is left as it is; the others are written
    await b.js(`(async () => { let d = await navigator.storage.getDirectory(); for (const x of ${JSON.stringify(('export/' + row.path).split('/').slice(0, -1))}) d = await d.getDirectoryHandle(x, { create: true }); const w = await (await d.getFileHandle(${JSON.stringify(row.file)}, { create: true })).createWritable(); await w.write(new Uint8Array(${JSON.stringify([...otherPng])})); await w.close(); })()`);
    await b.click('#tabs [data-tab=tex]');
    await b.click('#exportAll');
    check(await b.until(`document.querySelector('#status').textContent.startsWith('Wrote')`, 20000), 'Export all writes into the working folder: ' + (await b.text('#status')).slice(0, 150));
    check(/^Wrote \d+ files .*1 file there differs/.test(await b.text('#status')) && await b.js(read('export/' + row.path)) === I.sha1(otherPng), 'and leaves a file there that differs from the game\u2019s as it is');
    const another = houndFiles.find(f => f !== row.path);
    // compared as pictures: Edge and Deno compress the same PNG differently
    const there = await b.js(`(async () => { let d = await navigator.storage.getDirectory(); const parts = ${JSON.stringify(('export/' + another).split('/'))}, last = parts.pop(); for (const x of parts) d = await d.getDirectoryHandle(x); return [...new Uint8Array(await (await (await d.getFileHandle(last)).getFile()).arrayBuffer())]; })()`);
    check(same((await I.readPng(Uint8Array.from(there))).samples, I.content(rom, I.records.find(t => t.path === another)).samples), 'the others are the game\u2019s files: ' + another);

    check(b.errors.length === 0, 'no errors on the page' + (b.errors.length ? ': ' + b.errors.slice(0, 3).join(' | ') : ''));
} catch (e) {
    check(false, 'stopped: ' + e.message);
    await b.shot('stopped').catch(() => {});
} finally {
    await b.close();
    await server.shutdown();
}
Deno.exit(check.done() ? 1 : 0);
