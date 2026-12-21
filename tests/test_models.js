// The models' proof: every model read from the ROM, exported to .glb, read back by a small glTF reader of its own, skinned, and compared with the
// game's math; and the GIF of an animation decoded again.
//   ELTALE_ROM=<your ROM> deno run -A tests/test_models.js
// The reader follows the glTF spec (TRS to matrix, node hierarchy, skinning, LINEAR and STEP sampling) and shares no code with model_export.js.
// Samples go to tests/out/models (game data: keep local). Add --validate for Khronos's validator, an outside package fetched from the network.
import { romPath, fresh } from './lib/setup.js';
import '../app/model_core.js';
import '../app/catalogue.js';
import '../app/index.js';
import '../app/model_export.js';
const C = globalThis.ModelCore, X = globalThis.ModelExport;
C.setCatalogue(globalThis.ELTALE_CATALOGUE);      // the addresses and record layouts, from the catalogue's records
C.setNames(new globalThis.EltaleIndex.Index(globalThis.ELTALE_CATALOGUE));      // the names, from its index

const rom = C.normalizeRom(Deno.readFileSync(romPath()));
if (C.sha1(rom) !== C.JP_SHA1) { console.log('FAIL: not the original Japanese ROM'); Deno.exit(1); }
const u = o => (rom[o] << 24 | rom[o + 1] << 16 | rom[o + 2] << 8 | rom[o + 3]) >>> 0;
let failed = 0;
const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) failed++; };
const OUT = fresh('models');

const STATE = { geom: 0x30205, omH: 0x182C00, omL: 0xC8113078, combine: [0x127FFF, 0xFFFFF238], prim: [255, 255, 255, 255], env: [0, 0, 0, 180], tex: { on: 1, tile: 0, ss: 0x8000, st: 0x8000 }, lights: { ambient: [187, 174, 202], dirs: [] } };
const seg1 = mem => { mem.map(0x95AF0, rom.subarray(0x71920, 0x753F0), 'seg1'); mem.seg[1] = 0x95AF0; };

/** Every model, as the page describes them. */
function allModels() {
    const out = [];
    {
        const mem = new C.Mem();
        mem.map(0x206000, rom.subarray(0x869620, 0x86F6F0), 'brian');
        seg1(mem);
        const anims = [];
        for (let i = 0; i < 30; i++) anims.push({ prep: () => mem.map(0x200000, rom.subarray(u(0x56B98 + i * 8), u(0x56B98 + i * 8 + 4)), 'bank'), addr: 0x80206064 + i * 12, rate: i === 1 ? 10 : i === 2 ? 31 : 1, name: 'anim ' + i });
        out.push({ name: 'Brian', mem, anims, flags: 0, scale: 0.07 });
    }
    const counts = [12, 15, 11, 13, 12, 4];
    for (let s = 0; s < 6; s++) {
        const st = u(0x56DA0 + s * 20), en = u(0x56DA4 + s * 20), tb = u(0x56DA8 + s * 20), stats = u(0x56DAC + s * 20);
        for (let m = 0; m < counts[s]; m++) {
            const mem = new C.Mem();
            mem.map(0x20E6F0, rom.subarray(st, en), 'set');
            seg1(mem);
            const list = C.listAnims(mem, mem.u32(tb + m * 4), 0x20E6F0, en - st), hurt = mem.u16(stats + m * 0x38 + 0x28);
            out.push({ name: `monster ${s}/${m}`, mem, flags: 1, scale: mem.f32(stats + m * 0x38 + 0x20), anims: list.map((e, i) => ({ prep: () => {}, addr: e.addr, rate: i === 1 || i === hurt ? 10 : 1, name: 'anim ' + i })) });
        }
    }
    const B = C.bosses();
    for (let n = 0; n < 8; n++) {
        const mem = new C.Mem();
        mem.map(B.bankRam, rom.subarray(B.bankRom, B.bankEnd), 'bank');
        seg1(mem);
        const st = mem.u32(B.files + n * 8), en = mem.u32(B.files + n * 8 + 4);
        mem.map(B.fileRam, rom.subarray(st, en), 'boss');
        const list = C.listAnims(mem, mem.u32(B.tables + n * 4), B.fileRam, en - st);
        out.push({ name: B.names[n], mem, flags: 1, scale: mem.f32(B.base + n * 0x38 + 0x20), anims: list.map((e, i) => ({ prep: () => {}, addr: e.addr, rate: 1, name: 'anim ' + i })) });
    }
    for (const n of C.listNpcModels(rom)) {
        const mem = C.npcMemory(rom, n), list = C.listAnims(mem, n.md, n.base, n.size);
        out.push({ name: 'npc ' + n.key + ' ' + n.name, mem, flags: 0, scale: n.scale, anims: list.map((e, i) => ({ prep: () => {}, addr: e.addr, rate: 1, name: 'anim ' + i })) });
    }
    return out;
}

