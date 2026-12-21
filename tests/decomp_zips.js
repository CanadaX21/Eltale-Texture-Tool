// The edits that tests/test_decomp.py puts into a clone of the decompilation, made as a person makes them: edited files through the page's builder, then
// "Save for the decompilation". Each zip goes with the ROM the application builds from the same edits, which the clone must build too.
//
//   ELTALE_ROM=<your ROM> deno run -A tests/decomp_zips.js OUT
//
//   every_format   three textures of each of the six formats, painted over (colour-indexed ones as palette images and as plain RGB images)
//   colours        three colours of grey textures
//   mixed          six textures and the three colours
//   one_picture    one texture alone
import { romPath, loadApp } from './lib/setup.js';

const I = await loadApp(true), [OUT] = Deno.args;
if (!OUT) throw new Error('give the folder to write the zips to');
const rom = globalThis.ModelCore.normalizeRom(Deno.readFileSync(romPath()));
I.use(rom);
Deno.mkdirSync(OUT, { recursive: true });
const builder = new I.Importer(rom);

/** The file of t, with its first n pixels painted over: a palette image keeps its palette, every other image is RGBA. */
async function painted(t, n = 24, keepIndexed = true) {
    const c = I.content(rom, t), px = I.decode(rom, t);
    if (t.fmt === 'CI' && keepIndexed) {
        const s = c.samples.slice();
        for (let i = 0; i < Math.min(n, s.length); i++) s[i] = (s[i] + 1 + i) % t.pal_n;
        return { path: t.path, bytes: await I.writePng(t.w, t.h, { ...c, samples: s }) };
    }
    for (let i = 0; i < Math.min(n, t.w * t.h); i++) { const o = i * 4; px[o] = (px[o] + 97 + i * 5) & 255; px[o + 1] = (px[o + 1] + 31) & 255; px[o + 2] = (px[o + 2] + 160) & 255; px[o + 3] = 255; }
    return { path: t.path, bytes: await I.writePng(t.w, t.h, { type: 6, samples: px }) };
}

async function zip(name, files, colours) {
    const r = await builder.run(files, colours);
    if (!r.rom) throw new Error(name + ' was refused: ' + (r.refused || []).join('; '));
    const s = await globalThis.DecompEdits.collect(I, rom, r, 'test');
    Deno.writeFileSync(`${OUT}/${name}.zip`, globalThis.ModelExport.makeZip(s.files));
    Deno.writeFileSync(`${OUT}/${name}.z64`, r.rom);
    console.log(`${name}: ${s.pictures.length} textures, ${s.colours.length} colours, ${s.left.length} not carried, the ROM ${s.edits.builds ? s.edits.builds.slice(0, 12) : '(none promised)'}`);
}

const textures = I.records.filter(t => t.kind === 'texture'), every = [];
for (const conv of ['rgba16', 'ci4', 'ci8', 'i4', 'i8', 'ia4']) {
    const l = textures.filter(t => t.conv === conv);
    for (const i of [0, l.length >> 1, l.length - 1]) if (l[i] && !every.includes(l[i])) every.push(l[i]);
}
const files = [];
for (const t of every) files.push(await painted(t, 24, every.indexOf(t) % 2 === 0));      // colour-indexed: one as a palette image, the next as RGB
const list = id => I.index.file(id), key = (id, n, to) => { const p = I.colours.commands(list(id))[n]; return [`${id}:${n}`, { was: I.colours.at(p), to }]; };
const colours = { format: 1, colours: Object.fromEntries([key('asset-10983', 0, [16, 160, 64]), key('asset-10989', 2, [200, 40, 40]), key('asset-07899', 1, [16, 160, 64])]) };
await zip('every_format', files, null);
await zip('colours', [], colours);
await zip('mixed', files.slice(0, 6), colours);
await zip('one_picture', [await painted(textures.find(t => t.id === 'asset-02424'))], null);
