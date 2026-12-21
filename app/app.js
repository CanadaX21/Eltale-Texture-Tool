// The viewer page: opens your ROM, loads a model and one animation at a time as the game does, plays it.
// Every address comes from the open ROM's catalogue (its records: model_core.js setCatalogue): Brian's mesh and tables
// (block brian_model, func_80003350); his animation files (gBrianAnimRom) into the brian_anim region (LoadBrianAnimation);
// a monster set's whole file (gMonsterSets) into the monster_file region (LoadMonsterSet); a boss's file (gBossFiles) into
// the boss_file region (LoadMapBoss), its tables in the resident bank (model_core.js bosses()); segment 1 in its region.
(function () {
    'use strict';
    const C = globalThis.ModelCore;
    const $ = id => document.getElementById(id);

    // What the game has set when it reaches Brian's first list, read from a real frame.
    // Light colours and directions are the field lighting of map 0 in that frame; a viewer default, not part of the model.
    const ACTOR_STATE = {
        geom: 0x30205, omH: 0x182C00, omL: 0xC8113078, combine: [0x127FFF, 0xFFFFF238], prim: [255, 255, 255, 255], env: [0, 0, 0, 180],
        tex: { on: 1, tile: 0, ss: 0x8000, st: 0x8000 },
        lights: {
            ambient: [187, 174, 202],
            dirs: [{ col: [180, 173, 177], dir: [12, 90, 89] }, { col: [162, 183, 202], dir: [86, 25, 50] }, { col: [180, 173, 177], dir: [12, 90, 89] }],
        },
    };

    // What each animation is, for everybody, the decompilation's index says (index.js, roles). How fast it plays, it does not:
    // The rate each animation plays at (SetAnimation's nextFramerate): every other Brian animation is 1.
    // Walk and run follow the stick, want * 14 + 3 (BrianState_Walk, BrianState_Run). Walk: 10, what BrianWalkThroughDoor sets.
    // Run: 31, the stick at full (want = 2).
    const BRIAN_RATES = { 1: { rate: 10, note: '3\u201324, set by the analog stick' }, 2: { rate: 31, note: 'up to 31, set by the analog stick' } };

    const BRIAN_SCALE = 0.07;     // Brian's actor scale (read from RAM)
    // From the open ROM's catalogue: where a monster set's file loads (the monster_file region) and a monster's base record's size.
    const monBase = () => C.region('monster_file').start, statsSize = () => C.layouts().MonsterBaseData.size;
    // src/actors/npc_enemy.c: walk and hurt play at 10 in a normal battle, 1 in a boss battle (gBattleState 0x100). Attacks are 1.
    const MONSTER_FAST_RATE = 10;
    let rom = null, mem = null, rsp = null, renderer = null;
    let source = 'brian', models = [], chosen = null, animList = [], current = null, model = null, labelFilter = '';
    let frame = 0, total = 0, playing = true, last = 0, carry = 0, speed = 1;
    let showSkeleton = false, inPlace = false, wantFrame = false;
    let loop = true, ended = false;     // ended: playing stopped because a play-once animation reached its end
    let testYaw = null, testVP = null, testActor = null, testBg = null, testLook = null, testLights = null;      // the test hook's game camera, actor, lights
    let testFrame = null;       // the test hook's whole game frame from a RAM dump: the batches, drawn as they are
    let showSky = true, showFog = false, lastView = null, testFog = null;
    let mapView = null, showDoors = true, showActors = true, exportNote = '', mainMem = null, mainRsp = null;
    let activeTab = 'props', selBone = -1, dlIso = null, dlTable = [], roomIso = null, transparent = false, bgColor = [0.075, 0.09, 0.11], gifBusy = false, animQuery = '';
    let seenTex = new Map(), primUse = new Map(), selTex = null, modelSource = 'brian', lastOf = {};
    const TT = globalThis.EltaleImages, work = new Workspace(), workReady = work.init();
    const mod = { files: [], raw: null, colours: new Map(), unread: new Map(), locked: '', result: null, importers: {}, edited: new Set(), stamps: '' };
    let origRom = null, texFolder = null, selRow = null, replaceFor = null;
    let loadedCatalogue = null, texturesOnly = false;      // a catalogue a decomp build wrote, for the ROM it wrote; textures only where its records don't hold the ROM
    const keys = new Set();
    const cam = { yaw: 0.45, pitch: 0.12, dist: 330, target: [0, 74, 0] };

    function u32(o) { return (rom[o] << 24 | rom[o + 1] << 16 | rom[o + 2] << 8 | rom[o + 3]) >>> 0; }
    const hex = v => '0x' + (v >>> 0).toString(16).toUpperCase();

    function loadRom(bytes, name, keepOut) {
        if (asking) asking(false);          // a question about the ROM that is open now
        const had = rom;
        try { openRom(bytes, name, keepOut); } catch (e) {
            if (rom !== had) { rom = null; chosen = null; model = null; mapView = null; current = null; models = []; $('romName').textContent = ''; $('romWarn').hidden = true; $('models').textContent = ''; $('anims').textContent = ''; $('status').textContent = 'No ROM open'; }
            throw e;
        }
    }
    function openRom(bytes, name, keepOut) {
        const data = C.normalizeRom(bytes);
        const hash = C.sha1(data);
        if (hash !== C.JP_SHA1 && !loadedCatalogue) {
            throw new Error('This is not the original Japanese ROM (its SHA-1 is ' + hash + '), so its assets would be read from the wrong locations. For a ROM built from the decompilation, press Open catalogue first and choose the catalogue that the build wrote. Patched ROMs and Quest 64 are not supported.');
        }
        if (hash === C.JP_SHA1 && loadedCatalogue) { loadedCatalogue = null; $('catName').textContent = ''; }     // the original ROM always opens with the catalogue the page comes with
        const used = TT.use(data, loadedCatalogue);       // the catalogue's checks: a ROM it doesn't describe stops here, saying what is wrong
        origRom = data;
        C.setNames(TT.index);
        $('romWarn').hidden = !used.warnings.length;
        $('romWarn').textContent = used.warnings.length === 1 ? '1 note about this build' : used.warnings.length + ' notes about this build';
        $('romWarn').onclick = () => ask('About this build', ['A few display lists in the original game load more bytes than the texture they draw, so they also read the beginning of the texture stored after it. Where your build changed that following texture, the change also appears wherever those lists draw. This is the original game\u2019s behaviour, not a fault in your build.', ...used.warnings], null);
        rom = data.slice();      // what the view reads: replaced textures are written into this, never into origRom
        mod.importers = {};
        selRow = null; texFolder = null; replaceFor = null;      // a texture picked in another ROM is not this ROM's
        resetTextures();
        // The models and maps read the game's records from the open ROM's own catalogue: the page's for the original ROM, the one a
        // decompilation build wrote for its ROM. One whose records do not hold this ROM's bytes leaves the Textures tab only: no address
        // of the original ROM stands in for them.
        let noRecords = '';
        try {
            C.setCatalogue(loadedCatalogue || globalThis.ELTALE_CATALOGUE);
            const bad = C.checkRecords(data);
            if (bad.length) noRecords = 'the catalogue\u2019s records do not match this ROM: ' + bad.slice(0, 4).join(', ') + (bad.length > 4 ? '…' : '');
        } catch (e) { noRecords = e.message; }
        texturesOnly = !!noRecords;
        document.body.classList.toggle('textures-only', texturesOnly);
        $('exportWhole').textContent = 'Export all ' + TT.records.length.toLocaleString('en') + ' files';
        const modified = hash !== C.JP_SHA1, left = used.unavailable.length;
        if (texturesOnly) {
            $('romName').textContent = name + ' (textures only: ' + noRecords + (left ? '; ' + left + ' textures are not available in this build' : '') + ')';
            $('romName').title = used.unavailable.map(([f, why]) => f + ': ' + why).join('\n');
            $('open').classList.add('hidden');
            chooseTextures();
            workReady.then(() => refreshEdits()).catch(e => console.error(e));
            return;
        }
        mem = new C.Mem();
        const brian = C.block('brian_model'), seg1 = C.block('segment1_gfx'), B = C.bosses();
        mem.map(brian.vram & 0x1FFFFFFF, rom.subarray(brian.rom, brian.end), 'brian');
        mem.map(C.region('segment1').start & 0x1FFFFFFF, rom.subarray(seg1.rom, seg1.end), 'segment1');
        mem.seg[1] = C.region('segment1').start & 0x1FFFFFFF;
        mem.map(B.bankRam, rom.subarray(B.bankRom, B.bankEnd), 'cutscenebank');
        rsp = new C.Rsp(mem);
        mainMem = mem; mainRsp = rsp;
        rsp.setState(ACTOR_STATE);
        rsp.useLighting = $('tLight').classList.contains('on');
        $('romName').textContent = name + (modified ? ' (a decompilation build, read with its catalogue' + (left ? '; ' + left + ' textures are not available in this build' : '') + ')' : '');
        $('romName').title = modified && left ? used.unavailable.map(([f, why]) => f + ': ' + why).join('\n') : '';
        if (!keepOut && hash === C.JP_SHA1) rememberRom(data, name);      // only the original: a built ROM opens only with its catalogue
        $('open').classList.add('hidden');
        buildModels();
        buildBosses();
        for (const n of C.listNpcModels(rom)) models.push(Object.assign(n, { kind: 'npc', thing: n.users[0].thing, places: [...new Set(n.users.map(placeOf))], animsAddr: n.md }));
        buildMaps();
        lastOf = {}; modelSource = 'brian';
        chooseSource('brian');
        workReady.then(() => refreshEdits()).catch(e => console.error(e));
    }

    /** Every model the open ROM offers. A monster's data is reachable only once its set's file is mapped, so this reads the ROM. */
    function buildModels() {
        // Brian's animation table: the word gBrianAnims holds (its link names gBrianModelAnims, in his model's block)
        models = [{ kind: 'brian', name: 'Brian', places: [], maps: [], ram: u32(C.table('gBrianAnims').rom) }];
        const where = C.monsterLocations(rom), T = C.table('gMonsterSets'), MS = C.layouts().MonsterSet, base = monBase(), size = statsSize();
        for (const e of TT.index.all('monster').sort((a, b) => a.game.set - b.game.set || a.game.number - b.game.number)) {
            const { set, number: id } = e.game;
            if (set >= T.count) continue;
            const row = T.rom + set * MS.size, start = u32(row + MS.fileStart), end = u32(row + MS.fileEnd), table = u32(row + MS.anims), stats = u32(row + MS.baseStats);
            models.push({
                kind: 'monster', thing: e, name: C.monsterName(set, id), id, set, start, end, stats, table, rec: stats + id * size,
                maps: where[set + '/' + id] || [], places: TT.index.places(e), animsAddr: u32(table - base + start + id * 4),
            });
        }
    }
    /** Where a person of a map's list stands, by the index; else the map. */
    function placeOf(u) {
        const p = u.thing && (u.thing.placed || []).find(p => p.room === u.map + '.' + u.room && p.row === u.index);
        return (p && p.place) || C.mapName(u.map);
    }
    /** What a battle map is called, by the places the index gives for those met there. */
    function battlePlace(map) {
        const l = new Set();
        for (const m of models) if (m.kind === 'monster') for (const p of m.thing.met_in || []) if (parseInt(p.room, 10) === map && p.place) l.add(p.place);
        return l.size ? [...l].join(', ') : C.mapName(map);
    }

    function buildMaps() {
        for (const { maps } of C.MAP_STORY) {
            for (const n of maps) models.push({ kind: 'map', thing: TT.index.numbered('map', n), name: C.mapName(n), map: n, rooms: C.mapHeader(rom, n).rooms, places: [] });
        }
    }

    /** Bosses come from the cutscene bank, which is mapped whatever is selected. */
    function buildBosses() {
        const B = C.bosses(), L = C.layouts(), MB = L.MonsterBaseData, BF = L.bossFile, BP = L.BossPlacement;
        B.names.forEach((name, n) => {
            const rec = B.base + n * MB.size, id = mem.s16(rec + MB.monsterID), thing = TT.index.numbered('boss', n), map = mem.u16(B.placements + n * BP.size + BP.bossMap);
            models.push({
                kind: 'boss', thing, name, number: n, id, rec, start: mem.u32(B.files + n * BF.size + BF.fileStart), end: mem.u32(B.files + n * BF.size + BF.fileEnd),
                animsAddr: mem.u32(B.tables + id * 4), places: [(thing && TT.index.places(thing)[0]) || C.mapName(map)], map, room: mem.u16(B.placements + n * BP.size + BP.bossSubmap), maps: [],
            });
        });
    }

    function chooseSource(s) {
        source = s;
        document.body.classList.remove('tex-mode');
        $('modelFilter').value = '';
        labelFilter = '';
        buildModelList();
        selectModel(lastOf[s] || models.find(m => m.kind === s));      // each list comes back to what you last had open in it
    }

    function buildModelList() {
        const box = $('models'), q = labelFilter.trim();
        box.textContent = '';
        if (source === 'tex') { buildFolderList(box, q); return; }
        const row = m => {
            const d = document.createElement('div');
            d.className = 'row' + (m === chosen ? ' sel' : '');
            const label = document.createElement('span');
            label.textContent = m.name;
            const addr = document.createElement('em');
            addr.textContent = m.kind === 'npc' ? m.places[0] : m.kind === 'map' ? m.rooms + (m.rooms === 1 ? ' room' : ' rooms') : m.kind === 'boss' ? m.places[0] : (m.kind === 'monster' ? m.animsAddr : m.ram).toString(16).toUpperCase();
            d.append(label, addr);
            d.onclick = () => selectModel(m);
            box.append(d);
        };
        const heading = text => { const h = document.createElement('div'); h.className = 'group'; h.textContent = text; box.append(h); };
        if (q) {        // a search goes through everything, whatever list it is asked in: that list's own kind first
            const kinds = [['brian', 'Brian'], ['monster', 'Monsters'], ['boss', 'Bosses'], ['npc', 'NPCs'], ['map', 'Maps']].sort((a, b) => (b[0] === source) - (a[0] === source));
            for (const [kind, title] of kinds) {
                const list = models.filter(m => m.kind === kind && EltaleIndex.matches(q, [m.name, ...m.places, ...(m.thing ? TT.index.words(m.thing) : []), ...(m.users || []).flatMap(u => [u.name, placeOf(u), C.mapName(u.map)])], m.thing ? TT.index.paths(m.thing) : []));
                if (!list.length) continue;
                heading(title);
                list.forEach(row);
            }
            const n = foldersFor(q).reduce((s, f) => s + f.rows.length, 0);
            if (n) {
                heading('Textures');
                const d = document.createElement('div'), label = document.createElement('span'), em = document.createElement('em');
                d.className = 'row'; d.id = 'alsoTextures'; label.textContent = 'Show matching textures'; em.textContent = n;
                d.append(label, em);
                d.onclick = () => { chooseTextures(q); };
                box.append(d);
            }
            if (!box.children.length) { const p = document.createElement('p'); p.className = 'hint'; p.style.padding = '8px 12px'; p.textContent = 'Nothing matches that search.'; box.append(p); }
            return;
        }
        if (source === 'npc') {     // by the area each is first met in, in story order
            C.MAP_STORY.forEach(({ area, maps }, i) => {
                const list = models.filter(m => m.kind === 'npc' && maps.includes(m.firstMap));
                if (!list.length) return;
                const h = document.createElement('div');
                h.className = 'group';
                h.textContent = (i + 1) + '. ' + C.mapName(area);
                box.append(h);
                list.forEach(row);
            });
            return;
        }
        if (source === 'map') {     // one heading per area, in story order
            C.MAP_STORY.forEach(({ area, maps }, i) => {
                const list = maps.map(n => models.find(m => m.kind === 'map' && m.map === n));
                if (!list.length) return;
                const h = document.createElement('div');
                h.className = 'group';
                h.textContent = (i + 1) + '. ' + C.mapName(area);
                box.append(h);
                list.forEach(row);
            });
            return;
        }
        if (source !== 'monster') {
            models.filter(m => m.kind === source).forEach(row);
            return;
        }
        // One heading per game area, in walkthrough order. A monster met in two areas is listed under both.
        C.WALKTHROUGH.forEach((maps, area) => {
            const areaName = [...new Set(maps.map(battlePlace))].join(', ');
            const list = models.filter(m => m.kind === 'monster' && m.maps.some(mp => maps.includes(mp)));
            if (!list.length) return;
            const first = m => maps.findIndex(mp => m.maps.includes(mp));
            list.sort((a, b) => first(a) - first(b) || a.set - b.set || a.id - b.id);
            const h = document.createElement('div');
            h.className = 'group';
            h.textContent = (area + 1) + '. ' + areaName;
            box.append(h);
            list.forEach(row);
        });
    }

    /** As LoadMonsterSet: the set's whole file at the monster_file region's start, its pointers already absolute. */
    function selectModel(m) {
        chosen = m;
        lastOf[m.kind] = m;
        source = m.kind;         // a search can lead to another kind than the list it was asked in
        document.body.classList.remove('tex-mode');
        exportNote = '';
        selBone = -1; dlIso = null; roomIso = null;
        const isMap = m.kind === 'map';
        for (const b of $('leftTabs').children) b.classList.toggle('on', b.dataset.side === (isMap ? 'maps' : 'models'));
        if (activeTab === 'tex' || activeTab === 'edits') setTab(activeTab);
        $('modelFilter').placeholder = 'Search everything';
        if (!isMap) { modelSource = m.kind; $('source').value = m.kind; }
        animQuery = ''; $('animFilter').value = '';
        resetTextures();
        document.body.classList.toggle('map-mode', m.kind === 'map');
        $('listTitle').textContent = m.kind === 'map' ? 'Rooms' : 'Animations';
        if (m.kind === 'map' && activeTab === 'bones') setTab('props');
        if (m.kind === 'map') { selectMap(m); return; }
        mapView = null;
        $('labels').textContent = '';
        // An NPC needs its own RAM: its map, its area's blob. Everything else shares the main one.
        if (m.kind === 'npc') {
            mem = C.npcMemory(rom, m);
            rsp = new C.Rsp(mem);
        } else if (mem !== mainMem) { mem = mainMem; rsp = mainRsp; }
        rsp.useLighting = $('tLight').classList.contains('on');
        if (m.kind === 'npc') {
            // Every call that sets an NPC's animation is in the game's main code (SpawnNPCs, UpdateNPCs, StartNPCTalk, ResumeNpcAfterTalk), and those calls
            // select only standing (0), walking or turning to face Brian (1), and the talk animation that an NPC record names (the decompilation's
            // docs/NPCS.md, "The animations the code plays"). The index gives those entries their roles, so any other entry is marked "not played":
            // 182 of the 466, the 177 that the decompilation keeps as raw data after each table's last played entry and 5 declared entries that are never
            // selected. This rests on static analysis of the code, not on observing every scene.
            const all = C.listAnims(mem, m.md, m.base, m.size), roles = TT.index.roles(m.thing, all);
            animList = all.map((e, i) => ({
                id: i, entryAddr: e.addr, count: e.count, frames: e.frames, rate: 1, rateNote: '',
                note: roles.get(i) || (i && m.talkAnims.has(i) ? 'talking' : 'not played'),
            }));
        } else if (m.kind === 'brian') {
            // gBrianAnims: the word naming his animation table (AnimEntry records); gBrianAnimRom: each animation's file in ROM
            const L = C.layouts(), table = u32(C.table('gBrianAnims').rom), files = C.table('gBrianAnimRom');
            animList = [];
            for (let i = 0; i < files.count; i++) {
                const f = files.rom + i * L.RomRange.size, start = u32(f + L.RomRange.start), end = u32(f + L.RomRange.end), a = table + i * L.AnimEntry.size;
                const r = BRIAN_RATES[i] || { rate: 1 };
                animList.push({ id: i, bankStart: start, bankEnd: end, entryAddr: a, count: mem.s16(a + L.AnimEntry.count), frames: mem.s16(a + L.AnimEntry.frames), note: '', rate: r.rate, rateNote: r.note });
            }
            const roles = TT.index.roles(TT.index.all('player')[0], animList);
            for (const a of animList) a.note = roles.get(a.id) || '';
        } else {
            const isBoss = m.kind === 'boss', base = isBoss ? C.bosses().fileRam : monBase() & 0x1FFFFFFF;
            mem.map(base, rom.subarray(m.start, m.end), isBoss ? 'bossfile' : 'monsters');
            const MB = C.layouts().MonsterBaseData;
            const rec = m.rec, hurt = mem.u16(rec + MB.hitAnim);
            m.scale = mem.f32(rec + MB.modelScale);
            const all = C.listAnims(mem, m.animsAddr, base, m.end - m.start);
            const roles = TT.index.roles(m.thing, all);
            const fastFrames = new Set([all[1] && all[1].frames, all[hurt] && all[hurt].frames]);
            animList = all.map((e, i) => {
                const role = roles.get(i);
                const fast = !isBoss && (i === 1 || i === hurt);     // its walk and its hit (src/actors/npc_enemy.c); a boss battle plays them at 1
                // Nothing plays these, so the game gives them no rate. Most are the length of walk or hurt: 10 is a guess from that.
                const guess = !isBoss && !role && fastFrames.has(e.frames);
                return {
                    id: i, entryAddr: e.addr, count: e.count, frames: e.frames, note: role || 'not played',
                    rate: fast || guess ? MONSTER_FAST_RATE : 1,
                    rateNote: fast ? '1 in boss battles' : guess ? 'assumed from its length; never played' : '',
                };
            });
        }
        // DrawEnemies and DrawBoss call DrawModel(1, ...): the root's x and z stay still. Brian and NPCs walk on theirs (DrawModel(0, ...)).
        inPlace = m.kind === 'monster' || m.kind === 'boss';
        $('tInPlace').classList.toggle('on', inPlace);
        buildModelList();
        buildAnimList();
        selectAnim(m.lastAnim || 0);
        seedTextures();
        wantFrame = true;
    }

    // ---- maps
    function selectMap(m) {
        const h = C.mapHeader(rom, m.map);
        mapView = { h, mem: C.mapMemory(rom, h), m };
        model = null;
        buildModelList();
        const box = $('anims');
        box.textContent = '';
        $('animCount').textContent = '(' + h.rooms + ')';
        for (let r = 0; r < h.rooms; r++) {
            const d = document.createElement('div');
            d.textContent = 'Room ' + r;
            d.dataset.id = r;
            d.onclick = () => selectRoom(r);
            box.append(d);
        }
        filterAnimList();
        selectRoom(m.lastRoom || 0);
    }

    function compileRoom() {
        const V = mapView, r = V.rsp, alpha = rom[C.table('gPropAlpha').rom + V.m.map];
        r.useLighting = $('tLight').classList.contains('on');
        r.lights = testLights || V.lights;
        const look = testLook || viewAxes();
        r.lookX = look.slice(0, 3); r.lookY = look.slice(3, 6);
        const only = !roomIso ? undefined : roomIso.kind === 'model' ? roomIso.id : -1;
        V.out = C.compileRoom(V.mem, r, V.h, V.room, alpha, only);
        if (only === undefined) V.fullOut = V.out;
        V.batches = r.batches;
        renderer.upload(V.batches);
        V.propYaw = null;
        V.actorTick = -1;
    }

    function viewAxes() {
        const m = viewProj(1), x = unit([m[0], m[4], m[8]]), y = unit([m[1], m[5], m[9]]);
        return [...x, ...y];
    }

    function selectRoom(i) {
        chosen.lastRoom = i;
        const V = mapView;
        V.room = C.readRoom(V.mem, V.h, i);
        V.lights = C.roomLights(V.mem, V.h, V.room);
        C.mapSky(V.mem, rom, V.lights.skyRecord, +new URLSearchParams(location.search).get('skytime') || undefined);
        V.skyRsp = new C.Rsp(V.mem);
        C.compileSky(V.mem, V.skyRsp, rom, V.lights.skyRecord);
        V.rsp = new C.Rsp(V.mem);
        V.propRsp = new C.Rsp(V.mem);
        V.actorRsp = new C.Rsp(V.mem);
        V.actors = C.roomActors(rom, V.mem, V.h, V.room);
        V.tick = 0;
        roomIso = null;
        resetTextures();
        compileRoom();
        for (const d of $('anims').children) d.classList.toggle('sel', +d.dataset.id === i);
        // Doors and entrances have no height of their own: they stand on the floor under them.
        const floorY = (x, z) => C.pollFloor(V.mem, V.room, 0, x, z);
        const name = (m, r) => C.mapName(m) + (C.mapHeader(rom, m).rooms > 1 ? ' room ' + r : '');
        const box = $('labels');
        box.textContent = '';
        V.labels = [];
        const add = (x, z, text, cls) => {
            const e = document.createElement('div');
            e.className = cls;
            e.textContent = text;
            box.append(e);
            V.labels.push({ x, y: floorY(x, z), z, e });
        };
        for (const d of V.room.doors) {
            const key = (d.flags & 0x10) ? ' (needs ' + C.itemName(d.keyItem) + ')' : '';
            add(d.x, d.z, '→ ' + name(d.destMap, d.destRoom) + key, 'door');
        }
        for (const e of V.room.entrances) add(e.x, e.z, 'entrance ' + e.i + ' (door 0x' + e.door.toString(16).toUpperCase() + ')', 'door in');
        updateMapProps();
        refreshPanels();
        if (!testVP) { cam.yaw = 0.45; cam.pitch = 0.6; wantFrame = true; }
    }

    function updateMapProps() {
        const V = mapView, h = V.h, R = V.room, out = V.fullOut, p = $('props');
        p.textContent = '';
        const add = (k, v) => { const t = document.createElement('dt'); t.textContent = k; const d = document.createElement('dd'); d.textContent = v; p.append(t, d); };
        const left = out.groups.other;
        const flames = (left['11'] || 0) + (left['12'] || 0), spin = left['82'] || 0, emit = left['81'] || 0;
        add('Map', h.map + ' ' + C.mapName(h.map));
        add('Room', R.index);
        add('ROM block', hex(h.romStart) + '-' + hex(h.romEnd));
        add('RAM', hex(h.ram));
        add('Room header', hex(R.headerAddr));
        add('Model set', R.modelSet + ' at ' + hex(R.setAddr));
        add('Grid', R.cols + ' × ' + R.rows + (R.tiled ? ' at ' + hex(R.tileOffsets) : ' (untiled)'));
        add('Objects', R.instances.length);
        add('Actors', V.actors.length);
        add('Trees and props', out.groups.props.length);
        add('Billboards', out.groups.billboard.length);
        add('Scrolling', out.groups.scrolling.length);
        add('Doors', R.doors.length);
        add('Entrances', R.entrances.length);
        add('Monster set', R.area);
        if (flames) add('Not drawn: flames', flames);
        if (spin) add('Not drawn: spinning', spin);
        if (emit) add('Not drawn: emitters', emit);
    }

    function updateLabels(vp) {
        const V = mapView, box = $('labels'), W = box.clientWidth, H = box.clientHeight;
        box.style.display = showDoors && !roomIso && !document.body.classList.contains('bare') ? '' : 'none';
        if (!showDoors) return;
        for (const L of V.labels) {
            const x = L.x, y = L.y + 6, z = L.z;
            const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
            if (cw <= 0) { L.e.style.display = 'none'; continue; }
            const sx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw, sy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
            L.e.style.display = sx < -1.05 || sx > 1.05 || sy < -1.05 || sy > 1.05 ? 'none' : '';
            L.e.style.left = ((sx + 1) / 2 * W).toFixed(1) + 'px';
            L.e.style.top = ((1 - sy) / 2 * H).toFixed(1) + 'px';
        }
    }

    function renderMap() {
        const V = mapView, aspect = renderer.resize();
        const yaw = testVP ? (testYaw || 0) : cam.yaw;
        const whole = Math.floor(V.tick);
        if (V.actorTick !== whole) {
            V.actorTick = whole;
            const A = V.actorRsp;
            A.useLighting = V.rsp.useLighting;
            A.lights = testLights || C.actorLights(V.lights);
            const look = testLook || viewAxes();
            A.lookX = look.slice(0, 3); A.lookY = look.slice(3, 6);
            if ((showActors || (roomIso && roomIso.actor)) && !(roomIso && roomIso.kind === 'model')) C.compileActors(V.mem, A, V.actors, whole, ACTOR_STATE, roomIso ? roomIso.actor : undefined);
            else A.reset();
        }
        if (V.propYaw !== yaw) {
            V.propRsp.useLighting = V.rsp.useLighting;
            V.propRsp.lights = V.rsp.lights;
            const look = testLook || viewAxes();
            V.propRsp.lookX = look.slice(0, 3); V.propRsp.lookY = look.slice(3, 6);
            C.compileProps(V.mem, V.propRsp, V.h, V.out.groups.props, yaw);
            V.propYaw = yaw;
        }
        if (wantFrame && !testVP) {     // only now: one actor or prop alone has to be posed before it can be framed
            frameBatches(V.batches.concat(V.propRsp.batches, roomIso ? V.actorRsp.batches : []));
            V.propYaw = null;
            wantFrame = false;
        }
        const vp = testVP || viewProj(aspect);
        const opaque = V.batches.slice(0, V.out.opaque), xlu = V.batches.slice(V.out.opaque);
        const clear = transparent && !testBg, skyShown = showSky && !clear && !roomIso;
        // The game's background: the fog colour on maps with flag 0x80, else black, and the sky in front of it if the light record has one.
        const fill = (V.h.flags & 0x80 ? V.lights.fog.colour : [0, 0, 0]).map(v => v / 255);
        renderer.begin(testBg || (skyShown ? fill : bgColor), clear ? 0 : 1);
        const fv = testFog || [V.lights.fog.near, V.lights.fog.far, ...V.lights.fog.colour];
        renderer.fog = showFog ? { clip: testVP || gameClip(aspect), near: fv[0], far: fv[1], colour: fv.slice(2) } : null;
        if (skyShown && V.lights.skyOn) {
            const e = eyeOf(vp);
            renderer.draw(V.skyRsp.batches, mul4(vp, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, e[0], e[1] - 10, e[2], 1]));
            renderer.clearDepth();
        }
        renderer.draw(opaque, vp);
        renderer.draw(V.propRsp.batches, vp);
        renderer.draw(V.actorRsp.batches, vp);
        renderer.draw(xlu, vp);
        updateLabels(vp);
        const all = V.batches.concat(V.propRsp.batches, V.actorRsp.batches);
        noteTextures(all, V.mem);
        const tex = new Set();
        for (const b of all) if (b.material.tex0) tex.add(b.material.tex0.data.hash);
        const shown = roomIso ? (roomIso.actor ? 1 : 0) : showActors ? V.actors.length : 0;
        $('status').textContent = (exportNote ? exportNote + ' · ' : '') + C.mapName(V.h.map) + ' · room ' + V.room.index + ' · ' + V.room.instances.length + ' objects · ' + shown + (shown === 1 ? ' actor · ' : ' actors · ') + (V.out.triCount + V.propRsp.triCount + V.actorRsp.triCount) + ' triangles · ' + tex.size + ' textures' + (roomIso ? ' · showing one' : '');
    }

    /** Fly the camera along the ground, in whichever direction it faces. */
    function fly(dt) {
        if (!keys.size) return;
        const k = c => keys.has(c), speed = cam.dist * 0.8 * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1) * dt;
        const f = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0), s = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
        const u = (k('KeyE') || k('Space') ? 1 : 0) - (k('KeyQ') || k('KeyC') ? 1 : 0);
        const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
        cam.target[0] += (-sy * f + cy * s) * speed;
        cam.target[2] += (-cy * f - sy * s) * speed;
        cam.target[1] += u * speed;
    }

    function buildAnimList() {
        const box = $('anims');
        box.textContent = '';
        $('animCount').textContent = '(' + animList.length + ')';
        animList.forEach(a => {
            const d = document.createElement('div');
            d.textContent = String(a.id).padStart(2, '0') + ' ' + String(a.frames).padStart(3) + 'f ' + a.count + ' bones' + (a.rate > 1 ? ' ×' + a.rate : '');
            if (a.note) { const e = document.createElement('em'); e.textContent = ' ' + a.note; d.append(e); }
            d.dataset.id = a.id;
            d.onclick = () => selectAnim(a.id);
            box.append(d);
        });
        filterAnimList();
    }

    function filterAnimList() {
        const q = animQuery.trim().toLowerCase();
        for (const d of $('anims').children) d.style.display = !q || d.textContent.toLowerCase().includes(q) ? '' : 'none';
    }

    /** Brian's LoadBrianAnimation: his bank at the brian_anim region's start. A monster's keys are already in its set's file. */
    function selectAnim(id) {
        chosen.lastAnim = id;
        const a = animList[id];
        if (a.bankStart) mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(a.bankStart, a.bankEnd), 'animbank');
        const entry = C.readAnimEntry(mem, a.entryAddr);
        model = { entry, parts: C.readParts(mem, entry) };
        current = a;
        frame = 0; total = 0; carry = 0;
        if (ended) { ended = false; setPlaying(true); }      // it stopped by itself, so the next animation plays
        $('scrub').max = entry.frames - 1;
        for (const d of $('anims').children) d.classList.toggle('sel', +d.dataset.id === id);
        selBone = -1;
        updateProps();
        refreshPanels();
    }

    function updateProps() {
        const p = $('props'), m = chosen;
        p.textContent = '';
        const add = (k, v) => { const t = document.createElement('dt'); t.textContent = k; const d = document.createElement('dd'); d.textContent = v; p.append(t, d); };
        if (m.kind === 'brian') {
            add('Mesh ROM', hex(C.block('brian_model').rom) + '-' + hex(C.block('brian_model').end));
            add('Mesh RAM', hex(C.block('brian_model').vram));
            add('Bank ROM', hex(current.bankStart) + '-' + hex(current.bankEnd));
            add('Bank RAM', hex(C.region('brian_anim').start));
        } else if (m.kind === 'npc') {
            add('Found in', m.places.join(', '));
            add('Placed', m.users.length + (m.users.length === 1 ? ' time' : ' times'));
            add('First at', 'map ' + m.users[0].map + ' room ' + m.users[0].room + ' #' + m.users[0].index);
            add('Model in', m.blob ? 'NPC blob ' + m.area + ' ' + hex(m.blob[0]) + '-' + hex(m.blob[1]) : m.shannon ? 'Shannon ' + hex(C.block('shannon_actor').rom) + '-' + hex(C.block('shannon_actor').end) : 'held objects');
            add('Model RAM', hex(m.md));
            add('Game scale', m.scale.toFixed(3));
        } else if (m.kind === 'boss') {
            add('Found in', m.places[0]);
            add('Boss number', m.number);
            add('Map / room', m.map + ' / ' + m.room);
            add('Model ID', m.id);
            add('File ROM', hex(m.start) + '-' + hex(m.end));
            add('File RAM', hex(0x80000000 + C.bosses().fileRam));
            add('Game scale', m.scale.toFixed(3));
        } else {
            add('Found in', m.places.join(', '));
            add('ROM set', m.set);
            add('Model ID', m.id);
            add('Set file ROM', hex(m.start) + '-' + hex(m.end));
            add('Set file RAM', hex(monBase()));
            add('Game scale', m.scale.toFixed(3));
        }
        add('Animation', current.id);
        add('Entry', hex(current.entryAddr));
        add('Parts table', hex(model.entry.partsAddr));
        add('Frames', model.entry.frames);
        add('Playback rate', '×' + current.rate + (current.rateNote ? ' (' + current.rateNote + ')' : ''));
        add('Bones', model.entry.count);
    }

    // ---- the right-hand tabs
    function setTab(t) {
        activeTab = t;
        for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === t);
        for (const p of document.querySelectorAll('.panel')) p.classList.toggle('on', p.id === 'panel-' + t);
        refreshPanels();
    }

    function refreshPanels() {
        // the same tab draws one display list of a model, or one object of a room
        $('tabDls').textContent = mapView ? 'Objects' : 'Display lists';
        $('tabDls').title = mapView ? 'Draw one object or actor of this room on its own' : 'Draw one of the model\u2019s display lists on its own. A display list is the sequence of rendering commands that draws one part of the model.';
        if (activeTab === 'bones' && model) updateBones();
        if (activeTab === 'dls') updateDLs();
        if (activeTab === 'edits') updateEdits();
        if (activeTab === 'tex') drawTextures();
    }

    function updateBones() {
        const box = $('bones');
        box.textContent = '';
        const walk = (i, depth) => {
            const q = model.parts[i], d = document.createElement('div');
            const dl = q.dlistFrames ? 'a list per frame' : (q.dlist >= 0 && mem.u32(model.entry.dlistsAddr + q.dlist * 4) ? 'list ' + q.dlist : 'no display list');
            d.textContent = '\u00A0'.repeat(depth * 2) + i + ' ' + dl;
            d.className = i === selBone ? 'sel' : '';
            d.onclick = () => { selBone = i === selBone ? -1 : i; if (selBone >= 0 && !showSkeleton) { showSkeleton = true; $('tSkel').classList.add('on'); } updateBones(); };
            box.append(d);
            model.parts.forEach((c, n) => { if (c.parent === i + 1) walk(n, depth + 1); });
        };
        model.parts.forEach((q, i) => { if (q.parent === 0) walk(i, 0); });
        const info = $('boneInfo');
        info.textContent = '';
        if (selBone < 0 || !model.parts[selBone]) return;
        const q = model.parts[selBone];
        const add = (k, v) => { const t = document.createElement('dt'); t.textContent = k; const v2 = document.createElement('dd'); v2.textContent = v; info.append(t, v2); };
        add('Bone', selBone);
        add('Parent', q.parent ? q.parent - 1 : 'root');
        add('Pivot', q.pivot.map(v => v.toFixed(1)).join(', '));
        add('Display list', q.dlistFrames ? ModelExport.partLists(mem, q).join(', ') + ' by frame' : q.dlist >= 0 ? q.dlist : 'none');
        add('Keys', q.keyCount);
        add('Key data', hex(q.keysAddr));
    }

    /** Every list in the table this animation uses, as far as any animation reaches: the table's own length is not stored. */
    function readDlTable() {
        const table = model.entry.dlistsAddr, cache = chosen.dlCache || (chosen.dlCache = {});
        if (cache[table]) return cache[table];
        let high = -1;
        for (const a of animList) {
            if (a.bankStart) mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(a.bankStart, a.bankEnd), 'animbank');
            const e = C.readAnimEntry(mem, a.entryAddr);
            if (e.dlistsAddr !== table) continue;
            for (const p of C.readParts(mem, e)) for (const d of ModelExport.partLists(mem, p)) high = Math.max(high, d);
        }
        if (current && current.bankStart) mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(current.bankStart, current.bankEnd), 'animbank');
        const out = cache[table] = [];
        for (let i = 0; i <= high; i++) out.push(mem.u32(table + i * 4));
        return out;
    }

    function updateDLs() {
        const box = $('dlBox');
        box.textContent = '';
        const hint = t => { const p = document.createElement('p'); p.className = 'hint'; p.textContent = t; box.append(p); };
        if (mapView) { updateRoomObjects(box, hint); return; }
        if (!model) return;
        dlTable = readDlTable();
        hint('A display list is a sequence of rendering commands for the N64\u2019s graphics processor. This model\u2019s display list table at ' + hex(model.entry.dlistsAddr) + ' has ' + dlTable.length + ' entries. Click one to draw only that list, positioned by the bone that uses it.');
        const grid = document.createElement('div');
        grid.className = 'dlgrid';
        const btn = (label, value, off) => {
            const b = document.createElement('button');
            b.textContent = label;
            b.className = dlIso === value ? 'on' : '';
            b.disabled = !!off;
            if (off) b.title = 'Empty: this table entry has no display list';
            b.onclick = () => { dlIso = value; wantFrame = true; updateDLs(); };
            grid.append(b);
        };
        btn('All', null);
        dlTable.forEach((a, i) => btn('List ' + i, i, !a));
        box.append(grid);
        if (dlIso !== null) hint('This display list is at ' + hex(dlTable[dlIso]) + '. It is drawn only in animations that use the part it belongs to.');
    }

    function updateRoomObjects(box, hint) {
        const V = mapView, R = V.room;
        hint(R.instances.length + ' objects are placed in this room, plus ' + V.actors.length + ' actors. Click one to draw it on its own.');
        const list = document.createElement('div');
        list.className = 'objlist';
        const KIND = k => (k === 0 || k === 8 ? 'model' : k < 4 ? 'floating' : k === 0x7F || k === 0x80 ? 'billboard' : k === 0x10 ? 'prop' : k === 0x11 || k === 0x12 ? 'flame' : k >= 0x40 && k < 0x46 ? 'scrolling' : k === 0x82 ? 'spinning' : k >= 0x81 ? 'emitter' : 'kind ' + k.toString(16));
        const row = (label, note, sel, fn) => {
            const d = document.createElement('div');
            d.textContent = label + ' ';
            const e = document.createElement('em');
            e.textContent = note;
            d.append(e);
            d.className = sel ? 'sel' : '';
            d.onclick = fn;
            list.append(d);
        };
        const pick = iso => { roomIso = iso; resetTextures(); compileRoom(); wantFrame = true; updateDLs(); };
        row('All', 'the whole room', !roomIso, () => pick(null));
        for (const A of V.actors) row(A.name, A.kind, roomIso && roomIso.actor === A, () => pick({ kind: 'actor', actor: A }));
        for (const id of R.instances) {
            const t = R.transforms[id], k = C.modelKind(t.flags);
            row('#' + id, KIND(k) + ' ' + t.index, roomIso && roomIso.id === id, () => pick({ kind: 'model', id }));
        }
        box.append(list);
    }

    const FORMAT = ['RGBA', 'YUV', 'CI', 'IA', 'I'];
    // ---- textures of what is on screen. A model's come from all of its lists at once; a room's from what it draws.
    function resetTextures() { seenTex = new Map(); primUse = new Map(); selTex = null; selRow = null; $('texPreview').textContent = ''; $('texGrid').textContent = ''; $('texNote').textContent = ''; }

    function noteTextures(batches, memory) {
        let grew = false;
        for (const b of batches) {
            const m = b.material, q = m.two ? [m.combine.c0, m.combine.c1] : [m.combine.c0], prim = m.prim.slice(0, 3);
            // the display list command that holds the colour this is multiplied by, and all that it colours here
            const at = m.primAddr !== null && q.some(c => [c.a, c.b, c.c, c.d].includes('PRIM')) ? memory.romOffset(m.primAddr, rom) : -1;
            if (at >= 0 && !primUse.has(at)) primUse.set(at, { pictures: new Set(), bare: false });
            if (at >= 0 && !m.tex0) primUse.get(at).bare = true;
            for (const t of [m.tex0, m.tex1]) {
                if (!t) continue;
                // one place can be drawn in several formats, each a picture of its own to look at; the file is the stored picture that holds the bytes
                const rom_ = t.src ? memory.romOffset(t.src, rom) : -1, pal = t.palSrc ? memory.romOffset(t.palSrc, rom) : -1, key = [rom_, t.fmt === 2 ? pal : -1, t.fmt, t.siz].join('|');
                let e = seenTex.get(key);
                if (!e) {
                    const img = ModelExport.tileImage(t), at = rom_ >= 0 ? TT.fileAt(rom_) : null, file = at ? at.t : null;
                    // drawn as its file stores it: from its start, in its format, over its width and height (a wrap may repeat it), and on its palette
                    const whole = !!file && at.offset === 0 && file.fmt === FORMAT[t.fmt] && file.siz === 4 << t.siz && file.w === t.data.tileW && file.h === t.data.tileH && (file.fmt !== 'CI' || file.pal === pal);
                    e = { tex: t, rom: rom_, pal, file, offset: at ? at.offset : 0, whole, tints: new Map() };
                    seenTex.set(key, e);
                    grew = true;
                }
                if (at >= 0) primUse.get(at).pictures.add(key);
                // The colours the game multiplies this texture by, each with the commands that hold it: one grey texture can draw in several.
                if (at >= 0 && (t.fmt === 3 || t.fmt === 4 || prim.some(v => v !== 255))) {
                    const k = prim.join();
                    if (!e.tints.has(k)) { e.tints.set(k, new Set()); grew = true; }
                    e.tints.get(k).add(at);
                }
            }
        }
        if (grew && activeTab === 'tex') drawTextures();
    }

    /** Everything this model's animations can draw, not only what has played so far (a blink's closed eyes, say). */
    function seedTextures() {
        const R = new C.Rsp(mem), done = new Set();
        R.setState(ACTOR_STATE);
        R.useLighting = false;
        try {
            for (const a of animList) {
                if (a.bankStart) mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(a.bankStart, a.bankEnd), 'animbank');
                const e = C.readAnimEntry(mem, a.entryAddr);
                for (const p of C.readParts(mem, e)) for (const d of ModelExport.partLists(mem, p)) {
                    const addr = mem.u32(e.dlistsAddr + d * 4);
                    if (addr && !done.has(addr)) { done.add(addr); R.run(addr); }
                }
            }
        } finally { if (current && current.bankStart) mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(current.bankStart, current.bankEnd), 'animbank'); }
        noteTextures(R.batches, mem);
    }

    window.eltaleSeen = () => [...seenTex.values()].map(e => { const img = ModelExport.tileImage(e.tex); return { rom: e.rom, pal: e.tex.fmt === 2 ? e.pal : -1, fmt: FORMAT[e.tex.fmt], siz: 4 << e.tex.siz, w: img.w, h: img.h, file: e.file && e.file.path, whole: e.whole }; });     // for the tests
    const stemOf = () => (source === 'tex' ? (texFolder || 'textures').replaceAll('/', '_') : fileStem());
    const say = t => { exportNote = t; $('texNote').textContent = t; $('status').textContent = t; };

    function rgbaCanvas(w, h, px) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0);
        return c;
    }
    /** A texture drawn as its file stores it shows as that file; one drawn another way, or with no file, as the tile the game draws. */
    function entryCanvas(e) {
        if (e.file && e.whole) return rgbaCanvas(e.file.w, e.file.h, TT.decode(rom, e.file));
        const img = ModelExport.tileImage(e.tex);
        return rgbaCanvas(img.w, img.h, img.px);
    }

    function drawTextures() {
        const grid = $('texGrid');
        grid.textContent = '';
        $('exportAll').textContent = source === 'tex' ? 'Export this folder' : 'Export all (' + seenTex.size + ')';
        $('exportAll').disabled = source !== 'tex' && !seenTex.size;
        if (source === 'tex') { $('texHint').textContent = selRow ? '' : 'Select a texture.'; drawTexDetail(); return; }
        $('texHint').textContent = (mapView ? seenTex.size + ' textures are drawn in this room as shown. ' : seenTex.size + ' textures are drawn by this model. ') + 'Select one to save or replace it. An orange border marks a replaced texture.';
        for (const [key, e] of seenTex) {
            const c = entryCanvas(e);
            c.className = (selTex === key ? 'sel' : '') + (e.file && mod.edited.has(e.file) ? ' edited' : '');
            c.title = (e.file ? e.file.path.slice('assets/'.length) + ': ' : '') + FORMAT[e.tex.fmt] + (4 << e.tex.siz);
            c.onclick = () => { selTex = key; selRow = e.file; drawTextures(); };
            c.ondragover = ev => ev.preventDefault();
            c.ondrop = ev => dropOnto(ev, e.file);
            grid.append(c);
        }
        drawTexDetail();
    }

    function dropOnto(ev, row) {
        ev.preventDefault();
        ev.stopPropagation();
        const f = ev.dataTransfer.files[0];
        if (f && row && row.kind === 'texture') f.arrayBuffer().then(b => replaceTexture(row, new Uint8Array(b), f.name));
    }

    function drawTexDetail() {
        const box = $('texPreview');
        box.textContent = '';
        const e = source === 'tex' ? (selRow ? { file: selRow, whole: true } : null) : seenTex.get(selTex);
        if (!e) return;
        box.append(entryCanvas(e));
        const info = document.createElement('dl');
        const add = (k, v) => { const t = document.createElement('dt'); t.textContent = k; const d = document.createElement('dd'); d.textContent = v; info.append(t, d); };
        const R = e.file, img = e.tex ? ModelExport.tileImage(e.tex) : null;
        if (R) {
            add('File', R.path);
            add('Size', R.w + ' × ' + R.h);
            add('Format', R.conv);
            if (R.palette) { const P = TT.record(R.palette); add('Palette', P ? P.path : R.palette); }
            if (R.kind === 'palette') add('Colours', R.colours);
            add('ROM', hex(R.rom));
            const owners = TT.index.owners(R.id);
            if (owners.length) add('Used by', owners.length > 1 ? owners.length + ': ' + EltaleIndex.listed(owners.map(EltaleIndex.label), 8) : EltaleIndex.label(owners[0]));
            else if (R.users) add('Read by', R.users);
            if (img && !e.whole) {
                add('Drawn here as', FORMAT[e.tex.fmt] + (4 << e.tex.siz) + ', ' + e.tex.data.tileW + ' × ' + e.tex.data.tileH + (e.offset ? ', from ' + hex(R.rom + e.offset) : '') + (R.fmt === 'CI' && R.pal !== e.pal ? ', on another palette' : ''));
                add('Note', 'The game draws these bytes differently from how the file stores them. An edit to the file appears here as the game interprets these bytes, which may not resemble your PNG.');
            }
        } else {
            add('Size', img.w + ' × ' + img.h);
            add('Format', FORMAT[e.tex.fmt] + (4 << e.tex.siz));
            add('ROM', e.rom >= 0 ? hex(e.rom) : 'none: generated at run time');
            add('Note', e.rom >= 0 ? 'No texture file in the decompilation contains these bytes, so there is nothing to replace.' : 'The game generates this image at run time, so there is no file to replace.');
        }
        box.append(info);
        if (R) {
            const far = wholeReach(R);
            for (const line of far.lines) { const p = document.createElement('p'); p.className = 'hint reach'; p.textContent = line; box.append(p); }
            box.append(...allNames(far.everyone));
        }
        const row = document.createElement('div');
        row.className = 'btnrow';
        const btn = (label, fn, off, title) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; b.disabled = !!off; if (title) b.title = title; row.append(b); return b; };
        btn(R && R.kind === 'palette' ? 'Save this palette' : 'Save this texture', async () => {
            if (R) save(await TT.filePng(rom, R), R.file, 'image/png');
            else { const img = ModelExport.tileImage(e.tex); save(ModelExport.encodePng(img.w, img.h, img.px), 'tex_' + e.tex.data.hash.toString(16) + '.png', 'image/png'); }
        });
        const canReplace = R && R.kind === 'texture';
        btn('Replace…', () => { replaceFor = R; $('replaceInput').value = ''; $('replaceInput').click(); }, !canReplace,
            canReplace ? 'Choose a PNG of the same size. A copy is kept in your working folder, or in this browser if you have not chosen one; your own file stays where it is.'
                : R ? 'A palette\u2019s colours are changed in the decompilation, not here' : 'No texture file holds these bytes, so there is nothing to replace');
        if (R && mod.edited.has(R)) btn('Undo replace', () => undoReplace(R));
        box.append(row);
        if (R && (R.fmt === 'I' || R.fmt === 'IA')) {
            const p = document.createElement('p');
            p.className = 'hint';
            p.textContent = 'This greyscale texture stores only brightness' + (R.fmt === 'IA' ? ' and transparency' : '') + ', so a replacement keeps only the brightness' + (R.fmt === 'IA' ? ' and transparency' : '') + ' of your PNG. '
                + (e.tints && e.tints.size ? 'The game supplies its colour while drawing it, from the colour commands in the display list. You can change those colours below:'
                    : source === 'tex' ? 'Its colour comes from the display lists that draw it: open it from a model that uses it to change that colour.'
                        : 'Its colour here does not come from a colour command that Asset Explorer can change, for example because the game sets it while running.');
            box.append(p);
        } else if (R && e.tints && e.tints.size) {
            const p = document.createElement('p');
            p.className = 'hint';
            p.textContent = 'The game multiplies this texture by the colours below while drawing it. They come from colour commands in the display list, and you can change them here:';
            box.append(p);
        }
        if (e.tints) for (const [k, places] of e.tints) box.append(tintRow(k, places));
    }

    const toHex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
    const span = t => Array.from({ length: t.size }, (_, i) => t.rom + i);
    /** What a change anywhere in this file could reach beyond it, in words. */
    const wholeReach = t => TT.index.consequences(TT.index.reach(span(t)), t.id);

    /** The whole lists behind "and 103 more", each folded up. */
    function allNames(everyone) {
        return everyone.map(({ title, names }) => {
            const d = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('p');
            d.className = 'everyone'; s.textContent = title; p.textContent = names.join(', ');
            d.append(s, p);
            return d;
        });
    }

    let asking = null;          // the open question's answer
    /** Whether a question is open: nothing new is begun over it, or what it is about would be lost. */
    const busy = () => { if (!asking) return false; say('Answer the open dialog first.'); return true; };

    /** A question in the page, before anything is done: true if the person goes on. Without `go`, only something to read. */
    function ask(title, lines, go, everyone = []) {
        return new Promise(done => {
            const box = $('ask'), list = $('askLines');
            $('askTitle').textContent = title;
            list.textContent = '';
            for (const l of lines) { const li = document.createElement('li'); li.textContent = l; list.append(li); }
            $('askNames').replaceChildren(...allNames(everyone));
            $('askGo').hidden = !go; $('askGo').textContent = go || '';
            $('askNo').textContent = go ? 'Cancel' : 'Close';
            if (asking) asking(false);
            const end = yes => { box.hidden = true; asking = null; removeEventListener('keydown', key, true); done(yes); };
            // the keys stay in the question: no other button, no flying behind it
            const key = e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); end(false); return; }
                if (e.key !== 'Tab') return;
                const all = [...box.querySelectorAll('button:not([hidden]), summary')], i = all.indexOf(document.activeElement);
                e.preventDefault();
                all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
            };
            asking = end;
            addEventListener('keydown', key, true);
            $('askGo').onclick = () => end(true);
            $('askNo').onclick = () => end(false);
            box.onclick = e => { if (e.target === box) end(false); };
            box.hidden = false;
            box.firstElementChild.scrollTop = 0;
            $('askNo').focus({ preventScroll: true });
        });
    }

    /** What a colour reaches: everybody its list belongs to, and what else it colours on this model or in this room. */
    function colourReach(found, places) {
        const owners = new Map(), pictures = new Set(), lines = [];
        for (const f of found) for (const e of TT.index.owners(f.list.id)) owners.set(EltaleIndex.keyOf(e), e);
        let bare = false;
        for (const p of places) { const u = primUse.get(p); if (u) { for (const k of u.pictures) pictures.add(k); bare = bare || u.bare; } }
        if (owners.size > 1) lines.push(`Used by ${owners.size}: ${EltaleIndex.listed([...owners.values()].map(EltaleIndex.label))}. The change appears on all of them.`);
        const also = [pictures.size > 1 ? `${pictures.size - 1} other texture${pictures.size > 2 ? 's' : ''}` : '', bare ? 'surfaces without a texture' : ''].filter(Boolean);
        if (also.length) lines.push(`In this view, the same colour command also colours ${also.join(' and ')}.`);
        const names = [...owners.values()].map(EltaleIndex.label);
        return { lines, everyone: names.length > 4 ? [{ title: `All ${names.length} that use it`, names }] : [] };
    }

    function tintRow(key, places) {
        const row = document.createElement('div'), pick = document.createElement('input'), label = document.createElement('span'), rgb = key.split(',').map(Number);
        const all = [...places], list = all.map(p => TT.colours.find(p)).filter(Boolean), changed = list.filter(f => mod.colours.has(f.key)), { lines: reach, everyone } = colourReach(list, all);
        row.className = 'tintrow' + (changed.length ? ' changed' : '');
        pick.type = 'color';
        pick.value = toHex(rgb);
        // one that stands in no list the decompilation holds has no name to change it by
        pick.disabled = list.length < all.length;
        pick.title = pick.disabled ? 'The decompilation\u2019s index does not record which display list sets this colour in this ROM, so it cannot be changed here' : 'The colour this texture is drawn in. Click to choose a different colour';
        label.textContent = rgb.join(', ') + (changed.length ? ' (changed)' : '');
        pick.onchange = async () => {
            const v = parseInt(pick.value.slice(1), 16), to = [v >> 16 & 255, v >> 8 & 255, v & 255];
            if (busy()) { pick.value = toHex(rgb); return; }
            if (mod.locked) { pick.value = toHex(rgb); await ask('Colours cannot be changed at the moment', [mod.locked + '.'], null); return; }
            if (reach.length && !await ask('Change this colour?', reach, 'Change it', everyone)) { pick.value = toHex(rgb); return; }
            for (const f of list) {
                const was = TT.colours.place(f.key).now;
                if (EltaleColours.same(was, to)) mod.colours.delete(f.key); else mod.colours.set(f.key, { was, to });
            }
            await saveColours();
        };
        row.append(pick, label);
        if (changed.length) {
            const undo = document.createElement('button');
            undo.textContent = 'Undo';
            undo.onclick = async () => { for (const f of list) mod.colours.delete(f.key); await saveColours(); };
            row.append(undo);
        }
        for (const line of reach) { const p = document.createElement('p'); p.className = 'hint reach'; p.textContent = line; row.append(p); }
        row.append(...allNames(everyone));
        return row;
    }
    async function saveColours() {
        if (mod.locked) return;             // a file that can't be read is not written over
        await work.setColours(EltaleColours.Colours.write(mod.colours, mod.unread));
        await refreshEdits();
    }

    /** Colours this browser kept go into the folder once one is chosen: the folder's own count where both name one, and a file that can't be read is left alone. */
    async function takeBrowserColours() {
        const mine = await work.browserColours().catch(() => null);
        if (!mine) return;
        const a = TT.colours.read(mine);
        if (a.colours.size + a.unread.size) {
            const theirs = await work.getColours(), b = TT.colours.read(theirs);
            if (b.locked) return;
            await work.setColours(TT.colours.combine(mine, theirs));
        }
        await work.dropBrowserColours();
    }

    /** The folders a search finds, by name: by folder, file, ROM offset, identity or whom they belong to. What lives in a thing's own folder is found by the thing. */
    function foldersFor(q) {
        const folders = new Map(), things = q ? TT.index.things.filter(e => e.folder && EltaleIndex.matches(q, [EltaleIndex.label(e), e.name && e.name.ja, e.game && e.game.constant])).map(e => e.folder.replace(/^assets\//, '')) : [];
        for (const t of TT.records) {
            if (!folders.has(t.folder)) folders.set(t.folder, { name: t.folder, rows: [], hit: !q || things.includes(t.folder) || EltaleIndex.matches(q, [], [t.folder]) });
            const f = folders.get(t.folder);
            f.rows.push(t);
            if (!f.hit && EltaleIndex.matches(q, [t.file, t.users, /\d/.test(q) && t.id, /\d/.test(q) && TT.hex6(t.rom)], [t.folder])) f.hit = true;
        }
        return [...folders.values()].filter(f => f.hit).sort((a, b) => (a.name < b.name ? -1 : 1));
    }

    function buildFolderList(box, q) {
        let head = null;
        const found = foldersFor(q);
        if (!found.length) { const p = document.createElement('p'); p.className = 'hint'; p.style.padding = '8px 12px'; p.textContent = 'Nothing matches that search.'; box.append(p); }
        for (const f of found) {
            const name = f.name;
            const top = name.split('/').slice(0, 2).join('/');
            if (top !== head) {
                head = top;
                const h = document.createElement('div');
                h.className = 'group';
                h.textContent = top;
                box.append(h);
            }
            const d = document.createElement('div');
            d.className = 'row' + (name === texFolder ? ' sel' : '');
            const label = document.createElement('span');
            label.textContent = name.length > top.length ? name.slice(top.length + 1) : name.split('/').pop();
            const n = document.createElement('em');
            n.textContent = f.rows.length;
            d.append(label, n);
            d.onclick = () => openFolder(name);
            box.append(d);
        }
    }

    function chooseTextures(query = '') {
        source = 'tex';
        model = null; mapView = null; chosen = null;
        $('labels').textContent = '';
        document.body.classList.remove('map-mode');
        document.body.classList.add('tex-mode');
        for (const b of $('leftTabs').children) b.classList.toggle('on', b.dataset.side === 'textures');
        $('modelFilter').placeholder = 'Search textures';
        $('modelFilter').value = query; labelFilter = query;
        $('listTitle').textContent = 'Textures';
        animQuery = ''; $('animFilter').value = '';
        if (activeTab !== 'edits') setTab('tex');
        const found = foldersFor(query);
        openFolder(!query && texFolder ? texFolder : found.length ? found[0].name : TT.records[0].folder);
    }

    function openFolder(name) {
        texFolder = name;
        buildModelList();
        const rows = TT.records.filter(t => t.folder === name), list = $('anims'), cells = $('texCells');
        if (!selRow || selRow.folder !== name) selRow = null;
        list.textContent = ''; cells.textContent = '';
        $('animCount').textContent = rows.length;
        for (const t of rows) {
            const d = document.createElement('div');
            d.textContent = t.file + ' · ' + t.w + '×' + t.h;
            d.dataset.path = t.path;
            d.className = t === selRow ? 'sel' : '';
            d.onclick = () => selectRow(t);
            list.append(d);
            const fig = document.createElement('figure');
            fig.dataset.path = t.path;
            fig.className = t === selRow ? 'sel' : '';
            const c = rgbaCanvas(t.w, t.h, TT.decode(rom, t));
            if (mod.edited.has(t)) c.classList.add('edited');
            const cap = document.createElement('figcaption');
            cap.textContent = t.file.replace(/\.[a-z0-9]+\.png$/, '') + ' ' + t.w + '×' + t.h;
            c.title = t.path.slice('assets/'.length);
            fig.append(c, cap);
            fig.onclick = () => selectRow(t);
            fig.ondragover = ev => ev.preventDefault();
            fig.ondrop = ev => dropOnto(ev, t);
            cells.append(fig);
        }
        filterAnimList();
        $('exportFolder').textContent = 'Export this folder (' + rows.length + ')';
        $('status').textContent = 'Textures · ' + name + ' · ' + rows.length + ' files';
        drawTextures();
    }

    function selectRow(t) {
        selRow = t;
        for (const d of $('anims').children) d.classList.toggle('sel', d.dataset.path === t.path);
        for (const f of $('texCells').children) f.classList.toggle('sel', f.dataset.path === t.path);
        if (activeTab !== 'tex') setTab('tex'); else drawTextures();
    }

    // ---- replacing: the file goes in the working folder at its path in the decompilation, so yours can be called anything
    const importer = () => {
        const strict = $('optStrict').checked, allCopies = $('optCopies').checked, k = +strict + ',' + +allCopies;
        return mod.importers[k] || (mod.importers[k] = new TT.Importer(origRom, { strict, allCopies }));
    };

    async function replaceTexture(row, bytes, label) {
        if (busy()) return;
        let img;
        try { img = await TT.readPng(bytes); }
        catch (e) { say(label + ': ' + e.message + '. Nothing changed.'); return; }
        if (img.w !== row.w || img.h !== row.h) { say(`${label} is ${img.w} × ${img.h}; this texture must remain ${row.w} × ${row.h}. Nothing was changed.`); return; }
        // what it really changes, before it does: who else shows this picture, and which others share its bytes
        const r = await importer().run([{ path: row.path, bytes }]);
        if (r.rom) {
            const { lines, ask: first, everyone } = TT.index.consequences(TT.index.reach([...r.writes].filter(([k, [, v]]) => v !== origRom[k]).map(([k]) => k)), row.id);
            if (first && !await ask('Replace ' + row.file + '?', lines, 'Replace it', everyone)) { say('Nothing changed.'); return; }
        }
        await work.put(row.path, bytes);
        await refreshEdits();
        say('Replaced ' + row.path.slice('assets/'.length));
    }

    /** Whether two PNGs hold the same picture (the same content, however they were compressed). */
    async function samePicture(a, b) {
        if (a.length === b.length && a.every((v, i) => v === b[i])) return true;
        try {
            const x = await TT.readPng(a), y = await TT.readPng(b);
            const eq = (p, q) => (!p && !q) || (p && q && p.length === q.length && p.every((v, i) => v === q[i]));
            return x.w === y.w && x.h === y.h && x.type === y.type && x.depth === y.depth && eq(x.plte, y.plte) && eq(x.trns, y.trns) && eq(x.samples, y.samples);
        } catch (e) { return false; }
    }
    /** The file of the game that an edit in the working folder is, or null (the Edits tab lists why). */
    const fileOf = f => { try { return importer().find(f.path); } catch (e) { return null; } };
    /** Takes out the file that Replace keeps for this texture, at its own path; another file of the folder that is the same texture stays, and is named. */
    async function undoReplace(row) {
        const own = mod.files.find(f => f.path === row.path), others = mod.files.filter(f => f !== own && fileOf(f) === row);
        if (own) await work.remove(own.path);
        await refreshEdits();
        const there = others.map(f => f.path).join(', ');
        say(!others.length ? 'Restored the original: ' + row.path.slice('assets/'.length)
            : own ? `Removed ${row.path.slice('assets/'.length)}. ${there} in your folder replaces the same texture and was not changed.`
            : `Nothing was removed: the edit of this texture is ${there}, a file you placed in your folder. Move or delete that file to undo the edit.`);
    }

    /** Read the working folder, work out the ROM it makes, and show it. */
    async function refreshEdits() {
        if (!rom) return;
        mod.files = await work.list();
        if (work.dir) await takeBrowserColours();
        mod.raw = await work.getColours();
        const read = TT.colours.read(mod.raw);
        mod.colours = read.colours; mod.unread = read.unread; mod.locked = read.locked || '';
        mod.stamps = mod.files.map(f => f.path + '=' + f.stamp).sort().join() + JSON.stringify(mod.raw);
        mod.result = mod.files.length || mod.colours.size || read.refused.length ? await importer().run(mod.files, mod.raw) : null;
        mod.edited = new Set(mod.files.map(fileOf).filter(Boolean));
        const target = $('optPreview').checked && mod.result && mod.result.rom ? mod.result.rom : origRom;
        let differs = false;
        for (let i = 0; i < target.length; i++) if (target[i] !== rom[i]) { differs = true; break; }
        if (differs) { rom.set(target); refreshView(); }
        else if (activeTab === 'tex') drawTextures();
        if (activeTab === 'tex') drawTextures();
        if (source === 'tex' && texFolder) openFolder(texFolder);
        updateEdits();
    }

    /** The same view again from the changed bytes: same camera, same frame, same room. */
    function refreshView() {
        mainRsp = new C.Rsp(mainMem);
        mainRsp.setState(ACTOR_STATE);
        mainRsp.useLighting = $('tLight').classList.contains('on');
        if (mem === mainMem) rsp = mainRsp;
        if (source === 'tex' || !chosen) return;
        const keep = { cam: { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, target: cam.target.slice() }, frame, total, roomIso, dlIso, selBone, selTex, selRow };
        const query = animQuery, was = playing, room_ = mapView && mapView.room.index;
        selectModel(chosen);
        animQuery = query; $('animFilter').value = query; filterAnimList();
        frame = keep.frame; total = keep.total; dlIso = keep.dlIso; selBone = keep.selBone;
        if (mapView) {
            if (keep.roomIso) {
                roomIso = keep.roomIso.actor ? { kind: 'actor', actor: mapView.actors.find(A => A.addr === keep.roomIso.actor.addr && A.x === keep.roomIso.actor.x) } : keep.roomIso;
                compileRoom();
            }
        } else setPlaying(was);
        Object.assign(cam, keep.cam);
        wantFrame = false;
        selTex = keep.selTex; selRow = keep.selRow;
        refreshPanels();
    }

    function updateEdits() {
        const n = mod.files.length + mod.colours.size + mod.unread.size + (mod.locked ? 1 : 0), r = mod.result, stopped = !!(r && r.refused && r.refused.length);
        $('tabEdits').textContent = n ? 'Edits (' + n + ')' : 'Edits';
        for (const id of ['buildTop', 'buildRom', 'saveSource']) $(id).disabled = !n || stopped;
        $('buildTop').textContent = n ? 'Build ROM (' + n + ')' : 'Build ROM';
        $('saveReport').disabled = !(r && r.lines);
        $('workInfo').textContent = work.dir ? 'Using “' + work.label + '”. Your changes are stored in its edits folder: each changed file at its path, where you can continue editing it, and colours.json. Exports are written to its export folder and new ROMs to its build folder.'
            : work.waiting ? 'The browser needs your permission again to use “' + work.label + '”.'
            : work.canChoose ? 'Your edits are stored in this browser. Choose a folder to store them as files on your computer.'
            : 'Your edits are stored in this browser. This browser cannot open a folder, so exports and new ROMs are downloaded.';
        $('workChoose').hidden = !work.canChoose;
        $('workChoose').textContent = work.dir ? 'Choose another' : 'Choose folder';
        $('workReconnect').hidden = !work.waiting;
        $('workLeave').hidden = !work.dir && !work.waiting;
        const list = $('editList');
        list.textContent = '';
        for (const f of mod.files.slice().sort((a, b) => (a.path < b.path ? -1 : 1))) {
            const d = document.createElement('div'), s = document.createElement('span'), x = document.createElement('button');
            const t = fileOf(f);
            s.textContent = t ? t.path.slice('assets/'.length) : f.path; s.title = f.path;
            x.textContent = '×'; x.title = 'Remove this edit';
            x.onclick = async ev => { ev.stopPropagation(); await work.remove(f.path); await refreshEdits(); };
            d.append(s, x);
            if (t) d.onclick = () => { chooseTextures(); openFolder(t.folder); selectRow(t); };
            list.append(d);
        }
        const colourLine = (text, title, drop) => {
            const d = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button');
            s.textContent = text; s.title = title;
            b.textContent = '×'; b.title = 'Remove this edit';
            b.onclick = async ev => { ev.stopPropagation(); drop(); await saveColours(); };
            d.append(s, b);
            list.append(d);
        };
        for (const [k, c] of [...mod.colours].sort(([a], [b]) => (a < b ? -1 : 1))) {
            const f = TT.index.file(k.split(':')[0]), path = f ? TT.colours.name(f) : k;
            colourLine(`colour ${+k.split(':')[1] + 1} in display list ${path.split('/').slice(-2).join('/').replace('.gfx.inc.c', '')}: ${c.to.join(', ')}`, `${path}, was ${c.was.join(', ')}`, () => mod.colours.delete(k));
        }
        for (const [k, v] of mod.unread) colourLine(`a colour change that cannot be read: ${k}`, JSON.stringify(v), () => mod.unread.delete(k));
        const far = r && r.done ? r.done.filter(d => TT.index.consequences(TT.index.reach(d.keys), d.t.id).ask).length : 0;
        if (far) { const p = document.createElement('p'); p.className = 'hint reach'; p.id = 'farNote'; p.textContent = `${far} of these ${far === 1 ? 'affects' : 'affect'} more than one model or texture; the report below lists them.`; list.append(p); }
        if (!n) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'No edits yet. Select a texture in the Textures tab and press Replace, or drop a PNG onto it.'; list.append(p); }
        const notAdded = mod.notAdded || [];       // what the last Add refused, until the next Add
        $('editNote').textContent = stopped ? 'A ROM cannot be built until these problems are fixed:\n' + r.refused.join('\n')
            : notAdded.length ? 'Not added:\n' + notAdded.slice(0, 40).join('\n') + (notAdded.length > 40 ? '\n…and ' + (notAdded.length - 40) + ' more' : '') : '';
        $('report').textContent = r && r.lines ? r.lines.join('\n') : '';
    }

    async function chooseFolder() {
        const h = new URLSearchParams(location.search).get('opfs') ? await navigator.storage.getDirectory() : await showDirectoryPicker({ mode: 'readwrite', id: 'eltale-work' });
        await work.use(h);
        await refreshEdits();
    }

    /** Export all: to the working folder if there can be one, else as a zip. */
    async function exportEntries(rows, folderName, whole) {
        const noPicker = new URLSearchParams(location.search).get('nopicker');
        if (!work.dir && work.waiting && !noPicker) { try { await work.reconnect(); } catch (e) { /* asks below */ } }
        if (!work.dir && work.canChoose && !noPicker) {
            // No folder, for whatever reason, still gets the export: a cancel or a refusal falls through to the zip below.
            try { await chooseFolder(); } catch (e) { console.warn('No working folder:', e.name); }
        }
        const files = [];
        // Always the original files, at their paths: what you replaced is already in the working folder's edits.
        if (whole) files.push(...await TT.exportAll(origRom, async (i, n) => { say('Exporting ' + i + ' of ' + n + '…'); await new Promise(r => setTimeout(r, 0)); }));
        else for (const t of rows) files.push([t.path, await TT.filePng(origRom, t)]);
        if (work.dir) {
            // a file already in export/ that differs from the game's may be someone's edit: it is left as it is
            let kept = 0, wrote = 0;
            for (let i = 0; i < files.length; i++) {
                const [path, bytes] = files[i], there = await work.readOut('export/' + path);
                if (there && !(await samePicture(there, bytes))) kept++;
                else { await work.writeOut('export/' + path, bytes); wrote++; }
                if (i % 40 === 0) say('Writing ' + i + ' of ' + files.length + '…');
            }
            say('Wrote ' + wrote + ' files to ' + work.label + '/export' + (kept ? '. ' + (kept > 1 ? kept + ' files there differ' : '1 file there differs') + ' from the original and ' + (kept > 1 ? 'were' : 'was') + ' not overwritten. To use edited files, add them with Replace or Add a folder.' : ''));
        } else {
            save(ModelExport.makeZip(files), folderName + '.zip', 'application/zip');
            say('Saved ' + folderName + '.zip (' + files.length + ' files)');
        }
    }

    const some = far => (far.length > 12 ? [...far.slice(0, 12), `and ${far.length - 12} more, each listed in the build report once added`] : far);
    /** Edited files at the paths Export gave them: a folder, a zip, or a few PNGs, and the colours.json of someone's edits. Only real changes are kept. */
    async function addFiles(files) {
        if (busy()) return;
        const all = [];
        for (const f of files) {
            if (f.path.toLowerCase().endsWith('.zip')) {
                try { all.push(...await TT.readZip(f.bytes)); } catch (e) { say(f.path + ': ' + e.message); return; }
            } else all.push(f);
        }
        const bad = [], good = [], far = [], colourFiles = [];
        let kept = 0, same = 0;
        mod.notAdded = [];
        for (const f of all) {
            const path = f.path.replaceAll('\\', '/'), name = path.slice(path.lastIndexOf('/') + 1);
            if (name === EltaleColours.FILE) {
                try { colourFiles.push(JSON.parse(new TextDecoder().decode(f.bytes))); } catch (e) { bad.push(path + ': it cannot be read (' + e.message + ')'); }
                continue;
            }
            if (!name.toLowerCase().endsWith('.png')) continue;
            try {
                const row = importer().find(path), r = importer().encode(row, await TT.readPng(f.bytes));
                if (!r.changes.size) { same++; continue; }
                if (good.some(([t]) => t === row)) { bad.push(path + ': another file in this selection replaces the same texture; only one can be used'); continue; }
                good.push([row, f.bytes]);
                const c = TT.index.consequences(TT.index.reach(importer().targets(row, r.changes).keys()), row.id);
                if (c.ask) far.push(row.path.slice('assets/'.length) + ': ' + c.lines.join(' '));
            } catch (e) { bad.push(path + ': ' + e.message); }
        }
        const theirs = colourFiles.map(c => TT.colours.read(c));
        for (const t of theirs) bad.push(...t.refused.map(x => 'added ' + x));
        const colourCount = theirs.reduce((n, t) => n + t.colours.size, 0);
        if (colourCount && mod.locked) { bad.push(`The colours of the added ${EltaleColours.FILE} were not applied: ${mod.locked}`); theirs.length = 0; }
        if (far.length && !await ask(`${far.length} of these ${good.length} files affect more than one model or texture`, some(far), 'Add them all')) { say('Nothing added.'); return; }
        for (const [row, bytes] of good) { await work.put(row.path, bytes); kept++; }
        let colours = 0;
        for (const t of theirs) if (t.colours.size && !t.locked) { for (const [k, v] of t.colours) mod.colours.set(k, v); colours += t.colours.size; }
        if (colours) await work.setColours(EltaleColours.Colours.write(mod.colours, mod.unread));
        await refreshEdits();
        mod.notAdded = bad;
        updateEdits();
        say('Added ' + kept + (kept === 1 ? ' file' : ' files') + (colours ? ' and ' + colours + (colours === 1 ? ' colour' : ' colours') : '') + (same ? '; skipped ' + same + ' unchanged' : '') + (bad.length ? '; rejected ' + bad.length : '') + '.');
        setTab('edits');
    }

    const romStem = () => ($('romStem').value.trim().replace(/\.z64$/i, '').replace(/[\\/:*?"<>|]/g, '_')) || 'my_mod';
    async function buildRom() {
        await refreshEdits();
        const r = mod.result;
        if (r && r.none) { setTab('edits'); say('These edits change nothing: the ROM already contains them.'); return; }
        if (!r || !r.rom) { setTab('edits'); return; }
        const stem = romStem(), text = r.lines.join('\n') + '\n';
        if (work.dir) {
            await work.writeOut('build/' + stem + '.z64', r.rom);
            await work.writeOut('build/' + stem + '.z64.report.txt', new TextEncoder().encode(text));
            say('Built ' + work.label + '/build/' + stem + '.z64');
        } else {
            save(r.rom, stem + '.z64', 'application/octet-stream');
            say('Built ' + stem + '.z64');
        }
        setTab('edits');
    }

    /** Save for the decompilation: the edits in the form that the decompilation keeps, for python/apply_to_decomp.py. */
    async function saveForDecomp() {
        await refreshEdits();
        const r = mod.result;
        if (r && r.none) { setTab('edits'); say('These edits change nothing: the ROM already contains them.'); return; }
        if (!r || !r.rom) { setTab('edits'); return; }
        const s = await DecompEdits.collect(TT, origRom, r, $('version').textContent), n = s.pictures.length, c = s.colours.length;
        const what = [n ? `${n} texture${n > 1 ? 's' : ''}` : '', c ? `${c} colour${c > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and '), left = s.left.map(l => `${l.what}: ${l.why}.`);
        setTab('edits');
        if (!n && !c) { await ask('None of these edits can be transferred to the decompilation', left.length ? left : ['These edits change nothing.'], null); return; }
        if (left.length && !await ask(`${what} can be transferred to the decompilation. These cannot, so make them there by hand:`, left, 'Save the rest')) { say('Nothing saved.'); return; }
        const name = romStem() + '_for_the_decompilation.zip', zip = ModelExport.makeZip(s.files);
        if (work.dir) { await work.writeOut('for_the_decompilation/' + name, zip); say(`Saved ${what} as ${work.label}/for_the_decompilation/${name}. The README in the zip explains how to apply them to your clone of the decompilation.`); }
        else { save(zip, name, 'application/zip'); say(`Saved ${what} as ${name}. The README in the zip explains how to apply them to your clone of the decompilation.`); }
    }

    // ---- camera (a right-handed y-up world, as the game's)
    /** Column-major matrices: a after b. */
    function mul4(a, b) {
        const o = new Float32Array(16);
        for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        return o;
    }
    /** Where a view-projection's camera is: the one point with clip x, y and w all zero. */
    function eyeOf(m) {
        const row = i => [m[i], m[4 + i], m[8 + i], -m[12 + i]], [a, b, c] = [row(0), row(1), row(3)];
        const det = (p, q, r) => p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
        const d = det(a, b, c), col = (v, i) => { const w = v.slice(0, 3); w[i] = v[3]; return w; };
        return [0, 1, 2].map(i => det(col(a, i), col(b, i), col(c, i)) / d);
    }
    /** The viewer's camera through the game's own near and far planes (15, 2400, the default camera setup's), for fog. */
    function gameClip() {
        const n = 15, f = 2400;
        return mul4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0], lastView);
    }

    /** With wide: a narrower picture still shows all the width a window of that shape shows. */
    function viewProj(aspect, wide) {
        const cp = Math.cos(cam.pitch), eye = [
            cam.target[0] + cam.dist * cp * Math.sin(cam.yaw),
            cam.target[1] + cam.dist * Math.sin(cam.pitch),
            cam.target[2] + cam.dist * cp * Math.cos(cam.yaw),
        ];
        const norm = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const f = norm([cam.target[0] - eye[0], cam.target[1] - eye[1], cam.target[2] - eye[2]]);
        const s = norm(cross(f, [0, 1, 0])), u = cross(s, f);
        const fov = FOV, t = 1 / Math.tan(fov / 2) * (wide && aspect < wide ? aspect / wide : 1), n = Math.max(1, cam.dist / 100), ff = cam.dist * 30 + 2000;
        const V = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1];
        lastView = V;
        const P = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (ff + n) / (n - ff), -1, 0, 0, 2 * ff * n / (n - ff), 0];
        const o = new Float32Array(16);
        for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
            o[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
        }
        return o;
    }
    const FOV = 35 * Math.PI / 180;
    const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

    function poseAndRun() {
        const actor = testActor || C.buildActorMatrix(0, 0, 0, 1, 0, 0, 0);
        const pose = C.posePart(mem, model, actor, frame, total, inPlace ? 1 : 0);
        rsp.reset();
        rsp.setState(ACTOR_STATE);
        if (testLights) rsp.lights = testLights;
        if (testLook) { rsp.lookX = testLook.slice(0, 3); rsp.lookY = testLook.slice(3, 6); }
        else { const m = viewProj(1); rsp.lookX = unit([m[0], m[4], m[8]]); rsp.lookY = unit([m[1], m[5], m[9]]); }
        for (const p of pose) {
            rsp.mtx = p.mtx;
            if (dlIso === null) { if (p.dl) rsp.run(p.dl); continue; }
            // One list alone: the others still run for the state they leave, drawing nothing. A part that switches lists shows the chosen one.
            const lists = ModelExport.partLists(mem, model.parts[p.index]);
            if (lists.includes(dlIso) && dlTable[dlIso]) { rsp.run(dlTable[dlIso]); continue; }
            rsp.mute = true;
            if (p.dl) rsp.run(p.dl);
            rsp.mute = false;
        }
        return pose;
    }

    /** Fit the camera to the geometry drawn this frame. */
    function frameModel() { frameBatches(rsp.batches); }

    function frameBatches(batches) {
        let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const b of batches) {
            for (let i = 0; i < b.data.length; i += 9) {
                for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], b.data[i + c]); hi[c] = Math.max(hi[c], b.data[i + c]); }
            }
        }
        if (lo[0] === Infinity) return;
        cam.target = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        const r = Math.max(1, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
        const aspect = Math.max(0.2, Math.min(1, renderer.canvas.width / renderer.canvas.height));
        cam.dist = 1.02 * r / Math.sin(FOV / 2) / aspect;
    }

    function render() {
        if (testFrame) {
            renderer.resize();
            renderer.begin(testBg || [0.075, 0.09, 0.11]);
            renderer.draw(testFrame, testVP);
            return;
        }
        if (mapView) { renderMap(); return; }
        if (!model) return;
        const aspect = renderer.resize();
        let pose = poseAndRun();
        if (wantFrame && !testVP) { frameModel(); pose = poseAndRun(); }
        wantFrame = false;
        const vp = testVP || viewProj(aspect);
        renderer.begin(testBg || bgColor, transparent && !testBg ? 0 : 1);
        renderer.fog = null;
        renderer.draw(rsp.batches, vp);
        noteTextures(rsp.batches, mem);
        if (showSkeleton) {
            const pts = [];
            const at = i => { const m = pose.find(p => p.index === i).mtx, q = model.parts[i].pivot; return [q[0] * m[0] + q[1] * m[4] + q[2] * m[8] + m[12], q[0] * m[1] + q[1] * m[5] + q[2] * m[9] + m[13], q[0] * m[2] + q[1] * m[6] + q[2] * m[10] + m[14]]; };
            for (const q of model.parts) {
                if (q.parent === 0) continue;
                const a = at(q.parent - 1), b = at(q.index), hit = q.index === selBone;
                pts.push([a[0], a[1], a[2], hit ? 1 : 1, hit ? 0.2 : 0.82, hit ? 0.8 : 0.2], [b[0], b[1], b[2], hit ? 1 : 0.25, hit ? 0.2 : 0.9, hit ? 0.8 : 1]);
            }
            renderer.lines(pts, vp);
        }
        $('scrub').value = frame;
        $('frameLabel').textContent = 'frame ' + frame + ' / ' + (model.entry.frames - 1);
        const tex = new Set();
        for (const b of rsp.batches) { if (b.material.tex0) tex.add(b.material.tex0.data.hash); if (b.material.tex1) tex.add(b.material.tex1.data.hash); }
        $('status').textContent = (exportNote ? exportNote + ' · ' : '') + chosen.name + ' · animation ' + current.id + ' · ' + rsp.triCount + ' triangles · ' + model.entry.count + ' bones · ' + tex.size + ' textures this frame';
    }

    function setPlaying(on) {
        playing = on;
        $('play').textContent = on ? 'Pause' : 'Play';
    }

    /** n game ticks of AdvanceAnimation. */
    function step(n) {
        const s = { frame, total, ended: false };
        for (let i = 0; i < n && !s.ended; i++) C.advance(s, current.rate, model.entry.frames, loop);
        frame = s.frame; total = s.total;
        if (s.ended) { ended = true; carry = 0; setPlaying(false); }
    }

    function tick(now) {
        requestAnimationFrame(tick);
        if (testFrame) { render(); return; }
        const dt = Math.min(0.25, (now - last) / 1000 || 0);
        last = now;
        if (gifBusy) return;
        if (mapView || model) fly(dt);
        if (mapView) { if (!testVP) mapView.tick += dt * 30; render(); return; }
        if (!model) return;
        if (playing) {
            carry += dt * 30 * speed;            // the game draws at most 30 frames a second
            const whole = Math.floor(carry);
            if (whole > 0) { carry -= whole; step(whole); }
        }
        render();
    }

    // ---- input
    function openFile(file) {
        const r = new FileReader();
        $('err').textContent = 'Reading…';
        r.onload = () => {
            try { loadRom(new Uint8Array(r.result), file.name); $('err').textContent = ''; }
            catch (e) { $('open').classList.remove('hidden'); $('err').textContent = e.message; }
        };
        r.onerror = () => { $('err').textContent = 'Could not read that file.'; };
        r.readAsArrayBuffer(file);
    }
    // each input is emptied once read, so the same file can be chosen again (a refused ROM, then its catalogue, then that ROM)
    $('romInput').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); };
    $('catInput').onchange = async e => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        try {
            const text = await f.text(), body = text.trim().startsWith('{') ? text : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
            let cat;
            try { cat = JSON.parse(body); } catch { throw new Error(f.name + ' is not a catalogue that Asset Explorer can read.'); }
            TT.checkCatalogue(cat);
            loadedCatalogue = cat;
            $('catName').textContent = f.name;
            $('open').classList.remove('hidden');
            $('err').textContent = 'Catalogue loaded: ' + cat.assets.length + ' assets. Now open the ROM from the same build.';
        } catch (err) { $('open').classList.remove('hidden'); $('err').textContent = err.message; }
    };
    addEventListener('dragover', e => { e.preventDefault(); $('open').classList.add('drag'); });
    addEventListener('dragleave', () => $('open').classList.remove('drag'));
    addEventListener('drop', e => {
        e.preventDefault();
        $('open').classList.remove('drag');
        const files = [...e.dataTransfer.files], entries = [...e.dataTransfer.items].map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
        if (!files.length) return;
        // A ROM, whenever one is dropped; with a ROM open, anything else is edited textures.
        if (!rom || (files.length === 1 && /\.(z64|v64|n64)$/i.test(files[0].name))) { openFile(files[0]); return; }
        const walk = async (en, prefix) => {
            if (en.isFile) { const f = await new Promise((ok, no) => en.file(ok, no)); return [{ path: prefix + en.name, bytes: new Uint8Array(await f.arrayBuffer()) }]; }
            const rd = en.createReader(), out = [];
            for (;;) {
                const batch = await new Promise((ok, no) => rd.readEntries(ok, no));
                if (!batch.length) return out;
                for (const c of batch) out.push(...await walk(c, prefix + en.name + '/'));
            }
        };
        const read = entries.some(en => en.isDirectory) ? Promise.all(entries.map(en => walk(en, ''))).then(l => l.flat()) : asFiles(files);
        read.then(addFiles).catch(err => say('The operation failed: ' + err.message));
    });

    const toggle = (id, fn) => { $(id).onclick = () => { const on = $(id).classList.toggle('on'); fn(on); }; };
    toggle('tLight', on => { if (rsp) rsp.useLighting = on; if (mapView) compileRoom(); });
    toggle('tDoors', on => { showDoors = on; });
    toggle('tSky', on => { showSky = on; });
    toggle('tFog', on => { showFog = on; });
    toggle('tActors', on => { showActors = on; if (mapView) mapView.actorTick = -1; });
    toggle('tN64', on => { renderer.n64Depth = on; });
    toggle('tTransparent', on => { transparent = on; document.body.classList.toggle('transparent', on); });
    $('bgColor').oninput = e => { const v = parseInt(e.target.value.slice(1), 16); bgColor = [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
    $('tabs').onclick = e => { if (e.target.dataset.tab) setTab(e.target.dataset.tab); };
    $('animFilter').oninput = e => { animQuery = e.target.value; filterAnimList(); };
    $('stop').onclick = () => { if (!model) return; frame = 0; total = 0; carry = 0; ended = false; setPlaying(false); };
    $('forget').onclick = () => forgetRom();
    $('gifSize').onchange = e => e.target.blur();
    addEventListener('keydown', e => {
        if (/^(INPUT|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
        if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
        keys.add(e.code);
    });
    addEventListener('keyup', e => keys.delete(e.code));
    addEventListener('blur', () => keys.clear());
    toggle('tFilter', on => { renderer.filter = on; });
    toggle('tCull', on => { renderer.cull = on; });
    toggle('tSkel', on => { showSkeleton = on; });
    toggle('tInPlace', on => { inPlace = on; });
    $('helpBtn').onclick = () => { $('help').hidden = false; };
    $('helpClose').onclick = () => { $('help').hidden = true; };
    $('help').onclick = e => { if (e.target === $('help')) $('help').hidden = true; };
    const oops = text => { const s = $('status'); if (s) s.textContent = 'An error occurred: ' + text; };
    addEventListener('error', e => oops(e.message));
    addEventListener('unhandledrejection', e => oops(e.reason && e.reason.message ? e.reason.message : String(e.reason)));
    $('source').onchange = e => { if (rom && !texturesOnly) chooseSource(e.target.value); e.target.blur(); };
    $('leftTabs').onclick = e => {
        const side = e.target.dataset.side;
        if (!rom || !side || (texturesOnly && side !== 'textures')) return;
        if (side === 'textures') chooseTextures();
        else chooseSource(side === 'maps' ? 'map' : modelSource);
    };
    const fail = e => { console.error(e); say('The operation failed: ' + e.message); };
    $('exportAll').onclick = () => {
        const name = stemOf();
        exportEntries(source === 'tex' ? TT.records.filter(t => t.folder === texFolder) : [...new Set([...seenTex.values()].map(e => e.file).filter(Boolean))], name).catch(fail);
    };
    $('exportFolder').onclick = () => exportEntries(TT.records.filter(t => t.folder === texFolder), stemOf()).catch(fail);
    $('exportWhole').onclick = () => exportEntries(null, 'eltale_export', true).catch(fail);
    $('replaceInput').onchange = async e => { const f = e.target.files[0]; if (f && replaceFor) replaceTexture(replaceFor, new Uint8Array(await f.arrayBuffer()), f.name).catch(fail); };
    const asFiles = async list => Promise.all([...list].map(async f => ({ path: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    $('addFiles').onclick = () => { $('addFilesInput').value = ''; $('addFilesInput').click(); };
    $('addFolder').onclick = () => { $('addFolderInput').value = ''; $('addFolderInput').click(); };
    $('addFilesInput').onchange = async e => addFiles(await asFiles(e.target.files)).catch(fail);
    $('addFolderInput').onchange = async e => addFiles(await asFiles(e.target.files)).catch(fail);
    $('buildRom').onclick = () => buildRom().catch(fail);
    $('buildTop').onclick = () => buildRom().catch(fail);
    $('saveSource').onclick = () => saveForDecomp().catch(fail);
    $('saveReport').onclick = () => { if (mod.result && mod.result.lines) save(new TextEncoder().encode(mod.result.lines.join('\n') + '\n'), ($('romStem').value.trim() || 'my_mod') + '.z64.report.txt', 'text/plain'); };
    for (const id of ['optPreview', 'optStrict']) $(id).onchange = () => refreshEdits().catch(fail);
    $('optCopies').onchange = async () => {
        // with edits in already, the tick itself reaches further: the same question, for those that have copies
        if ($('optCopies').checked && origRom && mod.files.length) {
            const r = await importer().run(mod.files, mod.raw), far = (r.done || []).filter(d => d.keys.length > d.changes.size).map(d => [d, TT.index.consequences(TT.index.reach(d.keys), d.t.id)]).filter(([, c]) => c.ask).map(([d, c]) => d.t.path.slice('assets/'.length) + ': ' + c.lines.join(' '));
            if (far.length && !await ask('Change the identical copies too?', some(far), 'Change them too')) $('optCopies').checked = false;
        }
        await refreshEdits();
    };
    const aside = () => { if (work.aside && work.aside.length) { say(`The folder already contained other versions of ${work.aside.length} of the files you edited in this browser. The folder\u2019s versions are used, and the browser\u2019s versions were saved to ${work.asideFolder}.`); work.aside = []; } };
    $('workChoose').onclick = () => chooseFolder().then(aside).catch(e => { if (e.name !== 'AbortError') fail(e); });
    $('workReconnect').onclick = async () => { await work.reconnect(); await refreshEdits(); aside(); };
    $('workLeave').onclick = async () => { await work.leaveFolder(); await refreshEdits(); };
    addEventListener('focus', async () => {      // edited in an image editor meanwhile?
        if (!rom || !work.dir) return;
        const stamps = (await work.list()).map(f => f.path + '=' + f.stamp).sort().join() + JSON.stringify(await work.getColours());
        if (stamps !== mod.stamps) refreshEdits().catch(fail);
    });
    // A focused button or list would take the flying keys: Space would press it again, the arrows would change it.
    addEventListener('click', e => { if (e.target.tagName === 'BUTTON') e.target.blur(); });
    $('modelFilter').oninput = e => { labelFilter = e.target.value; if (rom) buildModelList(); };
    $('play').onclick = () => {
        if (ended) { ended = false; carry = 0; setPlaying(true); return; }     // it is back on frame 0: play it again
        setPlaying(!playing);
    };
    toggle('tLoop', on => { loop = on; });
    $('scrub').oninput = e => { const f = +e.target.value; total += Math.round((f - frame) / current.rate); if (total < 0) total = 0; frame = f; ended = false; setPlaying(false); };
    $('speed').onchange = e => { speed = +e.target.value; e.target.blur(); };
    $('frameBtn').onclick = () => { cam.yaw = 0.45; cam.pitch = mapView ? 0.6 : 0.12; wantFrame = true; };
    $('savePng').onclick = () => {
        render();
        $('gl').toBlob(b => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            const stem = chosen ? chosen.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') : 'model';
            a.download = stem + (mapView ? '_room' + mapView.room.index : '_anim' + (current ? current.id : 0) + '_f' + frame) + '.png';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        });
    };
    // ---- export: the file is built here and saved by the browser. Nothing leaves this computer.
    const fileStem = () => {
        const n = chosen ? chosen.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') : 'model';
        return mapView ? `map${String(mapView.h.map).padStart(2, '0')}_${n}_room${mapView.room.index}` : n;
    };
    function save(bytes, name, type) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([bytes], { type }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    /** A room through a fresh capture: world positions, baked shade, props at the viewer's angle. */
    function captureRoom() {
        const V = mapView, r = new C.Rsp(V.mem), look = viewAxes();
        r.capture = true;
        r.useLighting = $('tLight').classList.contains('on');
        r.lights = V.lights;
        r.lookX = look.slice(0, 3); r.lookY = look.slice(3, 6);
        const out = C.compileRoom(V.mem, r, V.h, V.room, rom[C.table('gPropAlpha').rom + V.m.map]);
        const tris = r.captured.slice();
        const p = new C.Rsp(V.mem);
        p.capture = true;
        p.useLighting = r.useLighting; p.lights = r.lights; p.lookX = r.lookX; p.lookY = r.lookY;
        C.compileProps(V.mem, p, V.h, out.groups.props, cam.yaw);
        const a = new C.Rsp(V.mem);
        a.capture = true;
        a.useLighting = r.useLighting; a.lights = C.actorLights(V.lights); a.lookX = r.lookX; a.lookY = r.lookY;
        if (showActors) C.compileActors(V.mem, a, V.actors, Math.floor(V.tick), ACTOR_STATE);
        return tris.concat(p.captured, a.captured);
    }

    // ---- GIF: one loop of this animation, as the game shows it
    async function exportGif() {
        if (!model || gifBusy) return;
        const [w, h] = $('gifSize').value.split(',').map(Number), clear = $('gifTransparent').checked, keep = { frame, total };
        const button = $('exportGif'), ticks = [];
        for (let f = 0; f < model.entry.frames; f += current.rate) ticks.push(f);
        gifBusy = true;
        button.disabled = true;
        if (wantFrame && !testVP) { poseAndRun(); frameModel(); wantFrame = false; }
        const wide = renderer.canvas.width / renderer.canvas.height;
        renderer.fixedSize = [w, h];
        renderer.resize();
        const bg = testBg || bgColor, shot = (f, t) => {
            frame = f; total = t;
            poseAndRun();
            renderer.begin(bg, clear ? 0 : 1);
            renderer.draw(rsp.batches, viewProj(w / h, wide));
            return renderer.read();
        };
        const pause = () => new Promise(r => setTimeout(r, 0));
        try {
            // One palette for the whole loop, from a few frames through it.
            const hist = new Uint32Array(32768), every = Math.max(1, Math.floor(ticks.length / 8));
            for (let i = 0; i < ticks.length; i += every) {
                const px = shot(ticks[i], i);
                for (let o = 0; o < px.length; o += 4) {
                    if (clear && px[o + 3] < 128) continue;
                    hist[(px[o] >> 3) | (px[o + 1] >> 3) << 5 | (px[o + 2] >> 3) << 10]++;
                }
                $('status').textContent = 'Making a GIF: colours…';
                await pause();
            }
            const palette = ModelExport.gifPalette(hist, clear ? 255 : 256);
            if (clear) palette.unshift([0, 0, 0]);
            const lut = new Int16Array(32768).fill(-1), first = clear ? 1 : 0;
            const nearest = c => {
                let best = first, gap = Infinity;
                const r = (c & 31) * 255 / 31, g = (c >> 5 & 31) * 255 / 31, b = (c >> 10 & 31) * 255 / 31;
                for (let i = first; i < palette.length; i++) { const p = palette[i], d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2; if (d < gap) { gap = d; best = i; } }
                return best;
            };
            const gif = new ModelExport.GifWriter(w, h, palette, Math.max(2, Math.round(100 / 30 / speed)), clear ? 0 : -1), idx = new Uint8Array(w * h);
            for (let i = 0; i < ticks.length; i++) {
                const px = shot(ticks[i], i);
                for (let n = 0, o = 0; n < idx.length; n++, o += 4) {
                    if (clear && px[o + 3] < 128) { idx[n] = 0; continue; }
                    const c = (px[o] >> 3) | (px[o + 1] >> 3) << 5 | (px[o + 2] >> 3) << 10;
                    if (lut[c] < 0) lut[c] = nearest(c);
                    idx[n] = lut[c];
                }
                gif.addFrame(idx);
                if (i % 2 === 0) { $('status').textContent = 'Making a GIF: frame ' + (i + 1) + ' of ' + ticks.length; await pause(); }
            }
            const bytes = gif.finish(), name = fileStem() + '_a' + String(current.id).padStart(2, '0') + '.gif';
            if (new URLSearchParams(location.search).get('giftest')) {     // no download in a test: the bytes go on the page
                let s = '';
                for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                document.body.dataset.gif = btoa(s);
            } else save(bytes, name, 'image/gif');
            exportNote = 'Saved ' + name + ' (' + ticks.length + ' frames, ' + (bytes.length / 1024).toFixed(0) + ' KB)';
        } catch (e) { exportNote = 'GIF failed: ' + e.message; console.error(e); }
        renderer.fixedSize = null;
        frame = keep.frame; total = keep.total;
        gifBusy = false;
        button.disabled = false;
    }
    /** What Brian, a monster or a boss hands the exporter. */
    function modelForExport() {
        const m = chosen;
        const anims = animList.map(a => ({
            prep: a.bankStart ? () => mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(a.bankStart, a.bankEnd), 'animbank') : () => {},
            addr: a.entryAddr, rate: a.rate, name: String(a.id).padStart(2, '0') + (a.note ? ' ' + a.note : ''),
        }));
        const out = ModelExport.buildModel({ mem, anims, state: ACTOR_STATE, flags: inPlace ? 1 : 0, scale: m.kind === 'brian' ? BRIAN_SCALE : m.scale, name: m.name });
        if (current.bankStart) mem.map(C.region('brian_anim').start & 0x1FFFFFFF, rom.subarray(current.bankStart, current.bankEnd), 'animbank');     // the one on screen
        return out;
    }
    function exportGlb() {
        if (mapView) {
            const V = mapView, markers = V.labels.map(L => ({ name: L.e.textContent, x: L.x, y: L.y, z: L.z }));
            return [ModelExport.roomToGlb(`${C.mapName(V.h.map)} room ${V.room.index}`, captureRoom(), markers), fileStem() + '.glb', 'model/gltf-binary'];
        }
        return [ModelExport.modelToGlb(modelForExport()), fileStem() + '.glb', 'model/gltf-binary'];
    }
    function exportObj() {
        if (mapView) return [ModelExport.trianglesToObjZip(fileStem(), captureRoom()), fileStem() + '_obj.zip', 'application/zip'];
        const r = new C.Rsp(mem), actor = C.buildActorMatrix(0, 0, 0, chosen.kind === 'brian' ? BRIAN_SCALE : chosen.scale, 0, 0, 0);
        r.capture = true;
        r.useLighting = false;
        r.reset();
        r.setState(ACTOR_STATE);
        for (const p of C.posePart(mem, model, actor, frame, total, inPlace ? 1 : 0)) { r.mtx = p.mtx; if (p.dl) r.run(p.dl); }
        return [ModelExport.trianglesToObjZip(fileStem() + '_a' + current.id + '_f' + frame, r.captured), fileStem() + '_a' + current.id + '_f' + frame + '_obj.zip', 'application/zip'];
    }
    function runExport(fn) {
        if (!rom || !chosen) return;
        const st = $('status');
        try {
            const [bytes, name, type] = fn();
            save(bytes, name, type);
            exportNote = 'Saved ' + name + ' (' + (bytes.length / 1024).toFixed(0) + ' KB)';
        } catch (e) { exportNote = 'Export failed: ' + e.message; console.error(e); }
        st.textContent = exportNote;
    }
    $('exportGlb').onclick = () => runExport(exportGlb);
    $('exportObj').onclick = () => runExport(exportObj);
    $('exportGif').onclick = () => exportGif();

    // ---- remembering the ROM: a copy in this browser's own storage, so it opens by itself next time. It never leaves this computer.
    const ROM_KEY = 'rom';
    const openDb = () => ExplorerStore.open();
    async function rememberRom(data, name) {
        try {
            const db = await openDb(), tx = db.transaction('settings', 'readwrite');
            tx.objectStore('settings').put({ name, bytes: data }, ROM_KEY);
            tx.oncomplete = () => { $('forget').hidden = false; db.close(); };
        } catch (e) { /* no storage here: it simply asks for the ROM next time */ }
    }
    async function restoreRom() {
        try {
            const db = await openDb();
            const got = await new Promise((ok, no) => { const r = db.transaction('settings').objectStore('settings').get(ROM_KEY); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
            db.close();
            if (got && !rom) { $('forget').hidden = false; loadRom(got.bytes, got.name, true); }
        } catch (e) { /* as above */ }
    }
    async function forgetRom() {
        try {
            const db = await openDb(), tx = db.transaction('settings', 'readwrite');
            tx.objectStore('settings').delete(ROM_KEY);
            tx.oncomplete = () => { $('forget').hidden = true; db.close(); };
        } catch (e) { $('forget').hidden = true; }
    }

    const canvas = $('gl');
    let drag = null;
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey }; });
    canvas.addEventListener('pointermove', e => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY;
        if (drag.pan) {
            const k = cam.dist / 500, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
            cam.target[0] -= dx * k * c; cam.target[2] += dx * k * s; cam.target[1] += dy * k;
        } else {
            cam.yaw -= dx * 0.01;
            cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch + dy * 0.01));
        }
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(10, Math.min(20000, cam.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });

    try { renderer = new Renderer(canvas); } catch (e) { $('err').textContent = e.message; }
    requestAnimationFrame(tick);

    // Test hooks: ?rom=<file URL>&frame=N&anim=N&yaw=R holds a pose for a headless screenshot.
    const q = new URLSearchParams(location.search);
    if (q.get('ram')) {
        const x = new XMLHttpRequest();
        x.open('GET', q.get('ram'));
        x.responseType = 'arraybuffer';
        x.onload = () => {
            try {
                const m = new C.Mem();
                m.map(0, new Uint8Array(x.response), 'rdram');
                m.seg[1] = C.region('segment1').start & 0x1FFFFFFF;
                const r = new C.Rsp(m);
                r.run(parseInt(q.get('dl'), 16));
                testFrame = r.batches;
                testVP = new Float32Array(q.get('vp').split(',').map(Number));
                document.body.classList.add('bare');
                $('open').classList.add('hidden');
                if (q.get('bg')) testBg = q.get('bg').split(',').map(Number);
            } catch (e) { document.title = 'error: ' + e.message; $('err').textContent = e.message; }
        };
        x.send();
    } else if (q.get('rom')) {
        const x = new XMLHttpRequest();
        x.open('GET', q.get('rom'));
        x.responseType = 'arraybuffer';
        x.onload = () => {
            try {
                loadRom(new Uint8Array(x.response), 'test', !q.get('remember'));
                if (q.get('vp')) testVP = new Float32Array(q.get('vp').split(',').map(Number));
                if (q.get('propyaw')) testYaw = +q.get('propyaw');
                if (q.get('lookat')) testLook = q.get('lookat').split(',').map(Number);
                if (q.get('lights')) testLights = JSON.parse(q.get('lights'));
                if (q.get('map')) {
                    source = 'map';
                    selectModel(models.find(m => m.kind === 'map' && m.map === +q.get('map')));
                    if (q.get('room')) selectRoom(+q.get('room'));
                }
                if (q.get('npc')) {
                    source = 'npc';
                    selectModel(models.filter(m => m.kind === 'npc')[+q.get('npc') - 1]);
                }
                if (q.get('boss')) {
                    source = 'boss';
                    selectModel(models.find(m => m.kind === 'boss' && m.number === +q.get('boss')));
                }
                if (q.get('set')) {
                    source = 'monster';
                    selectModel(models.find(m => m.kind === 'monster' && m.set === +q.get('set') && m.id === +(q.get('monster') || 0)));
                }
                if (q.get('anim')) selectAnim(+q.get('anim'));
                if (!q.get('play')) setPlaying(false);
                frame = +(q.get('frame') || 0); total = +(q.get('total') || frame);
                if (q.get('yaw')) cam.yaw = +q.get('yaw');
                if (q.get('pitch')) cam.pitch = +q.get('pitch');
                if (q.get('skel')) showSkeleton = true;
                if (q.get('bare')) document.body.classList.add('bare');
                if (q.get('bg')) { testBg = q.get('bg').split(',').map(Number); showSky = false; }
                if (q.get('sky')) { showSky = true; testBg = null; }
                if (q.get('fog')) showFog = true;
                if (q.get('fogvals')) testFog = q.get('fogvals').split(',').map(Number);
                if (q.get('nocull')) renderer.cull = false;
                if (q.get('actor')) { const v = q.get('actor').split(',').map(Number); testActor = C.buildActorMatrix(v[0], v[1], v[2], v[3], v[4], v[5], v[6]); }
                wantFrame = !testVP;
                if (q.get('dist')) { wantFrame = false; cam.dist = +q.get('dist'); }
                if (q.get('tab')) setTab(q.get('tab'));
                if (q.get('dl')) { dlTable = readDlTable(); dlIso = +q.get('dl'); }
                if (q.get('noactors')) { showActors = false; $('tActors').classList.remove('on'); }
                if (q.get('transparent')) { transparent = true; document.body.classList.add('transparent'); $('tTransparent').classList.add('on'); }
                if (q.get('giftest')) { $('gifSize').value = q.get('giftest'); $('gifTransparent').checked = !!q.get('giftransparent'); setTimeout(exportGif, 300); }
                refreshPanels();
            } catch (e) { $('err').textContent = e.message; }
        };
        x.send();
    } else if (q.get('forget')) forgetRom();
    else restoreRom();
})();