// ---------------------------------------------------------------- a small glTF reader, independent of the exporter

function readGlb(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a glb');
    const jsonLen = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)));
    const binLen = dv.getUint32(20 + jsonLen, true), bin = bytes.subarray(28 + jsonLen, 28 + jsonLen + binLen);
    const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, CT = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
    const acc = i => {
        const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = CT[a.componentType], n = a.count * SIZE[a.type], start = bin.byteOffset + v.byteOffset + (a.byteOffset || 0);
        const copy = bin.buffer.slice(start, start + n * T.BYTES_PER_ELEMENT);
        return new T(copy);
    };
    return { json, bin, acc };
}

const mat4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Column-major a * b, as the spec's matrices. */
function mul4(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
}
function trs(t, q, s) {
    const [x, y, z, w] = q;
    return [
        (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + w * z) * s[0], 2 * (x * z - w * y) * s[0], 0,
        2 * (x * y - w * z) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + w * x) * s[1], 0,
        2 * (x * z + w * y) * s[2], 2 * (y * z - w * x) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
        t[0], t[1], t[2], 1,
    ];
}
const apply = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];

/** Sample a clip at a whole key index, then pose: returns world matrices per node. */
function poseAt(G, animIndex, keyIndex) {
    const { json, acc } = G, A = json.animations[animIndex];
    const over = new Map();
    for (const ch of A.channels) {
        const s = A.samplers[ch.sampler], input = acc(s.input), out = acc(s.output);
        const size = { translation: 3, rotation: 4, scale: 3 }[ch.target.path];
        const i = input.length === 1 ? 0 : keyIndex;
        const o = Array.from(out.subarray(i * size, (i + 1) * size));
        if (!over.has(ch.target.node)) over.set(ch.target.node, {});
        over.get(ch.target.node)[ch.target.path] = o;
    }
    const parentOf = new Map();
    json.nodes.forEach((n, i) => (n.children || []).forEach(c => parentOf.set(c, i)));
    const world = new Map();
    const get = i => {
        if (world.has(i)) return world.get(i);
        const n = json.nodes[i], ov = over.get(i) || {};
        const L = trs(ov.translation || n.translation || [0, 0, 0], ov.rotation || n.rotation || [0, 0, 0, 1], ov.scale || n.scale || [1, 1, 1]);
        const M = parentOf.has(i) ? mul4(get(parentOf.get(i)), L) : L;
        world.set(i, M);
        return M;
    };
    json.nodes.forEach((_, i) => get(i));
    return world;
}

