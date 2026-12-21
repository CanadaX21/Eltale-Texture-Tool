// The game's world from the ROM alone: every monster, boss and animation posed and drawn, every room of every map, where each monster is met, the order
// the maps and areas are listed in, against the ROM, and the animation clock.
//   ELTALE_ROM=<your ROM> deno run -A tests/test_world.js
// (The comparisons with the running game, from captured frames and RAM, aren't part of the public checks: docs/TECHNICAL.md gives their results.)
import { romPath } from './lib/setup.js';
import '../app/model_core.js';
import '../app/catalogue.js';
import '../app/index.js';
import '../app/model_export.js';
const C = globalThis.ModelCore;
C.setCatalogue(globalThis.ELTALE_CATALOGUE);      // the addresses and record layouts, from the catalogue's records
C.setNames(new globalThis.EltaleIndex.Index(globalThis.ELTALE_CATALOGUE));      // the names, from its index

const rom = C.normalizeRom(Deno.readFileSync(romPath()));
if (C.sha1(rom) !== C.JP_SHA1) { console.log('FAIL: not the original Japanese ROM'); Deno.exit(1); }
const romU32 = o => (rom[o] << 24 | rom[o + 1] << 16 | rom[o + 2] << 8 | rom[o + 3]) >>> 0;
let failed = 0;
const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) failed++; };
const BASE = 0x20E6F0;      // where the game loads a monster set's file (its monster_file region)

// The sweep: every room of every map, from the ROM alone.
{
    let rooms = 0, tris = 0, placed = 0, errors = [], unknown = {}, unresolved = {}, badDoors = [], left = {}, props = 0, noTris = [], bigRoom = [0, ''];
    for (let m = 0; m < 36; m++) {
        const h = C.mapHeader(rom, m), mem = C.mapMemory(rom, h);
        for (let r = 0; r < h.rooms; r++) {
            rooms++;
            try {
                const room = C.readRoom(mem, h, r), L = C.roomLights(mem, h, room);
                C.mapSky(mem, rom, L.skyRecord);
                placed += room.instances.length;
                const rsp = new C.Rsp(mem, { lights: L });
                const alpha = rom[0x80060C88 - 0x7FFFF400 + m];
                const out = C.compileRoom(mem, rsp, h, room, alpha);
                tris += out.triCount;
                if (out.triCount > bigRoom[0]) bigRoom = [out.triCount, m + '/' + r];
                if (!out.triCount && !out.groups.props.length) noTris.push(m + '/' + r);
                if (rsp.stats.unresolved) unresolved[m + '/' + r] = rsp.stats.unresolved;
                for (const k in out.groups.other) left[k] = (left[k] || 0) + out.groups.other[k];
                for (const k in rsp.unknown) unknown[k] = (unknown[k] || 0) + rsp.unknown[k];
                props += out.groups.props.length;
                if (out.groups.props.length) {
                    C.compileProps(mem, rsp, h, out.groups.props, 0);
                    tris += rsp.triCount;
                    if (rsp.stats.unresolved) unresolved[m + '/' + r + ' props'] = rsp.stats.unresolved;
                }
                for (const d of room.doors) {
                    if (d.destMap >= 36 || d.destRoom >= C.mapHeader(rom, d.destMap).rooms) badDoors.push(`${m}/${r} door ${d.i} -> ${d.destMap}/${d.destRoom}`);
                }
            } catch (e) { errors.push(`${m}/${r}: ${e.message}`); }
        }
    }
    console.log(`sweep: 36 maps, ${rooms} rooms, ${placed} placed models in lists, ${props} props, ${tris} triangles; largest room ${bigRoom[1]} (${bigRoom[0]})`);
    console.log('left out by kind: ' + JSON.stringify(left));
    console.log('rooms with nothing drawn: ' + noTris.join(' '));
    check(errors.length === 0, `every room reads and draws (${errors.length} errors) ${errors.slice(0, 6).join('; ')}`);
    check(Object.keys(unknown).length === 0, 'no unknown display list commands ' + JSON.stringify(unknown));
    check(Object.keys(unresolved).length === 0, 'every texture load resolves ' + JSON.stringify(unresolved).slice(0, 300));
    check(badDoors.length === 0, `every door leads to a room that exists ${badDoors.slice(0, 8).join('; ')}`);
}

