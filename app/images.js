// The game's textures and palettes as files, and edited files back into a new copy of the ROM. No DOM, so a test can run it in Deno beside the
// Python tool (python/images.py, export_images.py, build_rom.py), which follows the same rules with the same words.
//
// Every file is one of the decompilation's: a texture or palette that it keeps as an image, at the same path under assets/ and with the same content
// (size, bit depth, colour type, palette and pixels) as its ./configure writes. An edited file is read back by the rules of the decompilation's
// tools/image_converter.py. What exists comes from the catalogue: the one this application comes with (catalogue.js), or the one a build of the
// decompilation wrote for its ROM. Whom a file belongs to comes from the catalogue's index (index.js); colours from colours.js. docs/TECHNICAL.md.
(function (root) {
    'use strict';
    const SHIPPED = root.ELTALE_CATALOGUE;
    const JP_SHA1 = '4161b5c100ec82b0241b20ca8f81366e23564ccb', SCHEMA = 3;
    // the decompilation's image formats as its file names write them (tex_00.rgba16.png), and as the catalogue does
    const FORMATS = { rgba16: ['RGBA', 16], ia4: ['IA', 4], i4: ['I', 4], i8: ['I', 8], ci4: ['CI', 4], ci8: ['CI', 8] };
    // how Texture Tool 1 and 2 named an exported texture: by its place in the original ROM
    const OLD_NAME = /_[0-9A-F]{6}_\d+x\d+_[a-z]+\d+(?:_pal[0-9A-F]{6})?\.png$/;
    const hex6 = v => v.toString(16).toUpperCase().padStart(6, '0');
    const hx = v => typeof v === 'string' ? parseInt(v, 16) : v;
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    // a load of the original game that reads past a picture's end, as a build reports it once the bytes there changed (images.PAST_READ)
    const PAST_READ = /^(asset-\d{5}): (\S+) \(command \d+\) reads 0x([0-9A-F]+) bytes past its end, and they are no longer the original ROM's: what follows it changed or moved, so that load draws something else$/;

    class CatalogueError extends Error {}
    class Refused extends Error {}

    // ---------------------------------------------------------------- SHA-1 by hand (crypto.subtle is not dependable on a page opened from disk)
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
    const spanOk = (rom, o, n, h) => o >= 0 && o + n <= rom.length && sha1(rom.subarray(o, o + n)) === h;

    // ---------------------------------------------------------------- the catalogue and the ROM
    /** The problems that are loads of the original game reading past a picture into bytes this build changed, and all others (images.past_reads). */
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

    /** The catalogue's index, as far as this reads it (images.check_index: the same checks, the same words). */
    function checkIndex(cat) {
        const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v), str = v => typeof v === 'string', int = Number.isInteger, none = v => v === undefined || v === null;
        const list = (v, ok) => none(v) || Array.isArray(v) && v.every(ok), where = v => none(v) || obj(v) && ['rom', 'size'].every(k => str(v[k]) && /^0x[0-9A-Fa-f]+$/.test(v[k]));
        const path = v => str(v) && /^assets\/[^\\:]+$/.test(v) && !v.split('/').some(p => p === '' || p === '.' || p === '..');
        const bad = what => { throw new CatalogueError(`This catalogue is damaged: its index of the game${what}.`); };
        if (cat.files === undefined && cat.entities === undefined) throw new CatalogueError('This catalogue has no index of the game\'s files: a build of version 1.0 of the decompilation, or later, writes one.');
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

    /** Returns the original game's own reads past a picture that the build reports: they are no fault. Anything else it reports is (images.check_catalogue). */
    function checkCatalogue(cat) {
        if (!cat || typeof cat !== 'object' || !('schema' in cat) || !('assets' in cat)) throw new CatalogueError('This is not an asset catalogue: it has no schema or assets.');
        if (cat.schema !== SCHEMA) throw new CatalogueError(`This catalogue has schema ${cat.schema}; this version reads schema ${SCHEMA}, which version 1.0 of the decompilation writes.`);
        if (cat.original_rom_sha1 !== JP_SHA1) throw new CatalogueError(`This catalogue is of another ROM (its original ROM has SHA-1 ${cat.original_rom_sha1}): this application is for Eltale Monsters (Japan).`);
        if (cat.problems !== undefined && cat.problems !== null && !Array.isArray(cat.problems)) throw new CatalogueError('This catalogue is damaged: its list of problems.');
        const reported = cat.problems && cat.problems.length ? pastReads(cat.problems) : { ours: [], others: [] };
        if (reported.others.length) throw new CatalogueError(`The build that wrote this catalogue reported ${reported.others.length} problem(s), so it is not used. The first: ${reported.others[0]}`);
        if (!Array.isArray(cat.assets) || !Array.isArray(cat.references)) throw new CatalogueError('This catalogue is damaged: it has no list of assets or of references.');
        const seen = new Set(), obj = v => v !== null && typeof v === 'object' && !Array.isArray(v), str = v => typeof v === 'string';
        for (const a of cat.assets) {
            const ok = obj(a) && str(a.id) && !seen.has(a.id) && ['texture', 'palette'].includes(a.kind) && ['original', 'build', 'format'].every(k => obj(a[k]))
                && ['original', 'build'].every(l => ['rom', 'size', 'sha1'].every(k => str(a[l][k])));
            if (!ok) throw new CatalogueError(`This catalogue is damaged: asset ${obj(a) ? a.id : '?'}.`);
            seen.add(a.id);
        }
        // the bytes that a list or table reads and no asset holds, each range with its hash (the decompilation's catalogue, `unheld`)
        for (const r of cat.references) if (!obj(r) || r.unheld != null && !(Array.isArray(r.unheld) && r.unheld.every(u => obj(u) && ['rom', 'size', 'sha1'].every(k => str(u[k])))))
            throw new CatalogueError(`This catalogue is damaged: a reference of ${obj(r) ? r.asset : '?'}.`);
        checkIndex(cat);
        return reported.ours;
    }

    /** The catalogue's identity: SHA-1 of its assets' build layer and formats, in identity order (images.fingerprint). */
    function fingerprint(cat) {
        const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
        const py = v => JSON.stringify(sortKeys(v)).replace(/":/g, '": ').replace(/,"/g, ', "');      // json.dumps(sort_keys=True)'s separators
        const parts = cat.assets.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map(a => `${a.id} ${a.build.rom} ${a.build.size} ${a.build.sha1} ${py(a.format)}|`);
        return sha1(new TextEncoder().encode(parts.join('')));
    }

    function checkRom(cat, rom, sha = sha1(rom)) {
        const bad = cat.assets.filter(a => !spanOk(rom, hx(a.build.rom), hx(a.build.size), a.build.sha1));
        // the bytes that lists and tables read beyond the assets, each range once, by its hash, so that a ROM changed only there is told apart too
        const spans = [...new Map(cat.references.flatMap(r => r.unheld || []).map(u => [`${u.rom} ${u.size} ${u.sha1}`, u])).values()];
        const ubad = spans.filter(u => !spanOk(rom, hx(u.rom), hx(u.size), u.sha1));
        const moved = cat.assets.filter(a => a.build.moved).length, changed = cat.assets.filter(a => a.build.changed).length;
        const originalLayout = !moved && !changed && cat.assets.every(a => a.build.rom === a.original.rom && a.build.sha1 === a.original.sha1);
        if (!bad.length && !ubad.length) return { kind: sha === JP_SHA1 ? 'original' : 'modified', moved, changed, assets: cat.assets.length, sha1: sha, original_layout: originalLayout };
        const first = [...bad.map(a => `${a.id} at 0x${hx(a.build.rom).toString(16).toUpperCase()}`), ...ubad.map(u => `bytes at 0x${hx(u.rom).toString(16).toUpperCase()}`)].slice(0, 3).join(', ');
        const both = ubad.length ? `${bad.length} of its ${cat.assets.length} assets and ${ubad.length} of the ${spans.length} byte ranges that lists read beyond them` : `${bad.length} of its ${cat.assets.length} assets`;
        if (sha === JP_SHA1) throw new CatalogueError(`This is the original Japanese ROM, but the catalogue describes a modified build: ${both} differ in this ROM (first ${first}). Open the ROM that build wrote.`);
        if (originalLayout) throw new CatalogueError(`This ROM is not the original Japanese ROM (its SHA-1 is ${sha}), and ${both} hold other bytes in it (first ${first}). A ROM this application built, or a patched ROM, is not a starting point: open the original ROM, or a ROM built from the decompilation with the catalogue its build wrote.`);
        throw new CatalogueError(`This catalogue does not describe this ROM: ${both} are not where it says, or hold other bytes (first ${first}). Open the ROM the same build wrote, or load the catalogue that build wrote.`);
    }

    // ---------------------------------------------------------------- the files (images.files)
    /**
     * One record per texture or palette that the decompilation keeps as an image, at its path in this catalogue's index. A palette's shape (16 x 16 for
     * 256 colours) is the decompilation's: the shipped catalogue carries it, and a build's palette of as many colours keeps it. What cannot be a file
     * here is listed with why.
     */
    function files(cat, index, romSize) {
        const A = new Map(cat.assets.map(a => [a.id, a])), ship = new Map(SHIPPED.assets.map(a => [a.id, a])), records = [], unavailable = [];
        for (const a of cat.assets) {
            const f = index.file(a.id);
            if (!f || !f.path.endsWith('.png')) continue;          // a palette kept in records is changed there, as text
            const path = f.path, conv = (/\.([a-z0-9]+)\.png$/.exec(path) || [])[1], fmt = a.format;
            const t = { id: a.id, kind: a.kind, path, file: path.slice(path.lastIndexOf('/') + 1), folder: index.folder(a.id), conv, rom: hx(a.build.rom), size: hx(a.build.size), users: index.usedBy(a.id) };
            try {
                if (!FORMATS[conv]) throw new Refused(`its file name gives no format this application reads (${conv})`);
                const [F, bits] = FORMATS[conv];
                if (a.kind === 'palette') {
                    const s = fmt.width ? fmt : ship.has(a.id) && ship.get(a.id).format.colours === fmt.colours ? ship.get(a.id).format : null;
                    if (!s || !s.width) throw new Refused('the catalogue does not give the shape of its image');
                    if (conv !== 'rgba16' || s.width * s.height !== fmt.colours || t.size !== 2 * fmt.colours) throw new Refused('its image does not hold its colours');
                    Object.assign(t, { fmt: 'RGBA', siz: 16, w: s.width, h: s.height, colours: fmt.colours });
                } else {
                    if (fmt.fmt !== F || fmt.bits !== bits) throw new Refused(`the catalogue stores it as ${fmt.fmt}${fmt.bits}, its file name says ${conv}`);
                    if (!fmt.width || fmt.row_bytes !== Math.ceil(fmt.width * bits / 8) || t.size !== fmt.row_bytes * fmt.height) throw new Refused('its stored size is not its image\'s');
                    Object.assign(t, { fmt: F, siz: bits, w: fmt.width, h: fmt.height });
                    if (F === 'CI') {
                        const P = A.get(fmt.palette), n = bits === 4 ? 16 : 256;
                        if (!P || P.kind !== 'palette') throw new Refused('the catalogue gives it no palette');
                        if (hx(P.build.size) < 2 * n) throw new Refused(`its palette ${P.id} holds fewer than ${n} colours`);
                        Object.assign(t, { pal: hx(P.build.rom), pal_n: n, palette: P.id });
                    }
                }
                if (t.rom + t.size > romSize) throw new Refused('it runs past the end of this ROM');
            } catch (e) {
                if (!(e instanceof Refused)) throw e;
                unavailable.push([path, e.message]);
                continue;
            }
            records.push(t);
        }
        records.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
        return { records, unavailable };
    }

    // the state: what use() last opened
    const S = { cat: null, build: null, index: null, colours: null, records: [], unavailable: [], byPath: new Map(), byId: new Map(), spans: [] };

    /** Open a ROM: the shipped catalogue for the original ROM, or the catalogue given (one a decompilation build wrote, for the ROM it wrote). */
    function use(romBytes, catalogue = null) {
        const cat = catalogue || SHIPPED, sha = sha1(romBytes);
        const known = checkCatalogue(cat);
        if (!catalogue && sha !== JP_SHA1) throw new CatalogueError(`This is not the original Japanese ROM (its SHA-1 is ${sha}). For a ROM you built from the decompilation, open the catalogue your build wrote (build/eltail.jp.catalogue.json) first. A ROM this application built, or a patched ROM, is not a starting point.`);
        const build = checkRom(cat, romBytes, sha);
        build.fingerprint = fingerprint(cat);
        build.schema = cat.schema;
        const index = new EltaleIndex.Index(cat);
        build.warnings = known.map(p => pastReadText(p, index));
        const j = files(cat, index, romBytes.length);
        Object.assign(S, { cat, build, index, colours: new EltaleColours.Colours(romBytes, index), records: j.records, unavailable: j.unavailable,
            byPath: new Map(j.records.map(t => [t.path.slice('assets/'.length), t])), byId: new Map(j.records.map(t => [t.id, t])),
            spans: j.records.filter(t => t.kind === 'texture').map(t => [t.rom, t.rom + t.size, t]).sort((x, y) => x[0] - y[0]) });
        return { build, unavailable: j.unavailable, warnings: build.warnings };
    }

    /** The texture file that holds this place of the ROM, and how far into it the place lies; null where no texture file does. */
    function fileAt(o) {
        let lo = 0, hi = S.spans.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (S.spans[m][0] <= o) lo = m + 1; else hi = m; }
        const s = S.spans[lo - 1];
        return s && o < s[1] ? { t: s[2], offset: o - s[0] } : null;
    }

    // ---------------------------------------------------------------- pixels, as the decompilation writes them (splat's n64img)
    const up = (v, top) => Math.ceil(255 * (v / top));       // n64img: ceil(0xFF * (v / top)), in this order, as a double
    function colours5551(bytes, o, n) {
        const out = [];
        for (let i = 0; i < n; i++) {
            const v = bytes[o + 2 * i] << 8 | bytes[o + 2 * i + 1];
            out.push([up(v >> 11 & 31, 31), up(v >> 6 & 31, 31), up(v >> 1 & 31, 31), v & 1 ? 255 : 0]);
        }
        return out;
    }
    const texelsOf = (rom, t) => rom.subarray(t.rom, t.rom + t.size);

    /** The PLTE and tRNS a colour-indexed file carries: its palette's colours, every entry, as the decompilation writes them. */
    function paletteChunks(rom, t) {
        const P = colours5551(rom, t.pal, t.pal_n), plte = new Uint8Array(3 * t.pal_n), trns = new Uint8Array(t.pal_n);
        P.forEach((c, i) => { plte.set(c.slice(0, 3), 3 * i); trns[i] = c[3]; });
        return { plte, trns };
    }

    /**
     * The file's content as the decompilation's ./configure writes it: { type, samples, plte, trns }, 8 bits a sample. RGBA16 and palettes as RGBA
     * (colour type 6), I4 and I8 as grey (0), IA4 as grey and alpha (4), CI4 and CI8 as palette indices (3) with the palette the catalogue pairs them with.
     */
    function content(rom, t) {
        const n = t.w * t.h, b = texelsOf(rom, t), nibble = i => (i & 1 ? b[i >> 1] & 15 : b[i >> 1] >> 4);
        if (t.fmt === 'RGBA') {
            const s = new Uint8Array(n * 4);
            colours5551(b, 0, n).forEach((v, i) => s.set(v, i * 4));
            return { type: 6, samples: s };
        }
        if (t.fmt === 'CI') {
            const s = new Uint8Array(n);
            for (let i = 0; i < n; i++) s[i] = t.siz === 8 ? b[i] : nibble(i);
            return { type: 3, samples: s, ...paletteChunks(rom, t) };
        }
        if (t.fmt === 'IA') {
            const s = new Uint8Array(n * 2);
            for (let i = 0; i < n; i++) { const v = nibble(i); s[2 * i] = up(v >> 1, 7); s[2 * i + 1] = v & 1 ? 255 : 0; }
            return { type: 4, samples: s };
        }
        const s = new Uint8Array(n);
        for (let i = 0; i < n; i++) s[i] = t.siz === 8 ? b[i] : up(nibble(i), 15);
        return { type: 0, samples: s };
    }

    /** The file as RGBA, for the screen. */
    function decode(rom, t) {
        const c = content(rom, t), n = t.w * t.h, px = new Uint8Array(n * 4);
        for (let i = 0; i < n; i++) {
            if (c.type === 6) px.set(c.samples.subarray(i * 4, i * 4 + 4), i * 4);
            else if (c.type === 3) { const k = c.samples[i]; px[i * 4] = c.plte[3 * k]; px[i * 4 + 1] = c.plte[3 * k + 1]; px[i * 4 + 2] = c.plte[3 * k + 2]; px[i * 4 + 3] = c.trns[k]; }
            else if (c.type === 4) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = c.samples[2 * i]; px[i * 4 + 3] = c.samples[2 * i + 1]; }
            else { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = c.samples[i]; px[i * 4 + 3] = 255; }
        }
        return px;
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

    // ---------------------------------------------------------------- PNG, read without a canvas (a canvas would change colours under transparency)
    async function stream(data, Kind, format) {
        const s = new Blob([data]).stream().pipeThrough(new Kind(format));
        return new Uint8Array(await new Response(s).arrayBuffer());
    }
    const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function joinParts(parts) {
        const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
        let o = 0;
        for (const p of parts) { out.set(p, o); o += p.length; }
        return out;
    }

    /**
     * A PNG as it is stored (png_files.read): { w, h, type, depth, plte, trns, sbit, samples }, the samples unpacked one value each (16-bit ones whole),
     * row after row, an interlaced image put together. The structure is checked strictly, the same way in Python, so that a file that breaks the PNG
     * standard is refused rather than read one way here and another by the decompilation's converter: the header first and once, with valid methods;
     * a palette, tRNS and sBIT of valid lengths, before the image data; the image data in one run, a zlib stream that ends where it ends, with its
     * checksum, and exactly the rows the header gives; an IEND. A size beyond any texture's is refused before anything is allocated.
     */
    async function readPng(bytes) {
        const cannot = why => new Refused(`not a PNG that can be read (${why})`);
        try { return await parsePng(bytes, cannot); }
        catch (e) { if (e instanceof Refused) throw e; throw cannot('its data is not valid'); }
    }
    const MAX_PIXELS = 4096 * 4096;
    const adler32 = b => { let a = 1, s = 0; for (let i = 0; i < b.length; i++) { a = (a + b[i]) % 65521; s = (s + a) % 65521; } return (s * 65536 + a) >>> 0; };
    async function parsePng(bytes, cannot) {
        const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
        if (bytes.length < 8 || SIG.some((v, i) => bytes[i] !== v)) throw cannot('it has no PNG signature');
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let head = null, plte = null, trns = null, sbit = null, ended = false, inData = false, pastData = false;
        const idat = [];
        for (let o = 8; o + 12 <= bytes.length;) {
            const n = dv.getUint32(o), kind = String.fromCharCode(...bytes.subarray(o + 4, o + 8));
            if (o + 12 + n > bytes.length) throw cannot(`its ${kind} chunk is cut short`);
            if (crc32(bytes.subarray(o + 4, o + 8 + n)) !== dv.getUint32(o + 8 + n)) throw cannot(`its ${kind} chunk is damaged`);
            const d = bytes.subarray(o + 8, o + 8 + n);
            o += 12 + n;
            if (!head && kind !== 'IHDR') throw cannot('it does not begin with its header');
            if (kind === 'IHDR') {
                if (head) throw cannot('it has two headers');
                if (n !== 13) throw cannot('its header is not valid');
                const v = new DataView(d.buffer, d.byteOffset, 13);
                head = { w: v.getUint32(0), h: v.getUint32(4), depth: d[8], type: d[9], comp: d[10], filt: d[11], interlace: d[12] };
                continue;
            }
            if (kind === 'IDAT') {
                if (pastData) throw cannot('its image data is split by other chunks');
                inData = true; idat.push(d);
                continue;
            }
            if (inData) pastData = true;
            if (kind === 'IEND') { ended = true; break; }
            if (kind === 'PLTE' || kind === 'tRNS' || kind === 'sBIT') {
                if (inData) throw cannot(`its ${kind} chunk comes after its image data`);
                if (kind === 'PLTE') { if (plte) throw cannot('it has two palettes'); plte = d; }
                else if (kind === 'tRNS') { if (trns) throw cannot('it has two tRNS chunks'); if (head.type === 3 && !plte) throw cannot('its tRNS chunk comes before its palette'); trns = d; }
                else { if (sbit) throw cannot('it has two sBIT chunks'); sbit = d; }
            }
        }
        if (!head || !idat.length) throw cannot('a chunk it needs is missing');
        if (!ended) throw cannot('it has no end (IEND)');
        const { w, h, depth, type, interlace } = head;
        const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }[type];
        if (!channels || !depths.includes(depth) || !w || !h || head.comp !== 0 || head.filt !== 0 || interlace > 1) throw cannot('its header is not valid');
        if (w * h > MAX_PIXELS) throw cannot(`it is ${w}x${h}, larger than any texture of the game`);
        if (plte && (type === 0 || type === 4)) throw cannot('it has a palette, which a grey image may not have');
        if (plte && (!plte.length || plte.length % 3 || plte.length / 3 > 256 || type === 3 && plte.length / 3 > 1 << depth)) throw cannot('its palette is not valid');
        if (type === 3 && !plte) throw cannot('its palette is missing');
        if (trns && (type === 4 || type === 6)) throw cannot('it has a tRNS chunk, which an image with alpha may not have');
        if (trns && (type === 0 && trns.length !== 2 || type === 2 && trns.length !== 6 || type === 3 && trns.length > plte.length / 3)) throw cannot('its tRNS chunk is not valid');
        if (sbit && (sbit.length !== { 0: 1, 2: 3, 3: 3, 4: 2, 6: 4 }[type] || [...sbit].some(v => v < 1 || v > (type === 3 ? 8 : depth)))) throw cannot('its sBIT chunk is not valid');
        const data = joinParts(idat), m = data.length;
        let raw;
        try { raw = await stream(data, DecompressionStream, 'deflate'); } catch { throw cannot('its image data is damaged'); }
        // the zlib stream ends where the image data ends, with its checksum: decoders differ in what they let pass otherwise
        if (m < 6 || adler32(raw) !== ((data[m - 4] << 24 | data[m - 3] << 16 | data[m - 2] << 8 | data[m - 1]) >>> 0)) throw cannot('its image data is damaged');
        const passes = interlace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]];
        const size = ([x0, y0, dx, dy]) => { const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy); return pw > 0 && ph > 0 ? ph * (1 + Math.ceil(pw * channels * depth / 8)) : 0; };
        const want = passes.reduce((t, p) => t + size(p), 0);
        if (raw.length !== want) throw cannot(raw.length < want ? 'its image data is cut short' : 'it has more image data than its size');
        const samples = new Uint16Array(w * h * channels), bpp = Math.max(1, (channels * depth) >> 3);
        let at = 0;
        for (const [x0, y0, dx, dy] of passes) {
            const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
            if (pw <= 0 || ph <= 0) continue;
            const stride = Math.ceil(pw * channels * depth / 8);
            let prev = new Uint8Array(stride);
            for (let py = 0; py < ph; py++) {
                const f = raw[at++], line = raw.slice(at, at + stride);
                at += stride;
                if (f > 4) throw cannot('a row has an unknown filter');
                for (let i = 0; i < stride; i++) {
                    const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
                    let add = 0;
                    if (f === 1) add = a; else if (f === 2) add = b; else if (f === 3) add = (a + b) >> 1;
                    else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
                    line[i] = (line[i] + add) & 255;
                }
                prev = line;
                for (let px = 0; px < pw; px++) for (let c = 0; c < channels; c++) {
                    let v;
                    if (depth === 8) v = line[px * channels + c];
                    else if (depth === 16) v = line[(px * channels + c) * 2] << 8 | line[(px * channels + c) * 2 + 1];
                    else { const bit = (px * channels + c) * depth; v = (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1); }
                    samples[((y0 + py * dy) * w + x0 + px * dx) * channels + c] = v;
                }
            }
        }
        return { w, h, type, depth, plte, trns, sbit, samples };
    }

    /** The image's pixels as 8-bit RGBA, as tools/image_converter.py reads them (rgba_pixels), or Refused with its words. */
    function rgbaOf(img) {
        const { w, h, type, depth, plte, trns, sbit, samples } = img, n = w * h, px = new Uint8Array(n * 4);
        if (depth === 16) throw new Refused('16-bit samples; save it with 8 bits per sample');
        if (sbit && Math.min(...sbit) < 8) throw new Refused(`an sBIT chunk of ${[...sbit].join('/')} significant bits, which would change what its samples mean; save it with full 8-bit samples and no sBIT chunk`);
        if (type === 3) {
            const entries = plte.length / 3;
            for (let i = 0; i < n; i++) {
                const k = samples[i];
                if (k >= entries) throw new Refused(`pixel (${i % w}, ${Math.floor(i / w)}) has index ${k}, beyond its ${entries} palette entries`);
                px[i * 4] = plte[3 * k]; px[i * 4 + 1] = plte[3 * k + 1]; px[i * 4 + 2] = plte[3 * k + 2]; px[i * 4 + 3] = trns && k < trns.length ? trns[k] : 255;
            }
            return px;
        }
        if (depth !== 8) throw new Refused(`greyscale with ${depth} bits per sample; save it with 8`);
        // tRNS of a grey or RGB image: the one value or colour that is clear, a 16-bit word per sample (at depth 8 its low byte)
        const key = trns && type === 0 && trns.length >= 2 ? [trns[0] << 8 | trns[1]] : trns && type === 2 && trns.length >= 6 ? [trns[0] << 8 | trns[1], trns[2] << 8 | trns[3], trns[4] << 8 | trns[5]] : null;
        for (let i = 0; i < n; i++) {
            if (type === 0) { const g = samples[i]; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g; px[i * 4 + 3] = key && g === key[0] ? 0 : 255; }
            else if (type === 4) { const g = samples[2 * i]; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g; px[i * 4 + 3] = samples[2 * i + 1]; }
            else if (type === 2) {
                const r = samples[3 * i], g = samples[3 * i + 1], b = samples[3 * i + 2];
                px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = key && r === key[0] && g === key[1] && b === key[2] ? 0 : 255;
            } else for (let c = 0; c < 4; c++) px[i * 4 + c] = samples[4 * i + c];
        }
        return px;
    }

    // ---------------------------------------------------------------- converting, as tools/image_converter.py does
    /** Rec. 709 luma, rounded half to even as Python's round(); a grey pixel is its own value. The products are summed in this order, as there. */
    function intensity(r, g, b) {
        if (r === g && g === b) return r;
        const x = 0.2126 * r + 0.7152 * g + 0.0722 * b, f = Math.floor(x), d = x - f;
        return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1;
    }
    const TEXEL = {
        rgba16: (r, g, b, a) => (r >> 3) << 11 | (g >> 3) << 6 | (b >> 3) << 1 | (a >= 128 ? 1 : 0),
        ia4: (r, g, b, a) => (intensity(r, g, b) >> 5) << 1 | (a > 128 ? 1 : 0),
        i4: (r, g, b) => Math.floor(intensity(r, g, b) / 17),
        i8: (r, g, b) => intensity(r, g, b),
    };
    const nibbles = v => { const out = new Uint8Array(v.length >> 1); for (let i = 0; i < out.length; i++) out[i] = v[2 * i] << 4 | v[2 * i + 1]; return out; };

    /** The warnings image_converter.py gives for a direct format (direct_warnings): { words: number of pixels }. */
    function warnings(conv, px) {
        const out = {}, n = px.length >> 2;
        let partial = 0, coloured = 0, clear = 0;
        for (let i = 0; i < n; i++) {
            const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], a = px[i * 4 + 3];
            if (a > 0 && a < 255) partial++;
            if (!(r === g && g === b)) coloured++;
            if (a < 255) clear++;
        }
        if ((conv === 'rgba16' || conv === 'ia4') && partial) out[`pixels partly transparent: ${conv} keeps one alpha bit, set for alpha ${conv === 'rgba16' ? 'from 128' : 'above 128'}`] = partial;
        if ((conv === 'i8' || conv === 'i4' || conv === 'ia4') && coloured) out['pixels in colour, converted to their luma (0.2126 R + 0.7152 G + 0.0722 B)'] = coloured;
        if ((conv === 'i8' || conv === 'i4') && clear) out[`pixels not opaque: ${conv} stores no alpha, so their transparency is lost`] = clear;
        return out;
    }

    /** The texels image_converter.py writes for this image in this format: { texels, notes }, or Refused with its words. */
    function convert(conv, img) {
        if ((conv === 'ia4' || conv === 'i4' || conv === 'ci4') && img.w % 2) throw new Refused(`${img.w} pixels wide; ${conv} puts two texels in a byte, so the width must be even`);
        if (conv === 'ci4' || conv === 'ci8') {
            if (img.type !== 3) throw new Refused(`not a palette image; ${conv} takes its texels from the palette indices`);
            if (conv === 'ci8') return { texels: Uint8Array.from(img.samples), notes: {} };
            for (let i = 0; i < img.samples.length; i++) if (img.samples[i] > 15) throw new Refused(`pixel (${i % img.w}, ${Math.floor(i / img.w)}) has index ${img.samples[i]}; ci4 holds 0 to 15`);
            return { texels: nibbles(img.samples), notes: {} };
        }
        const px = rgbaOf(img), n = img.w * img.h, f = TEXEL[conv], v = new Uint16Array(n);
        for (let i = 0; i < n; i++) v[i] = f(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3]);
        let texels;
        if (conv === 'rgba16') { texels = new Uint8Array(2 * n); for (let i = 0; i < n; i++) { texels[2 * i] = v[i] >> 8; texels[2 * i + 1] = v[i] & 255; } }
        else if (conv === 'i8') texels = Uint8Array.from(v);
        else texels = nibbles(v);
        return { texels, notes: warnings(conv, px) };
    }

    // ---------------------------------------------------------------- writing PNGs
    function chunk(type, d) {
        const t = new Uint8Array(4 + d.length);
        for (let i = 0; i < 4; i++) t[i] = type.charCodeAt(i);
        t.set(d, 4);
        const o = new Uint8Array(12 + d.length), v = new DataView(o.buffer);
        v.setUint32(0, d.length); o.set(t, 4); v.setUint32(8 + d.length, crc32(t));
        return o;
    }

    /** A PNG of 8-bit samples as they are, each row unfiltered: type 0 grey, 3 indices into plte and trns, 4 grey and alpha, 6 RGBA. */
    async function writePng(w, h, { type, samples, plte, trns }) {
        const n = { 0: 1, 3: 1, 4: 2, 6: 4 }[type] * w, raw = new Uint8Array((n + 1) * h);
        for (let y = 0; y < h; y++) raw.set(samples.subarray(y * n, (y + 1) * n), y * (n + 1) + 1);
        const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
        v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 8; ihdr[9] = type;
        return joinParts([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), ...(type === 3 ? [chunk('PLTE', plte), chunk('tRNS', trns)] : []),
            chunk('IDAT', await stream(raw, CompressionStream, 'deflate')), chunk('IEND', new Uint8Array(0))]);
    }

    /** The file of t, as the decompilation writes it. */
    const filePng = (rom, t) => writePng(t.w, t.h, content(rom, t));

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
            else throw new Error(name + ' is packed in a way this application cannot read');
        }
        return out;
    }

    // ---------------------------------------------------------------- the export (export_images.py)
    function csvCell(v) {
        const s = String(v);
        return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
    }
    const MANIFEST_HEAD = ['path', 'identity', 'kind', 'format', 'width', 'height', 'palette', 'rom', 'used_by'];

    /** manifest.csv: every file, what it is and who uses it, the same bytes export_images.py writes. */
    function manifest() {
        const lines = [MANIFEST_HEAD.join(',')];
        for (const t of S.records) {
            const p = t.palette ? S.byId.get(t.palette) : null;
            lines.push([t.path, t.id, t.kind, t.conv, t.w, t.h, p ? p.path : t.palette || '', '0x' + hex6(t.rom), t.users].map(csvCell).join(','));
        }
        return lines.join('\r\n') + '\r\n';
    }

    /** Every file of an export, at its path, and manifest.csv. */
    async function exportAll(rom, progress) {
        const out = [['manifest.csv', new TextEncoder().encode(manifest())]];
        for (let i = 0; i < S.records.length; i++) {
            const t = S.records[i];
            out.push([t.path, await filePng(rom, t)]);
            if (progress && i % 40 === 0) await progress(i, S.records.length);
        }
        return out;
    }

    // ---------------------------------------------------------------- building a ROM from edited files (build_rom.py)
    /** Why a file a person may have kept from an earlier version is not read, or null. */
    function oldFile(path) {
        const name = path.slice(path.lastIndexOf('/') + 1);
        if (name === 'tints.json') return 'colour changes saved by Texture Tool 2, which this version does not read: make them again in the page, which keeps them in colours.json';
        if (OLD_NAME.test(name)) return 'named the way Texture Tool 1 and 2 named textures, by their place in the ROM: this version reads the decompilation\'s file names. Export again, and make the change in the new file';
        return null;
    }

    class Importer {
        constructor(rom, { strict = false, allCopies = false } = {}) {
            this.src = rom; this.strict = strict; this.allCopies = allCopies;
            // the same picture stored more than once: the same texels, format, size and palette
            this.byArt = new Map();
            for (const t of S.records) if (t.kind === 'texture') {
                const k = this.artKey(t);
                if (!this.byArt.has(k)) this.byArt.set(k, []);
                this.byArt.get(k).push(t);
            }
        }
        artKey(t) { return `${sha1(texelsOf(this.src, t))}|${t.conv}|${t.w}|${t.h}|${t.palette || ''}`; }

        /** The file a path is: one whose path ends with a catalogued one, from assets/ or from the folder under it. */
        find(path) {
            const why = oldFile(path);
            if (why) throw new Refused(why);
            const parts = path.split('/');
            for (let i = 0; i < parts.length; i++) {
                const t = S.byPath.get(parts.slice(i).join('/'));
                if (t) return t;
            }
            const gone = S.unavailable.find(u => path.endsWith(u[0].slice('assets/'.length)));
            if (gone) throw new Refused(`this build has no such file: ${gone[1]}`);
            throw new Refused('no texture or palette of the game has this path: keep the folders the export made, from assets/ down to the file');
        }

        /** { changes: Map(ROM offset -> byte), pixels, notes, byColour }: the bytes of the ROM that this file changes. */
        encode(t, img) {
            if (img.w !== t.w || img.h !== t.h) throw new Refused(`it is ${img.w}x${img.h}; it must stay ${t.w}x${t.h}`);
            const old = texelsOf(this.src, t);
            if (t.kind === 'palette') {
                if (!same(convert('rgba16', img).texels, old)) throw new Refused('the colours of a palette cannot be changed with this application: keep its file as exported, and change the palette in the decompilation');
                return { changes: new Map(), pixels: 0, notes: {}, byColour: false };
            }
            const { texels, notes, byColour = false } = t.fmt === 'CI' ? this.indexed(t, img) : convert(t.conv, img), changes = new Map();
            let pixels = 0;
            for (let i = 0; i < texels.length; i++) if (texels[i] !== old[i]) changes.set(t.rom + i, texels[i]);
            if (t.siz === 4) { for (let i = 0; i < texels.length; i++) { const d = texels[i] ^ old[i]; pixels += (d >> 4 ? 1 : 0) + (d & 15 ? 1 : 0); } }
            else { const per = t.siz >> 3; for (let i = 0; i < texels.length; i += per) if (texels.subarray(i, i + per).some((v, k) => v !== old[i + k])) pixels++; }
            return { changes, pixels, notes, byColour };
        }

        /**
         * A colour-indexed picture's texels. A palette image that carries its palette as exported gives its indices, as the decompilation reads it.
         * Any other image is read by its colours: each pixel takes the palette colour it is (the one it had, where several are), else the nearest,
         * which the report counts; with strict, a colour not in the palette refuses it.
         */
        indexed(t, img) {
            const { plte, trns } = paletteChunks(this.src, t);
            if (img.type === 3 && same(img.plte, plte) && img.trns && same(img.trns, trns)) return convert(t.conv, img);
            const px = rgbaOf(img), n = t.w * t.h, notes = {}, old = content(this.src, t).samples, out = new Uint8Array(n);
            const count = k => { notes[k] = (notes[k] || 0) + 1; };
            const k5 = (r, g, b, a) => [r >> 3, g >> 3, b >> 3, a >= 128 ? 1 : 0], slots = [];
            for (let m = 0; m < t.pal_n; m++) slots.push(k5(plte[3 * m], plte[3 * m + 1], plte[3 * m + 2], trns[m]));
            const eq = (s, k) => s[0] === k[0] && s[1] === k[1] && s[2] === k[2] && s[3] === k[3];
            for (let i = 0; i < n; i++) {
                const k = k5(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3]);
                if (eq(slots[old[i]], k)) { out[i] = old[i]; continue; }
                let idx = slots.findIndex(s => eq(s, k));
                if (idx < 0) {
                    if (this.strict) throw new Refused(`pixel (${i % t.w}, ${Math.floor(i / t.w)}) has a colour that is not in its palette (refuse colours not in the palette is ticked)`);
                    let pool = slots.map((s, m) => (s[3] === k[3] ? m : -1)).filter(m => m >= 0);
                    if (!pool.length) { pool = slots.map((_, m) => m); count('pixels whose transparency no palette colour has'); }
                    let best = Infinity;
                    for (const m of pool) { const d = (slots[m][0] - k[0]) ** 2 + (slots[m][1] - k[1]) ** 2 + (slots[m][2] - k[2]) ** 2; if (d < best) { best = d; idx = m; } }
                    count('pixels moved to the nearest palette colour');
                }
                out[i] = idx;
            }
            return { texels: t.siz === 8 ? out : nibbles(out), notes, byColour: true };
        }

        /** Where the same picture is stored again, byte for byte. */
        copies(t) { return t.kind === 'texture' ? this.byArt.get(this.artKey(t)).filter(o => o !== t) : []; }
        /** All that an edit writes: its own bytes, and those of the identical copies where they are asked for. */
        targets(t, changes, others = this.copies(t)) {
            const out = new Map(changes);
            if (this.allCopies) for (const o of others) for (const [k, v] of changes) out.set(k - t.rom + o.rom, v);
            return out;
        }

        /** files: [{ path, bytes }]; colours: colours.json as read, or null without one. Returns { rom, lines, done, colours, writes } or { refused: [text] }: anything it cannot use stops the whole build. */
        async run(files, colours = null) {
            const usable = files.map(f => ({ ...f, path: f.path.replaceAll('\\', '/') }));
            // folders first by their whole path, then files by name, as sorted(os.walk) does
            const dir = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }, base = p => p.slice(p.lastIndexOf('/') + 1);
            const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
            usable.sort((a, b) => cmp(dir(a.path), dir(b.path)) || cmp(base(a.path), base(b.path)));
            const refused = [], done = [], writes = new Map(), seen = new Map();
            let read = 0;
            for (const file of usable) {
                const name = base(file.path);
                if (name === 'tints.json') { refused.push(`${file.path}: ${oldFile(file.path)}`); continue; }
                if (!name.toLowerCase().endsWith('.png')) continue;
                read++;
                let t, r;
                try {
                    t = this.find(file.path);
                    if (seen.has(t.path)) throw new Refused(`it is the same file as ${seen.get(t.path)}: give each file once`);
                    seen.set(t.path, file.path);
                    r = this.encode(t, await readPng(file.bytes));
                } catch (e) {
                    refused.push(`${file.path}: ${e instanceof Refused ? e.message : 'could not be read (' + e.message + ')'}`);
                    continue;
                }
                if (!r.changes.size) continue;
                const others = this.copies(t), targets = this.targets(t, r.changes, others);
                let clash = null;
                for (const [k, v] of targets) if (writes.has(k) && writes.get(k)[1] !== v) { clash = k; break; }
                if (clash !== null) { refused.push(`${file.path}: writes a different value to ROM 0x${hex6(clash)} than ${writes.get(clash)[0]}`); continue; }
                for (const [k, v] of targets) writes.set(k, [t.path, v]);
                done.push({ t, ...r, keys: [...targets.keys()], others });
            }
            // a colour is written by what its command is, and only over the colour it was changed from (colours.js)
            const asked = S.colours.read(colours), planned = S.colours.plan(asked.colours), cw = planned.writes;
            refused.push(...asked.refused, ...planned.refused);
            for (const c of cw) c.to.forEach((v, i) => writes.set(c.place + 4 + i, ['colours.json', v]));
            if (!read && !cw.length && !refused.length) return { refused: [], none: true };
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
            if (cw.length) {
                if (!done.length) lines.splice(2);
                for (const c of cw.sort((a, b) => a.place - b.place)) {
                    lines.push(`colour ${c.n + 1} of ${S.colours.name(c.list)} (ROM 0x${hex6(c.place)}): ${c.was.join(', ')} -> ${c.to.join(', ')}`);
                    const o = S.index.owners(c.list.id);
                    if (o.length > 1) lines.push(`  Used by ${o.length}: ${EltaleIndex.listed(o.map(EltaleIndex.label))}. The change shows on all of them.`);
                }
            }
            return { rom, lines, done, colours: cw, writes };
        }

        report(done, writes, crcChanged) {
            const out = [`${done.length} file(s) changed, ${writes.size} ROM byte(s) written; the checksum in the ROM header ${crcChanged ? 'was updated' : 'did not need to change'}.`, ''];
            for (const { t, changes, keys, pixels, notes, byColour, others } of done) {
                out.push(`${t.path.slice('assets/'.length)}  (ROM 0x${hex6(t.rom)}, ${pixels} pixels, ${changes.size} bytes)`);
                if (byColour) out.push('  read by its colours: it is not a palette image with the palette it was exported with, which is the form the decompilation takes');
                for (const k of Object.keys(notes).sort()) out.push(`  ${k}: ${notes[k]}`);
                for (const line of S.index.consequences(S.index.reach(keys), t.id).lines) out.push('  ' + line);
                if (others.length) out.push(`  the same picture is also stored as ${others.map(o => o.path.slice('assets/'.length)).join(', ')}: ${this.allCopies ? 'changed there too (also change identical copies is ticked)' : 'left as it is there (tick also change identical copies to change it)'}`);
            }
            if (!done.length) out.push('No edited pixels found: the new ROM is identical to the original.');
            return out;
        }
    }

    root.EltaleImages = {
        use, checkCatalogue, checkRom, fingerprint, fileAt, content, decode, filePng, readPng, rgbaOf, convert, intensity, writePng, readZip, manifest, exportAll,
        Importer, Refused, CatalogueError, sha1, fixCrc, hex6, oldFile, JP_SHA1, FORMATS,
        get records() { return S.records; }, get unavailable() { return S.unavailable; }, get build() { return S.build; }, get index() { return S.index; },
        get colours() { return S.colours; }, get catalogue() { return S.cat; }, record(id) { return S.byId.get(id) || null; },
    };
})(globalThis);
