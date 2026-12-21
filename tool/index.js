// What belongs to what: the decompilation's index of the game (its docs/CATALOGUE.md, "The index"), read from the open ROM's catalogue.
// Names, places, animation roles, owners and the source's paths all come from there; none is kept in this tool. No DOM, so a test can run it in Deno.
// A build's own catalogue gives that build's index, people it added included. One written before the index existed has none: then the index of the
// catalogue this tool comes with answers, by the same identities and the original game's numbers.
(function (root) {
    'use strict';
    const hx = v => (typeof v === 'string' ? parseInt(v, 16) : v);

    // Names that the decompilation has only made from a constant, so that they read badly (texture_defs.js, written_names). Each is written our way only
    // while the index still says exactly `was`: a better name there wins by itself.
    const written = () => (root.TEXTURE_DEFS && root.TEXTURE_DEFS.written_names) || [];

    /** A thing's name as the page shows it: English, else the game's own Japanese (something a build added), else its constant or record. */
    function label(e) {
        const n = e.name || {}, w = written().find(x => x.kind === e.kind && x.was === n.en && n.en_source === 'constant');
        return w ? w.say : n.en || n.ja || (e.game && e.game.constant) || e.told_by || 'unnamed';
    }
    const keyOf = e => e.id || e.told_by;        // something a build added has no identity yet: the index names it by its record

    /** A file of drawing commands: a display list, Brian's lists among records, or a list the source keeps as raw words. */
    const RAW_LIST = /\/raw_gfx[^/]*\.records\.inc\.c$/;
    const isList = f => f.kind === 'display-list' || f.path.endsWith('.gfxrecords.inc.c') || RAW_LIST.test(f.path);

    /** Letters and digits only, small: "Will-O'-Wisp", "will o wisp" and "will_o_wisp" are the same words. */
    const plain = s => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    /**
     * Whether every word of the query is somewhere in the names, or begins a word of the paths: "hare" is in were_hare, "elle" is not in travellers.
     * A place in the ROM may be written 0x86F770 or 86F770.
     */
    function matches(query, names, paths = []) {
        if (!String(query).trim()) return true;
        const words = String(query).split(/[\s/]+/).map(w => plain(w.replace(/^0x(?=[0-9a-f]+$)/i, ''))).filter(Boolean), whole = words.join('');
        if (!whole) return false;
        const hay = names.filter(Boolean).map(plain), parts = paths.filter(Boolean).flatMap(p => p.split('/')), starts = parts.flatMap(p => p.split(/[^\p{L}\p{N}]+/u)).map(plain).concat(parts.map(plain));
        const has = w => hay.some(h => h.includes(w)) || starts.some(s => s.startsWith(w));
        return has(whole) || words.every(has);
    }

    /** "Edgar", "Edgar and Kain", "Edgar, Kain, Sandra and 103 more". */
    function listed(names, most = 4) {
        const l = [...new Set(names)];
        if (l.length > most) return l.slice(0, most - 1).join(', ') + ' and ' + (l.length - most + 1) + ' more';
        return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
    }

    class Index {
        constructor(cat, shipped) {
            const own = Array.isArray(cat.files) && Array.isArray(cat.entities);
            const from = own ? cat : shipped;
            this.own = own;
            this.known = new Map();
            this.assets = cat.assets;
            this.files = new Map(from.files.map(f => [f.id, f]));
            this.things = from.entities;
            this.byKey = new Map(from.entities.map(e => [keyOf(e), e]));
            this.people = new Map();
            for (const e of this.all('person')) for (const p of e.placed || []) this.people.set(`${parseInt(p.room, 10)}/${p.row}`, e);
            this.numbers = {};
            for (const e of this.things) if (e.game && e.game.number !== undefined) (this.numbers[e.kind] = this.numbers[e.kind] || new Map()).set((e.game.set === undefined ? '' : e.game.set + '/') + e.game.number, e);
            // the lists that read past the picture they load, by the picture they read into
            this.ordered = this.assets.map(a => ({ a, lo: hx(a.build.rom), hi: hx(a.build.rom) + hx(a.build.size) })).sort((x, y) => x.lo - y.lo);
        }
        all(kind) { return this.things.filter(e => e.kind === kind); }
        /** A monster by "set/number"; a boss, item or map by its number. */
        numbered(kind, number) { return (this.numbers[kind] && this.numbers[kind].get(String(number))) || null; }
        named(kind, number) { const e = this.numbered(kind, number); return e ? label(e) : null; }
        /** The person in this row of this map's list of people. */
        person(map, row) { return this.people.get(map + '/' + row) || null; }
        file(id) { return this.files.get(id) || null; }
        /**
         * Whom a file belongs to, and who draws it all the same: the index counts a picture or list to those whose own records lead to it, and the Horse draws
         * lists that are Marmaduke's. So this follows `used_by` from the picture through drawing lists to the animations and maps that use them, and no further. A file that
         * holds the animations of several says nothing of which of them draws it, so only one that is a single thing's counts.
         * The shipped catalogue has the answer ready (`drawn_also`, make_texture_table.py); game_index.py does the same.
         */
        owners(id) {
            let out = this.known.get(id);
            if (!out) {
                const f = this.file(id), keys = new Set(f ? f.belongs_to || [] : []), more = new Set(f ? this.drawers(f) : []);
                for (const k of keys) more.delete(k);
                out = [...keys].map(k => this.byKey.get(k)).filter(Boolean).concat(more.size ? this.things.filter(e => more.has(keyOf(e))) : []);
                this.known.set(id, out);
            }
            return out;
        }
        drawers(f) {
            if (!f.used_by) return f.drawn_also || [];
            const out = [], seen = new Set([f.id]), todo = [...f.used_by];
            while (todo.length) {
                const id = todo.pop(), g = seen.has(id) ? null : this.file(id);
                seen.add(id);
                if (!g) continue;
                if (isList(g)) todo.push(...(g.used_by || []));
                else if (/\.(anim|maprecords)\.inc\.c$/.test(g.path) && (g.belongs_to || []).length === 1) out.push(g.belongs_to[0]);
            }
            return out;
        }
        /** The code that names a file, or loads its block, for what belongs to no thing: the menus, the skies. */
        code(id) { const f = this.file(id); return f ? [...new Set([...(f.code || []), ...(f.loaded_by || [])].map(c => c.symbol))] : []; }
        /** Where the source has the file, under its assets folder: "actors/monsters/were_hare". */
        folder(id) { const f = this.file(id); return f ? f.path.replace(/^assets\//, '').replace(/\/[^/]*$/, '') : ''; }
        /** Who the file belongs to, in words; the code that reads it where it belongs to no thing. */
        usedBy(id) {
            const o = this.owners(id);
            return o.length ? o.map(label).join('; ') : this.code(id).join('; ');
        }
        /** Where a thing is met or lives, each place once, in the index's order. */
        places(e) { return [...new Set([...(e.placed || []), ...(e.met_in || [])].map(p => p.place).filter(Boolean))]; }
        /** An animation's role by the index, for the model whose animations have these parts and frames. */
        roles(e, anims) {
            const models = (e && e.models) || [];
            const fits = m => m.animations.length <= anims.length && m.animations.every(a => anims[a.number] && a.parts === anims[a.number].count && a.frames === anims[a.number].frames);
            const m = models.find(fits) || (models.length === 1 ? models[0] : null);
            return new Map(m ? m.animations.filter(a => a.role).map(a => [a.number, a.role]) : []);
        }
        /** Everything that says what a thing is, for a search. */
        words(e) { return [label(e), e.name && e.name.en, e.name && e.name.ja, e.game && e.game.constant, ...this.places(e), ...(e.places || []).flatMap(p => [p.en, p.ja])]; }
        /** Its folder, for a search: by the beginnings of its words. */
        paths(e) { return [e.folder && e.folder.replace(/^assets\//, '')]; }

        /**
         * What a change of these ROM bytes reaches: each picture or palette that holds some of them, whom it belongs to, and the lists of the original game
         * that read past another picture into those very bytes. `rest`: the bytes that no picture holds.
         */
        reach(bytes) {
            const keys = [...bytes].sort((x, y) => x - y), pictures = [], held = new Set();
            const first = v => { let lo = 0, hi = keys.length; while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] < v) lo = m + 1; else hi = m; } return lo; };
            for (const { a, lo, hi } of this.ordered) {
                const i = first(lo), j = first(hi);
                if (i === j) continue;
                for (let k = i; k < j; k++) held.add(keys[k]);
                const f = this.file(a.id), past = ((f && f.read_past_by) || []).filter(r => keys[i] < lo + r.bytes);
                pictures.push({ id: a.id, asset: a, file: f, bytes: j - i, owners: this.owners(a.id), past: past.map(r => ({ symbol: r.symbol, over: r.past_the_end_of, owners: this.owners(r.file) })) });
            }
            return { pictures, rest: keys.filter(k => !held.has(k)) };
        }

        /**
         * A reach in words, for the picture the person means to change (`own`, its identity or ''): lines to show, and whether to ask first.
         * It asks when the change is seen on more than one thing, changes another picture too, or shows through a list that reads past its picture.
         * `everyone`: the whole lists behind "and 103 more", [{ title, names }].
         */
        consequences(reach, own = '') {
            const lines = [], everyone = [], things = new Set(), short = p => (p.file ? p.file.path.replace(/^assets\//, '') : p.id);
            const whom = o => (o.length ? `${o.length === 1 ? '' : o.length + ': '}${listed(o.map(label))}` : '');
            let ask = false;
            for (const p of reach.pictures) {
                for (const e of p.owners) things.add(keyOf(e));
                if (p.owners.length > 4) everyone.push({ title: p.id === own ? `All ${p.owners.length} that use it` : `All ${p.owners.length} that use ${short(p)}`, names: p.owners.map(label) });
                if (p.id === own) {
                    if (p.owners.length > 1) { ask = true; lines.push(`Used by ${whom(p.owners)}. The change shows on all of them.`); }
                } else if (p.asset.kind === 'texture' || p.asset.kind === 'palette') {
                    if (own) ask = true;
                    const w = whom(p.owners);
                    lines.push(`${own ? 'It also changes' : 'It changes'} ${short(p)}${w ? ', used by ' + w : ''}.`);
                }
                // drawn by code, or by what the index does not follow: it cannot be told by whom, and what lies there is there because several use it
                if (!p.owners.length && p.file && p.file.path.includes('/shared/')) {
                    ask = true;
                    lines.push(`The decompilation's index doesn't say who shows ${p.id === own ? 'this texture' : short(p)}. It is stored among shared art, so it may show in more than one place.`);
                }
                for (const r of p.past) {
                    ask = true;
                    lines.push(`It also shows on ${listed(r.owners.map(label)) || 'whatever draws ' + r.symbol}: the game's display list ${r.symbol} reads past the end of the texture stored before ${p.id === own ? 'this one' : short(p)}.`);
                }
            }
            if (!own && things.size > 1) ask = true;
            if (reach.rest.length) lines.push(`${reach.rest.length} of the changed bytes lie outside every texture and palette in the decompilation\'s catalogue.`);
            return { lines, ask, things: things.size, everyone };
        }
    }

    root.EltaleIndex = { Index, isList, RAW_LIST, label, keyOf, plain, matches, listed };
})(globalThis);
