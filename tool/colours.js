// The colours the game draws grey textures in, and a person's changes to them. A colour stands in a display list, in a gsDPSetPrimColor command (0xFA).
// A change names that command by what it is, never by where a ROM has it: "asset-10983:0" is the first colour command of the list that the decompilation
// knows as asset-10983. With it goes the colour it was made from, so it is only ever written over that colour. No DOM, so a test can run it in Deno.
//
// tints.json:  { "format": 2, "colours": { "asset-10983:0": { "was": [65, 81, 89], "to": [16, 160, 64] } } }
// Before 2.5.0 it was { "ad74e8": [16, 160, 64] }, the command's place in the original ROM. Such a file is still read.
(function (root) {
    'use strict';
    const hx = v => (typeof v === 'string' ? parseInt(v, 16) : v);
    const KEY = /^(asset-\d{5}):(\d+)$/, OLD = /^[0-9a-f]{1,8}$/i;
    const isColour = c => Array.isArray(c) && c.length === 3 && c.every(v => Number.isInteger(v) && v >= 0 && v <= 255);
    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const hex6 = v => v.toString(16).toUpperCase().padStart(6, '0');
    const isList = f => root.EltaleIndex.isList(f);

    class Colours {
        /** rom: the ROM the changes are made to, untouched. index: what the open catalogue says. original: whether it is the original ROM. */
        constructor(rom, index, shipped, original) {
            this.rom = rom; this.index = index; this.original = original;
            this.shipped = new Map((shipped.files || []).map(f => [f.id, f]));
            // without an index of its own, a build's lists are not known to be anywhere
            this.lists = index.own || original ? [...index.files.values()].filter(f => isList(f) && f.build) : [];
            this.ordered = this.lists.map(f => ({ f, lo: hx(f.build.rom), hi: hx(f.build.rom) + hx(f.build.size) })).sort((a, b) => a.lo - b.lo);
            this.found = new Map();
        }
        /** The colour commands of a list, in its order: their places in this ROM. */
        commands(f) {
            let out = this.found.get(f.id);
            if (!out) {
                const o = hx(f.build.rom), n = hx(f.build.size);
                out = [];
                for (let i = 0; i + 8 <= n; i += 8) if (this.rom[o + i] === 0xFA && this.rom[o + i + 1] === 0) out.push(o + i);
                this.found.set(f.id, out);
            }
            return out;
        }
        at(place) { return [this.rom[place + 4], this.rom[place + 5], this.rom[place + 6]]; }
        /** The command at this place of the ROM: { key, list, n }, or null where no list that the decompilation holds has it. */
        find(place) {
            let lo = 0, hi = this.ordered.length;
            while (lo < hi) { const m = (lo + hi) >> 1; if (this.ordered[m].lo <= place) lo = m + 1; else hi = m; }
            for (let i = lo - 1; i >= 0 && i >= lo - 3; i--) {
                const { f, hi: end } = this.ordered[i], n = place < end ? this.commands(f).indexOf(place) : -1;
                if (n >= 0) return { key: f.id + ':' + n, list: f, n };
            }
            return null;
        }
        /** A key's command in this ROM: { list, n, place, now }; throws, saying why, where there is none. */
        place(key) {
            const m = KEY.exec(key), f = m && this.index.file(m[1]);
            if (!m) throw new Error(`${key} doesn\u2019t name a colour`);
            if (!this.lists.length) throw new Error('your build\u2019s catalogue has no index of the game, so the tool can\u2019t find its display lists: write the catalogue again with version 1.0 of the decompilation or later');
            if (!f || !isList(f) || !f.build) throw new Error(`${m[1]} isn\u2019t a display list of this ROM`);
            const at = this.commands(f)[+m[2]];
            if (at === undefined) throw new Error(`${this.name(f)} has ${this.commands(f).length} colours in this ROM, not ${+m[2] + 1}`);
            return { list: f, n: +m[2], place: at, now: this.at(at) };
        }
        name(f) { return f.path.replace(/^assets\//, ''); }
        /** Whether a list's colours are the original ROM's, all of them in their places: by the hash the shipped index gives. */
        asOriginal(f) {
            const s = this.shipped.get(f.id), o = hx(f.build.rom);
            if (!s || !s.colours) return false;
            const at = this.commands(f), b = new Uint8Array(at.length * 8), v = new DataView(b.buffer);
            at.forEach((p, i) => { v.setUint32(i * 8, p - o); b.set(this.rom.subarray(p + 4, p + 8), i * 8 + 4); });
            return root.TextureTool.sha1(b).slice(0, 12) === s.colours;
        }

        /**
         * A tints.json of either form: { colours: Map(key -> { was, to }), unread: Map(key -> what stood there) for those this ROM has no place for, so that
         * writing the file again loses none, older: Map(key -> what stood there) for earlier ones whose command has a newer colour, which are not used, old: whether
         * it was the earlier form, refused: [text], locked: why the file must not be written over, if it can't be read }.
         * An earlier one names places in the original ROM. In a build, it is followed only into a list whose colours are still the original's.
         */
        read(raw) {
            const colours = new Map(), unread = new Map(), older = new Map(), refused = [], no = (k, v, text) => { unread.set(k, v); refused.push(text); };
            const shut = why => ({ colours, unread, older, old: false, refused: [why], locked: why });
            if (raw === undefined || raw === null) return { colours, unread, older, old: false, refused };
            if (typeof raw !== 'object' || Array.isArray(raw)) return shut('tints.json doesn\u2019t hold a list of colours. Correct it or take it out of the folder');
            if (raw.unreadable) return shut(`tints.json can\u2019t be read (${raw.unreadable}). Correct it or take it out of the folder`);
            let entries = Object.entries(raw), old = entries.length > 0;
            if ('format' in raw) {
                if (raw.format !== 2 || !raw.colours || typeof raw.colours !== 'object') return shut(`tints.json: its form (${raw.format}) is not one this version reads. Use the version that wrote it, or take it out of the folder`);
                for (const [k, c] of Object.entries(raw.colours)) {
                    if (!KEY.test(k) || !c || !isColour(c.was) || !isColour(c.to)) no(k, c, `tints.json: ${k} needs the colour it was and the colour it is to become, each three numbers from 0 to 255`);
                    else colours.set(k, { was: c.was.slice(), to: c.to.slice() });
                }
                entries = Object.entries(raw.unread || {});       // what another ROM had no place for: this one may
                old = false;
            }
            for (const [k, to] of entries) {
                const o = OLD.test(k) ? parseInt(k, 16) : NaN, where = Number.isNaN(o) ? k : 'ROM 0x' + hex6(o);
                if (Number.isNaN(o) || !isColour(to)) { no(k, to, `tints.json: ${where} needs a colour of three numbers from 0 to 255`); continue; }
                const home = [...this.shipped.values()].find(f => isList(f) && f.original && o >= hx(f.original.rom) && o < hx(f.original.rom) + hx(f.original.size));
                const f = home && this.index.file(home.id);
                if (!home) { no(k, to, `tints.json: ${where} isn\u2019t a colour command of any display list`); continue; }
                if (!f || !f.build || !this.lists.length) { no(k, to, `tints.json: ${where}: this build\u2019s catalogue does not say where ${this.name(home)} is`); continue; }
                const here = hx(f.build.rom) + o - hx(home.original.rom), n = this.commands(f).indexOf(here);
                if (n < 0 || !(this.original || this.asOriginal(f))) {
                    no(k, to, this.original ? `tints.json: ${where} isn\u2019t a colour command`
                        : `tints.json: ${where} names a place in the original ROM, and your build has changed the colours of ${this.name(f)}: take it out and choose the colour again here`);
                    continue;
                }
                // a colour chosen since, under the command's own name, counts; the earlier one is kept in the file and not used
                if (colours.has(f.id + ':' + n)) older.set(k, to);
                else colours.set(f.id + ':' + n, { was: this.at(here), to: to.slice() });
            }
            return { colours, unread, older, old, refused };
        }
        /** The form that is written. */
        static write(colours, unread = new Map()) {
            const sorted = m => Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
            return { format: 2, colours: sorted(colours), ...(unread.size ? { unread: sorted(unread) } : {}) };
        }
        /** Two files as one, of either form, read on this ROM; where both name a colour, the second's counts. */
        combine(a, b) {
            const x = this.read(a), y = this.read(b);
            return Colours.write(new Map([...x.colours, ...y.colours]), new Map([...x.unread, ...x.older, ...y.unread, ...y.older]));
        }

        /** What the changes write: { writes: [{ key, list, n, place, was, to }], refused: [text] }. A colour goes only over the one it was made from. */
        plan(colours) {
            const writes = [], refused = [];
            for (const [key, { was, to }] of colours) {
                let p;
                try { p = this.place(key); } catch (e) { refused.push(`tints.json: ${key}: ${e.message}`); continue; }
                if (same(p.now, to)) continue;         // this build has it already
                if (!same(p.now, was)) { refused.push(`tints.json: colour ${p.n + 1} of ${this.name(p.list)} is ${p.now.join(', ')} in this ROM, but the change was made from ${was.join(', ')}. Take it out and choose the colour again here`); continue; }
                writes.push({ key, list: p.list, n: p.n, place: p.place, was: p.now, to });
            }
            return { writes, refused };
        }
    }

    root.EltaleColours = { Colours, KEY, isColour, same };
})(globalThis);
