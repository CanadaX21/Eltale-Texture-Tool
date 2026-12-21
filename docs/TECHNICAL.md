# Technical notes

How Eltale Asset Explorer reads the game, and what it doesn't do yet. The [README](../README.md) is the place to start, and [DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md), in the repository, says how the application is organized and checked. Function names in brackets are those of the [Eltale decompilation](https://github.com/CanadaX21/Eltale), version 1.0, where they name the game's code, and the application's own where they name its scripts (`fileAt`, `setCatalogue`); source file paths are the decompilation's. Other copies of the game's code may use other names. [Its guide to the source](https://github.com/CanadaX21/Eltale/blob/main/src/README.md) says what is where.

## How it was checked

The readers are ported from the decompilation and were compared with the running game, using frames and RAM captured from an
emulator. Those captures can't be published, so the checks that use them aren't in this repository; their results:

- **Brian:** his field idle agrees with the game: all 23 part matrices within 1/65536, 273 triangles.
- **Monsters:** 11 live Hell Hounds in a battle agree, including one in an attack. All 67 monsters and 440 animations run without an error and were looked at by eye; the others were not compared with the game.
- **Bosses:** all 8 and 47 animations were looked at by eye. None has been compared with the game. They go through the same drawing code as the monsters.
- **NPCs:** the 6 drawn in one frame of Melrode agree with the game's matrices. All 141 models and 466 animations run without an error.
- **Maps:** in that frame all 62 static models match placements read from the ROM, and 143 floor heights match the game's. All 36 maps and 258 rooms run without an error, and every door leads to a room that exists. A whole frame through the viewer differs from the emulator's by a median of 6 of 255 per channel. It is close, not pixel-identical.
- **Actors in rooms:** where Melrode's NPC stands, the median difference from that frame is 11 with the NPC drawn and 67 without. Other rooms were not compared.
- **Fog:** with the frame's own fog values, pixels within 16 levels of the frame go from 65% to 75%. **Sky:** the record, palette and flag match the frame, but no captured frame shows open sky, so the picture itself has not been compared.
- A ROM with a changed colour ran in the ares emulator with Brian's hair showing the new colour.

The checks in [tests/](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/tests/README.md) need your ROM; those against the decompilation also need a clone of it:

- **Exports** (`test_models.js`, `test_gif.py`): all 217 models read back by a separate small glTF reader and compared with the game's math over 4,913 poses, worst vertex under 0.001 units; the GIF encoder read back by another decoder.
- **The world** (`test_world.js`): all 67 monsters and 440 animations, the 8 bosses, and all 36 maps with their 258 rooms read and drawn without an error, every texture load resolved and every door leading to a room that exists; the story order of the maps and the monsters' areas held against the ROM.
- **The files** (`test_images.py`): the page and the command-line version export the same 3,466 files with the same content and the same `manifest.csv`, byte for byte; the whole export built back gives the original ROM; edits of every format and kind, and what an earlier version left behind, give the same ROM, report and refusals from both; damaged and foreign catalogues are refused by both in the same words.
- **The page** (`test_page.js`): in a real browser, open the ROM, the remembered ROM, the textures a model draws (the files the index gives it), save, Export all, Replace, refusals, colours, Build ROM (the command-line version's bytes and report), the Textures tab, Add a zip, a working folder (a stand-in for the folder dialog), and an earlier version's working folder and browser storage, refused or offered back unchanged.
- **Against the decompilation:** every exported file has the content key of the decompilation's own file (its `tools/asset_patches.py`, `image_key`), and 56 edge-case images, each read in the six formats (336 cases), give the same texels, warnings and refusals as its `tools/image_converter.py`, in both front ends (`test_decomp_files.py`, and `test_images.py` after it). `test_decomp.py` puts edits of every format, colours and both together into a copy of a clone with `apply_to_decomp.py`, checks what the script must never do to a developer's files, and builds: the clone builds the application's ROM, byte for byte. `test_catalogue.py` makes `app/catalogue.js` again from the decompilation and finds it byte for byte the same.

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

Names are the index's: Quest 64's official ones where it has them, else the decompilation's. The index has made twelve map names from a constant alone (`Neptys Lair`); they
show as it has them, and a better name there shows here by itself.

The list is in story order, under 8 outdoor areas (`MAP_STORY`); the index gives no order, so this one is the application's own (`MAP_STORY`, in `model_core.js`). A map goes where the story first reaches it, so the ship and cabin rooms sit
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
- Materials: the texture, the game's constant colour as the base colour factor (so that grey textures keep their colour), cut-out as MASK, blended as BLEND, everything else OPAQUE, and
  double-sided where the game does not cull. Tiles are saved at their wrap size with a clamped, repeated or mirrored sampler, so half-stored mirrored textures stay right.
- OBJ has no bones, vertex colours or mirrored sampler. It is the current pose or room, mirrored tiles are doubled and their UVs halved, the constant colour goes to `Kd`, and `vt` is
  flipped for OBJ's bottom-left origin. Rooms lose their baked lighting. Clamped tiles will repeat in tools that always repeat.
- Not carried: reflective parts' texture generation (frozen at the export's camera), second textures, fog, and flames or spinning props.

