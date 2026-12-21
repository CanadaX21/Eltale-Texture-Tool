// The colours the game draws grey textures in, and a person's changes to them. A colour stands in a display list, in a gsDPSetPrimColor command (0xFA).
// A change names that command by what it is, never by where a ROM has it: "asset-10983:0" is the first colour command of the list that the decompilation
// knows as asset-10983. With it goes the colour it was made from, so it is only ever written over that colour. No DOM, so a test can run it in Deno.
//
// colours.json:  { "format": 1, "colours": { "asset-10983:0": { "was": [65, 81, 89], "to": [16, 160, 64] } } }
(function (root) {
    'use strict';
    const FORMAT = 1, FILE = 'colours.json';
    const hx = v => (typeof v === 'string' ? parseInt(v, 16) : v);
    const KEY = /^(asset-\d{5}):(\d+)$/;
    const isColour = c => Array.isArray(c) && c.length === 3 && c.every(v => Number.isInteger(v) && v >= 0 && v <= 255);
    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const isList = f => root.EltaleIndex.isList(f);
    const sorted = m => Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

    class Colours {
        /** rom: the ROM the changes are made to, untouched. index: what the open catalogue says. */
        constructor(rom, index) {
            this.rom = rom; this.index = index;
            this.lists = [...index.files.values()].filter(f => isList(f) && f.build);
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
            if (!f || !isList(f) || !f.build) throw new Error(`${m[1]} isn\u2019t a display list of this ROM`);
            const at = this.commands(f)[+m[2]];
            if (at === undefined) throw new Error(`${this.name(f)} has ${this.commands(f).length} colours in this ROM, not ${+m[2] + 1}`);
            return { list: f, n: +m[2], place: at, now: this.at(at) };
        }
        name(f) { return f.path.replace(/^assets\//, ''); }

        /**
         * colours.json as read: { colours: Map(key -> { was, to }), unread: Map(key -> what stood there) for entries that are not a colour change, kept so
         * that writing the file again loses none, refused: [text], locked: why the file must not be written over, if it can't be read }.
         */
        read(raw) {
            const colours = new Map(), unread = new Map(), refused = [];
            const shut = why => ({ colours, unread, refused: [why], locked: why });
            if (raw === undefined || raw === null) return { colours, unread, refused };
            if (typeof raw !== 'object' || Array.isArray(raw)) return shut(`${FILE} doesn\u2019t hold a list of colours. Correct it or take it out of the folder`);
            if (raw.unreadable) return shut(`${FILE} can\u2019t be read (${raw.unreadable}). Correct it or take it out of the folder`);
            if (raw.format !== FORMAT || !raw.colours || typeof raw.colours !== 'object' || Array.isArray(raw.colours))
                return shut(`${FILE}: its form (${JSON.stringify(raw.format)}) is not one this version reads. Take it out of the folder`);
            for (const [k, c] of Object.entries(raw.colours)) {
                if (!KEY.test(k) || !c || !isColour(c.was) || !isColour(c.to)) {
                    unread.set(k, c);
                    refused.push(`${FILE}: ${k} needs the colour it was and the colour it is to become, each three numbers from 0 to 255`);
                } else colours.set(k, { was: c.was.slice(), to: c.to.slice() });
            }
            return { colours, unread, refused };
        }
        /** The form that is written. */
        static write(colours, unread = new Map()) {
            return { format: FORMAT, colours: sorted(new Map([...unread, ...colours])) };
        }
        /** Two files as one, read on this ROM; where both name a colour, the second's counts. */
        combine(a, b) {
            const x = this.read(a), y = this.read(b);
            return Colours.write(new Map([...x.colours, ...y.colours]), new Map([...x.unread, ...y.unread]));
        }

        /** What the changes write: { writes: [{ key, list, n, place, was, to }], refused: [text] }. A colour goes only over the one it was made from. */
        plan(colours) {
            const writes = [], refused = [];
            for (const [key, { was, to }] of colours) {
                let p;
                try { p = this.place(key); } catch (e) { refused.push(`${FILE}: ${key}: ${e.message}`); continue; }
                if (same(p.now, to)) continue;         // this build has it already
                if (!same(p.now, was)) { refused.push(`${FILE}: colour ${p.n + 1} of ${this.name(p.list)} is ${p.now.join(', ')} in this ROM, but the change was made from ${was.join(', ')}. Take it out and choose the colour again`); continue; }
                writes.push({ key, list: p.list, n: p.n, place: p.place, was: p.now, to });
            }
            return { writes, refused };
        }
    }

    root.EltaleColours = { Colours, KEY, FILE, isColour, same };
})(globalThis);