// Story order, against the ROM: every map once, each with a door from one earlier in the list, the boss numbers rising along it.
{
    const order = C.MAP_STORY.flatMap(g => g.maps), edges = new Set();
    for (let m = 0; m < 36; m++) {
        const h = C.mapHeader(rom, m), mem = C.mapMemory(rom, h);
        for (let r = 0; r < h.rooms; r++) for (const d of C.readRoom(mem, h, r).doors) edges.add(m + '>' + d.destMap);
    }
    check(order.length === 36 && new Set(order).size === 36, 'story order holds all 36 maps once');
    const cut = [];
    order.slice(1).forEach((m, i) => { if (!order.slice(0, i + 1).some(a => edges.has(a + '>' + m))) cut.push(C.mapName(m)); });
    check(cut.length === 0, `each map after the first has a door from one earlier in the order ${cut.join(', ')}`);
    const bank = new C.Mem();
    bank.map(C.bosses().bankRam, rom.subarray(C.bosses().bankRom, C.bosses().bankEnd), 'bank');
    const at = C.bosses().names.map((n, i) => order.indexOf(bank.u16(C.bosses().placements + i * 0x18)));
    check(at.every((v, i) => i === 0 || v >= at[i - 1]), `the game's boss numbers rise along it (positions ${at.join(' ')})`);
}

// (4) the sweep: every monster and animation, from the ROM alone
const counts = [12, 15, 11, 13, 12, 4];
let monsters = 0, animations = 0, errors = [], unknown = {}, unresolved = 0, billboards = 0, ids = 0, idBad = [];
for (let s = 0; s < 6; s++) {
    const st = romU32(0x56DA0 + s * 20), en = romU32(0x56DA4 + s * 20), tb = romU32(0x56DA8 + s * 20), stats = romU32(0x56DAC + s * 20);
    const mem = new C.Mem();
    mem.map(BASE, rom.subarray(st, en), 'set');
    mem.map(0x95AF0, rom.subarray(0x71920, 0x753F0), 'seg1');
    mem.seg[1] = 0x95AF0;
    for (let m = 0; m < counts[s]; m++) {
        monsters++;
        const id = mem.s16(stats + m * 0x38 + 2);
        ids++;
        if (id !== m) idBad.push(`${s}/${m}:${id}`);
        const list = C.listAnims(mem, mem.u32(tb + m * 4), BASE, en - st);
        for (let a = 0; a < list.length; a++) {
            animations++;
            const r = new C.Rsp(mem, {});
            try {
                const entry = list[a], model = { entry, parts: C.readParts(mem, entry) };
                billboards += model.parts.filter(p => p.flags & 1).length;
                r.setState({ geom: 0x30205, omH: 0x182C00, omL: 0xC8113078, combine: [0x127FFF, 0xFFFFF238], prim: [255, 255, 255, 255], env: [0, 0, 0, 180], tex: { on: 1, tile: 0, ss: 0x8000, st: 0x8000 }, lights: { ambient: [187, 174, 202], dirs: [] } });
                for (const p of C.posePart(mem, model, C.buildActorMatrix(0, 0, 0, 1, 0, 0, 0), entry.frames >> 1, 0, 1)) { r.mtx = p.mtx; if (p.dl) r.run(p.dl); }
                unresolved += r.stats.unresolved;
                for (const k in r.unknown) unknown[k] = 1;
            } catch (e) { errors.push(`${s}/${m}/${a}: ${e.message}`); }
        }
    }
}
console.log(`sweep: ${monsters} monsters, ${animations} animations`);
check(monsters === 67 && animations === 440, '67 monsters and 440 animations found');
check(errors.length === 0, 'none fail to pose or draw ' + errors.slice(0, 5).join('; '));
check(Object.keys(unknown).length === 0 && unresolved === 0, 'no unknown commands, every texture load resolves');
check(billboards === 0, 'no billboard parts (the viewer draws those as ordinary parts)');
check(idBad.length === 0, `each base stats record's monster ID is its position (${ids} checked) ${idBad.slice(0, 10).join(' ')}`);