## Textures

**One file per stored picture.** The files are the decompilation's: every texture and palette that its build keeps as an image, at its path in the catalogue's index
(`files`), 3,261 textures and 205 palettes of the original ROM. The application defines no picture of its own. A palette kept inside records (the maps' 21 palettes in their map
records, the spell bank's 4) has no file: the decompilation keeps it as text. The catalogue doesn't give a palette image's shape (16 x 16 for 256 colours, 16 x 1 for 16, and
three others), so `tools/make_catalogue.py` reads it from the header of the decompilation's own PNG and puts it in the bundled catalogue; a build's catalogue takes it from there
by identity while the palette keeps its number of colours.

**The same content as the decompilation's.** `content` (`images.js`, `images.py`) writes what the decompilation's extraction writes (splat's n64img): RGBA16 and palettes as 8-bit
RGBA, each 5-bit channel `ceil(255 * (v / 31))` and alpha 0 or 255; I4 as grey `ceil(255 * (v / 15))`; I8 as grey; IA4 as grey `ceil(255 * (i / 7))` and alpha; CI4 and CI8 as a
palette image of depth 8 carrying all 16 or 256 colours of the palette the catalogue pairs them with (PLTE and a full tRNS). The decompilation compares images by that content
(`asset_patches.py`, `image_key`: size, depth, colour type, PLTE, tRNS and the pixel rows), not by the PNG's compressed bytes, so an unedited export copied into a clone is no
edit there. The PNG writers of the page and of Python compress differently; their content is the same.

**Read as the decompilation reads it.** For every PNG that follows the PNG standard, `convert` follows `tools/image_converter.py` rule for rule; a file that breaks the standard is refused by both front ends (`readPng`, `png_files.read`: the header first and once, valid lengths of palette, tRNS and sBIT before the image data, one run of image data whose zlib stream ends with its checksum and holds exactly the rows the header gives, an IEND, and a size no larger than 4096 x 4096), where the decompilation's reader might have read it another way. The rules: a PNG of any colour type at 8 bits; palette entries with their tRNS alpha;
the tRNS key of a grey or RGB image; a palette image at any depth; refused for 16-bit samples, an sBIT chunk below 8 bits, grey below 8 bits, an index past the palette, and for the 4-bit formats an odd width.
RGBA16 keeps the top 5 bits of each channel, and alpha from 128; IA4 the top 3 bits of the intensity, and alpha above 128; I4 the intensity divided by 17; I8 the intensity. The
intensity is a grey pixel's value, or a coloured one's Rec. 709 luma (0.2126 R + 0.7152 G + 0.0722 B, summed in that order and rounded half to even, as Python's `round`). Every
pixel is converted, transparent ones too. The warnings are the converter's: pixels partly transparent, in colour, or not opaque where the format stores no alpha.

**Colour-indexed pictures.** A palette image whose PLTE and tRNS are exactly the exported palette gives its indices, as in the decompilation (whose `asset_patches.py` also
refuses a kept image with another palette). Any other image is read by its colours (`rgbaOf`, then `indexed`): each pixel takes the palette entry whose 5-bit colour and alpha bit
it has, the one it had where several have, else the nearest among the entries of its alpha bit (or among all, counted apart), counted in the report; `--strict` or **Refuse colours
not in the palette** refuses it instead. The decompilation takes only the first kind, so "Save for the decompilation" writes the palette image.

**A file is found by its path.** A file's path must end with a catalogued path, from `assets/` or from the folder under it (`find`); `make_catalogue.py` refuses a catalogue in
which one path ends another, so the end of a path names one file. Two files for the same path are refused. A palette file is accepted unchanged and refused changed. A size other
than the stored one is refused. Files from Texture Tool 1 and 2 are named and refused: a name of the form `_<ROM offset>_<W>x<H>_<format>.png`, and `tints.json`. The page refuses
a working folder that has `import/`, `tints.json`, `source/` or an export with another manifest, and offers back what that version kept in the browser (`oldBrowserFiles`)
without reading or removing it.

**What else a change affects.** `Index.reach` goes from the bytes that really change, those of identical copies included where they are asked for, to the pictures that hold them,
from those to the things they belong to (`owners`), and to the lists of the original game that read past another picture into these very bytes (`read_past_by`, with how many).
The page shows it for a texture's whole file, and asks before a replacement or a colour that reaches more than the one thing, picture or surface. For a folder or zip it asks once.
A file edited outside the page can't be asked about: the Edits tab and the report say it. "Used by" is the index's `belongs_to`, and whoever draws the picture through a list that
is another's: the Horse draws Marmaduke's. That is followed along `used_by`, from the picture through display lists to an animation or map file that is a single thing's. Compared
with what all 217 models and 258 rooms draw: every owner added so draws it, and three pictures lack one. Two are scrolling textures that only `DrawMapTranslucent` picks; the page
says that it can't tell, and asks. The third the decompilation counts as unused. What belongs to no thing shows the code that reads it.

**What is drawn, and the file.** The renderer decodes what a display list loads, as the game reads it. The texture tab names the file that holds those bytes (`fileAt`), and shows
the file where the game draws it from its start, in its format, over its width and height (a wrap may repeat it) and on its palette; otherwise it shows the tile as drawn and says
**Drawn here as**. `held_objects/tex_01.i4.png`, 16 x 1 in I4, is drawn so by 104 models, as I8 by Ryure, and as RGBA16 by Edgar, whose list reads 32 bytes, on into the next
picture.

**Identical copies.** Pictures with the same texels, format and size are copies (`copies`); an edit goes into the others only when asked (`--all-copies`, **Also change identical
copies**).

**Grey textures and their colours.** 106 of the 3,261 are grey (78 I4, 26 I8, 2 IA4), mostly on people. The game draws them through a two-cycle combiner, texture x shade, then x
the primitive colour + environment. The primitive colour is the `0xFA` command in the model's own display list: on Brian's head, I4 0x869A50 under 143, 71, 0 is his hair. So the
PNG stays grey, a coloured replacement is reduced to its luma (the report says so), and one grey texture draws in many colours. The Textures tab lists each texture's colours;
behind each, the renderer (the Rsp) records the ROM offset of every `0xFA` command that sets it. Picking a colour writes it for all of that texture's commands of that colour.
Changes live in `colours.json`: `{ "format": 1, "colours": { "asset-10983:0": { "was": [65, 81, 89], "to": [16, 160, 64] } } }`, the list's identity and which of its colour
commands. A build writes bytes +4 to +6 of that command, and only where they are still `was`, so a colour is never put into another command. An entry that isn't a colour change is
named, kept in the file, and stops the build. A file that can't be read is named and never written over. A colour the code sets while running isn't listed. Proof: a ROM built this
way, with Brian's hair at 16, 160, 64, changes 3 bytes and draws green hair in ares.

**A ROM built from the decompilation.** Load the catalogue that build wrote (**Open catalogue**, or `--catalogue` in Python), then the ROM. Its schema (3, as version 1.0 writes),
its original ROM, its index and every asset's bytes where it says are checked, so the application can tell a build's own changes (moved or changed assets, which its catalogue
says) from a catalogue that doesn't describe the ROM, the original ROM given a modified build's catalogue, and a ROM this application built (never a starting point: a texture
edit shows in the catalogued assets; an edit only to code or display lists, such as a colour change, can't be seen by an asset catalogue). The files then have the build's paths.
The models and maps are read through the same catalogue's records, their tables, blocks, regions and layouts where that build put them; a catalogue whose records do not hold
this ROM gives the Textures tab only, and the page says why. The catalogue identifies the assets of its build, not the whole ROM: it is written from the ELF, before the ROM and
its header checksum.

**What a build may report.** A catalogue with a problem is refused, and the message gives the first one. One message is let through: a load that reads past a picture's end into
bytes that the build changed. The original game has six such loads, past four pictures, listed in the bundled catalogue (`past_reads`: picture, list, number of bytes). Only a
message that names one of those six passes, and every picture's bytes are checked as ever. The page then says who the change shows on.

**Save for the decompilation.** The builder makes the changed ROM by its rules, and what changed is taken from those bytes, file by file (`decomp_edits.js`): each changed texture
whole, at its path, with the content the decompilation would extract from the changed ROM, and each colour with its list's identity, its number among the list's colour commands,
and all the colours of that list. A colour in a list that the decompilation keeps as raw words is listed as not carried. `apply_to_decomp.py` finds each file by its identity and
goes by what the clone keeps, the untouched file with its kept change, as the clone's own `asset_patches.py` works it out: a file that holds anything else is left alone, and
nothing is written. That kept state must be the picture that the edit was made from. A list must set the same colours in the same order, comments left out, and draw the same with
the ones to change as the original does, unless the edits were made on a ROM that this clone built itself. The clone's own converter has to make the application's bytes. Only
then does it copy what it replaces to `asset_explorer_before/`, write, and keep each file with `asset_patches.py`. A failure or a signal puts back its own files and rows and no
others; after a kill or a full disk the next run finishes what is missing. One run at a time holds a lock. A colour-indexed picture goes as colour numbers, so its palette goes
along as a hash, and a clone that changed it is told to look.

**Exports are always the original files,** even while a replacement is on: what you replaced is already in the working folder. Save this texture saves the file as the ROM on
screen holds it.

## The page

**Left tabs.** Models (with Show: Brian, Monsters, Bosses, NPCs), Maps and Textures. Each list comes back to what you last had open in it,
down to the animation or the room.

**Right tabs.** Info. Bones: the tree, click one to see its pivot, parent, display list and keys and to highlight it on the skeleton.
Display lists, on a model: the list table, click one to draw only that list (the others still run, drawing nothing, for the state they leave).
Objects, the same tab on a room: the actors and placed objects, click one to draw only it. Textures and Edits: see Textures above. Each texture a model or room draws names the file that holds its bytes (`fileAt`); `test_page.js` holds Hell Hound's against the files the index gives it.
disagreeing. The saved picture is the stored one, which can be smaller than the tile the game draws from it (24 x 16 stored, wrapped to 32 x 16).

**Actors in rooms** (toggle, on by default): the NPCs and boss the game places, in their idle, in the game's actor lighting. Exports
of a room include them when they are on. Only the NPCs placed by a room's NPC record are here, at their placed spots. Scripted
scenes can move them; the viewer doesn't play those.

**Sky and Fog** (rooms): see Sky and fog above. **N64 depth** (rooms): on, each surface's own z compare, z update and decal offset as the game sets them; off, a plain depth buffer.
**Transparent:** no background;
Save PNG keeps it. **Background colour:** the colour box. **Forget saved ROM:** the page keeps a copy of the ROM in this browser's
own storage so it can reopen it; the copy never leaves the computer, and this removes it.

**Export GIF:** one loop of the animation at the game's rate and the chosen speed, at 320 x 240, 480 x 360 or 640 x 480, optionally
transparent (GIF has one on-or-off level of transparency, so edges are hard). It keeps your camera; a picture narrower than the
window still shows the window's width. One 256-colour palette for the whole loop. Models only.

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
- A headless browser cannot work a native dialog, so the folder picker and the permission prompt after a reload are untested. The tests run the same folder code on the browser's private folder over a local server.
- The tests run Open ROM through the file input, but no one has yet dragged a file onto the page in a test. Orbit, pan,
  zoom and the fly keys have no test either.
- Actors were checked against a real frame only in Melrode room 0 (where the NPC stands, median difference 11 with it drawn, 67
  without), plus Larapool's total of 2,258 triangles, which equals MARO's.