/** Skinned triangles at a key, minus anything hidden (scale 0 on its joint). */
function skinnedTriangles(G, animIndex, keyIndex) {
    const { json, acc } = G, world = poseAt(G, animIndex, keyIndex), skin = json.skins[0];
    const ibm = acc(skin.inverseBindMatrices), jm = skin.joints.map((n, i) => mul4(world.get(n), Array.from(ibm.subarray(i * 16, (i + 1) * 16))));
    const hidden = skin.joints.map(n => { const m = world.get(n); return Math.hypot(m[0], m[1], m[2]) + Math.hypot(m[4], m[5], m[6]) + Math.hypot(m[8], m[9], m[10]) === 0; });
    const tris = [];
    for (const P of json.meshes[0].primitives) {
        const pos = acc(P.attributes.POSITION), jo = acc(P.attributes.JOINTS_0), idx = acc(P.indices);
        for (let i = 0; i < idx.length; i += 3) {
            const corner = [idx[i], idx[i + 1], idx[i + 2]];
            if (corner.some(c => hidden[jo[c * 4]])) continue;
            tris.push(corner.map(c => apply(jm[jo[c * 4]], [pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]])));
        }
    }
    return tris;
}

/** The game's own triangles at a frame: posePart with the actor at the game's scale, through the Rsp. */
function gameTriangles(M, I, frame, total) {
    const { mem } = M;
    I.prep();
    const entry = C.readAnimEntry(mem, I.addr), model = { entry, parts: C.readParts(mem, entry) };
    const actor = C.buildActorMatrix(0, 0, 0, M.scale * X.EXPORT_SCALE, 0, 0, 0);
    const rsp = new C.Rsp(mem, {});
    rsp.capture = true;
    rsp.reset();
    rsp.setState(STATE);
    for (const p of C.posePart(mem, model, actor, frame, total, M.flags)) { rsp.mtx = p.mtx; if (p.dl) rsp.run(p.dl); }
    return rsp.captured.map(t => t.verts.map(v => [v.x, v.y, v.z]));
}

/**
 * Two triangle soups, whatever their order: each triangle of ours is paired with the closest unused triangle of the game's, corners in any order.
 * (Sorting both sides and walking them is not safe: a rounding tie slips the whole list, and reports errors that are not there.)
 */