// (4b) the bosses, from the ROM alone: no game frame to compare with yet
{
    const B = C.bosses(), base = new C.Mem();
    base.map(B.bankRam, rom.subarray(B.bankRom, B.bankEnd), 'bank');
    let total = 0, bad = [], tris = 0, unk = {}, unres = 0, bill = 0;
    for (let n = 0; n < 8; n++) {
        const mem = new C.Mem();
        mem.map(B.bankRam, rom.subarray(B.bankRom, B.bankEnd), 'bank');
        mem.map(0x95AF0, rom.subarray(0x71920, 0x753F0), 'seg1');
        mem.seg[1] = 0x95AF0;
        const st = mem.u32(B.files + n * 8), en = mem.u32(B.files + n * 8 + 4);
        mem.map(B.fileRam, rom.subarray(st, en), 'boss');
        const id = mem.s16(B.base + n * 0x38 + 2), table = mem.u32(B.tables + id * 4);
        if (id !== n) bad.push(`boss ${n}: model ID ${id}`);
        if (mem.u32(B.placements + n * 0x18 + 8) !== table) bad.push(`boss ${n}: placement's table differs`);
        if (mem.u16(B.placements + n * 0x18 + 4) !== n) bad.push(`boss ${n}: placement's number differs`);
        const list = C.listAnims(mem, table, B.fileRam, en - st);
        total += list.length;
        for (const entry of list) {
            const model = { entry, parts: C.readParts(mem, entry) }, r = new C.Rsp(mem, {});
            bill += model.parts.filter(p => p.flags & 1).length;
            try {
                r.setState({ geom: 0x30205, omH: 0x182C00, omL: 0xC8113078, combine: [0x127FFF, 0xFFFFF238], prim: [255, 255, 255, 255], env: [0, 0, 0, 180], tex: { on: 1, tile: 0, ss: 0x8000, st: 0x8000 }, lights: { ambient: [187, 174, 202], dirs: [] } });
                for (const p of C.posePart(mem, model, C.buildActorMatrix(0, 0, 0, 1, 0, 0, 0), entry.frames >> 1, 0, 1)) { r.mtx = p.mtx; if (p.dl) r.run(p.dl); }
                tris += r.triCount; unres += r.stats.unresolved;
                for (const k in r.unknown) unk[k] = 1;
            } catch (e) { bad.push(`boss ${n}: ${e.message}`); }
        }
    }
    check(total === 47 && bad.length === 0, `8 bosses, ${total} animations pose and draw; number, model ID and table agree across the three tables ${bad.slice(0, 5).join('; ')}`);
    check(Object.keys(unk).length === 0 && unres === 0, 'bosses: no unknown commands, every texture load resolves');
    check(bill === 0, 'bosses: no billboard parts');
}

// (5) where each monster is met: from the encounter tables
const where = C.monsterLocations(rom);
let placeless = [];
for (let s = 0; s < 6; s++) for (let m = 0; m < counts[s]; m++) if (!(where[s + '/' + m] || []).length) placeless.push(s + '/' + m);
check(placeless.length === 0, `all 67 monsters are met somewhere ${placeless.join(' ')}`);
check(Object.keys(where).every(k => +k.split('/')[0] < 6 && +k.split('/')[1] < counts[+k.split('/')[0]]), 'no encounter names a monster outside the 67');

// (6) the walkthrough's areas are the game's: each lies under one image of the Map page region table (0x80060F30)
const imageOf = {};
{
    let img = 0;
    for (let o = 0x80060F30 - 0x7FFFF400, i = 0; i < 2000; i += 2) {
        const a = rom[o + i] << 24 >> 24;
        if (a === -8) break;
        if (a === -1) { img++; continue; }
        if (a === -2) continue;
        (imageOf[a] = imageOf[a] || new Set()).add(img);
    }
}
const battleMaps = [...new Set(Object.values(where).flat())].sort((a, b) => a - b);
check(C.WALKTHROUGH.flat().sort((a, b) => a - b).join() === battleMaps.join(), `the areas hold every battle map once (${battleMaps.join(' ')})`);
const split = C.WALKTHROUGH.filter(maps => ![...imageOf[maps[0]]].some(im => maps.every(m => imageOf[m].has(im))));
check(split.length === 0, 'each area\'s maps share one region image ' + JSON.stringify(split));
const together = new Set(C.WALKTHROUGH.map(maps => [...imageOf[maps[0]]].find(im => maps.every(m => imageOf[m].has(im)))));
check(together.size === C.WALKTHROUGH.length, 'no two areas share a region image');

// (7) the tick: AdvanceAnimation's frame moves by the rate, its total by 1
const tick = { frame: 0, total: 0 };
for (let i = 0; i < 70; i++) C.advance(tick, 10, 700);
check(tick.frame === 0 && tick.total === 70, `a 700-frame walk at rate 10 loops in 70 ticks (frame ${tick.frame}, total ${tick.total})`);
C.advance(tick, 10, 700);
check(tick.frame === 10 && tick.total === 71, 'one tick more: frame 10, total 71');
const once = { frame: 0, total: 0 };
let ticks = 0, highest = 0;
while (!once.ended && ticks < 1000) { C.advance(once, 10, 700, false); ticks++; highest = Math.max(highest, once.frame); }
check(highest === 690 && once.frame === 0 && once.total === 0 && ticks === 70, `played once at rate 10, a 700-frame walk reaches frame 690, then stops on 0 (highest ${highest}, frame ${once.frame}, ${ticks} ticks)`);
const onceSlow = { frame: 0, total: 0 };
let highestSlow = 0;
while (!onceSlow.ended) { C.advance(onceSlow, 1, 53, false); highestSlow = Math.max(highestSlow, onceSlow.frame); }
check(highestSlow === 52 && onceSlow.frame === 0, `played once at rate 1, a 53-frame attack shows every frame to 52, then stops on 0 (highest ${highestSlow}, frame ${onceSlow.frame})`);

console.log(failed ? `RESULT: ${failed} FAILED` : 'RESULT: OK');
Deno.exit(failed ? 1 : 0);
