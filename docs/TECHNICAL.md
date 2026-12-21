# Technical notes

How the tool reads the game, and what it doesn't do yet. The [README](../README.md) is the place to start. Function names in brackets are those of the [Eltale Monsters decompilation](https://github.com/CanadaX21/Eltale), version 1.0, where they name the game's code, and the tool's own where they name its scripts (`findRow`, `setCatalogue`); source file paths are the decompilation's. Other copies of the game's code may use other names. [Its guide to the source](https://github.com/CanadaX21/Eltale/blob/main/src/README.md) says what is where.

## How it was checked

The code is ported from the decompilation and then compared with the running game, using frames and RAM captured from an emulator:

- **Brian:** his field idle agrees with the game: all 23 part matrices within 1/65536, 273 triangles.
- **Monsters:** 11 live Hell Hounds in a battle agree, including one in an attack. All 67 monsters and 440 animations run without an error and were looked at by eye; the others were not compared with the game.
- **Bosses:** all 8 and 47 animations were looked at by eye. None has been compared with the game. They go through the same drawing code as the monsters.
- **NPCs:** the 6 drawn in one frame of Melrode agree with the game's matrices. All 141 models and 466 animations run without an error.
- **Maps:** in that frame all 62 static models match placements read from the ROM, and 143 floor heights match the game's. All 36 maps and 258 rooms run without an error, and every door leads to a room that exists. A whole frame through the viewer differs from the emulator's by a median of 6 of 255 per channel. It is close, not pixel-identical.
- **Actors in rooms:** where Melrode's NPC stands, the median difference from that frame is 11 with the NPC drawn and 67 without. Other rooms were not compared.
- **Fog:** with the frame's own fog values, pixels within 16 levels of the frame go from 65% to 75%. **Sky:** the record, palette and flag match the frame, but no captured frame shows open sky, so the picture itself has not been compared.
- **Exports:** all 217 models were read back by a separate small glTF reader and compared with the game's math, worst vertex under 0.001 units. Khronos's glTF validator reports no errors. They have not been opened in Blender or Maya by these tests.
- **Textures against the command-line tool:** the same 3,355 files, `manifest.csv` byte for byte, every PNG pixel for pixel and every palette PNG index for index, read by a separate library. 210 test mods through both tools gave the same ROM, the same report and the same refusals, covering every format and rule.
- **Textures against version 2.0.0:** every file both export shows the same pixels, and every manifest column 2.0.0 had is the same; 2.0.0's own 197 test mods build the same ROM byte for byte through 2.4.0, with the same refusals. Every file exported and imported unchanged writes no byte, and edits in every format, the stored alpha bits included, write exactly the texels changed.
- **Catalogues:** each way of being damaged, or of not describing the ROM, that the tests know is made to happen and refused, the same way in the page and the command-line tool; a ROM built from the decompilation, with a texture grown and everything after it moved, opens with its own catalogue, and its textures export, import and build at its own locations.
- **Records:** on the original ROM, every address and record layout the page takes from the catalogue gives what 2.1.0 had built in, and all 258 rooms (their .glb and OBJ, props and actors), 217 models and every texture come out byte for byte as in 2.1.0, but for the two Controller Pak files renamed. A ROM built from the decompilation that moved all 17 root tables, 171 of 174 blocks and main's buffers opens through its own catalogue: every room and model draws as on the original ROM but the one monster whose texture was edited, and only the edited textures export changed. With the catalogue the page comes with, that build is refused.
- **What is drawn and what is offered:** on all 217 models, each of the 1,893 textures they draw has a file of the format it is drawn in.
- **Save for the decompilation:** all 3,261 pictures, saved unedited, compare equal to the files the decompilation extracts. Edits in every format, windows and colours, put into a clone by `apply_to_source.py` and built there, gave the ROM that the tool builds, byte for byte, also after a fresh `./configure`. The script was tried against other work in the same files, failures on the way and damaged zips: every file stayed as it was.
- **The page:** clicks in a real browser run Open ROM, the remembered ROM, every tab, Export all, Replace, colours, Build ROM and all the downloads. A ROM with a changed colour ran in the ares emulator with Brian's hair showing the new colour.

## The format

Function names of the decompilation in brackets.

