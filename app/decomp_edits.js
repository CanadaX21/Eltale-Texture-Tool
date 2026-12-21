// "Save for the decompilation": a person's edits as the decompilation keeps them, for python/apply_to_decomp.py to put into a clone.
//
// The builder has already made the changed ROM by its rules, so what changed is taken from those bytes, file by file, and nothing is decided a second
// time here. Each changed texture goes whole, at its path, with the content the decompilation's ./configure would extract from the changed ROM
// (images.js, content): a colour-indexed one as a palette image carrying its palette as extracted, whatever form the edited file had. A colour goes as the
// display list it stands in and which colour command of it. What cannot go is listed with why. No DOM, so a test can run this in Deno.
(function (root) {
    'use strict';
    const VERSION = 1, LIST = 'eltale_decomp_edits.json', WHAT = 'Eltale Asset Explorer: edits for the Eltale decompilation';
    const hx = v => (typeof v === 'string' ? parseInt(v, 16) : v);

    /**
     * result: what the builder's run gave for `rom` (the open ROM, untouched). Returns { edits, files, pictures, colours, left }: the list that the script
     * reads, the files of the zip [[name, bytes]], and what could not go.
     */
    async function collect(I, rom, result, version = '') {
        const index = I.index, sha = I.sha1, colourBytes = new Set(result.colours.flatMap(c => [4, 5, 6].map(i => c.place + i)));
        const changed = [...result.writes].filter(([k, [, v]]) => rom[k] !== v && !colourBytes.has(k)).map(([k]) => k), reach = index.reach(changed);
        const pictures = [], left = [], files = [];
        const madeBy = p => { const lo = hx(p.asset.build.rom), hi = lo + hx(p.asset.build.size); return result.done.filter(d => [...d.changes.keys()].some(k => k >= lo && k < hi)).map(d => d.t.path); };
        for (const p of reach.pictures) {
            const t = I.record(p.id), from = madeBy(p);
            if (!t || t.kind !== 'texture') {
                left.push({ what: p.file ? p.file.path : p.id, from, bytes: p.bytes, why: t ? 'a palette is changed in the decompilation itself' : 'the decompilation keeps these bytes inside another file, not as an image of their own' });
                continue;
            }
            files.push([t.path, await I.filePng(result.rom, t)]);
            const before = rom.subarray(t.rom, t.rom + t.size), after = result.rom.subarray(t.rom, t.rom + t.size);
            // the palette it is drawn with: a clone that changed it shows the picture in other colours
            const palette = t.fmt === 'CI' ? { palette: { id: t.palette, colours: t.pal_n, sha1: sha(rom.subarray(t.pal, t.pal + 2 * t.pal_n)) } } : {};
            pictures.push({ id: t.id, path: t.path, format: t.conv, width: t.w, height: t.h, before: sha(before), after: sha(after), ...palette, from });
        }
        const rest = new Set(reach.rest);
        for (const d of result.done) {
            const n = [...d.changes.keys()].filter(k => rest.has(k)).length;
            if (n) left.push({ what: d.t.path, from: [d.t.path], bytes: n, why: 'these bytes are not part of any file in the decompilation' });
        }
        // with every colour of the list, in order: a number alone could meet another command of the same colour in a list that somebody changed.
        // A list that the decompilation keeps as raw words has no colour written in it to change.
        const words = result.colours.filter(c => EltaleIndex.RAW_LIST.test(c.list.path));
        for (const c of words) left.push({ what: `colour ${c.n + 1} of ${c.list.path}`, from: [EltaleColours.FILE], bytes: 3, why: 'the decompilation keeps this display list as raw data, because no known code draws it, so the change may have no visible effect in the game' });
        const colours = result.colours.filter(c => !words.includes(c)).map(c => ({ list: c.list.id, path: c.list.path, number: c.n, was: c.was.slice(), to: c.to.slice(), in_list: I.colours.commands(c.list).map(o => I.colours.at(o)) }));
        const edits = {
            what: WHAT, version: VERSION, application: version,
            made_from: { rom_sha1: I.build.sha1, original: I.build.kind === 'original', catalogue: I.build.fingerprint },
            // with all of it carried, a clone that held what this ROM held builds this very ROM
            builds: left.length ? null : sha(result.rom),
            pictures, colours, not_carried: left,
        };
        files.unshift([LIST, new TextEncoder().encode(JSON.stringify(edits, null, 1) + '\n')], ['README.txt', new TextEncoder().encode(readme(edits))]);
        return { edits, files, pictures, colours, left };
    }

    function readme(e) {
        const L = [`Edits for the Eltale decompilation (https://github.com/CanadaX21/Eltale), saved by Eltale Asset Explorer ${e.application}.`, '',
            `${e.pictures.length} texture(s) and ${e.colours.length} colour change(s).`, '',
            'To apply them to your clone of the decompilation, keep this zip unchanged and run this command in the clone\u2019s directory:', '',
            '    python3 "<path to Eltale Asset Explorer>/python/apply_to_decomp.py" "<this zip>"', '',
            'The script locates each file by its asset identity and validates every file before it changes anything. If a file',
            'already contains other changes of yours, the script names it and makes no changes at all. It then records each change',
            'with the decompilation\u2019s tools/asset_patches.py, so that ./configure reapplies it whenever it extracts the assets',
            'again. Add --check to see what the script would do without changing anything.', '',
            'The images under assets/ are complete PNG files in the form the decompilation stores, so you can also open them',
            'directly. They contain artwork from the original game: share them only as you would share an edited texture, with',
            'people who own the game.', ''];
        if (e.builds) L.push('Provided that your clone contained no other changes, it then builds the same ROM as Eltale Asset Explorer, SHA-1 ' + e.builds + '.', '');
        if (e.not_carried.length) { L.push('NOT CARRIED OVER (make these changes in the decompilation by hand):'); for (const n of e.not_carried) L.push(`- ${n.what} (${n.bytes} bytes${n.from.length && n.from[0] !== n.what ? ', from ' + n.from.join(', ') : ''}): ${n.why}`); L.push(''); }
        return L.join('\n');
    }

    root.DecompEdits = { collect, LIST, VERSION };
})(globalThis);