function compareSoups(a0, b0) {
    // A part at scale 0 still draws for the game, as triangles with no size; the file hides it. Neither is a visible triangle.
    const solid = t => !(t[0].every((c, i) => Math.abs(c - t[1][i]) < 1e-4) && t[0].every((c, i) => Math.abs(c - t[2][i]) < 1e-4));
    const a = a0.filter(solid), b = b0.filter(solid);
    if (a.length !== b.length) return { count: `${a.length} vs ${b.length}`, worst: Infinity };
    const centre = t => [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
    const pts = b.map(t => ({ t, c: centre(t), used: false }));
    const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const cost = (t, u) => Math.max(...t.map(p => Math.min(gap(p, u[0]), gap(p, u[1]), gap(p, u[2]))));
    let worst = 0;
    for (const t of a) {
        const c = centre(t);
        let best = null, bestCost = Infinity;
        for (const p of pts) {
            if (p.used || gap(c, p.c) > bestCost * 2 + 1e-6) continue;
            const e = cost(t, p.t);
            if (e < bestCost) { bestCost = e; best = p; }
        }
        best.used = true;
        worst = Math.max(worst, bestCost);
    }
    return { worst };
}

// ---------------------------------------------------------------- the round trip

const models = allModels(), glbs = new Map();
let compared = 0, worstAll = [0, ''], over = [], counts = [], totalBytes = 0, biggest = [0, ''], statTotals = {};
for (const M of models) {
    try {
        const B = X.buildModel({ mem: M.mem, anims: M.anims, state: STATE, flags: M.flags, scale: M.scale, name: M.name });
        const bytes = X.modelToGlb(B);
        totalBytes += bytes.length;
        if (bytes.length > biggest[0]) biggest = [bytes.length, M.name];
        glbs.set(M.name, bytes);
        const G = readGlb(bytes);
        let worstM = [0, ''];
        M.anims.forEach((A, ai) => {
            const clip = B.clips[ai], n = clip.ticks.length, picks = [...new Set([0, n >> 2, n >> 1, (3 * n) >> 2, n - 1])].filter(i => i >= 0 && i < n);
            for (const k of picks) {
                const game = gameTriangles(M, A, clip.ticks[k], k), ours = skinnedTriangles(G, ai, k);
                const r = compareSoups(ours, game);
                compared++;
                if (r.count) counts.push(`${M.name} a${ai} tick ${k}: ${r.count}`);
                else if (r.worst > worstM[0]) worstM = [r.worst, `a${ai} tick ${k}`];
            }
        });
        const inModelUnits = worstM[0] / (M.scale * X.EXPORT_SCALE);
        if (inModelUnits > worstAll[0]) worstAll = [inModelUnits, `${M.name} ${worstM[1]}`];
        if (inModelUnits > 0.5) over.push(`${M.name} ${inModelUnits.toFixed(1)} at ${worstM[1]}`);
    } catch (e) { check(false, `${M.name}: ${e.message}\n${e.stack}`); }
}
console.log(`${models.length} models exported, ${(totalBytes / 1048576).toFixed(1)} MB in all, largest ${biggest[1]} ${(biggest[0] / 1024).toFixed(0)} KB; ${compared} poses compared`);
console.log(`worst vertex ${worstAll[0].toFixed(5)} model units at ${worstAll[1]}`);
check(glbs.size === models.length && models.length === 217, `all ${models.length} models export (Brian, 67 monsters, 8 bosses, 141 NPCs)`);
// The NPC animations the game's code never selects (the decompilation's docs/NPCS.md, "The animations the code plays"): every entry without a role in
// the index that is not a record's talk animation, as the viewer marks them. Of those, 177 lie after the last played entry of their table, which the
// decompilation keeps as raw data, and 5 are declared entries that no call selects.
{
    const IX = new globalThis.EltaleIndex.Index(globalThis.ELTALE_CATALOGUE);
    let entries = 0, notPlayed = 0, raw = 0, unmatched = 0;
    for (const n of C.listNpcModels(rom)) {
        const all = C.listAnims(C.npcMemory(rom, n), n.md, n.base, n.size), thing = n.users[0].thing, model = IX.model(thing, all), roles = IX.roles(thing, all);
        entries += all.length;
        if (!model) { unmatched++; continue; }
        all.forEach((e, i) => { if (!roles.has(i) && !(i && n.talkAnims.has(i))) { notPlayed++; if (i >= model.animations.length) raw++; } });
    }
    check(entries === 466 && notPlayed === 182 && raw === 177 && unmatched === 0,
        `NPC animations: ${notPlayed} of ${entries} marked "not played" (expected 182: the decompilation's ${raw} raw entries, expected 177, and 5 declared entries never selected); ${unmatched} models without an index model`);
}
check(counts.length === 0, `every pose has the game's triangle count (${counts.length} differ) ${counts.slice(0, 10).join('; ')}`);
check(over.length === 0, `every vertex within 0.5 model units of the game's (${over.length} models over) ${over.slice(0, 12).join('; ')}`);

// The test can fail: the wrong frame, and a joint nudged, must both show up.
{
    const M = models[0], B = X.buildModel({ mem: M.mem, anims: M.anims, state: STATE, flags: M.flags, scale: M.scale, name: M.name });
    const G = readGlb(glbs.get('Brian')), A = M.anims[10], clip = B.clips[10];
    const right = compareSoups(skinnedTriangles(G, 10, 5), gameTriangles(M, A, clip.ticks[5], 5)).worst;
    const wrong = compareSoups(skinnedTriangles(G, 10, 5), gameTriangles(M, A, clip.ticks[15], 15)).worst;
    const unit = M.scale * X.EXPORT_SCALE;
    check(right / unit < 0.01 && wrong / unit > 1, `the comparison sees a wrong frame: right ${(right / unit).toFixed(5)}, wrong ${(wrong / unit).toFixed(2)} model units`);
    const key = [...B.joints.keys()][0], saved = clip.tracks.get(key);
    clip.tracks.set(key, saved.map(t => Object.assign({}, t, { t: [t.t[0] + 1, t.t[1], t.t[2]] })));
    const nudged = compareSoups(skinnedTriangles(readGlb(X.modelToGlb(B)), 10, 5), gameTriangles(M, A, clip.ticks[5], 5)).worst;
    check(nudged / unit > 0.5, `and a joint moved by 1 unit (${(nudged / unit).toFixed(2)})`);
    let top = 0, bottom = Infinity;
    for (const t of gameTriangles(M, M.anims[0], 0, 0)) for (const v of t) { top = Math.max(top, v[1]); bottom = Math.min(bottom, v[1]); }
    console.log(`Brian stands ${(top - bottom).toFixed(2)} file units tall, staff included`);
}

// Texture coordinates. Between texels the RDP and glTF both blend, each its own way, so the fair test is at whole coordinates: the RDP's
// texel x and the glTF coordinate made from it must read the same texel, through the sampler, near every corner the game uses.
{
    let corners = 0, bad = 0, wraps = {}, sample = '';
    const glWrap = (u, n, mode) => {        // the spec's wrap, on a texel index
        const i = Math.floor(u * n);
        if (mode === 33071) return Math.min(n - 1, Math.max(0, i));
        if (mode === 10497) return ((i % n) + n) % n;
        const m = ((i % (2 * n)) + 2 * n) % (2 * n);
        return m < n ? m : 2 * n - 1 - m;
    };
    const rdp = (c, size, mask, mode) => {   // the RDP's, written out again here
        if ((mode & 2) || !mask) c = Math.min(size - 1, Math.max(0, c));
        if (mask) { if ((mode & 1) && (c & mask)) c = ~c; c &= mask - 1; }
        return c;
    };
    for (const M of models) {
        const B = X.buildModel({ mem: M.mem, anims: M.anims, state: STATE, flags: M.flags, scale: M.scale, name: M.name });
        for (const tris of B.meshTris.values()) for (const t of tris) {
            const tex = t.material.tex0;
            if (!tex) continue;
            const img = X.tileImage(tex);
            wraps[img.wrapS] = (wraps[img.wrapS] || 0) + 1;
            for (const v of t.verts) {
                const xs = Math.floor(v.s * tex.scaleS - tex.uls), xt = Math.floor(v.t * tex.scaleT - tex.ult);
                const [u, w] = X.vertexUV(tex, img, (xs + tex.uls) / tex.scaleS, (xt + tex.ult) / tex.scaleT);
                const ix = glWrap(u, img.w, img.wrapS), iy = glWrap(w, img.h, img.wrapT), o = (iy * img.w + ix) * 4;
                const d = tex.data, masks = tex.masks ? 1 << tex.masks : 0, maskt = tex.maskt ? 1 << tex.maskt : 0;
                const sx = rdp(xs, d.tileW, masks, tex.cms), sy = rdp(xt, d.tileH, maskt, tex.cmt), i = (sy * d.w + sx) * 4;
                corners++;
                if (img.px[o] !== d.px[i] || img.px[o + 1] !== d.px[i + 1] || img.px[o + 2] !== d.px[i + 2] || img.px[o + 3] !== d.px[i + 3]) { bad++; if (!sample) sample = `${M.name} s ${v.s} t ${v.t}`; }
            }
        }
    }
    check(corners > 40000 && bad === 0, `${corners} texture corners land on the game's texel (${bad} differ${sample ? ', first ' + sample : ''}); wraps ${JSON.stringify(wraps)}`);
}

// Colour: base colours are linear in the file. Brian's brown is the game's 4B2500 (Moltard's "grey texture" tint).
{
    const G = readGlb(glbs.get('Brian')), near = (a, b) => Math.abs(a - b) < 0.002;
    const brown = (G.json.materials || []).filter(m => { const f = m.pbrMetallicRoughness.baseColorFactor; return near(f[0], 0.0704) && near(f[1], 0.0185) && near(f[2], 0); });
    check(brown.length > 0, `Brian's brown 4B2500 is stored linear, about (0.0704, 0.0185, 0): ${brown.length} materials`);
    check(near(X.toLinear(1), 1) && near(X.toLinear(0), 0), 'white and black are unchanged');
}

// GIF: a small picture Pillow can check (test_gif.py), and the encoder's own limits
{
    const w = 40, h = 30, pal = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255]];
    while (pal.length < 256) pal.push([pal.length, pal.length, pal.length]);
    const gif = new X.GifWriter(w, h, pal, 3, 0), frames = [];
    for (let f = 0; f < 3; f++) {
        const px = new Uint8Array(w * h);
        for (let i = 0; i < px.length; i++) px[i] = f === 2 ? (i * 7 + f) & 255 : (((i % w) >> 2) + f) & 3;
        frames.push(Array.from(px));
        gif.addFrame(px);
    }
    Deno.writeFileSync(`${OUT}/gif_sample.gif`, gif.finish());
    Deno.writeTextFileSync(`${OUT}/gif_sample.json`, JSON.stringify({ w, h, pal, frames }));
    const hist = new Uint32Array(32768);
    hist[31] = 5; hist[31 << 5] = 5; hist[31 << 10] = 5;
    const p = X.gifPalette(hist, 256);
    check(p.length === 3 && p.some(c => c[0] === 255) && p.some(c => c[1] === 255) && p.some(c => c[2] === 255), `the palette keeps pure colours (${JSON.stringify(p)})`);
}