**Where the readers' addresses come from.** Every table, block, RAM region and record layout the model and map readers
use comes from the open ROM's catalogue, its records (schema 3; the decompilation's docs/CATALOGUE.md): the root tables
by name (`gMonsterSets`, `gBossFiles`, `gBossPlacements`, `gBossBaseData`, `gBossAnimTables`, `gBrianAnimRom`,
`gBrianAnims`, `gMapTable`, `gRegionBlocks`, `gNpcBlobs`, `gSkyRecords`, `gDayPalettePeriods`, `gPropAlpha` ...), the
blocks (`brian_model`, `segment1_gfx`, `gameplay_common`, `cutscene_bank` ...), the RAM regions (`monster_file`,
`boss_file`, `brian_anim`, `segment1` ...), the buffers main declares (`gSkyPalettes`, `gSkyTexture` ...) and every
record's size and field offsets, generated from the decompilation's C types. The page and the tests take the bundled
catalogue for the original ROM (`setCatalogue`); the catalogue of a ROM built from the decompilation gives that build's addresses. What the
catalogue does not hold stays in the code with its source: LoadMap's choice of what to load, the region block's three
words, the scroll textures `DrawMapTranslucent` names. The addresses below are the original ROM's, for reading.

- `AnimEntry` (0xC): s16 part count, s16 frames, `ModelPart*`, `Gfx**` display list table.
- `ModelPart` (0x20): `ModelKeyFrame*`, u16 key count, u16 frames, pivot (3 floats), s8 parent + 1 (0 = root), s8 display
  list (-1 = none), u8 flags, `s32*` per-frame display list table or NULL, u16 its length.
- `ModelKeyFrame` (0x34): 9 floats (x y z, 3 angles in degrees, 3 scales), tension, continuity, bias, u16 linear, u16 frame.
- Sampling is Kochanek-Bartels at `frame % part.frames` (`SampleSpline`), so an animation stores keys, not frames.
- A part's matrix: `BuildSRTMatrix(x, y, z, key+0x10, key+0xC, key+0x14, scales)`, note the angle order; then the pivot
  (`ApplyPivotOffset`), then parent (`MatrixMultiply`). Vertices are stored in model space, not relative to their bone.
- A part with no display list still poses its children. Brian's part 22 carries the cape.
- The per-frame table picks a list by the total frame counter, not the animation frame. Brian's head uses it for the
  blink: 80 entries, lists 0 (open), 23 (closed), 24 (half) at positions 20-21 and 28-29, each loading one face texture
  and jumping to the same head mesh.
- Draw with a persistent vertex buffer, transforming at `G_VTX`: vertices keep the matrix they were loaded under.
- Monsters: `gMonsterSets` (ROM 0x56DA0, 0x14 B each: file start, file end, animation tables, base stats, names). A set's whole
  file loads to 0x8020E6F0, pointers already absolute, keys and all. `tables[model ID]` is that monster's `AnimEntry` array.
- That array has no length in the data. `listAnims` runs while records look right and share the first one's display list
  table; over all 67 monsters the second test never decides it. Each monster has 4 to 10 animations.
- Where a monster is met comes from the encounter tables (`monsterLocations`). A ROM set
  is not a region: set 4 is Windward Forest, Baragoon Tunnel and Isle of Skye, and the map's area field picks it per room.
- The list is by game area, not ROM set (`WALKTHROUGH`): which maps go together comes from the game's Map page region table
  (0x80060F30), the order from the guide (a Quest 64 guide; Eltale's story order was not separately
  checked against it). A monster met in two areas is listed under both. The Info tab still gives its ROM set and model ID.
- Each record in the base stats (0x38 B) holds its own model ID at +2, equal to its position in all 67. +0x20 is the game's
  scale, +0x28 the hurt animation. Animations 0 and 1 are idle and walk (`src/actors/npc_enemy.c`); +0x2C and +0x30 are the AI options
  (0x18 B each: +8 anim, +0xA next, +0xC recover), which name the rest. The labels are the index's roles, which come from the same
  records: standing, walking, hit, move 0 ... An animation without one is labelled "not played": 2 for 64 monsters, 4 for 63, a few
  others. Mostly the length of walk or hit. This is a reading of the tables and calls, not a run of the game.
