// "Save for the source": a person's edits in the form that the decompilation's source keeps them in.
//
// The importer has already made the changed ROM by its rules: windows put into their picture, a stored alpha kept, colours matched to a palette. So what
// changed is taken from those bytes, whole picture by whole picture of the source, and nothing is decided a second time here. A colour goes as the list it
// stands in and which colour command of it. What the source has no picture for is listed, with why, and left out.
// python/apply_to_source.py puts the result into a clone, after checking every file there. No DOM, so a test can run this in Deno.
(function (root) {
    'use strict';
    const VERSION = 1, WHAT = 'Eltale Texture Tool: edits for the decompilation\u2019s source';
    const hx = v => (typeof v === 'string' ? parseInt(v, 16) : v);
    const FORMATS = { rgba16: ['RGBA', 16], ci4: ['CI', 4], ci8: ['CI', 8], i4: ['I', 4], i8: ['I', 8], ia4: ['IA', 4] };
    const up = (v, top) => Math.ceil(v * 255 / top);     // the source writes few bits as eight rounded up, and reads the top ones back
    const up5 = v => up(v, 31);

    const nibbles = (d, w, h, row) => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const b = d[y * row + (x >> 1)]; o[y * w + x] = x & 1 ? b & 15 : b >> 4; } return o; };
    const bytesOf = (d, w, h, row) => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) o.set(d.subarray(y * row, y * row + w), y * w); return o; };

    /** Texels as the PNG the source writes for their format: { type, samples } at 8 bits a sample. */
    function samples(format, d, w, h, row) {
        if (format === 'rgba16') {
            const o = new Uint8Array(w * h * 4);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                const v = d[y * row + 2 * x] << 8 | d[y * row + 2 * x + 1], i = (y * w + x) * 4;
                o[i] = up5(v >> 11 & 31); o[i + 1] = up5(v >> 6 & 31); o[i + 2] = up5(v >> 1 & 31); o[i + 3] = v & 1 ? 255 : 0;
            }
            return { type: 6, samples: o };
        }
        if (format === 'i8') return { type: 0, samples: bytesOf(d, w, h, row) };
        if (format === 'i4') return { type: 0, samples: nibbles(d, w, h, row).map(v => v * 17) };
        if (format === 'ia4') {
            const n = nibbles(d, w, h, row), o = new Uint8Array(n.length * 2);
            n.forEach((v, i) => { const g = v >> 1; o[i * 2] = up(g, 7); o[i * 2 + 1] = v & 1 ? 255 : 0; });
            return { type: 4, samples: o };
        }
        return { type: 3, samples: format === 'ci4' ? nibbles(d, w, h, row) : bytesOf(d, w, h, row) };
    }

    /** The colours a colour-indexed picture is shown in there: its own palette. Only for looking at: the script takes the clone's. */
    function paletteOf(a, cat, rom) {
        const P = cat.assets.find(p => p.id === a.format.palette), n = a.format.bits === 4 ? 16 : 256, plte = new Uint8Array(n * 3), trns = new Uint8Array(n).fill(255);
        const have = P ? Math.min(n, hx(P.build.size) >> 1) : 0;
        for (let i = 0; i < n; i++) {
            if (i >= have) { plte.fill(P ? 0 : Math.round(i * 255 / (n - 1)), i * 3, i * 3 + 3); continue; }
            const o = hx(P.build.rom) + 2 * i, v = rom[o] << 8 | rom[o + 1];
            plte[i * 3] = up5(v >> 11 & 31); plte[i * 3 + 1] = up5(v >> 6 & 31); plte[i * 3 + 2] = up5(v >> 1 & 31); trns[i] = v & 1 ? 255 : 0;
        }
        return { plte, trns };
    }

    /** One picture of the source, whole, from a ROM's bytes: { format, width, height, texels } or { why } it cannot be one. */
    function pictureOf(a, file, rom) {
        if (!file) return { why: `the decompilation keeps it inside another file (${a.source && (a.source.piece || a.source.symbol) || a.id}), not as a picture file of its own` };
        const m = /\.([a-z]+\d+)\.png$/.exec(file.path), f = a.format, want = m && FORMATS[m[1]];
        if (a.kind !== 'texture') return { why: 'these bytes are a palette, and the tool doesn\u2019t change palettes' };
        if (!want || want[0] !== f.fmt || want[1] !== f.bits || !f.width || !f.height) return { why: `the decompilation\u2019s ${file.path} is in a form this version of the tool doesn\u2019t write` };
        const size = hx(a.build.size), o = hx(a.build.rom);
        if (f.row_bytes * f.height !== size || f.row_bytes !== (f.width * f.bits + 7) >> 3) return { why: `the decompilation\u2019s ${file.path} holds more than its ${f.width} x ${f.height} picture` };
        return { format: m[1], width: f.width, height: f.height, row: f.row_bytes, texels: rom.subarray(o, o + size) };
    }

    /**
     * result: what the importer's run gave for `rom` (the open ROM, untouched). Returns { edits, files, pictures, colours, left }: the list that the script
     * reads, the files of the zip [[name, bytes]], and what could not go.
     */
    async function collect(TT, rom, result, tool = '') {
        const cat = TT.catalogue, index = TT.index, sha = TT.sha1, colourBytes = new Set(result.colours.flatMap(c => [4, 5, 6].map(i => c.place + i)));
        const changed = [...result.writes].filter(([k, [, v]]) => rom[k] !== v && !colourBytes.has(k)).map(([k]) => k), reach = index.reach(changed);
        const pictures = [], left = [], files = [], madeBy = p => { const lo = hx(p.asset.build.rom), hi = lo + hx(p.asset.build.size); return result.done.filter(d => [...d.changes.keys()].some(k => k >= lo && k < hi)).map(d => d.f); };
        for (const p of reach.pictures) {
            const before = pictureOf(p.asset, p.file, rom), from = madeBy(p);
            if (before.why) { left.push({ what: p.file ? p.file.path : p.asset.source && p.asset.source.symbol || p.id, from, bytes: p.bytes, why: before.why }); continue; }
            const after = pictureOf(p.asset, p.file, result.rom), s = samples(after.format, after.texels, after.width, after.height, after.row);
            const pal = s.type === 3 ? paletteOf(p.asset, cat, rom) : {};
            files.push([p.file.path, await TT.writeSamples(after.width, after.height, s.type, s.samples, pal.plte, pal.trns)]);
            // the palettes that the edits' colours were matched to: a clone that changed one shows the picture in others
            const palettes = new Map();
            for (const d of result.done) {
                const m = from.includes(d.f) && /^(asset-\d{5})(?:\+0x([0-9A-F]+))?$/.exec(d.t.palette_asset || '');
                if (m) palettes.set(d.t.palette_asset, { id: m[1], offset: m[2] ? parseInt(m[2], 16) : 0, colours: d.t.pal_n, sha1: sha(rom.subarray(d.t.pal, d.t.pal + 2 * d.t.pal_n)) });
            }
            pictures.push({ id: p.id, path: p.file.path, format: after.format, width: after.width, height: after.height, before: sha(before.texels), after: sha(after.texels), ...(palettes.size ? { palettes: [...palettes.values()] } : {}), from });
        }
        const rest = new Set(reach.rest);
        for (const d of result.done) {
            const n = [...d.changes.keys()].filter(k => rest.has(k)).length;
            if (n) left.push({ what: d.f, from: [d.f], bytes: n, why: 'these bytes belong to no picture file of the decompilation: it keeps them as data between two pictures' });
        }
        // with every colour of the list, in order: a number alone could meet another command of the same colour in a list that somebody changed
        // a list that the source keeps as raw words has no colour written in it to change
        const words = result.colours.filter(c => EltaleIndex.RAW_LIST.test(c.list.path));
        for (const c of words) left.push({ what: `colour ${c.n + 1} of ${c.list.path}`, from: ['tints.json'], bytes: 3, why: 'the decompilation stores this display list as raw numbers rather than as commands' });
        const colours = result.colours.filter(c => !words.includes(c)).map(c => ({ list: c.list.id, path: c.list.path, number: c.n, was: c.was.slice(), to: c.to.slice(), in_list: TT.colours.commands(c.list).map(o => TT.colours.at(o)) }));
        const edits = {
            what: WHAT, version: VERSION, tool,
            made_from: { rom_sha1: TT.build.sha1, original: TT.build.kind === 'original', catalogue: TT.build.fingerprint },
            // the whole of it carried, a clone that held what this ROM held builds this very ROM
            builds: left.length ? null : sha(result.rom),
            pictures, colours, not_carried: left,
        };
        files.unshift(['eltale_source_edits.json', new TextEncoder().encode(JSON.stringify(edits, null, 1) + '\n')], ['READ ME.txt', new TextEncoder().encode(readme(edits))]);
        return { edits, files, pictures, colours, left };
    }

    function readme(e) {
        const L = [`Edits for the Eltale Monsters decompilation (https://github.com/CanadaX21/Eltale), saved by the Eltale Texture Tool ${e.tool}.`, '',
            `${e.pictures.length} texture(s) and ${e.colours.length} colour(s).`, '',
            'To put them into your clone of the decompilation, keep this zip as it is, and run this in the clone\u2019s folder:', '',
            '    python3 "<the Texture Tool\u2019s folder>/python/apply_to_source.py" "<this zip>"', '',
            'The script finds each file by its identity and checks all of them before it changes anything. If a file holds other work',
            'of yours, it names the file and changes nothing at all. It then keeps each change with the decompilation\u2019s own',
            'tools/asset_patches.py, so that ./configure puts it back every time. Add --check to see what it would do without',
            'changing anything.', '',
            'The pictures in assets/ are complete PNGs, in the form the decompilation stores them, so you can also open them. They',
            'contain art from the original game: share them only as you would an edited texture, with people who own the game.', ''];
        if (e.builds) L.push('If your clone held nothing but what your ROM held, it then builds the same ROM as the tool, SHA-1 ' + e.builds + '.', '');
        if (e.not_carried.length) { L.push('NOT CARRIED OVER (make these changes in the source by hand):'); for (const n of e.not_carried) L.push(`- ${n.what} (${n.bytes} bytes${n.from.length && n.from[0] !== n.what ? ', from ' + n.from.join(', ') : ''}): ${n.why}`); L.push(''); }
        return L.join('\n');
    }

    root.SourceEdits = { collect, samples, pictureOf, paletteOf, FORMATS, VERSION };
})(globalThis);
