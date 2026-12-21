// The page's app/images.js without the page, driven by tests/test_images.py, which compares what it gives with the command-line tool.
//
//   deno run -A tests/lib/images_js.js export ROM OUT [CATALOGUE]          every file of an export, written to OUT
//   deno run -A tests/lib/images_js.js build ROM CASES.json OUT [CATALOGUE]
//       CASES.json: [{ name, folder, strict, allCopies }]; writes OUT/<name>.json ({ refused } or { lines, sha1 }) and OUT/<name>.z64 if it built
//   deno run -A tests/lib/images_js.js catalogue ROM FILE                  { error } or { ok, files } for a catalogue (JSON) with that ROM
//   deno run -A tests/lib/images_js.js edge ROM DIR                        the edge-case images of DIR/reference.tsv, read in each format
import { loadApp, walk } from './setup.js';

const I = await loadApp(), [cmd, romPath, ...rest] = Deno.args;
const rom = new Uint8Array(Deno.readFileSync(romPath));
const catalogue = p => (p ? JSON.parse(Deno.readTextFileSync(p)) : null);

if (cmd === 'export') {
    const [out, cat] = rest;
    I.use(rom, catalogue(cat));
    for (const [p, b] of await I.exportAll(rom)) { const f = out + '/' + p; Deno.mkdirSync(f.slice(0, f.lastIndexOf('/')), { recursive: true }); Deno.writeFileSync(f, b); }
} else if (cmd === 'build') {
    const [cases, out, cat] = rest;
    I.use(rom, catalogue(cat));
    Deno.mkdirSync(out, { recursive: true });
    for (const c of JSON.parse(Deno.readTextFileSync(cases))) {
        const files = walk(c.folder), colours = files.find(f => f.path === 'colours.json');
        let raw = null;
        // as the page's working folder reads it (workspace.js, getColours): without a byte-order mark, and nothing where the file is empty
        if (colours) { try { const text = new TextDecoder().decode(colours.bytes); raw = text.trim() ? JSON.parse(text) : null; } catch (e) { raw = { unreadable: e.message }; } }
        const r = await new I.Importer(rom, { strict: !!c.strict, allCopies: !!c.allCopies }).run(files.filter(f => f.path !== 'colours.json'), raw);
        const res = r.refused && r.refused.length ? { refused: r.refused } : r.none ? { none: true } : { lines: r.lines, sha1: I.sha1(r.rom) };
        if (r.rom) Deno.writeFileSync(`${out}/${c.name}.z64`, r.rom);
        Deno.writeTextFileSync(`${out}/${c.name}.json`, JSON.stringify(res));
    }
} else if (cmd === 'catalogue') {
    const [file] = rest;
    try { I.use(rom, JSON.parse(Deno.readTextFileSync(file))); console.log(JSON.stringify({ ok: true, files: I.records.length })); }
    catch (e) { console.log(JSON.stringify({ error: e.message })); }
} else if (cmd === 'edge') {
    // each edge-case image of DIR/reference.tsv read in each format, in the reference's form (test_decomp_files.py writes it)
    const [dir] = rest, out = [];
    for (const line of Deno.readTextFileSync(dir + '/reference.tsv').split('\n').filter(Boolean)) {
        const [name, fmt] = line.split('\t');
        let res;
        try {
            const { texels, notes } = I.convert(fmt, await I.readPng(Deno.readFileSync(`${dir}/${name}.png`)));
            res = `ok ${I.sha1(texels)} ${Object.entries(notes).map(([k, v]) => `${v} pixel(s) ${k.slice('pixels '.length)}`).join('|')}`;
        } catch (e) { if (!(e instanceof I.Refused)) throw e; res = e.message.startsWith('not a PNG that can be read') ? 'refused unreadable' : 'refused ' + e.message; }
        out.push(`${name}\t${fmt}\t${res}`);
    }
    console.log(out.join('\n'));
} else throw new Error('export, build, catalogue or edge');
