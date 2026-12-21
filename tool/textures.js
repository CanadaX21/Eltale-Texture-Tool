// The Texture Tool in the browser: every texture as a PNG with the same name and pixels as export_textures.py, and edited PNGs back into a new
// copy of the ROM with the same bytes as import_textures.py. No DOM, so a test can run this in Deno against the Python tool.
// What exists comes from the catalogue (catalogue_jp.js, or the one a decomp build wrote) and the tool's own definitions (texture_defs.js),
// joined when a ROM is opened: use(rom, catalogue). The join, its checks and the rules are texture_catalogue.py's. Folders and whom a texture belongs
// to come from the catalogue's index of the game (index.js, game_index.py), colours from colours.js. See docs/TECHNICAL.md.
(function (root) {
    'use strict';
    const DEFS = root.TEXTURE_DEFS, SHIPPED = root.ELTALE_CATALOGUE;
    const JP_SHA1 = '4161b5c100ec82b0241b20ca8f81366e23564ccb', SCHEMAS = [2, 3];
    const PRESENTATION = { name: '', name_source: '', users: '', also: '', rm: '', source: '', note: '', pal_src: '', clear0: false, opaque: false };

    const hex6 = v => v.toString(16).toUpperCase().padStart(6, '0');
    const hx = v => typeof v === 'string' ? parseInt(v, 16) : v;
    const TAIL = /_([0-9A-F]{6})_(\d+)x(\d+)_([a-z]+)(\d+)(?:_pal([0-9A-F]{6}))?\.png$/;
    const TO5 = v => Math.floor((v * 31 + 127) / 255);
    const key5 = (r, g, b, a) => [TO5(r), TO5(g), TO5(b), a >= 128 ? 1 : 0];
    const rowBytesOf = (w, siz) => (w * siz + 7) >> 3;
    const c5 = v => Math.floor(v * 255 / 31);
    // the one thing a build may report that is the original game's own way (texture_catalogue.PAST_READ)
    const PAST_READ = /^(asset-\d{5}): (\S+) \(command \d+\) reads 0x([0-9A-F]+) bytes past its end, and they are no longer the original ROM's: what follows it changed or moved, so that load draws something else$/;

    class CatalogueError extends Error {}
    class Unavailable extends Error {}

    // ---------------------------------------------------------------- SHA-1 by hand (crypto.subtle is not dependable on a page opened from disk) and MD5
    function sha1(bytes) {
        const n = bytes.length, words = ((n + 8) >>> 6) + 1, w = new Uint32Array(80);
        let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
        const tail = new Uint8Array(64 * 2);
        const tailStart = (words - 1 - (((n % 64) + 9 > 64) ? 1 : 0)) * 64;
        tail.set(bytes.subarray(tailStart, n));
        tail[n - tailStart] = 0x80;
        const blocks = (n - tailStart + 9 > 64) ? 2 : 1;
        const hi = Math.floor(n / 0x20000000), lo = (n << 3) >>> 0, end = blocks * 64;
        tail[end - 8] = hi >>> 24; tail[end - 7] = hi >>> 16; tail[end - 6] = hi >>> 8; tail[end - 5] = hi;
        tail[end - 4] = lo >>> 24; tail[end - 3] = lo >>> 16; tail[end - 2] = lo >>> 8; tail[end - 1] = lo;
        const total = tailStart / 64 + blocks;
        for (let b = 0; b < total; b++) {
            const src = b * 64 < tailStart ? bytes : tail, o = b * 64 < tailStart ? b * 64 : b * 64 - tailStart;
            for (let i = 0; i < 16; i++) w[i] = (src[o + i * 4] << 24 | src[o + i * 4 + 1] << 16 | src[o + i * 4 + 2] << 8 | src[o + i * 4 + 3]) >>> 0;
            for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1 | x >>> 31) >>> 0; }
            let a = h0, bb = h1, c = h2, d = h3, e = h4;
            for (let i = 0; i < 80; i++) {
                let f, k;
                if (i < 20) { f = (bb & c) | (~bb & d); k = 0x5A827999; }
                else if (i < 40) { f = bb ^ c ^ d; k = 0x6ED9EBA1; }
                else if (i < 60) { f = (bb & c) | (bb & d) | (c & d); k = 0x8F1BBCDC; }
                else { f = bb ^ c ^ d; k = 0xCA62C1D6; }
                const t = (((a << 5 | a >>> 27) >>> 0) + (f >>> 0) + e + k + w[i]) >>> 0;
                e = d; d = c; c = (bb << 30 | bb >>> 2) >>> 0; bb = a; a = t;
            }
            h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
        }
        return [h0, h1, h2, h3, h4].map(v => v.toString(16).padStart(8, '0')).join('');
    }
    const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
    function md5(bytes) {
        const n = bytes.length, full = ((n + 8) >> 6) + 1, m = new Uint8Array(full * 64);
        m.set(bytes);
        m[n] = 0x80;
        const bits = n * 8;
        for (let i = 0; i < 4; i++) m[full * 64 - 8 + i] = (bits >>> (8 * i)) & 255;
        m[full * 64 - 4] = Math.floor(n / 2 ** 29) & 255;
        let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
        const dv = new DataView(m.buffer);
        for (let o = 0; o < m.length; o += 64) {
            let a = a0, b = b0, c = c0, d = d0;
            for (let i = 0; i < 64; i++) {
                let f, g;
                if (i < 16) { f = (b & c) | (~b & d); g = i; }
                else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
                else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
                else { f = c ^ (b | ~d); g = (7 * i) % 16; }
                const s = MD5_S[(i >> 4) * 4 + (i & 3)], x = (a + f + MD5_K[i] + dv.getUint32(o + g * 4, true)) | 0;
                a = d; d = c; c = b;
                b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
            }
            a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
        }
        let s = '';
        for (const v of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) s += ((v >>> (8 * i)) & 255).toString(16).padStart(2, '0');
        return s;
    }
    const spanOk = (rom, o, n, h) => o >= 0 && o + n <= rom.length && sha1(rom.subarray(o, o + n)) === h;

    // ---------------------------------------------------------------- the catalogue and the ROM
    /** The problems that are loads of the original game reading past a picture into bytes this build changed, and all others (texture_catalogue.past_reads). */
    function pastReads(problems) {
        const known = new Set((SHIPPED.past_reads || []).map(p => `${p.asset} ${p.symbol} ${p.bytes}`)), ours = [], others = [];
        for (const t of problems) {
            const m = typeof t === 'string' ? PAST_READ.exec(t) : null;
            if (m && known.has(`${m[1]} ${m[2]} ${parseInt(m[3], 16)}`)) ours.push({ asset: m[1], symbol: m[2], bytes: parseInt(m[3], 16) });
            else others.push(t);
        }
        return { ours, others };
    }
    function pastReadText(p, index) {
        const over = index.file(p.asset), who = [];
        for (const f of index.files.values()) for (const r of f.read_past_by || []) if (r.symbol === p.symbol) who.push(...index.owners(r.file));
        return `The game's display list ${p.symbol} reads ${p.bytes} bytes past the end of ${over ? over.path.slice('assets/'.length) : p.asset}, and your build changed what lies there: the change shows wherever that list draws${who.length ? ` (${EltaleIndex.listed(who.map(EltaleIndex.label))})` : ''}.`;
    }

    /** The catalogue's index, as far as the tool reads it (texture_catalogue.check_index: the same checks, the same words). One written before the index has none. */
    function checkIndex(cat) {
        if (cat.files === undefined && cat.entities === undefined) return;
        const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v), str = v => typeof v === 'string', int = Number.isInteger, none = v => v === undefined || v === null;
        const list = (v, ok) => none(v) || Array.isArray(v) && v.every(ok), where = v => none(v) || obj(v) && ['rom', 'size'].every(k => str(v[k]) && /^0x[0-9A-Fa-f]+$/.test(v[k]));
        const path = v => str(v) && /^assets\/[^\\:]+$/.test(v) && !v.split('/').some(p => p === '' || p === '.' || p === '..');
        const bad = what => { throw new CatalogueError(`This catalogue is damaged: its index of the game${what}.`); };
        if (![cat.files, cat.entities].every(l => Array.isArray(l) && l.length)) bad(' is empty');
        cat.files.forEach((f, i) => {
            if (!(obj(f) && str(f.id) && path(f.path) && str(f.kind) && ['belongs_to', 'used_by', 'drawn_also'].every(k => list(f[k], str)) && ['code', 'loaded_by'].every(k => list(f[k], c => obj(c) && str(c.symbol)))
                && list(f.read_past_by, r => obj(r) && str(r.symbol) && str(r.file) && int(r.bytes) && str(r.past_the_end_of)) && where(f.original) && where(f.build))) bad(`, file ${i + 1}`);
        });
        cat.entities.forEach((e, i) => {
            const numbered = ['monster', 'boss', 'item', 'map'];
            if (!(obj(e) && str(e.kind) && (str(e.id) || str(e.told_by)) && (none(e.name) || obj(e.name)) && (none(e.folder) || path(e.folder)) && (none(e.game) || obj(e.game))
                && (!numbered.includes(e.kind) || obj(e.game) && int(e.game.number) && (e.kind !== 'monster' || int(e.game.set)))
                && list(e.models, m => obj(m) && Array.isArray(m.animations) && m.animations.every(a => obj(a) && int(a.number))) && ['placed', 'met_in'].every(k => list(e[k], p => obj(p) && str(p.room))) && list(e.places, obj))) bad(`, thing ${i + 1}`);
        });
    }

    /** Returns the original game's own reads past a picture that the build reports: they are no fault. Anything else it reports is (texture_catalogue.check_catalogue). */
    function checkCatalogue(cat) {
        if (!cat || typeof cat !== 'object' || !('schema' in cat) || !('assets' in cat)) throw new CatalogueError('This is not an asset catalogue: it has no schema or assets.');
        if (!SCHEMAS.includes(cat.schema)) throw new CatalogueError(`This catalogue has schema ${cat.schema}; this tool reads schema ${SCHEMAS.join(', ')}. Use the tool that came with that build, or rebuild the catalogue.`);
        if (cat.original_rom_sha1 !== JP_SHA1) throw new CatalogueError(`This catalogue is of another ROM (its original ROM has SHA-1 ${cat.original_rom_sha1}): this tool is for Eltale Monsters (Japan).`);
        if (cat.problems !== undefined && cat.problems !== null && !Array.isArray(cat.problems)) throw new CatalogueError('This catalogue is damaged: its list of problems.');
        const reported = cat.problems && cat.problems.length ? pastReads(cat.problems) : { ours: [], others: [] };
        if (reported.others.length) throw new CatalogueError(`The build that wrote this catalogue reported ${reported.others.length} problem(s), so it is not used. The first: ${reported.others[0]}`);
        // its structure, as far as the tool reads it (texture_catalogue.check_catalogue: the same checks, the same words)
        if (!Array.isArray(cat.assets) || !Array.isArray(cat.references)) throw new CatalogueError('This catalogue is damaged: it has no list of assets or of references.');
        const seen = new Set(), obj = v => v !== null && typeof v === 'object' && !Array.isArray(v), str = v => typeof v === 'string';
        for (const a of cat.assets) {
            const ok = obj(a) && str(a.id) && !seen.has(a.id) && ['texture', 'palette'].includes(a.kind) && ['original', 'build', 'format'].every(k => obj(a[k]))
                && ['original', 'build'].every(l => ['rom', 'size', 'sha1'].every(k => str(a[l][k])));
            if (!ok) throw new CatalogueError(`This catalogue is damaged: asset ${obj(a) ? a.id : '?'}.`);
            seen.add(a.id);
        }
        // schema 3: a table entry that starts in no asset (a parallel table's view) has asset null and names where it starts
        for (const r of cat.references) if (!obj(r) || !(seen.has(r.asset) && str(r.offset) || r.asset === null && r.by === 'table' && obj(r.start) && obj(r.drawn))) throw new CatalogueError(`This catalogue is damaged: a reference of ${obj(r) ? r.asset : '?'}.`);
        // the bytes its drawn window reads that no asset holds, each with its hash (the decomp's catalogue, `unheld`)
        for (const r of cat.references) if (r.unheld != null && !(Array.isArray(r.unheld) && r.unheld.every(u => obj(u) && ['rom', 'size', 'sha1'].every(k => str(u[k])))))
            throw new CatalogueError(`This catalogue is damaged: the window bytes of a reference of ${r.asset !== null ? r.asset : `${obj(r.in) ? r.in.symbol : undefined}[${r.entry}]`}.`);
        checkIndex(cat);
        return reported.ours;
    }

    /** The catalogue's identity: SHA-1 of its assets' build layer and formats, in identity order (texture_catalogue.fingerprint). */
    function fingerprint(cat) {
        const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
        const py = v => JSON.stringify(sortKeys(v)).replace(/":/g, '": ').replace(/,"/g, ', "');      // json.dumps(sort_keys=True)'s separators
        const parts = cat.assets.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map(a => `${a.id} ${a.build.rom} ${a.build.size} ${a.build.sha1} ${py(a.format)}|`);
        return sha1(new TextEncoder().encode(parts.join('')));
    }

    function checkRom(cat, rom, sha = sha1(rom)) {
        const bad = cat.assets.filter(a => !spanOk(rom, hx(a.build.rom), hx(a.build.size), a.build.sha1));
        // the bytes drawn windows read that no asset holds (a view's own bytes, the words between the images it reaches): each range by its hash, as an
        // asset's bytes are, so a ROM changed only there is told apart too (texture_catalogue.check_rom: the same words)
        // each range once, though several views read it
        const spans = [...new Map(cat.references.flatMap(r => r.unheld || []).map(u => [`${u.rom} ${u.size} ${u.sha1}`, u])).values()];
        const ubad = spans.filter(u => !spanOk(rom, hx(u.rom), hx(u.size), u.sha1));
        const moved = cat.assets.filter(a => a.build.moved).length, changed = cat.assets.filter(a => a.build.changed).length;
        const originalLayout = !moved && !changed && cat.assets.every(a => a.build.rom === a.original.rom && a.build.sha1 === a.original.sha1);
        if (ubad.length) {
            const first = [...bad.map(a => `${a.id} at 0x${hx(a.build.rom).toString(16).toUpperCase()}`), ...ubad.map(u => `window bytes at 0x${hx(u.rom).toString(16).toUpperCase()}`)].slice(0, 3).join(', ');
            const both = `${bad.length} of its ${cat.assets.length} assets and ${ubad.length} of the ${spans.length} byte ranges its drawn windows read beyond them`;
            if (sha === JP_SHA1) throw new CatalogueError(`This is the original Japanese ROM, but the catalogue describes a modified build: ${both} differ in this ROM (first ${first}). Open the ROM that build wrote.`);
            if (originalLayout) throw new CatalogueError(`This ROM is not the original Japanese ROM (its SHA-1 is ${sha}), and ${both} hold other bytes in it (first ${first}). A ROM this tool built, or a patched ROM, is not a starting point: open the original ROM, or a ROM built from the decompilation with the catalogue its build wrote.`);
            throw new CatalogueError(`This catalogue does not describe this ROM: ${both} are not where it says, or hold other bytes (first ${first}). Open the ROM the same build wrote, or load the catalogue that build wrote.`);
        }
        if (!bad.length) return { kind: sha === JP_SHA1 ? 'original' : 'modified', moved, changed, assets: cat.assets.length, sha1: sha, original_layout: originalLayout };
        const first = bad.slice(0, 3).map(a => `${a.id} at 0x${hx(a.build.rom).toString(16).toUpperCase()}`).join(', ');
        if (sha === JP_SHA1) throw new CatalogueError(`This is the original Japanese ROM, but the catalogue describes a modified build: ${moved + changed} of its ${cat.assets.length} assets are moved or changed there (${bad.length} differ in this ROM, first ${first}). Open the ROM that build wrote.`);
        if (originalLayout) throw new CatalogueError(`This ROM is not the original Japanese ROM (its SHA-1 is ${sha}), and ${bad.length} of the ${cat.assets.length} catalogued assets hold other bytes in it (first ${first}). A ROM this tool built, or a patched ROM, is not a starting point: open the original ROM, or a ROM built from the decompilation with the catalogue its build wrote.`);
        throw new CatalogueError(`This catalogue does not describe this ROM: ${bad.length} of its ${cat.assets.length} assets are not where it says, or hold other bytes (first ${first}). Open the ROM the same build wrote, or load the catalogue that build wrote.`);
    }

    // ---------------------------------------------------------------- the join (texture_catalogue.join)
    /** The file name for this build: v2.0.0's, its size and format made the build's (the original offset kept); the palette part only while colour-indexed. */
    function rename(name, w, h, fmt, siz) {
        const m = TAIL.exec(name);
        if (!m || (+m[2] === w && +m[3] === h && m[4] === fmt.toLowerCase() && +m[5] === siz && (fmt === 'CI' || !m[6]))) return name;
        return `${name.slice(0, m.index)}_${m[1]}_${w}x${h}_${fmt.toLowerCase()}${siz}${m[6] && fmt === 'CI' ? '_pal' + m[6] : ''}.png`;
    }

    /** The catalogue's reference for a table entry that starts in no asset (schema 3): { table, entry } -> the reference, or null (texture_catalogue.view_of). */
    function viewOf(cat, view) {
        for (const r of cat.references || []) if (r.asset === null && r.by === 'table' && r.in.symbol === view.table && r.entry === view.entry) return r;
        return null;
    }

    /** Where the source has the row's picture, and whom it belongs to (texture_catalogue.folder_and_users): a view stands by the first picture it reaches. */
    function folderAndUsers(row, index, before, view) {
        let id = row.definition.asset;
        if (view) {
            const start = hx(view.start.rom), prior = index.ordered.filter(o => o.lo <= start);
            id = view.reaches && view.reaches.length ? view.reaches[0] : prior.length ? prior[prior.length - 1].a.id : null;
        }
        return id ? { folder: index.folder(id) || before.folder(id), users: index.usedBy(id) } : { folder: '', users: '' };
    }

    function join(cat, defs, rom, shipped, original, index, before) {
        const A = new Map(cat.assets.map(a => [a.id, a])), refs = new Map(), ship = new Map((shipped ? shipped.assets : []).map(a => [a.id, a]));
        for (const r of cat.references) { if (r.asset === null) continue; if (!refs.has(r.asset)) refs.set(r.asset, []); refs.get(r.asset).push(r); }
        const refsOf = id => refs.get(id) || [];
        const records = [], unavailable = [];
        const paletteOf = (row, t, a) => {
            const p = row.palette;
            // a build that changed the image's depth: its palette is read as that depth reads it (texture_catalogue.join)
            const n = a && ship.has(a.id) && ship.get(a.id).format.bits !== t.siz ? (t.siz === 4 ? 16 : 256) : p.colours;
            if ('asset' in p) {
                const P = A.get(p.asset);
                if (!P || P.kind !== 'palette') throw new Unavailable(`the catalogue has no palette ${p.asset}`);
                const off = p.offset || 0;
                if (off + 2 * n > hx(P.build.size)) throw new Unavailable(`palette ${P.id} holds fewer than ${n} colours past +0x${off.toString(16).toUpperCase()}`);
                if (p.given === 'catalogue default' && a.format.palette !== P.id) throw new Unavailable(`the catalogue no longer gives it palette ${P.id}`);
                if (p.given === 'catalogue reference' && !refsOf(a.id).some(x => x.palette === P.id || (x.palette && typeof x.palette === 'object' && x.palette.asset === P.id && hx(x.palette.offset || 0) === off)))
                    throw new Unavailable(`no reference in this catalogue draws it on palette ${P.id}`);
                Object.assign(t, { pal: hx(P.build.rom) + off, pal_key: hx(P.original.rom) + off, palette_asset: P.id + (off ? '+0x' + off.toString(16).toUpperCase() : ''), palette_given: p.given });
            } else {
                if (!spanOk(rom, p.rom, 2 * n, p.sha1)) throw new Unavailable(`its palette is not at 0x${p.rom.toString(16).toUpperCase()} unchanged in this ROM`);
                Object.assign(t, { pal: p.rom, pal_key: p.rom, palette_asset: '', palette_given: 'tool' });
            }
            t.pal_n = n;
        };
        for (const row of [...defs.rows, ...(defs.new_rows || [])]) {
            const t = { ...PRESENTATION };
            for (const k of [...Object.keys(PRESENTATION), 'file']) if (k in row) t[k] = row[k];
            Object.assign(t, { pal: null, pal_key: null, pal_n: 0, palette_asset: '', palette_given: '', overlaps: [], retired: null, isNew: !!row.new, view: '' });
            const d = row.definition, seen = d.view ? viewOf(cat, d.view) || (shipped && viewOf(shipped, d.view)) : null;
            Object.assign(t, folderAndUsers(row, index, before, seen && seen.start.rom ? seen : null));
            try {
                if (d.supplement) {
                    const s = d.supplement;
                    if (!spanOk(rom, s.rom, s.row_bytes * s.h, s.sha1)) throw new Unavailable(`not found unchanged at its original offset 0x${s.rom.toString(16).toUpperCase()} in this ROM`);
                    Object.assign(t, { rom: s.rom, key: s.rom, fmt: s.fmt, siz: s.siz, w: s.w, h: s.h, rb: s.row_bytes, asset: '', definition: 'supplement', evidence: s.evidence, overlaps: s.overlaps || [], ram: original ? row.ram || 0 : 0 });
                } else if (d.view) {
                    // a table entry that starts in no catalogued asset (schema 3, a parallel table's view): where it starts and the size the
                    // code draws it at, from the catalogue's reference; its bytes are those of the assets it reaches
                    const v = viewOf(cat, d.view), w = (shipped && viewOf(shipped, d.view)) || v;
                    if (!v || !v.start.rom) throw new Unavailable(`the catalogue has no view ${d.view.table}[${d.view.entry}]`);
                    const dr = v.drawn;
                    Object.assign(t, { rom: hx(v.start.rom), key: hx(w.start.rom), fmt: dr.fmt, siz: dr.bits, w: dr.width, h: dr.height, rb: rowBytesOf(dr.width, dr.bits), asset: '',
                        view: `${d.view.table}[${d.view.entry}]`, definition: "catalogue: a table entry at the size the code draws it", overlaps: [...(v.reaches || [])],
                        evidence: `${d.view.table}[${d.view.entry}] (${v.in.file}) starts at ${v.start.symbol} and is drawn at the size its table or record gives` });
                    const vram = hx(v.start.vram || 0), base = hx(w.start.vram || 0);
                    t.ram = !row.ram ? 0 : vram === base ? row.ram : base && row.ram === base ? vram : 0;
                } else {
                    const a = A.get(d.asset);
                    if (!a || a.kind !== 'texture') throw new Unavailable(`the catalogue has no texture ${d.asset}`);
                    const f = a.format, f0 = ship.has(a.id) ? ship.get(a.id).format : f;
                    let off = 0;
                    if ((d.use === 'window' || d.fmt_as) && (f.fmt !== f0.fmt || f.bits !== f0.bits || f.row_bytes !== f0.row_bytes))
                        throw new Unavailable("its image changed format in this build, so the tool's reading of it no longer applies");
                    if (d.use === 'stored') {
                        if (!f.width) throw new Unavailable(`${a.id} has no stored size in this catalogue`);
                        const fmt = d.fmt_as || f.fmt;
                        Object.assign(t, { fmt, siz: f.bits, w: f.width, h: f.height, rb: f.row_bytes, definition: d.fmt_as ? `tool: the stored image read as ${fmt}${f.bits}` : 'catalogue: stored' });
                    } else if (d.use === 'drawn') {
                        off = d.offset;
                        if (!refsOf(a.id).some(x => hx(x.offset) === off && x.drawn && x.drawn.fmt === d.fmt && x.drawn.bits === d.siz && x.drawn.width === d.w && x.drawn.height === d.h && x.row_bytes === d.row_bytes))
                            throw new Unavailable(`no reference in this catalogue draws its ${d.fmt}${d.siz} ${d.w}x${d.h} window at +0x${off.toString(16).toUpperCase()}`);
                        Object.assign(t, { fmt: d.fmt, siz: d.siz, w: d.w, h: d.h, rb: d.row_bytes, definition: 'catalogue: a drawn window' });
                    } else if (d.use === 'window') {
                        // the top-left w x h of the stored image, or from its row "row" down (a frame of a strip the code steps through)
                        const first = d.row || 0;
                        if (!f.width || d.w > f.width || first + d.h > f.height) throw new Unavailable(`its ${d.w}x${d.h} window no longer fits ${a.id}`);
                        off = first * f.row_bytes;
                        Object.assign(t, { fmt: f.fmt, siz: f.bits, w: d.w, h: d.h, rb: f.row_bytes, definition: 'tool: a window of the stored image' });
                    } else throw new Unavailable(`unknown definition ${d.use}`);
                    Object.assign(t, { rom: hx(a.build.rom) + off, key: hx(a.original.rom) + off, asset: a.id, evidence: d.evidence || '' });
                    // RAM: v2.0.0's runtime address; it follows the build's link address only where it is that address (texture_catalogue.join)
                    const vram = hx(a.build.vram || 0), base = ship.has(a.id) ? hx(ship.get(a.id).build.vram || 0) : 0;
                    t.ram = !row.ram ? 0 : vram === base ? row.ram : base && row.ram === base + off ? vram + off : 0;
                }
                if (t.rom + t.rb * t.h > rom.length) throw new Unavailable('it runs past the end of this ROM');
                t.stride = t.rb !== rowBytesOf(t.w, t.siz) ? t.rb : 0;
                if (t.fmt === 'CI') {
                    if (row.palette) paletteOf(row, t, d.asset ? A.get(d.asset) : null);
                    else {          // a build that made the image colour-indexed: the catalogue's own palette
                        const P = d.asset ? A.get(A.get(d.asset).format.palette) : null;
                        if (!P || P.kind !== 'palette') throw new Unavailable('it is colour-indexed in this build, and the catalogue gives it no palette');
                        paletteOf({ palette: { asset: P.id, given: 'catalogue default', colours: t.siz === 4 ? 16 : (P.format.colours || 256) } }, t, A.get(d.asset));
                    }
                } else if (row.palette && row.palette.given !== 'catalogue default') throw new Unavailable('its image is not colour-indexed in this build, so this palette variant has nothing to show');
                t.file = rename(t.file, t.w, t.h, t.fmt, t.siz);
            } catch (e) {
                if (!(e instanceof Unavailable)) throw e;
                unavailable.push([t.folder + '/' + row.file, e.message]);
                continue;
            }
            records.push(t);
        }
        const retired = [];
        for (const r of defs.retired || []) {
            const o = r.definition, n = (o.stride || rowBytesOf(o.w, o.siz)) * o.h;
            if (!spanOk(rom, o.rom, n, o.sha1) || (o.pal >= 0 && !spanOk(rom, o.pal, 2 * o.pal_n, o.pal_sha1))) continue;
            retired.push({ ...PRESENTATION, file: r.file, folder: r.folder, rom: o.rom, key: o.rom, fmt: o.fmt, siz: o.siz, w: o.w, h: o.h, rb: o.stride || rowBytesOf(o.w, o.siz), stride: o.stride,
                pal: o.pal >= 0 ? o.pal : null, pal_key: o.pal >= 0 ? o.pal : null, pal_n: o.pal_n, clear0: o.clear0, pal_src: o.pal_src || '', asset: '', definition: 'retired', retired: r.why,
                writable: r.writable_bytes ?? null, overlaps: [], ram: 0, palette_asset: '', palette_given: '', replaced_by: r.replaced_by || '' });
        }
        return { records, unavailable, retired };
    }

    // the state: what use() last joined
    const S = { cat: null, build: null, index: null, colours: null, records: [], unavailable: [], retired: [], byRom: new Map() };

    /** Open a ROM: the shipped catalogue for the original ROM, or the catalogue given (one a decomp build wrote, for the ROM it wrote). */
    function use(romBytes, catalogue = null) {
        const cat = catalogue || SHIPPED, sha = sha1(romBytes);
        const known = checkCatalogue(cat);
        if (!catalogue && sha !== JP_SHA1) throw new CatalogueError(`This is not the original Japanese ROM (its SHA-1 is ${sha}). For a ROM you built from the decompilation, open the catalogue your build wrote (build/eltail.jp.catalogue.json) first. A ROM this tool built, or a patched ROM, is not a starting point.`);
        const build = checkRom(cat, romBytes, sha);
        build.fingerprint = fingerprint(cat);
        build.schema = cat.schema;
        const index = new EltaleIndex.Index(cat, SHIPPED), before = cat === SHIPPED ? index : new EltaleIndex.Index(SHIPPED, SHIPPED);
        build.warnings = known.map(p => pastReadText(p, index));
        const j = join(cat, DEFS, romBytes, SHIPPED, sha === JP_SHA1, index, before);
        const toolBad = j.unavailable.filter(u => u[1].includes('not found unchanged at its original offset'));
        // only with the catalogue the tool ships: a decomp build's own catalogue may describe a build that changed bytes no asset holds
        if (build.original_layout && build.kind !== 'original' && toolBad.length && cat.trimmed)
            throw new CatalogueError(`This ROM is not the original Japanese ROM (its SHA-1 is ${sha}). The catalogue describes the original layout, and ${toolBad.length} of the textures the tool defines itself hold other bytes in this ROM (first ${toolBad[0][0]}). A ROM this tool built, or a patched ROM, is not a starting point: open the original ROM, or a ROM built from the decompilation with the catalogue its build wrote.`);
        Object.assign(S, { cat, build, index, colours: new EltaleColours.Colours(romBytes, index, SHIPPED, sha === JP_SHA1), records: j.records, unavailable: j.unavailable, retired: j.retired, byRom: new Map() });
        for (const t of S.records) { if (!S.byRom.has(t.rom)) S.byRom.set(t.rom, []); S.byRom.get(t.rom).push(t); }
        return { build, unavailable: j.unavailable, warnings: build.warnings };
    }

    // ---------------------------------------------------------------- pictures
    const rowBytes = t => t.rb || t.stride || rowBytesOf(t.w, t.siz);

    function pal5551(rom, o, n) {
        const out = [];
        for (let i = 0; i < n; i++) {
            const v = rom[o + 2 * i] << 8 | rom[o + 2 * i + 1];
            out.push([c5(v >> 11 & 31), c5(v >> 6 & 31), c5(v >> 1 & 31), v & 1 ? 255 : 0]);
        }
        return out;
    }

    /** The colours a colour-indexed texture is shown in: its palette, colour 0 transparent where the game draws it so. */
    function paletteRgba(rom, t) {
        if (t.pal === null) { const P = []; for (let c = 0; c < t.pal_n; c++) { const g = Math.floor(c * 255 / (t.pal_n - 1)); P.push([g, g, g, 255]); } return P; }
        const P = pal5551(rom, t.pal, t.pal_n);
        if (t.clear0) P[0] = [P[0][0], P[0][1], P[0][2], 0];
        return P;
    }

    function indices(rom, t) {
        const { w, h } = t, row = rowBytes(t), out = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
            const o = t.rom + y * row;
            for (let x = 0; x < w; x++) out[y * w + x] = t.siz === 4 ? (x & 1 ? rom[o + (x >> 1)] & 15 : rom[o + (x >> 1)] >> 4) : rom[o + x];
        }
        return out;
    }

    /** The texture as it is shown: RGBA, w x h (v2.0.0's formulas). */
    function decode(rom, t) {
        const { w, h, fmt, siz } = t, row = rowBytes(t), px = new Uint8Array(w * h * 4);
        const put = (i, r, g, b, a) => { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = a; };
        if (fmt === 'CI') {
            const P = paletteRgba(rom, t), ix = indices(rom, t);
            for (let i = 0; i < ix.length; i++) { const c = P[ix[i]]; put(i, c[0], c[1], c[2], c[3]); }
            return px;
        }
        for (let y = 0; y < h; y++) {
            const o = t.rom + y * row;
            for (let x = 0; x < w; x++) {
                const i = y * w + x;
                if (siz === 4) {
                    const b = rom[o + (x >> 1)], v = x & 1 ? b & 15 : b >> 4;
                    if (fmt === 'I') put(i, v * 17, v * 17, v * 17, 255);
                    else { const g = Math.floor((v >> 1) * 255 / 7); put(i, g, g, g, v & 1 ? 255 : 0); }
                } else if (siz === 8) {
                    const v = rom[o + x];
                    if (fmt === 'I') put(i, v, v, v, 255);
                    else put(i, (v >> 4) * 17, (v >> 4) * 17, (v >> 4) * 17, (v & 15) * 17);
                } else if (siz === 16) {
                    const a = rom[o + 2 * x], b = rom[o + 2 * x + 1];
                    if (fmt === 'RGBA') { const v = a << 8 | b; put(i, c5(v >> 11 & 31), c5(v >> 6 & 31), c5(v >> 1 & 31), v & 1 ? 255 : 0); }
                    else put(i, a, a, a, b);
                } else put(i, rom[o + 4 * x], rom[o + 4 * x + 1], rom[o + 4 * x + 2], rom[o + 4 * x + 3]);
            }
        }
        if (t.opaque) for (let i = 3; i < px.length; i += 4) px[i] = 255;
        return px;
    }

    const rawOf = (rom, t) => rom.subarray(t.rom, t.rom + rowBytes(t) * t.h);

    /** (texels whose stored alpha bit is 0, texels) for RGBA16, else null */
    function storedAlpha(rom, t) {
        if (t.fmt !== 'RGBA' || t.siz !== 16) return null;
        let clear = 0;
        for (let y = 0; y < t.h; y++) { const o = t.rom + y * rowBytes(t); for (let x = 0; x < t.w; x++) if (!(rom[o + 2 * x + 1] & 1)) clear++; }
        return [clear, t.w * t.h];
    }

    // ---------------------------------------------------------------- the N64 header checksum (CIC-6102 seed), n64crc.py
    function fixCrc(rom) {
        let t1, t2, t3, t4, t5, t6;
        t1 = t2 = t3 = t4 = t5 = t6 = 0xF8CA4DDC;
        const dv = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
        for (let o = 0x1000; o < 0x101000; o += 4) {
            const d = dv.getUint32(o);
            const sum = (t6 + d) >>> 0;
            if (sum < t6) t4 = (t4 + 1) >>> 0;
            t6 = sum;
            t3 = (t3 ^ d) >>> 0;
            const s = d & 0x1F, r = s ? ((d << s) | (d >>> (32 - s))) >>> 0 : d;
            t5 = (t5 + r) >>> 0;
            t2 = (t2 > d ? t2 ^ r : t2 ^ t6 ^ d) >>> 0;
            t1 = (t1 + ((t5 ^ d) >>> 0)) >>> 0;
        }
        dv.setUint32(0x10, (t6 ^ t4 ^ t3) >>> 0);
        dv.setUint32(0x14, (t5 ^ t2 ^ t1) >>> 0);
    }

    // ---------------------------------------------------------------- PNG: any file an image editor writes, read without a canvas (a canvas would change colours under transparency)
    async function stream(data, Kind, format) {
        const s = new Blob([data]).stream().pipeThrough(new Kind(format));
        return new Uint8Array(await new Response(s).arrayBuffer());
    }
    const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

    /** { w, h, px (RGBA) } and, for a palette PNG, { indices, plte, trns } as stored. */
    async function readPng(bytes) {
        const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
        if (bytes.length < 33 || SIG.some((v, i) => bytes[i] !== v)) throw new Error('not a PNG file');
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let w = 0, h = 0, depth = 0, type = 0, interlace = 0, plte = null, trns = null;
        const idat = [];
        for (let o = 8; o + 8 <= bytes.length;) {
            const n = dv.getUint32(o), kind = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]), d = bytes.subarray(o + 8, o + 8 + n);
            if (kind === 'IHDR') { w = dv.getUint32(o + 8); h = dv.getUint32(o + 12); depth = d[8]; type = d[9]; interlace = d[12]; }
            else if (kind === 'PLTE') plte = d;
            else if (kind === 'tRNS') trns = d;
            else if (kind === 'IDAT') idat.push(d);
            else if (kind === 'IEND') break;
            o += 12 + n;
        }
        const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
        if (!channels || !w || !h || !idat.length) throw new Error('not a PNG this tool can read');
        let raw;
        try { raw = await stream(new Blob(idat), DecompressionStream, 'deflate'); } catch { throw new Error('its image data is damaged'); }
        const out = new Uint8Array(w * h * 4), ix = type === 3 ? new Uint8Array(w * h) : null, bpp = Math.max(1, (channels * depth) >> 3);
        let at = 0;
        const pass = (x0, y0, dx, dy) => {
            const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
            if (pw <= 0 || ph <= 0) return;
            const stride = Math.ceil(pw * channels * depth / 8);
            let prev = new Uint8Array(stride);
            for (let py = 0; py < ph; py++) {
                const f = raw[at++], line = raw.slice(at, at + stride);
                at += stride;
                if (line.length < stride) throw new Error('its image data is cut short');
                for (let i = 0; i < stride; i++) {
                    const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
                    let add = 0;
                    if (f === 1) add = a; else if (f === 2) add = b; else if (f === 3) add = (a + b) >> 1;
                    else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
                    line[i] = (line[i] + add) & 255;
                }
                prev = line;
                for (let px = 0; px < pw; px++) {
                    const i = ((y0 + py * dy) * w + x0 + px * dx) * 4;
                    const sample = c => {     // the sample as stored, and at 8 bits
                        if (depth === 8) return line[px * channels + c];
                        if (depth === 16) return line[(px * channels + c) * 2];
                        const bit = px * depth;
                        return (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
                    };
                    if (type === 3) {
                        const v = sample(0);
                        if (!plte || v * 3 + 2 >= plte.length) throw new Error('it uses a colour outside its palette');
                        out[i] = plte[v * 3]; out[i + 1] = plte[v * 3 + 1]; out[i + 2] = plte[v * 3 + 2];
                        out[i + 3] = trns && v < trns.length ? trns[v] : 255;
                        ix[i >> 2] = v;
                    } else if (type === 0 || type === 4) {
                        const v = sample(0), g = depth < 8 ? Math.floor(v * 255 / ((1 << depth) - 1)) : v;
                        out[i] = out[i + 1] = out[i + 2] = g;
                        if (type === 4) out[i + 3] = sample(1);
                        else {
                            const key = trns ? (trns[0] << 8 | trns[1]) : -1;
                            const full = depth === 16 ? line[px * 2] << 8 | line[px * 2 + 1] : v;
                            out[i + 3] = full === key ? 0 : 255;
                        }
                    } else {
                        out[i] = sample(0); out[i + 1] = sample(1); out[i + 2] = sample(2);
                        if (type === 6) out[i + 3] = sample(3);
                        else {
                            let clear = !!trns;
                            if (trns) for (let c = 0; c < 3; c++) {
                                const key = trns[c * 2] << 8 | trns[c * 2 + 1], o = (px * 3 + c) * (depth >> 3);
                                const full = depth === 16 ? line[o] << 8 | line[o + 1] : line[o];
                                if (full !== key) clear = false;
                            }
                            out[i + 3] = clear ? 0 : 255;
                        }
                    }
                }
            }
        };
        if (interlace) for (const p of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(...p);
        else pass(0, 0, 1, 1);
        return type === 3 ? { w, h, px: out, indices: ix, plte, trns } : { w, h, px: out };
    }

    function chunk(type, d) {
        const t = new Uint8Array(4 + d.length);
        for (let i = 0; i < 4; i++) t[i] = type.charCodeAt(i);
        t.set(d, 4);
        const o = new Uint8Array(12 + d.length), v = new DataView(o.buffer);
        v.setUint32(0, d.length); o.set(t, 4); v.setUint32(8 + d.length, crc32(t));
        return o;
    }
    function joinParts(parts) {
        const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
        let o = 0;
        for (const p of parts) { out.set(p, o); o += p.length; }
        return out;
    }

    async function writePng(w, h, rgba) {
        const raw = new Uint8Array((w * 4 + 1) * h);
        for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
        const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
        v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 6;
        return joinParts([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), chunk('IDAT', await stream(raw, CompressionStream, 'deflate')), chunk('IEND', new Uint8Array(0))]);
    }

    /** A PNG of 8-bit samples as they are: type 0 grey, 3 indices into plte and trns, 4 grey and alpha, 6 RGBA (source_edits.js). */
    async function writeSamples(w, h, type, samples, plte, trns) {
        const n = { 0: 1, 3: 1, 4: 2, 6: 4 }[type] * w, raw = new Uint8Array((n + 1) * h);
        for (let y = 0; y < h; y++) raw.set(samples.subarray(y * n, (y + 1) * n), y * (n + 1) + 1);
        const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
        v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 8; ihdr[9] = type;
        return joinParts([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), ...(type === 3 ? [chunk('PLTE', plte), chunk('tRNS', trns)] : []),
            chunk('IDAT', await stream(raw, CompressionStream, 'deflate')), chunk('IEND', new Uint8Array(0))]);
    }

    /** A palette PNG: the indices as the texels, the palette's colours and transparency, 4 or 8 bits. */
    async function writePalettePng(w, h, ix, P, bits) {
        const stride = Math.ceil(w * bits / 8), raw = new Uint8Array((stride + 1) * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const v = ix[y * w + x], o = y * (stride + 1) + 1;
            if (bits === 8) raw[o + x] = v; else raw[o + (x >> 1)] |= x & 1 ? v : v << 4;
        }
        const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
        dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = bits; ihdr[9] = 3;
        const plte = new Uint8Array(P.length * 3), trns = new Uint8Array(P.length);
        P.forEach((c, i) => { plte.set(c.slice(0, 3), i * 3); trns[i] = c[3]; });
        return joinParts([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('tRNS', trns),
            chunk('IDAT', await stream(raw, CompressionStream, 'deflate')), chunk('IEND', new Uint8Array(0))]);
    }

    /** The file the export writes for t: a palette PNG for a colour-indexed texture, RGBA for the rest. */
    function picturePng(rom, t) {
        if (t.fmt === 'CI') return writePalettePng(t.w, t.h, indices(rom, t), paletteRgba(rom, t), t.siz === 4 ? 4 : 8);
        return writePng(t.w, t.h, decode(rom, t));
    }

    // ---------------------------------------------------------------- reading a zip someone made of their edits
    async function readZip(bytes) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let e = bytes.length - 22;
        while (e >= 0 && dv.getUint32(e, true) !== 0x06054B50) e--;
        if (e < 0) throw new Error('not a zip file');
        const out = [], count = dv.getUint16(e + 10, true);
        let o = dv.getUint32(e + 16, true);
        for (let i = 0; i < count; i++) {
            if (dv.getUint32(o, true) !== 0x02014B50) throw new Error('its table of contents is damaged');
            const method = dv.getUint16(o + 10, true), packed = dv.getUint32(o + 20, true), nameLen = dv.getUint16(o + 28, true), extra = dv.getUint16(o + 30, true), note = dv.getUint16(o + 32, true), local = dv.getUint32(o + 42, true);
            const name = new TextDecoder().decode(bytes.subarray(o + 46, o + 46 + nameLen));
            o += 46 + nameLen + extra + note;
            if (name.endsWith('/')) continue;
            const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true), data = bytes.subarray(start, start + packed);
            if (method === 0) out.push({ path: name, bytes: data });
            else if (method === 8) out.push({ path: name, bytes: await stream(data, DecompressionStream, 'deflate-raw') });
            else throw new Error(name + ' is packed in a way this tool cannot read');
        }
        return out;
    }

    // ---------------------------------------------------------------- the export
    function csvCell(v) {
        const s = String(v);
        return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
    }
    const MANIFEST_HEAD = ['id', 'file', 'folder', 'name', 'name_source', 'rom', 'ram', 'format', 'width', 'height', 'row_bytes', 'bytes', 'palette_rom', 'palette_source', 'md5', 'used_by', 'also_loaded_as', 'render_mode', 'source', 'note',
        'asset', 'definition', 'palette_asset', 'stored_alpha', 'shown'];

    /** manifest.csv, the same bytes export_textures.py writes. */
    function manifest(rom) {
        const lines = [MANIFEST_HEAD.join(',')];
        for (const t of S.records) {
            const raw = rawOf(rom, t), sa = storedAlpha(rom, t), shown = [];
            if (t.opaque) shown.push('opaque, as drawn; import keeps the stored alpha bits');
            if (t.clear0) shown.push('colour 0 transparent, as drawn');
            lines.push(['0x' + hex6(t.key), t.file, t.folder, t.name, t.name_source, '0x' + hex6(t.rom), t.ram ? '0x' + t.ram.toString(16).toUpperCase().padStart(8, '0') : '', t.fmt + t.siz, t.w, t.h, rowBytes(t), raw.length,
                t.pal !== null ? '0x' + hex6(t.pal) : '', t.pal_src || (t.fmt === 'CI' ? 'none found' : ''), md5(raw), t.users, t.also, t.rm, t.source, t.note,
                t.asset || t.view || 'supplement', t.definition + (t.palette_given === 'tool' && t.asset ? '; palette: the tool\'s' : ''), t.palette_asset,
                sa && sa[0] ? (sa[0] === sa[1] ? `all ${sa[1]} 0` : `${sa[0]} of ${sa[1]} 0`) : '', shown.join('; ')].map(csvCell).join(','));
        }
        return lines.join('\r\n') + '\r\n';
    }

    function romJson() {
        const b = S.build;
        return JSON.stringify({ rom: b.kind === 'original' ? 'the original Japanese ROM' : 'a modified build', sha1: b.sha1, ids_are_offsets_in: 'the original Japanese ROM', original_rom_sha1: JP_SHA1,
            catalogue: { schema: b.schema, fingerprint: b.fingerprint, assets: b.assets, moved: b.moved, changed: b.changed } }, null, 1);
    }

    /** The palette blocks the export draws as swatches: [file name, colours]. */
    function swatches(rom) {
        const A = new Map(S.cat.assets.map(a => [a.id, a])), out = [];
        for (const s of DEFS.swatches) {
            let o, key;
            if ('asset' in s) { const P = A.get(s.asset); if (!P) continue; o = hx(P.build.rom) + s.offset; key = hx(P.original.rom) + s.offset; }
            else if ('block' in s) {
                // a palette inside a block of the catalogue's records (schema 3: the sky's day palettes, the rotating palette), where this
                // build put the block, while its bytes are the ones the catalogue says
                const B = (S.cat.blocks || []).find(b => b.segment === s.block);
                if (!B || s.offset + 2 * s.colours > hx(B.build.size) || !spanOk(rom, hx(B.build.rom), hx(B.build.size), B.build.sha1)) continue;
                o = hx(B.build.rom) + s.offset; key = hx(B.original.rom) + s.offset;
            }
            else if (spanOk(rom, s.rom, 2 * s.colours, s.sha1)) o = key = s.rom;
            else continue;
            out.push([`${s.name}_${hex6(key)}.png`, pal5551(rom, o, s.colours)]);
        }
        return out;
    }

    /** One swatch per palette: 12 x 12 blocks, 16 across. */
    function paletteSwatch([name, P]) {
        const w = 16 * 12, h = (P.length >> 4) * 12, px = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(P[(y / 12 | 0) * 16 + (x / 12 | 0)], (y * w + x) * 4);
        return { name, w, h, px };
    }

    /** Every file of an export. The contact sheets and coverage.txt are left out: the Textures tab does their job. */
    async function exportAll(rom, progress) {
        const files = [], enc = new TextEncoder();
        files.push(['rom.json', enc.encode(romJson())]);
        files.push(['manifest.csv', enc.encode(manifest(rom))]);
        for (let i = 0; i < S.records.length; i++) {
            const t = S.records[i];
            files.push([t.folder + '/' + t.file, await picturePng(rom, t)]);
            if (progress && i % 40 === 0) await progress(i, S.records.length);
        }
        for (const p of swatches(rom)) { const s = paletteSwatch(p); files.push(['palettes/' + s.name, await writePng(s.w, s.h, s.px)]); }
        return files;
    }

    // ---------------------------------------------------------------- the import (import_textures.py's rules)
    class Refused extends Error {}
    const tailOf = name => { const m = TAIL.exec(name); return m && [parseInt(m[1], 16), +m[2], +m[3], m[4], +m[5], m[6] || ''].join('|'); };

    class Importer {
        constructor(rom, { strict = false, allCopies = false } = {}) {
            this.src = rom; this.strict = strict; this.allCopies = allCopies;
            this.byKey = new Map(); this.byArt = new Map(); this.retired = new Map(); this.gone = new Map();
            for (const t of S.records) {
                const k = `${t.key}|${t.fmt.toLowerCase()}|${t.siz}`;
                if (!this.byKey.has(k)) this.byKey.set(k, []);
                this.byKey.get(k).push(t);
                const art = this.artKey(t);
                if (!this.byArt.has(art)) this.byArt.set(art, new Set());
                this.byArt.get(art).add(t.rom);
            }
            for (const t of S.retired) this.retired.set(tailOf(t.file), t);
            for (const [name, why] of S.unavailable) this.gone.set(tailOf(name.slice(name.lastIndexOf('/') + 1)), why);
            // every exported file's bytes, to name the other files an edit changes too (a window drawn past its image, rows of one table that overlap)
            this.spans = S.records.map(t => [t.rom, t.rom + rowBytes(t) * t.h, t.folder + '/' + t.file]).sort((x, y) => x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0));
            this.modified = S.build.kind !== 'original';
        }
        artKey(t) { return `${md5(rawOf(this.src, t))}|${t.fmt}|${t.siz}|${t.w}|${t.h}`; }

        record(name) {
            if (name.startsWith('en_')) throw new Refused('its name starts with en_: another tool exported it, and it builds only on the ROM that tool exported');
            const k = tailOf(name);
            if (!k) throw new Refused('its name does not end in _<ROM offset>_<W>x<H>_<format>.png, so the tool can\'t tell which texture it replaces');
            if (this.retired.has(k)) return this.retired.get(k);
            const [o, , , fmt, siz, pal] = k.split('|');
            let rows = this.byKey.get(`${o}|${fmt}|${siz}`);
            if (!rows) {
                if (this.gone.has(k)) throw new Refused('this build has no such texture: ' + this.gone.get(k));
                throw new Refused(`no exported texture has this offset and format (0x${hex6(+o)}, ${fmt}${siz})`);
            }
            if (pal) rows = rows.filter(t => t.pal_key === parseInt(pal, 16));
            if (rows.length !== 1) throw new Refused('it doesn\'t match exactly one exported texture: keep the _pal part of its name, which says which palette it is drawn with');
            return rows[0];
        }

        /** A palette PNG whose palette is still the texture's: its indices; else null (it is read by its colours). */
        byIndex(t, img) {
            if (t.fmt !== 'CI' || !img.indices) return null;
            const want = paletteRgba(this.src, t), p = img.plte, tr = img.trns;
            if (p.length < 3 * want.length) return null;
            for (let i = 0; i < want.length; i++) {
                const a = tr && i < tr.length ? tr[i] : 255;
                if (p[i * 3] !== want[i][0] || p[i * 3 + 1] !== want[i][1] || p[i * 3 + 2] !== want[i][2] || a !== want[i][3]) return null;
            }
            for (const v of img.indices) if (v >= want.length) return null;
            return img.indices;
        }

        /** { offset: new byte } for the texels that changed, plus counts for the report. */
        encode(t, img) {
            const { w, h, fmt, siz } = t, info = {}, out = new Map(), rom = this.src;
            const count = k => { info[k] = (info[k] || 0) + 1; };
            if (img.w !== w || img.h !== h) throw new Refused(`it is ${img.w}x${img.h}; it must stay ${w}x${h}`);
            const row = rowBytes(t), base = t.rom;
            const nibble = (y, x, v) => {
                const at = base + y * row + (x >> 1), cur = out.has(at) ? out.get(at) : rom[at];
                out.set(at, x % 2 === 0 ? (cur & 0x0F) | v << 4 : (cur & 0xF0) | v);
            };
            const ix = this.byIndex(t, img);
            if (ix) {
                const old = indices(rom, t);
                for (let i = 0; i < old.length; i++) if (old[i] !== ix[i]) {
                    const x = i % w, y = Math.floor(i / w);
                    if (siz === 8) out.set(base + y * row + x, ix[i]); else nibble(y, x, ix[i]);
                    count('texels');
                }
                return this.finish(t, out, info);
            }
            const old = decode(rom, t), nw = img.px;
            let same = true;
            for (let i = 0; i < old.length; i++) if (old[i] !== nw[i]) { same = false; break; }
            if (same) return { changes: out, info };
            let slots = null;
            if (fmt === 'CI') {
                if (t.pal === null) throw new Refused('its palette is not known, so colours cannot be matched');
                slots = paletteRgba(rom, t).map(c => [TO5(c[0]), TO5(c[1]), TO5(c[2]), c[3] ? 1 : 0]);
            }
            const n = w * h;
            for (let i = 0; i < n; i++) {
                const a = [old[i * 4], old[i * 4 + 1], old[i * 4 + 2], old[i * 4 + 3]], b = [nw[i * 4], nw[i * 4 + 1], nw[i * 4 + 2], nw[i * 4 + 3]];
                if ((a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]) || (a[3] === 0 && b[3] === 0)) continue;     // an editor may clear the colour under a transparent pixel
                const x = i % w, y = Math.floor(i / w);
                if (fmt === 'RGBA' && siz === 16) {
                    const at = base + y * row + 2 * x, cur = rom[at] << 8 | rom[at + 1];
                    let alpha;
                    if (t.opaque) {
                        if (b[3] < 128) { count('erased pixels left as they were (the game draws this texture opaque)'); continue; }
                        alpha = cur & 1;        // shown opaque, as drawn: the stored bit stays
                    } else alpha = b[3] >= 128 ? 1 : 0;
                    const k = key5(...b), v = k[0] << 11 | k[1] << 6 | k[2] << 1 | alpha;
                    if (v !== cur) { out.set(at, v >> 8); out.set(at + 1, v & 255); count('texels'); }
                } else if (fmt === 'CI') {
                    const k = key5(...b), ka = key5(...a);
                    if ((k[0] === ka[0] && k[1] === ka[1] && k[2] === ka[2] && k[3] === ka[3]) || (k[3] === 0 && ka[3] === 0)) continue;
                    let idx = slots.findIndex(s => s[0] === k[0] && s[1] === k[1] && s[2] === k[2] && s[3] === k[3]);
                    if (idx < 0) {
                        if (this.strict) throw new Refused(`pixel (${x}, ${y}) uses a colour not in its palette (refuse colours not in the palette is ticked)`);
                        let pool = [];
                        slots.forEach((s, m) => { if (s[3] === k[3]) pool.push(m); });
                        if (!pool.length) { pool = slots.map((_, m) => m); count('pixels whose transparency no palette colour has'); }
                        let best = Infinity;
                        for (const m of pool) {
                            const d = (slots[m][0] - k[0]) ** 2 + (slots[m][1] - k[1]) ** 2 + (slots[m][2] - k[2]) ** 2;
                            if (d < best) { best = d; idx = m; }
                        }
                        count('pixels moved to the nearest palette colour');
                    }
                    if (siz === 8) out.set(base + y * row + x, idx); else nibble(y, x, idx);
                    count('texels');
                } else if (fmt === 'RGBA' && siz === 32) {
                    for (let c = 0; c < 4; c++) out.set(base + y * row + 4 * x + c, b[c]);
                    count('texels');
                } else {
                    if (b[0] !== b[1] || b[1] !== b[2]) count('coloured pixels stored as their brightness');
                    const g = Math.floor((b[0] * 299 + b[1] * 587 + b[2] * 114) / 1000);
                    const at = base + y * row;
                    if (fmt === 'I' && siz === 4) nibble(y, x, Math.floor((g + 8) / 17));
                    else if (fmt === 'I' && siz === 8) out.set(at + x, g);
                    else if (fmt === 'IA' && siz === 4) nibble(y, x, Math.floor((g * 7 + 127) / 255) << 1 | (b[3] >= 128 ? 1 : 0));
                    else if (fmt === 'IA' && siz === 8) out.set(at + x, Math.floor((g + 8) / 17) << 4 | Math.floor((b[3] + 8) / 17));
                    else { out.set(at + 2 * x, g); out.set(at + 2 * x + 1, b[3]); }
                    count('texels');
                }
            }
            return this.finish(t, out, info);
        }

        finish(t, out, info) {
            for (const [k, v] of out) if (this.src[k] === v) out.delete(k);
            if (t.writable !== null && t.writable !== undefined) for (const k of out.keys()) if (k >= t.rom + t.writable)
                throw new Refused(`its last row is not part of the texture: ${t.retired} Edit ${t.replaced_by} instead`);
            return { changes: out, info };
        }

        /** Where the same picture is stored again, byte for byte. */
        copies(t) { return t.retired ? [] : [...this.byArt.get(this.artKey(t))].filter(o => o !== t.rom).sort((a, b) => a - b); }
        /** All that an edit writes: its own bytes, and those of the identical copies where they are asked for. */
        targets(t, changes, others = this.copies(t)) {
            const out = new Map(changes);
            if (this.allCopies) for (const o of others) for (const [k, v] of changes) out.set(k - t.rom + o, v);
            return out;
        }

        /** The other exported files whose bytes this edit changes: not the same image under another palette or format (the same bytes, start to end). */
        sharedWith(t, changes) {
            if (!changes.size) return [];
            const keys = [...changes.keys()], lo = Math.min(...keys), hi = Math.max(...keys) + 1, own = [t.rom, t.rom + rowBytes(t) * t.h], hit = [];
            for (const [a, b, name] of this.spans) {
                if (a >= hi) break;
                if (b > lo && !(a === own[0] && b === own[1]) && keys.some(k => a <= k && k < b)) hit.push(name);
            }
            return hit;
        }

        /** files: [{ path, bytes }]. Returns { rom, lines, done } or { refused: [text] }: anything it cannot use stops the whole build. */
        async run(files, tints = {}) {
            const usable = files.map(f => ({ ...f, path: f.path.replaceAll('\\', '/') })).filter(f => {
                const parts = f.path.split('/');
                return !parts.slice(0, -1).includes('palettes') && parts[parts.length - 1].toLowerCase().endsWith('.png');
            });
            // folders first by their whole path, then files by name, as sorted(os.walk) does
            const dir = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }, base = p => p.slice(p.lastIndexOf('/') + 1);
            const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
            usable.sort((a, b) => cmp(dir(a.path), dir(b.path)) || cmp(base(a.path), base(b.path)));
            const refused = [], done = [], writes = new Map();
            let read = 0, ignored = 0;
            for (const file of usable) {
                const f = base(file.path);
                if (f === '_sheet.png') { ignored++; continue; }
                read++;
                let t, changes, info;
                try {
                    t = this.record(f);
                    let img;
                    try { img = await readPng(file.bytes); } catch (e) { refused.push(`${file.path}: unreadable (${e.message})`); continue; }
                    ({ changes, info } = this.encode(t, img));
                } catch (e) {
                    if (!(e instanceof Refused)) throw e;
                    refused.push(`${file.path}: ${e.message}`);
                    continue;
                }
                if (!changes.size && !Object.keys(info).length) continue;
                const others = this.copies(t);
                const targets = this.targets(t, changes, others);
                let clash = null;
                for (const [k, v] of targets) if (writes.has(k) && writes.get(k)[1] !== v) { clash = k; break; }
                if (clash !== null) { refused.push(`${file.path}: writes a different value to ROM 0x${hex6(clash)} than ${writes.get(clash)[0]}`); continue; }
                for (const [k, v] of targets) writes.set(k, [f, v]);
                done.push({ f, t, changes, keys: [...targets.keys()], info, others, shared: this.sharedWith(t, changes) });
            }
            // a colour is written by what its command is, and only over the colour it was changed from (colours.js)
            const asked = S.colours.read(tints), planned = S.colours.plan(asked.colours), colours = planned.writes;
            refused.push(...asked.refused, ...planned.refused);
            for (const c of colours) c.to.forEach((v, i) => writes.set(c.place + 4 + i, ['tints.json', v]));
            if (!read && !colours.length && !refused.length) return { refused: [], none: true };
            if (refused.length) return { refused };
            const rom = new Uint8Array(this.src);
            for (const [k, [, v]] of writes) rom[k] = v;
            let crcChanged = false;
            if (writes.size) {
                const before = rom.slice(0x10, 0x18);
                fixCrc(rom);
                crcChanged = rom.slice(0x10, 0x18).some((v, i) => v !== before[i]);
            }
            const lines = this.report(done, writes, crcChanged);
            if (colours.length) {
                if (!done.length) lines.splice(2);
                for (const c of colours.sort((a, b) => a.place - b.place)) {
                    lines.push(`colour ${c.n + 1} of ${S.colours.name(c.list)} (ROM 0x${hex6(c.place)}): ${c.was.join(', ')} -> ${c.to.join(', ')}`);
                    const o = S.index.owners(c.list.id);
                    if (o.length > 1) lines.push(`  Used by ${o.length}: ${EltaleIndex.listed(o.map(EltaleIndex.label))}. The change shows on all of them.`);
                }
            }
            return { rom, lines, done, colours, writes };
        }

        report(done, writes, crcChanged) {
            const out = [`${done.length} file(s) changed, ${writes.size} ROM byte(s) written; the checksum in the ROM header ${crcChanged ? 'was updated' : 'did not need to change'}.`, ''];
            for (const { f, t, changes, keys, info, others, shared } of done) {
                out.push(`${f}  (ROM 0x${hex6(t.rom)}, ${info.texels || 0} pixels, ${changes.size} bytes)`);
                for (const k of Object.keys(info).sort()) if (k !== 'texels') out.push(`  ${k}: ${info[k]}`);
                if (t.pal_src === 'runtime') out.push('  the game fades its palette while it runs, so these colours shift through the day');
                else if (t.pal_src === 'inherited') out.push('  its palette was inferred, not read from its own display list: check its colours in the game');
                if (t.retired) out.push(`  an older name: read as that version exported it. ${t.retired} New exports name it ${t.replaced_by}`);
                if (shared.length) out.push(`  it shares bytes with ${shared.join(', ')}, so those change too`);
                for (const line of S.index.consequences(S.index.reach(keys), t.asset).lines) out.push('  ' + line);
                if (others.length) out.push(`  the same picture is also stored at ${others.map(o => '0x' + hex6(o)).join(' ')}: ${this.allCopies ? 'changed there too (also change identical copies is ticked)' : 'left as it is there (tick also change identical copies to change it)'}`);
            }
            if (!done.length) out.push('No edited pixels found: the new ROM is identical to the original.');
            return out;
        }
    }

    /**
     * The exported texture a drawn one is: at its place in the open ROM, on its palette if it is colour-indexed, in the format it is drawn in. One place can
     * be drawn in several formats, each with a file of its own, so the place alone does not tell: without a file of that format there is none to offer.
     * Of several, the one of the drawn size, else the whole stored picture, else the first.
     */
    function findRow(o, pal, fmt, siz, w, h) {
        let rows = (S.byRom.get(o) || []).filter(t => t.fmt === fmt && t.siz === siz);
        if (fmt === 'CI' && rows.some(t => t.pal === pal)) rows = rows.filter(t => t.pal === pal);
        return rows.find(t => t.w === w && t.h === h) || rows.find(t => t.definition === 'catalogue: stored') || rows[0] || null;
    }
    /** The files at a place, whatever format they show it in. */
    const filesAt = o => S.byRom.get(o) || [];

    root.TextureTool = {
        use, checkCatalogue, checkRom, fingerprint, findRow, filesAt, decode, rawOf, indices, paletteRgba, storedAlpha, md5, sha1, fixCrc, readPng, writePng, writePalettePng, writeSamples, picturePng, readZip,
        manifest, romJson, swatches, paletteSwatch, exportAll, Importer, Refused, CatalogueError, hex6, rowBytes, JP_SHA1,
        get records() { return S.records; }, get unavailable() { return S.unavailable; }, get build() { return S.build; }, get index() { return S.index; }, get colours() { return S.colours; }, get catalogue() { return S.cat; }, get retired() { return S.retired; },
    };
})(globalThis);