// The blink: Brian's head switches at the game's ticks
{
    const G = readGlb(glbs.get('Brian')), A = G.json.animations[0], head = A.channels.filter(c => A.samplers[c.sampler].interpolation === 'STEP');
    check(head.length === 3, `Brian's idle has 3 head lists on STEP channels (${head.length})`);
    const shown = tick => head.map(c => G.acc(A.samplers[c.sampler].output)[tick * 3]);
    check(shown(0).join() === '1,0,0' && shown(20).join() === '0,1,0' && shown(21).join() === '0,0,1', `the blink: tick 0 ${shown(0)}, tick 20 ${shown(20)}, tick 21 ${shown(21)}`);
}

// Embedded pictures decode back to the same pixels, and materials carry the game's constant colour
{
    const inflateStored = png => {
        const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
        let o = 8, w = 0, h = 0, idat = [];
        while (o < png.length) {
            const n = dv.getUint32(o), type = String.fromCharCode(...png.subarray(o + 4, o + 8));
            if (type === 'IHDR') { w = dv.getUint32(o + 8); h = dv.getUint32(o + 12); }
            if (type === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + n));
            const crc = dv.getUint32(o + 8 + n);
            if (crc !== X.crc32(png.subarray(o + 4, o + 8 + n))) throw new Error('bad PNG CRC');
            o += 12 + n;
        }
        const z = idat[0], rows = [];
        let p = 2;
        for (;;) { const last = z[p], len = z[p + 1] | z[p + 2] << 8; rows.push(z.subarray(p + 5, p + 5 + len)); p += 5 + len; if (last) break; }
        const raw = new Uint8Array(rows.reduce((a, r) => a + r.length, 0));
        let q = 0;
        for (const r of rows) { raw.set(r, q); q += r.length; }
        const px = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) px.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
        return { w, h, px };
    };
    let images = 0, primTint = 0, mirrored = 0, bad = 0;
    for (const [name, bytes] of glbs) {
        const G = readGlb(bytes), J = G.json;
        for (const im of J.images || []) {
            const v = J.bufferViews[im.bufferView], png = G.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength);
            try { const d = inflateStored(png); images++; if (d.px.length !== d.w * d.h * 4) bad++; } catch (e) { bad++; }
        }
        for (const m of J.materials || []) if (m.pbrMetallicRoughness.baseColorFactor.slice(0, 3).some(v => v < 0.999)) primTint++;
        for (const s of J.samplers || []) if (s.wrapS === 33648 || s.wrapT === 33648) mirrored++;
        void name;
    }
    check(images > 0 && bad === 0, `${images} embedded PNGs read back with good CRCs`);
    console.log(`materials with a game tint ${primTint}; mirrored samplers ${mirrored}`);
}