- `DrawEnemies` and `DrawBoss` call `DrawModel(1, ...)`, holding the root's x and z still, so In place is on by default for both.
- Bosses (`bosses()` in `model_core.js`): one file each, to 0x802A7BC0 (the `boss_file` region), by boss number (the file order in the ROM differs: Nepty's
  comes first). Files, placements, base data (0x38 B, as a monster's) and animation tables are in the cutscene bank. The test
  checks that number, model ID and table agree across those tables. Every boss animation plays at rate 1 (`gBattleState & 0x100`).
  Effect scripts spawn effects and never set an animation, so "not played" holds for bosses too: Beigis's 7 and 8, for one.
- Each animation has a play rate: `AdvanceAnimation` moves the frame by it each tick (the total by 1), and frame counts assume
  it, so a 700-frame walk at rate 10 is 70 ticks. From the `SetAnimation` calls: monster walk and hurt 10 (1 in a boss battle,
  `gBattleState & 0x100`), other monster animations 1; Brian's walk and run follow the stick (`want * 14 + 3`: 3-24, up to 31),
  his other animations 1, except that the door walk is animation 1 at 10. The viewer uses 10 for his walk and 31 for his run.
  A monster's not-played animation with the length of its walk or hurt gets 10 too, shown as assumed.

## NPCs

157 records in the map headers' lists place 141 distinct models. A record's model pointer leads straight to its `AnimEntry` array, which is the split per character: nothing
needs cutting out of the blobs by offset. A blob holds one area's NPCs at 0x8020E6F0, with the held objects and Shannon always loaded beside them. Some NPCs borrow textures from
Brian's block, so `npcMemory` maps him too. They are listed by the area where each is first met, in story order. Names are the index's, by map and record. Animations
have the index's roles, plus the record's talk animation. Unlike monsters, nothing is marked "not played", because event overlays are outside the decompilation's C.

## Maps

Names are the index's: Quest 64's official ones where it has them, else the decompilation's. The index has made twelve map names from a constant alone. Three of those read badly
(`Neptys Lair`) are written differently in `texture_defs.js`, each only while the index still says exactly that.

The list is in story order, under 8 outdoor areas (`MAP_STORY`); the index gives no order, so this one is the tool's. A map goes where the story first reaches it, so the ship and cabin rooms sit
before West Carmagh: the ferry from Dondoran Flats is how you get there. The order started from a walkthrough of Quest 64; the ROM then checks
it: each map has a door from one earlier in the list, and the game's boss numbers rise along it. That shows the order is possible and agrees
with the bosses, not that it is the only order: several maps can be reached in more than one order.

`LoadMap` (`src/world/map.c`) decides what is in RAM, and `mapMemory` copies it, each block where the catalogue says: the map's file at its header's address, gameplay common at
0x80100000; with `flags & 2` interiors common at 0x8010FE00; with `flags & 7` a region block at 0x801F8000; for maps 3, 5, 7, 12 the shared
field block at 0x801E0000; the room's sky record. The last word of a map's header is its room count.

- A room's submap names a model set, whose placed models (0x18 B: x, y, z, angle, scale, geometry index, flags) are in lists: tiles, or one
  list if untiled, plus untiled models. The game draws those near the camera; the viewer draws them all.
- Models flagged 0x8000 (970 of them, trees and some terrain) get their height from the floor at load: `pollFloor` is `PollWorldCollision`,
  `PollModelInstance` and `PollModelFaces`. Reading the file's y without this leaves them floating or buried.
- The flags' low byte routes a model as `SortMapModels` does: 0 and 8 ordinary, flag 0x4000 a second pass; 1-3 and 0x7F, 0x80 translucent
  billboards (1-3 sway in the game, at rest here); 0x40-0x44 scrolling textures (at rest here); 0x10 trees and props, which share the layout,
  with the type in the index, and turn to face the camera; 0x11, 0x12 flames and 0x82 spinning props, not drawn yet; 0x81, 0x83, 0x84 draw
  nothing themselves.
- Lights are the room's own, from its light record, taken at midday when it has several keys: the game's change with the time of day. The
  game turns its fill light with its camera; the viewer uses a fixed one. So rooms are close to the game's colours, not exact.
- Doors (0x24 B) lead to a map, room and entrance; a door with flag 0x10 needs the item shown. Their labels and the entrances' stand on the
  floor under them. Labels use the index's map names; rooms have no names of their own in the ROM's tables, so they are numbers.

## Sky and fog

From the decompilation (`src/world/map.c` `DrawSky`, `src/graphics/lighting.c`), all at midday in the viewer, as the lights are.

- A light key (0x3C B) is: time, ambient, two light colours, the fog colour, fog near, fog far. `UpdateMapLights` interpolates between keys; `gSPFogPosition` takes the range.
- Background: the fog colour on maps with flag 0x80, else black. In front of it, if the light record's flag 4 is set, the sky record's display list around the camera (at camera y - 10), under white.
- The sky's palette is the day period's (`gDayPalettePeriods`, ROM 0x4EAD0: time, palette, fade steps), so the page takes 13,500 to mean period 1. In a frame at time 7,996, RAM holds record palette 0, as the table says.
- Fog is the blender's first cycle, mix(in, fog colour, shade alpha), on surfaces with G_FOG set and that blender. Alpha is per vertex, from the game's own z over **|w|**: a vertex behind the camera has none. Plain z/w puts fog on all the near ground, and the real frame shows none.
- The viewer's fog uses the game's near and far planes (15, 2400, the default camera setup's) with the viewer's camera. From far outside a room everything is deep in fog, so Fog is off by default. Sky is on. Fog on models isn't drawn.

Proof: The test uses the frame's own values (fog 962 to 998, colour 75, 129, 156; the keys predict those, to rounding). With fog the frame's pixels within 16 levels go from 65% to 75%. The sky list's record, palette and flag match that frame, but no frame so far shows open sky, so its picture has not been compared with the game.

## Export

**Export glTF** saves one `.glb` with its textures inside. **Export OBJ** saves a zip of `.obj`, `.mtl` and PNGs. Nothing is uploaded. A file made from the
ROM holds game data: keep it to yourself.

- A model's `.glb` has a real skeleton and every animation, baked at the frames the game shows, one per 1/30 s (so a walk at x10 keeps every tenth frame). Bones sit at the
  game's pivots and follow its hierarchy, so a part's rotation and scale reproduce the game's. In place follows the button, as on screen. Models come out at the game's scale,
  so a monster fits an exported room.
- A model's part table changes per animation (parts come and go, pivots move, and 7 models change a parent, like Brian's staff changing hands). Joints are keyed on what a part
  draws. A part that switches lists (Brian's head, the blink) has one leaf bone per list, with scale 0 or 1 on STEP channels. A moved part whose matrix holds shear gets a helper
  bone above it: rotation and scale there, the second rotation on the bone. Its keys are exact; between keys it can differ, in the few animations that have one.
- A room's `.glb` is in world space with its lighting baked into vertex colours and `KHR_materials_unlit`, so it looks as in the viewer whatever the scene's lights. Doors and
  entrances are named empty nodes. Trees face the camera in the game, so they keep the angle the viewer has when you export.
- File units are game units x 0.1, so Brian is about 1.4 m in a tool that reads metres, and models and rooms still fit each other. Base colours, vertex colours and OBJ's `Kd` are converted to
  linear, which is what glTF and Blender expect; PNGs stay sRGB.
- Materials: the texture, the game's constant colour as the base colour factor (the guide's "grey textures" problem), cut-out as MASK, blended as BLEND, everything else OPAQUE, and
  double-sided where the game does not cull. Tiles are saved at their wrap size with a clamped, repeated or mirrored sampler, so half-stored mirrored textures stay right.
- OBJ has no bones, vertex colours or mirrored sampler. It is the current pose or room, mirrored tiles are doubled and their UVs halved, the constant colour goes to `Kd`, and `vt` is
  flipped for OBJ's bottom-left origin. Rooms lose their baked lighting. Clamped tiles will repeat in tools that always repeat.
- Not carried: reflective parts' texture generation (frozen at the export's camera), second textures, fog, and flames or spinning props.