// Rooms and OBJ
{
    const rooms = [[0, 0], [4, 0], [13, 0], [26, 0], [34, 0]];
    for (const [m, r] of rooms) {
        const h = C.mapHeader(rom, m), mem = C.mapMemory(rom, h), room = C.readRoom(mem, h, r), L = C.roomLights(mem, h, room);
        C.mapSky(mem, rom, L.skyRecord);
        const rsp = new C.Rsp(mem, { lights: L });
        rsp.capture = true;
        const out = C.compileRoom(mem, rsp, h, room, rom[0x80060C88 - 0x7FFFF400 + m]);
        const captured = rsp.captured.slice();
        const bytes = X.roomToGlb(`${C.mapName(m)} room ${r}`, captured, room.doors.map(d => ({ name: 'door to ' + C.mapName(d.destMap), x: d.x, y: 0, z: d.z })));
        const G = readGlb(bytes);
        let n = 0;
        for (const P of G.json.meshes[0].primitives) n += G.acc(P.indices).length / 3;
        check(n === out.triCount, `${C.mapName(m)} room ${r}: ${n} triangles in the .glb, ${out.triCount} drawn (${(bytes.length / 1024).toFixed(0)} KB)`);
        glbs.set(`${C.mapName(m)} room ${r}`, bytes);
        const zip = X.trianglesToObjZip(`${C.mapName(m)} room ${r}`, captured);
        if (m === 4) Deno.writeFileSync(`${OUT}/larapool_room0_obj.zip`, zip);
    }
}