## Textures

**On a model or a room** (right-hand Textures tab). A model lists everything its animations can draw, whether played yet or not; a room lists what it draws as shown. Pick one to
save it, or Export all. **Replace** takes a PNG of the same size, under any file name: it goes in the working folder under the name the importer needs, and the model updates at once.
An orange edge marks a replaced texture. **Undo replace** takes it out. Dropping a PNG on a thumbnail replaces that one.

**On the whole ROM** (left-hand Textures tab). All 3,308, in the source's folders, for what no model shows: the font, menus, effects. Same buttons, plus Export all.

**Edits tab.** The working folder, the list of edits, Add a folder or a zip (by the names Export gave them; only real changes are kept), the importer's two options (**Refuse colours not in the palette**, the command line's `--strict`; **Also change identical copies**, `--all-copies`), **Build ROM** and **Save for the decompilation**.

**The working folder.** Choose one and it holds `import/` (the replacements; edit them there if you like, the page rereads them when it gets focus), `export/` (Export all) and `build/`
(the new ROM and its report). `import/` is an ordinary mod folder: the Python tool builds the same ROM from it. Without a chosen folder, replacements stay in this browser and exports and ROMs come as downloads.
The original ROM is never changed.

**The same as the command-line tool.** Names, offsets and rules are version 1.1.1's, so its mods work here. A test compares the same 3,355 files, `manifest.csv` byte for byte, every PNG pixel for pixel by Pillow and every palette PNG index for index; 210 mod
folders giving the same ROM bytes, the same report and the same refusals, with every rule reached. Left out of an export on purpose: the `_sheet.png` contact sheets and `coverage.txt`. Only the words for the two command-line flags differ in a report.

**The file for what is drawn.** One place in the ROM can be drawn in several formats, each with a file of its own: `held_objects/tex_01.i4.png` is 16 x 1 in I4 for 104 models, in I8 for one
and in RGBA16 for Edgar, whose list reads on into the next picture. So a drawn texture finds its file by place, palette, format and size (`findRow`). Up to 2.4.1 the place alone decided, and 106
models were offered a file of another format. Over all 217 models, 1,893 drawn textures now each have a file of their own format.