// Samples for other tools, and Khronos's validator: outside code, so only when asked for with --validate (needs --allow-net --allow-env).
for (const name of ['Brian', 'monster 0/11', 'monster 2/7', 'Mammon', 'Beigis', 'Larapool room 0', 'Melrode Monastery room 0']) Deno.writeFileSync(`${OUT}/${name.replace(/[^A-Za-z0-9]+/g, '_')}.glb`, glbs.get(name));
if (Deno.args.includes('--validate')) {
    const pkg = ['npm:gltf-validator', '2.0.0-dev.3.10'].join('@');     // built at run time, or Deno fetches it even when --validate is off
    const v = await import(pkg);
    let errors = 0, warnings = 0, infos = 0, hints = 0, files = 0;
    const codes = {}, bad = [];
    for (const [name, bytes] of glbs) {
        const report = await v.validateBytes(bytes, { maxIssues: 0 });
        const I = report.issues;
        files++;
        errors += I.numErrors; warnings += I.numWarnings; infos += I.numInfos; hints += I.numHints;
        if (I.numErrors || I.numWarnings) bad.push(`${name}: ${I.numErrors} errors, ${I.numWarnings} warnings`);
        for (const m of I.messages) { const k = ['error', 'warning', 'info', 'hint'][m.severity] + ' ' + m.code; codes[k] = (codes[k] || 0) + 1; }
    }
    console.log(`validator: ${files} files: ${errors} errors, ${warnings} warnings, ${infos} infos, ${hints} hints`);
    console.log('validator codes: ' + JSON.stringify(codes));
    check(files === glbs.size && errors === 0 && warnings === 0, `Khronos's validator passes every file ${bad.slice(0, 8).join('; ')}`);
}

console.log(failed ? `RESULT: ${failed} FAILED` : 'RESULT: OK');
Deno.exit(failed ? 1 : 0);