**What else a change affects.** `Index.reach` goes from the bytes that really change, those of identical copies included where they are asked for, to the pictures that hold them, from those to the things they belong to (`owners`), and to the lists of the original
game that read past another picture into these very bytes (`read_past_by`, with how many). The page shows it for a texture's whole window, and asks before a replacement or a colour that reaches more
than the one thing, picture or surface. For a folder or zip it asks once. A file edited outside the page can't be asked about: the Edits tab and the report say it. "Used by" is the index's
`belongs_to`, and whoever draws the picture through a list that is another's: the Horse draws Marmaduke's. That is followed along `used_by`, from the picture through display lists to an animation or map file that is a single thing's.
Compared with what all 217 models and 258 rooms draw: every owner added so draws it, and three pictures lack one. Two are scrolling textures that only `DrawMapTranslucent` picks; the page says that it can't tell, and asks. The third the
decompilation counts as unused. What belongs to no thing shows the code that reads it.

**Where the definitions come from.** The tool's textures come from the decompilation's asset catalogue (its build writes it: every image and palette, with an identity that stays across builds, its bytes and hash in the original ROM, where the build put it, its format and size, and the palettes and windows the game's own references draw it with). The tool ships the original ROM's, trimmed to what it reads (`catalogue_jp.js`), and keeps its own definitions beside it (`texture_defs.js`). When a ROM is opened the two are joined into one record per file, the same way in the page and in Python. Of the 3,308 files:
- 3,176 are a catalogued image as stored, and 49 a window one of its references draws;
- 12 are a table entry the catalogue gives with no asset of its own, a view (the menu sheet's entries that start in an 8-byte piece of their own, the message window's edge, spell material 33's texture): where it starts and the size its table or record draws it at come from the catalogue, and its bytes are those of the images its window reaches. The bytes a view reads that no image holds (the edge's 1; effect_033's first 0x108; in the menu sheet an entry's own 8 stored bytes, and the end-command words and zero bytes between the images it reaches, 0x10 to 0xA0 an entry) carry their hashes in the catalogue (`unheld`), and the tool checks them as it checks an image's: a ROM changed only there is told apart;
- 70 are a window of a stored image that the tool reads itself (the staff credits at their drawn widths; a menu sprite drawn 7 rows of the 8 stored; the map dust's and the spirit sparkle's frames, from the row the code steps to (the map dust's first frame is also what its dust template's reference draws); two Controller Pak tiles drawn 32 x 4), and 1 the same bytes in another format a record draws them in (effect_012: material 12's I8, which the catalogue's reference gives too): the tool's readings, each with its evidence, never changing the image's format, size or palette in the catalogue;
- 27 put a catalogued image on a second palette the game draws it on (the grey item icons, the epilogue painting's second page): the tool's, with evidence; the catalogue's own palette stays the first file's;

**Textures exported opaque before 2.4.0.** Up to 2.3.0 the tool took a texture's transparency from a scan of the render mode at its load; since 2.4.0 it
takes it from the catalogue's reading of the render state its lists set before they draw it (`alpha`). 102 RGBA16 textures that the game draws cut out or
translucent were therefore exported opaque before 2.4.0, and their stored alpha bits were kept at import. Since 2.4.0 their PNGs show the alpha, and the importer
takes it from the PNG: a file from an older export, edited or not, sets every alpha bit it shows opaque. Checked by building the whole unedited export of 1.1.1,
2.0.0, 2.1.0, 2.2.0 and 2.3.0 with this version: each time the same 102 files change 26,939 bytes, every one an alpha bit set from 0 to 1, while 2.3.0's own
importer gives the original ROM back from its export; 2.4.1 builds it as this version does, and the exports of 2.4.0 and 2.4.1 give the original ROM back.
Versions 1.0 to 1.1 were not run. The files: `grass_cloak_D09780_32x32_rgba16.png`, `sash_CEE240_8x16_rgba16.png`, `tex_09B138_16x32_rgba16.png`, `tex_10D180_32x32_rgba16.png`, `tex_10E980_64x32_rgba16.png`, `tex_118780_32x8_rgba16.png`, `tex_119280_16x64_rgba16.png`, `tex_11CA80_32x32_rgba16.png`, `tex_11D280_32x32_rgba16.png`, `tex_11DC80_16x32_rgba16.png`, `tex_1444E0_32x32_rgba16.png`, `tex_14C4E0_16x64_rgba16.png`, `tex_1742F0_16x128_rgba16.png`, `tex_1756F0_32x32_rgba16.png`, `tex_175EF0_16x64_rgba16.png`, `tex_184EF0_64x32_rgba16.png`, `tex_1A9090_64x32_rgba16.png`, `tex_1AE090_16x32_rgba16.png`, `tex_1B0C90_64x32_rgba16.png`, `tex_1F01F0_16x64_rgba16.png`, `tex_1FA5F0_8x32_rgba16.png`, `tex_1FC7F0_32x32_rgba16.png`, `tex_22D010_32x64_rgba16.png`, `tex_22E810_16x16_rgba16.png`, `tex_22FA10_32x32_rgba16.png`, `tex_23A010_32x64_rgba16.png`, `tex_23B010_16x64_rgba16.png`, `tex_245C90_16x64_rgba16.png`, `tex_269700_32x32_rgba16.png`, `tex_26C300_32x32_rgba16.png`, `tex_28EA90_64x32_rgba16.png`, `tex_2BDFE0_32x32_rgba16.png`, `tex_2C39E0_16x64_rgba16.png`, `tex_2CD9E0_64x32_rgba16.png`, `tex_2D25E0_16x32_rgba16.png`, `tex_2E6CE0_32x16_rgba16.png`, `tex_329440_32x64_rgba16.png`, `tex_3A66E0_16x64_rgba16.png`, `tex_3BD3E0_16x32_rgba16.png`, `tex_3D72D0_16x32_rgba16.png`, `tex_3DAED0_32x32_rgba16.png`, `tex_411C40_32x64_rgba16.png`, `tex_414C40_32x64_rgba16.png`, `tex_416440_32x32_rgba16.png`, `tex_41B040_16x64_rgba16.png`, `tex_45DAE0_16x32_rgba16.png`, `tex_4B5920_32x32_rgba16.png`, `tex_4BC520_32x32_rgba16.png`, `tex_4DBC20_16x64_rgba16.png`, `tex_4FE0E0_32x32_rgba16.png`, `tex_54D710_16x64_rgba16.png`, `tex_591D00_16x32_rgba16.png`, `tex_5B9C70_16x32_rgba16.png`, `tex_5F7A40_32x32_rgba16.png`, `tex_7025E0_32x64_rgba16.png`, `tex_7037E0_32x32_rgba16.png`, `tex_76B430_16x32_rgba16.png`, `tex_7FFB30_64x32_rgba16.png`, `tex_806130_32x64_rgba16.png`, `tex_80DF30_32x32_rgba16.png`, `tex_86B780_24x16_rgba16.png`, `tex_8F4DD0_24x24_rgba16.png`, `tex_8F5ED0_16x16_rgba16.png`, `tex_8F9FD0_32x32_rgba16.png`, `tex_8FB3D0_8x16_rgba16.png`, `tex_977ED0_8x8_rgba16.png`, `tex_9F74D0_32x32_rgba16.png`, `tex_9FFC70_8x8_rgba16.png`, `tex_A36FF0_16x16_rgba16.png`, `tex_AB6E50_16x16_rgba16.png`, `tex_AC1BB8_16x16_rgba16.png`, `tex_AC56C0_16x16_rgba16.png`, `tex_AC8EA0_16x32_rgba16.png`, `tex_B31B40_16x32_rgba16.png`, `tex_B32140_32x32_rgba16.png`, `tex_B37E68_24x24_rgba16.png`, `tex_B3B318_24x24_rgba16.png`, `tex_B3C850_16x16_rgba16.png`, `tex_B3FFF8_32x32_rgba16.png`, `tex_B43608_16x32_rgba16.png`, `tex_B45388_16x16_rgba16.png`, `tex_B49198_32x32_rgba16.png`, `tex_B49998_16x16_rgba16.png`, `tex_B9C170_16x8_rgba16.png`, `tex_B9F080_16x16_rgba16.png`, `tex_BAB460_32x32_rgba16.png`, `tex_BAE320_32x32_rgba16.png`, `tex_C07718_8x16_rgba16.png`, `tex_C0D968_24x16_rgba16.png`, `tex_C0FA68_16x16_rgba16.png`, `tex_C122E8_16x16_rgba16.png`, `tex_C16998_32x32_rgba16.png`, `tex_C19818_32x32_rgba16.png`, `tex_C75C78_32x32_rgba16.png`, `tex_C7C038_24x16_rgba16.png`, `tex_C7FC88_16x16_rgba16.png`, `tex_C80098_16x16_rgba16.png`, `tex_C824C8_8x8_rgba16.png`, `tex_C85C70_16x32_rgba16.png`, `tex_C86EF0_8x8_rgba16.png`, `tex_C88180_16x32_rgba16.png`, `tex_CC98C0_16x16_rgba16.png`.

v2.0.0's file names are kept as they were. Four of v2.0.0's rows were wrong, by the game's own code and data: the HUD sheet exported a second time under the enemy marker's palette, the HUD font paired with 32 bytes no code loads, the title cursor one row too tall (its 12th row is the display list's end command), and the intro's glowing orb one row too tall (63 rows are stored; its 64th row is 8 bytes after the image and the first 24 bytes of its palette). Two more were retired when the catalogue came to hold the Controller Pak menu: its up arrow, exported 16 x 22, the size the game draws it at (15 rows are stored; the last 7 it draws are the down arrow image's first 7, which that file holds), and its glyph sheet, read from the bytes 4 bytes late (`PakMenu_DrawGlyph` reads `gPakMenuGlyphs` from 0xDA9BFC, 64 x 204; the file now shows the sheet on `gPakMenuPalettes`' first colours, as the decompilation's asset does). Their old names are kept as retired definitions: an old file still builds exactly as v2.0.0 built it, the report says what changed, and an edit of the cursor's 12th row, the orb's 64th row or the arrow's last 7 rows stops.

**A ROM built from the decompilation.** Load the catalogue that build wrote (**Open catalogue**, or `--catalogue` in Python), then the ROM. Its schema, its original ROM and every asset's bytes where it says are checked, so the tool can tell a build's own changes (moved or changed assets, which its catalogue says) from a catalogue that doesn't describe the ROM, the original ROM given a modified build's catalogue, and a ROM this tool built (never a starting point: a texture edit shows in the catalogued assets; an edit only to bytes no asset holds (where a view starts), or to code or display lists, such as a colour change, can't be seen by an asset catalogue). File names keep the original ROM's offsets in every build, so a mod folder applies to the build's own locations; a texture resized or stored in another format gets its new size and format in its name, and the tool's own readings of an image apply only while it keeps the format they were made for. The models and maps are read through the same catalogue's records, their tables, blocks, regions and layouts where that build put them; a catalogue without records (schema 2), or one whose records do not hold this ROM, gives the Textures tab only, and the page says why. The catalogue identifies the assets of its build, not the whole ROM: it is written from the ELF, before the ROM and its header checksum.

**What a build may report.** A catalogue with a problem is refused, and the message gives the first one. One message is let through: a load that reads past a picture's end into bytes that the build
changed. The original game has six such loads, past four pictures, listed in the bundled catalogue (`past_reads`: picture, list, number of bytes). Only a message that names one of those six passes, and every picture's bytes are
checked as ever. The page then says who the change shows on.

**Save for the decompilation.** The importer makes the changed ROM by its rules, and what changed is taken from those bytes, whole picture by whole picture of the source (`source_edits.js`). So a window is already in its
picture, a stored alpha kept and a colour matched to its palette. The PNGs have the form the decompilation's extraction writes: all 3,261 pictures, saved unedited, compare equal to its own files.
Bytes that no picture of the source holds (the views' own words) are listed as not carried. A colour goes with its list's identity, its number among the list's colour commands, and all the colours of that list.
`apply_to_source.py` finds each file by its identity and goes by what the clone keeps, the untouched file with its kept change, as the clone's own `asset_patches.py` works it out: a file that holds anything else is left alone, and
nothing is written. That kept state must be the picture that the edit was made from. A list must set the same colours in the same order, comments left out, and draw the same with the ones to change as the original does, unless the edits were made on
a ROM that this clone built itself. The clone's own converter has to make the tool's bytes. Only then does it copy what it replaces, write, and keep each file with `asset_patches.py`. A failure or a signal puts back its own files and rows and no others; after
a kill or a full disk the next run finishes what is missing. One run at a time holds a lock. A picture goes as colour numbers, so the palettes its colours were matched to go along as hashes, and a clone that changed one is told to look. Checked by building: edits in every format, windows
and colours each gave the ROM that the tool builds, byte for byte, also after a fresh `./configure`.

**Palette PNGs and shown alpha.** A colour-indexed texture is written as a palette PNG whose indices are the texels and whose palette is the game's colours, so the importer reads the indices exactly when the palette is still the texture's, and the colours otherwise. An RGBA16 texture whose stored alpha the game ignores (313 of them; 276 with every stored bit 0, mostly monster, NPC and boss skins) is written opaque, as the game draws it. Whether the game ignores it is the catalogue's reading of the render state the texture's display lists set before they draw it (`alpha`); a texture they draw cut out or translucent keeps its alpha in the PNG: the PNG shows the rendered appearance, not the stored alpha channel. The importer keeps those stored bits, after colour edits too, and `manifest.csv` says so for each (`stored_alpha`, `shown`).

**Exports are always the original pictures,** even while a replacement is on: what you replaced is already in the working folder, and an export's `rom.json` names the original ROM. Save this texture saves what you see.

**Grey textures and their colours.** 112 of the 3,308 are grey (79 I4, 31 I8, 2 IA4), mostly on NPCs. The game draws them through a two-cycle combiner, texture x shade, then x the primitive colour + environment. The primitive colour is the `0xFA` command in the
model's own display list: on Brian's head, I4 0x869A50 under 143, 71, 0 is his hair. So the PNG stays grey, a coloured replacement is reduced to brightness (the report says so), and one grey texture draws in many colours: across all NPCs, 70 grey textures under 318 colours.

The Textures tab lists each texture's colours; behind each, the renderer (the Rsp) records the ROM offset of every `0xFA` command that sets it. Picking a colour writes it for all of that texture's commands of that colour. Edits live in `tints.json` beside `import/`, so `import/` stays PNG-only and the Python tool can still build it, without the colours: `{ "format": 2, "colours": { "asset-10983:0": { "was": [65, 81, 89], "to": [16, 160, 64] } } }`,
the list's identity and which of its colour commands. Build ROM writes bytes +4 to +6 of that command, and only where they are still `was`, so a colour is never put into another command. Up to 2.4.1 the key was the command's offset in the
original ROM. Such a file is read as it is on the original ROM; on a build, only into a list whose colours are all still the original's (a hash of them is in the bundled index). What a ROM has no place for stays in the file, under `unread`, and so does an older colour whose command has a newer one. The browser keeps its colours under a name of its own since 2.5.0; they go into a folder once one is chosen, the
folder's counting where both name one. A file that can't be read is named and never written over. A colour the code sets while running isn't listed. Proof: a ROM built this way, with Brian's hair at 16, 160, 64, changes 3 bytes and draws green hair in ares (2026-11-05).

## The page

**Left tabs.** Models (with Show: Brian, Monsters, Bosses, NPCs), Maps and Textures. Each list comes back to what you last had open in it,
down to the animation or the room.

**Right tabs.** Info. Bones: the tree, click one to see its pivot, parent, display list and keys and to highlight it on the skeleton.
Display lists, on a model: the list table, click one to draw only that list (the others still run, drawing nothing, for the state they leave).
Objects, the same tab on a room: the actors and placed objects, click one to draw only it. Textures and Edits: see Textures above. All 217 textures of six models and rooms are found in the Texture Tool's manifest by ROM offset, with no palette
disagreeing. The saved picture is the stored one, which can be smaller than the tile the game draws from it (24 x 16 stored, wrapped to 32 x 16).

**Actors in rooms** (toggle, on by default): the NPCs and boss the game places, in their idle, in the game's actor lighting. Exports
of a room include them when they are on. Only the NPCs placed by a room's NPC record are here, at their placed spots. Scripted
scenes can move them; the viewer doesn't play those.

**Sky and Fog** (rooms): see Sky and fog above. **N64 depth** (rooms): on, each surface's own z compare, z update and decal offset as the game sets them; off, a plain depth buffer.
MARO's screenshot shows a button of that name; what that one does is unknown, so this is an interpretation of it. **Transparent:** no background;
Save PNG keeps it. **Background colour:** the colour box. **Forget saved ROM:** the page keeps a copy of the ROM in this browser's
own storage so it can reopen it; the copy never leaves the computer, and this removes it.

**Export GIF:** one loop of the animation at the game's rate and the chosen speed, at 320 x 240, 480 x 360 or 640 x 480, optionally
transparent (GIF has one on-or-off level of transparency, so edges are hard). It keeps your camera; a picture narrower than the
window still shows the window's width. One 256-colour palette for the whole loop. Models only, as MARO's button appears to be.

## Playing

Loop is on by default. Off, an animation plays once and stops on frame 0; Play starts it again, and choosing another animation
plays that one. It plays at the game's rate, so a walk at x10 shows every tenth frame (the last it reaches of 200 is 190); the slider
reaches every frame. The game itself never stops: when an animation ends it plays the next one it was given, usually idle. Loop off
is for looking at one animation.

## Known limits

- Monsters are drawn with the viewer's default lights, not those of their region or battle. Their lists set their own render modes.
- Some animations move Brian a long way on purpose (root motion): 9 lies on the ground, 16 leaps. Zoom out or use In place. The game zeroes the root's x and z only in states 0xA and 0xB, so In place is off by default.
- The animation labels are the index's roles, from the decompilation's source. 4, 5, 6 and 19 have none. No label has been checked by watching the game.
- A model's lights are the ones from that frame of map 0, not chosen per map. Fog is not drawn on models, and the game's model mode has fog on.
- Billboard parts (flag 1) are drawn as ordinary parts. Brian has none in any of the 30 animations.
- Texture generation (16 of Brian's vertices a frame) follows the camera. In the test frame the game's look-at axes equal its view matrix's right and up, signs included, and the viewer takes its axes the same way. Scale: `gSPTexture(size << 6)` = `size` texels (src/graphics/effects.c).
- Blending is a simplified reading of the render mode: opaque, cut-out or alpha blend.
- A headless browser cannot work a native dialog, so the folder picker and the permission prompt after a reload are untested. The tests run the same folder code on the browser's private folder over a local server. The lists of
  Brian, Zelse and Hell Hound equal the Texture Tool's for those models; the NPCs' and the rooms' were not compared that way.
- The tests run Open ROM through the file input, but no one has yet dragged a file onto the page in a test. Orbit, pan,
  zoom and the fly keys have no test either.
- Actors were checked against a real frame only in Melrode room 0 (where the NPC stands, median difference 11 with it drawn, 67
  without), plus Larapool's total of 2,258 triangles, which equals MARO's.
