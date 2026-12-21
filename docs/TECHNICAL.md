# Technical reference

This document describes how Eltale Asset Explorer reads the game's data, how it converts and writes textures, and how its
results were verified. It is intended for developers who want to understand or maintain the implementation. The
[README](../README.md) describes the application from a user's perspective, and
[DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md) describes its architecture,
checks and release process.

The [Eltale decompilation](https://github.com/CanadaX21/Eltale) is the authoritative description of the game. Function, type
and symbol names in this document are the decompilation's (version 1.0), and source paths such as `src/world/map.c` refer to
its repository; its [guide to the source](https://github.com/CanadaX21/Eltale/blob/main/src/README.md) explains where each
system lives. Names in the form `listAnims` or `fileAt` belong to Asset Explorer's own code. ROM offsets and RAM addresses
are those of the original Japanese ROM.

## How the implementation was verified

The model and map readers are ports of the decompilation's code. They were compared with the running game using frames and
RAM contents captured from an emulator. Those captures cannot be published, so the comparisons that use them are not part of
this repository. Their results:

| Subject | Result |
|---|---|
| Brian | His field idle animation matches the game: all 23 part matrices agree within 1/65536, and the frame has 273 triangles |
| Monsters | 11 Hell Hounds captured during a battle, one of them attacking, match the game. All 67 monsters and 440 animations run without errors and were inspected visually; the others were not compared with the game |
| Bosses | All 8 bosses and 47 animations were inspected visually but not compared with the game. They use the same drawing code as the monsters |
| NPCs | The 6 NPCs drawn in one frame of Melrode match the game's matrices. All 141 models and 466 animations run without errors |
| Maps | In that frame, all 62 static models match the placements read from the ROM, and 143 floor heights match the game's. All 36 maps and 258 rooms run without errors, and every door leads to a room that exists. A whole frame rendered by the viewer differs from the emulator's by a median of 6 of 255 per channel: close, but not pixel-identical |
| Actors in rooms | Around Melrode's NPC, the median difference from that frame is 11 with the NPC drawn and 67 without it. Other rooms were not compared |
| Fog | With the frame's own fog values, the share of pixels within 16 levels of the captured frame rises from 65% to 75% |
| Sky | The sky record, palette and flag match the frame, but no captured frame shows open sky, so the rendered sky has not been compared |
| Colour changes | A ROM with a changed colour command ran in the ares emulator with Brian's hair in the new colour |

The automated checks in [tests/](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/tests/README.md) require your
ROM, and those that involve the decompilation also require a clone of it:

- **Exports** (`test_models.js`, `test_gif.py`): all 217 models are exported, read back by an independent glTF reader and
  compared with the game's transforms over 4,913 poses, with a worst vertex error below 0.001 units. The GIF encoder's output
  is decoded by a separate decoder. The NPC animations marked "not played" are counted against the decompilation's 177 of 466.
- **The world** (`test_world.js`): all 67 monsters and 440 animations, the 8 bosses, and all 36 maps with their 258 rooms are
  read and drawn without errors, every texture load is resolved, and every door leads to an existing room. The story order of
  the maps and the monsters' areas is checked against the ROM.
- **The files** (`test_images.py`): the browser application and the command-line version export the same 3,466 files with
  the same content and a byte-identical `manifest.csv`. Building the whole export back produces the original ROM. Edits of
  every format and kind produce the same ROM, report and rejections in both, including files whose path matches no texture,
  malformed PNG files and every form of `colours.json`. Damaged and foreign catalogues are rejected by both with the same
  message.
- **The browser application** (`test_page.js`, in Edge): opening the ROM, reopening the stored ROM, the textures a model
  draws (against the files the index assigns it), saving, Export all, Replace, rejections, colours, Build ROM (against the
  command-line version's bytes and report), the Textures tab, Add a zip, a working folder (using the browser's private file
  system in place of the folder dialog), and a built ROM opened with a matching catalogue, which must not replace the stored
  original ROM.
- **Against the decompilation:**
  - `test_decomp_files.py` checks that every exported file has the same content key as the decompilation's own file (its
    `tools/asset_patches.py`, `image_key`). It also checks that 56 edge-case images, each converted to the six formats
    (336 cases), give the same texels, warnings and rejections as the decompilation's `tools/image_converter.py`.
    `test_images.py` then holds the browser's conversion to the same reference.
  - `test_decomp.py` transfers edits of every format, colour changes and both together into a copy of a clone with
    `apply_to_decomp.py`, and checks what the script must never do to a developer's files. The clone must then build the same
    ROM as Asset Explorer, byte for byte.
  - `test_catalogue.py` regenerates `app/catalogue.js` from the decompilation and confirms that it is byte-identical.

## Where the definitions come from

Every table, block, RAM region and record layout that the model and map readers use comes from the records section of the
open ROM's catalogue (schema 3; see the decompilation's
[CATALOGUE.md](https://github.com/CanadaX21/Eltale/blob/main/docs/CATALOGUE.md)):

- the root tables, by symbol: `gMonsterSets`, `gBossFiles`, `gBossPlacements`, `gBossBaseData`, `gBossAnimTables`,
  `gBrianAnimRom`, `gBrianAnims`, `gMapTable`, `gRegionBlocks`, `gNpcBlobs`, `gSkyRecords`, `gDayPalettePeriods`,
  `gPropAlpha` and others;
- the ROM blocks (`brian_model`, `segment1_gfx`, `gameplay_common`, `cutscene_bank` and others) and the RAM regions
  (`monster_file`, `boss_file`, `brian_anim`, `segment1` and others);
- the buffers the main program declares (`gSkyPalettes`, `gSkyTexture` and others);
- every record's size and field offsets, generated from the decompilation's C types.

The application and the checks use the bundled catalogue for the original ROM (`setCatalogue`). The catalogue of a ROM built
from the decompilation supplies that build's addresses instead. The few rules that the catalogue does not describe remain in
Asset Explorer's code with their source references: `LoadMap`'s selection of what to load, the three words of a region block,
and the scroll textures that `DrawMapTranslucent` names. The definitions that Asset Explorer keeps itself are listed in
[DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md).

## Models and animation

The decompilation's [PLAYER.md](https://github.com/CanadaX21/Eltale/blob/main/docs/PLAYER.md),
[MONSTERS.md](https://github.com/CanadaX21/Eltale/blob/main/docs/MONSTERS.md) and
[NPCS.md](https://github.com/CanadaX21/Eltale/blob/main/docs/NPCS.md) describe these systems in full. The structures the
viewer reads:

| Structure | Size | Fields |
|---|---|---|
| `AnimEntry` | 0xC | s16 part count, s16 frame count, `ModelPart*`, `Gfx**` display list table |
| `ModelPart` | 0x20 | `ModelKeyFrame*`, u16 key count, u16 frame count, pivot (3 floats), s8 parent + 1 (0 = root), s8 display list (-1 = none), u8 flags, `s32*` per-frame display list table or NULL, u16 its length |
| `ModelKeyFrame` | 0x34 | 9 floats (x, y, z, three angles in degrees, three scales), tension, continuity, bias, u16 linear flag, u16 frame |

- **Sampling.** Each part is sampled with Kochanek-Bartels splines at `frame % part.frames` (`SampleSpline`), so an animation
  stores keyframes, not frames.
- **Transforms.** A part's matrix is built by `BuildSRTMatrix(x, y, z, key+0x10, key+0xC, key+0x14, scales)` (note the order of
  the angles), then offset by its pivot (`ApplyPivotOffset`) and multiplied by its parent's (`MatrixMultiply`). Vertices are
  stored in model space, not relative to their bone. A part with no display list still positions its children: Brian's part
  22, for example, carries the cape.
- **Per-frame display lists.** A per-frame table selects a part's display list by the game's total frame counter, not by the
  animation frame. Brian's head uses it for the blink: an 80-entry table selects list 0 (eyes open), 23 (closed) or 24 (half
  closed) at positions 20-21 and 28-29. Each list loads its own face texture and branches to the same head mesh, so an edit to
  Brian's face must be made to all three textures.
- **Vertex buffer.** Vertices are transformed when `G_VTX` loads them and keep the matrix they were loaded under, so the
  renderer uses a persistent vertex buffer.

**Monsters.** `gMonsterSets` (ROM 0x56DA0, 0x14 bytes per set: file start, file end, animation tables, base stats, names)
describes six sets. A set's whole file is loaded to 0x8020E6F0 with its pointers already absolute, and `tables[model ID]` is
that monster's `AnimEntry` array.

- The array's length is not stored. `listAnims` reads entries while they are valid and share the first entry's display list
  table; across all 67 monsters the second condition never decides the length. Each monster has between 4 and 10 animations.
- The base stats record (0x38 bytes) stores the monster's own model ID at +2, its scale at +0x20 and its hit animation at
  +0x28. Animations 0 and 1 are idle and walk (`src/actors/npc_enemy.c`); the two AI option records at +0x2C and +0x30
  (0x18 bytes each: +8 animation, +0xA next, +0xC recovery) name the rest. The viewer's labels are the index's roles, which
  come from the same records: standing, walking, hit, move 0 and so on.
- An animation without a role is labelled "not played". Most monsters have two or three such animations, mostly of the same
  length as the monster's walk or hit animation. This follows from the tables and calls in the decompilation, not from running
  the game.
- Where a monster is met comes from the encounter tables (`monsterLocations`). A ROM set is not a region: set 4 contains the
  monsters of Windward Forest, Baragoon Tunnel and the Isle of Skye, and the map's area field selects the set per room.
- The list groups monsters by game area, not by ROM set. Which maps belong together comes from the game's Map page region
  table (0x80060F30), and the order from a Quest 64 walkthrough (`WALKTHROUGH`; Eltale's story order was not checked
  against it separately). A monster met in two areas is listed under both, and the Info tab gives its ROM set and model ID.
- `DrawEnemies` and `DrawBoss` call `DrawModel(1, ...)`, which keeps the root's x and z fixed, so **In place** is on by
  default for monsters and bosses.

**Bosses.** Each boss has its own file, loaded to 0x802A7BC0 (the `boss_file` region) and listed by boss number
(`bosses()` in `model_core.js`); the order of the files in the ROM differs, with Nepty's first. The file table, the
placements, the base data (0x38 bytes, as for monsters) and the animation tables are in the cutscene bank, and the checks
confirm that number, model ID and table agree across them. Every boss animation plays at rate 1 (`gBattleState & 0x100`).
Effect scripts create effects but never set an animation, so "not played" applies to bosses too: Beigis's animations 7 and 8,
for example.

**Playback rates.** Each animation has a playback rate: `AdvanceAnimation` advances the frame by the rate on each tick (and the
total frame counter by 1), and frame counts assume that rate, so a 700-frame walk at rate 10 takes 70 ticks. The
`SetAnimation` calls give these rates:

| Animation | Rate |
|---|---|
| Monster walk and hit | 10 (1 in a boss battle, `gBattleState & 0x100`) |
| Other monster animations | 1 |
| Brian's walk and run | from the analog stick: `want * 14 + 3`, from 3 to 24 and up to 31; the viewer uses 10 for the walk and 31 for the run |
| Brian's other animations | 1, except that the walk through a door is animation 1 at rate 10 |

A monster animation that is not played but has the length of its walk or hit animation is also shown at rate 10, marked as an
assumption.

## NPCs

The NPC lists in the map headers contain 157 records, which place 141 distinct models. A record's model pointer leads
directly to the model's `AnimEntry` array, so no model needs to be cut out of its area's data by offset. An area's NPC data
(its blob) is loaded to 0x8020E6F0, with the held objects and Shannon always loaded beside it, and some NPCs use textures from
Brian's block, so `npcMemory` maps Brian's block as well. NPCs are listed by the area where each is first met, in story order,
and named from the index by map and record.

**Which animations are played.** According to the decompilation (NPCS.md, "The animations the code plays"), every call that
sets an NPC's animation is in the main program's C (`SpawnNPCs`, `UpdateNPCs`, `StartNPCTalk`, `ResumeNpcAfterTalk`); no
overlay, event file or library routine sets one. Those calls play:

- animation 0, standing, for every NPC;
- animation 1 when the NPC wanders (`NPC_KIND_WANDERS`) or turns to face Brian when he talks to it (unless the record has
  `NPC_REC_NO_TURN`);
- the talk animation named in the NPC's record, once the turn is complete.

The decompilation therefore types exactly those entries of each NPC's animation table and keeps the rest as raw data: 177 of
the 466 entries. The index lists the typed entries, and the viewer marks every other entry "not played" (`Index.listedAnimations`). Like
the monsters' labels, this rests on a reading of the code, not on observing every scene.

## Maps

Map names come from the index: Quest 64's official names where they exist, otherwise the decompilation's. For twelve maps the
index derives the name from a constant alone (`Neptys Lair`), and the viewer shows those names as the index gives them.

The map list is in story order, grouped under the 8 outdoor areas (`MAP_STORY` in `model_core.js`). The catalogue does not
include a story order, so Asset Explorer keeps its own; the decompilation's
[WORLD.md](https://github.com/CanadaX21/Eltale/blob/main/docs/WORLD.md) and `tools/world.py` derive one from the game's
data. A map appears where the story first reaches it, so the ship and cabin rooms come before West Carmagh: the ferry from
Dondoran Flats is how Brian gets there. The order was first taken from a Quest 64 walkthrough and then checked against the
ROM: each map has a door from a map earlier in the list, and the game's boss numbers increase along it. This shows that the
order is possible and consistent with the bosses, not that it is the only possible order; several maps can be reached in
more than one order.

`LoadMap` (`src/world/map.c`) decides what is in RAM, and `mapMemory` copies the same blocks to the addresses the catalogue
gives: the map's file at its header's address and gameplay common at 0x80100000; interiors common at 0x8010FE00 when
`flags & 2`; a region block at 0x801F8000 when `flags & 7`; the shared field block at 0x801E0000 for maps 3, 5, 7 and 12; and
the room's sky record. The last word of a map's header is its room count.

- **Placed models.** A room's submap names a model set, whose placed models (0x18 bytes: x, y, z, angle, scale, geometry
  index, flags) are stored in lists: one per tile, or a single list when the set is not tiled, plus the untiled models. The
  game draws only the models near the camera; the viewer draws all of them.
- **Floor heights.** Models flagged 0x8000 (970 of them, mostly trees and some terrain) take their height from the floor
  when the map loads: `pollFloor` reimplements `PollWorldCollision`, `PollModelInstance` and `PollModelFaces`. Using the y
  stored in the file leaves them floating or buried.
- **Drawing passes.** The low byte of the flags selects how a model is drawn, as in `SortMapModels`: 0 and 8 are ordinary
  models, and flag 0x4000 moves one to a second pass; 1-3, 0x7F and 0x80 are translucent billboards (1-3 sway in the game but
  are drawn at rest here); 0x40-0x44 have scrolling textures (drawn at rest); 0x10 are trees and props, which share a layout
  (the index gives the type) and turn to face the camera; 0x11 and 0x12 are flames and 0x82 spinning props, which are not
  drawn yet; 0x81, 0x83 and 0x84 draw nothing themselves.
- **Lighting.** Each room uses its own light record. When the record has several keys, the viewer uses the midday key; the
  game interpolates between them through the day. The game also rotates its fill light with its camera, while the viewer uses
  a fixed one, so rooms are close to the game's colours but not exact.
- **Doors.** A door (0x24 bytes) leads to a map, room and entrance; a door with flag 0x10 requires the item shown. Door and
  entrance labels are placed on the floor beneath them and use the index's map names. Rooms have no names in the ROM's
  tables, so they are numbered.

The maps' CI8 textures that load `gMapPalette` are drawn through a palette that `FadeMapPalette` fades between three palettes
by time of day: palette 0 by day, 1 in the evening and 2 at night (VIEW.md). Their files are exported with palette 0, and the
viewer shows the daytime colours.

## Sky and fog

The sky and fog follow `DrawSky` in `src/world/map.c` and `src/graphics/lighting.c`, all at midday, like the lighting.

- **Light keys.** A light key (0x3C bytes) holds a time, the ambient colour, two light colours, the fog colour, and the fog's
  near and far values. `UpdateMapLights` interpolates between keys, and `gSPFogPosition` receives the range.
- **Background.** Maps with flag 0x80 clear to the fog colour, others to black. When the light record's flag 4 is set, the sky
  record's display list is drawn around the camera (at camera y - 10), under a white primitive colour.
- **Sky palette.** The sky's palette is the current day period's (`gDayPalettePeriods`, ROM 0x4EAD0: time, palette, fade
  steps), so the viewer's time of 13,500 selects period 1. In a frame captured at time 7,996, RAM holds palette 0 of the
  record, as the table predicts.
- **Fog.** Fog is applied in the blender's first cycle, mix(input, fog colour, shade alpha), on surfaces that set `G_FOG` and
  use that blender. The alpha is computed per vertex from the game's z divided by **|w|**, so a vertex behind the camera
  receives none. Using z/w instead puts fog on all of the nearby ground, which the captured frame does not show.
- **Fog range.** The viewer's fog uses the game's near and far planes (15 and 2400, from the default camera setup) with the
  viewer's own camera. From far outside a room everything is fully fogged, so **Fog** is off by default; **Sky** is on. Fog is
  not drawn on models.

To check the fog, the comparison used the frame's own values (fog 962 to 998, colour 75, 129, 156, which the light keys
predict to within rounding). With fog applied, the share of pixels within 16 levels of the captured frame rises from 65% to
75%.

## Textures and palettes

### One file per stored image

Asset Explorer defines no images of its own. Its files are the decompilation's: every texture and palette that the
decompilation's build stores as an image, at the path the catalogue's index gives it (`files`), 3,261 textures and 205
palettes in the original ROM. Palettes that are stored in record files (the 21 map palettes in the map records and the 4 in
the spell bank) have no image file, because the decompilation stores them as source. The catalogue does not record the
dimensions of a palette image (16 x 16 for 256 colours, 16 x 1 for 16, and three other shapes), so `tools/make_catalogue.py`
reads them from the decompilation's PNG headers and writes them into the bundled catalogue; a build's catalogue takes them
from there by identity, provided the palette keeps its number of colours.

### Export: the same content as the decompilation

`content` (in `images.js` and `images.py`) produces exactly what the decompilation's extraction writes (splat's `n64img`):

| Format | Exported as |
|---|---|
| RGBA16 and palettes | 8-bit RGBA; each 5-bit channel becomes `ceil(255 * (v / 31))`, and alpha is 0 or 255 |
| I4 | 8-bit greyscale, `ceil(255 * (v / 15))` |
| I8 | 8-bit greyscale |
| IA4 | 8-bit greyscale `ceil(255 * (i / 7))` with alpha |
| CI4 and CI8 | an 8-bit indexed-colour PNG carrying all 16 or 256 colours of the palette that the catalogue pairs with the texture (PLTE and a full tRNS chunk) |

The decompilation compares images by this content (`asset_patches.py`, `image_key`: dimensions, bit depth, colour type, PLTE,
tRNS and the unfiltered pixel rows), not by the PNG's compressed bytes. Copying an unmodified export into a clone therefore
leaves the clone unchanged. The PNG encoders of the browser and of Python compress differently, but their content is the
same.

### Import: the decompilation's conversion rules

**Validating the PNG.** Both front ends (`readPng` in `images.js`, `png_files.read` in Python) check the structure of a PNG
strictly before converting it. They reject a file that breaks the PNG specification, where the decompilation's reader might
interpret it differently. A valid file has:

- the IHDR chunk first and only once;
- PLTE, tRNS and sBIT chunks of valid lengths, placed before the image data;
- consecutive IDAT chunks whose zlib stream ends with its Adler-32 checksum and contains exactly the rows that IHDR declares;
- an IEND chunk;
- dimensions no larger than 4096 x 4096, checked before anything is allocated.

**Converting.** For every valid PNG, `convert` follows the decompilation's `tools/image_converter.py` rule for rule. Any colour
type is accepted at 8 bits per sample, palette entries take their alpha from tRNS, the tRNS key of a greyscale or RGB image is
honoured, and an indexed-colour image is accepted at any bit depth. A file is rejected for 16-bit samples, an sBIT chunk
below 8 bits, greyscale below 8 bits, an index beyond the palette, or an odd width in a 4-bit format.

| Target format | Rule |
|---|---|
| RGBA16 | each channel keeps its top 5 bits; alpha is set from 128 |
| IA4 | the top 3 bits of the intensity; alpha is set above 128 |
| I4 | the intensity divided by 17 |
| I8 | the intensity |

The intensity is a greyscale pixel's value, or a colour pixel's Rec. 709 luma (0.2126 R + 0.7152 G + 0.0722 B, summed in that
order and rounded half to even, as Python's `round` does). Every pixel is converted, including transparent ones. The warnings
are the converter's: pixels that are partly transparent, coloured, or not opaque where the format stores no alpha.

**Colour-indexed images.** An indexed-colour PNG whose PLTE and tRNS match the exported palette exactly supplies its indices
directly, as in the decompilation, whose `asset_patches.py` also rejects a kept image with a different palette. Any other
image is matched by colour (`rgbaOf`, then `indexed`): each pixel takes the palette entry with the same 5-bit colour and alpha
bit, preferring the entry it had before where several match, and otherwise the nearest entry with the same alpha bit (or the
nearest of all, counted separately). The report counts these pixels; `--strict` or **Reject colours outside the palette**
rejects the file instead. The decompilation accepts only the first kind, so **Save for the decompilation** always writes an
indexed-colour PNG.

### Locating a file by its path

A file's path must end with a catalogued path, counted either from `assets/` or from the directory below it (`find`).
`make_catalogue.py` rejects a catalogue in which one path ends another, so the end of a path always identifies one file. Two
files for the same path are rejected. A palette file is accepted if unchanged and rejected if changed, and a file whose
dimensions differ from the stored image is rejected. A PNG whose path matches no catalogued file is rejected by name; other
files in an edits folder are ignored.

### What else a change affects

`Index.reach` starts from the bytes that actually change, including those of identical copies when you ask for them, and
finds the images that contain them, the things those images belong to (`owners`), and the display lists of the original game
that read past another image into those same bytes (`read_past_by`, with the number of bytes). The browser application shows
this for a texture's whole file and asks for confirmation before a replacement or colour change that affects more than one
thing, image or untextured surface; for a folder or zip it asks once. A file edited outside the application cannot be
confirmed in advance, so the Edits tab and the build report describe its effect instead.

**Used by** is the index's `belongs_to`, extended to whatever draws the image through a display list that belongs to
something else: the horse, for example, draws Marmaduke's textures. This is followed along `used_by`, from the image through
display lists to an animation or map file that belongs to a single thing. Compared with what all 217 models and 258 rooms
actually draw, every owner found this way does draw the image, and three images have no owner. Two are scrolling textures
that only `DrawMapTranslucent` selects at run time, for which the application says that it cannot tell and asks for
confirmation; the decompilation considers the third unused. For an image that belongs to nothing, the application shows the
code that reads it.

### What is drawn, and which file holds it

The renderer decodes what a display list loads, exactly as the game reads it. The Textures tab names the file that holds
those bytes (`fileAt`). It shows the file as stored only when the game draws it from its first byte, in its own format, over
its own width and height (wrapping may repeat it) and with its own palette; otherwise it shows the tile as drawn and labels it
**Drawn here as**. The greyscale strip `held_objects/tex_01.i4.png` (16 x 1, I4), for example, is drawn as stored by 104
models, as I8 by Ryure, and as RGBA16 by Edgar, whose load reads 32 bytes and therefore continues into the next image.

**Identical copies.** Images with the same texels, format, dimensions and palette are copies (`copies`). An edit is written to
the other copies only when you ask for it (`--all-copies`, **Also change identical copies**).

### Colour commands

106 of the 3,261 textures are greyscale (78 I4, 26 I8 and 2 IA4), mostly on NPCs. The game draws most of them through a
two-cycle combiner that multiplies the texel by the shade (the lit vertex colour) and then by the primitive colour, and adds
the environment colour, which is black in the shipped game (VIEW.md). The primitive colour is set by a `gsDPSetPrimColor`
command (opcode 0xFA) in the model's display list. On Brian's head, for example, the I4 texture at ROM 0x869A50 is drawn under
143, 71, 0: that is his hair. The PNG therefore stays greyscale, a coloured replacement is reduced to its luma (the report
says so), and one greyscale texture can appear in many colours. Because the RDP keeps the primitive colour until another
command changes it, one command can colour several textures and untextured surfaces.

The Textures tab lists the colours a texture is drawn under whenever the combiner of that draw uses the primitive colour: for
every greyscale texture, and for a full-colour texture when that colour is not white. For each colour, the renderer (`Rsp`)
records the ROM offset of every 0xFA command that set it, and choosing a new colour rewrites all of that texture's commands of
that colour.

Colour changes are stored in `colours.json` by the identity of the display list and the position of the command among that
list's colour commands. For example:

```json
{ "format": 1, "colours": { "asset-10983:0": { "was": [65, 81, 89], "to": [16, 160, 64] } } }
```

changes the first colour command of the Were Hare's display list `dl_02` (`asset-10983`) from 65, 81, 89 to 16, 160, 64. A
build writes bytes +4 to +6 of that command, and only where they still hold the `was` colour, so a colour is never written
into a different command. An entry that is not a valid colour change is named, left in the file, and prevents the build. A
file that cannot be read is named and never overwritten. Colours that the code sets at run time are not listed. Verified: a
ROM built with Brian's hair set to 16, 160, 64 changes 3 bytes and shows green hair in ares.

## ROMs built from the decompilation

Load the catalogue that the build wrote (**Open catalogue**, or `--catalogue` in Python), then the ROM. Asset Explorer checks
the catalogue's schema (3, as version 1.0 writes), its original ROM, its index, and that every asset has the recorded bytes at
the recorded location. This distinguishes a build's own changes (moved or changed assets, which its catalogue records) from a
catalogue that does not describe the ROM, from the original ROM paired with a modified build's catalogue, and from a ROM that
Asset Explorer built. The last cannot be used as a starting point: a texture edit shows up in the catalogued assets, but an
edit only to code or display lists, such as a colour change, is invisible to an asset catalogue.

The files then take the build's paths. The models and maps are read through the same catalogue's records, with the tables,
blocks, regions and layouts at the locations that build gave them. A catalogue whose records do not match the ROM leaves only
the Textures tab available, and the application says why. The catalogue identifies the assets of its build, not the whole
ROM: it is generated from the ELF, before the ROM image and its header checksum are produced.

**Problems a build may report.** A catalogue that reports a problem is rejected, and the message gives the first problem. One
kind of message is allowed: a load that reads past an image's end into bytes that the build changed. The original game has six
such loads, past four images, listed in the bundled catalogue (`past_reads`: image, display list, number of bytes). Only a
message that names one of those six is accepted, every image's bytes are still checked, and the application then reports
where the change appears.

## Transferring edits to the decompilation

**Saving.** The builder produces the changed ROM by its usual rules, and `decomp_edits.js` derives the edits from those bytes,
file by file. Each changed texture is included whole, at its path, with the content that the decompilation would extract from
the changed ROM. Each colour change is included with its display list's identity, its position among that list's colour
commands, and all of the list's colours. A colour in a display list that the decompilation keeps as raw data, because no known
code draws it, is listed as not transferred.

**Applying.** `apply_to_decomp.py` locates each file by its identity and works from what the clone keeps, namely the unmodified
extracted file plus its kept change, as the clone's own `asset_patches.py` computes it.

- A file that contains anything else is left alone, and nothing is written.
- That kept state must be the image the edit was made from.
- A display list must set the same colours in the same order (ignoring comments) and use the colours being changed for the
  same surfaces as the original, unless the edits were made on a ROM that this clone itself built.
- The clone's own converter must produce Asset Explorer's bytes.

Only then does the script copy what it replaces to `asset_explorer_before/`, write the files, and keep each one with
`asset_patches.py`. A failure or a signal restores the script's own files and rows and no others; after a forced termination
or a full disk, the next run completes what is missing. A lock file ensures that only one run works on a clone at a time. A
colour-indexed image is transferred as palette indices, so a hash of its palette is included, and the script warns
(`LOOK:`) when the clone's palette differs or cannot be compared.

**Exports always contain the original files,** even while a replacement is active, because your replacements are already in
the working folder. **Save this texture** saves the file as it is in the ROM currently displayed.

## Exporting models and rooms

**Export glTF** saves a single `.glb` file with its textures embedded. **Export OBJ** saves a zip of `.obj`, `.mtl` and PNG
files. Nothing is uploaded. A file made from the ROM contains game data, so keep it to yourself.

- **Skeleton and animation.** A model's `.glb` has a real skeleton and every animation, baked at the frames the game displays,
  one every 1/30 s (so a walk at rate 10 keeps every tenth frame). Bones sit at the game's pivots and follow its hierarchy, so
  each part's rotation and scale reproduce the game's. **In place** applies to the export as it does on screen. Models are
  exported at the game's scale, so a monster fits an exported room.
- **Changing part tables.** A model's part table can change between animations: parts appear and disappear, pivots move, and 7
  models change a parent, such as Brian's staff changing hands. Joints are keyed on what a part draws. A part that switches
  display lists (Brian's head, for the blink) gets one leaf bone per list, with scale 0 or 1 on STEP channels. A moved part
  whose matrix contains shear gets a helper bone above it that carries the rotation and scale, with the second rotation on the
  part's bone. Its keys are exact; between keys it can differ, in the few animations that have such a part.
- **Rooms.** A room's `.glb` is in world space, with its lighting baked into vertex colours and `KHR_materials_unlit`, so it looks
  as it does in the viewer regardless of the scene's lights. Doors and entrances are named empty nodes. Trees face the camera
  in the game, so they keep the orientation the viewer has when you export.
- **Units and colour.** File units are game units x 0.1, so Brian is about 1.4 m tall in a tool that works in metres, and
  models and rooms still fit together. Base colours, vertex colours and OBJ's `Kd` are converted to linear, as glTF and
  Blender expect; PNG files stay sRGB.
- **Materials.** Each material has the texture, the game's constant colour as the base colour factor (so that greyscale
  textures keep their colour), cut-out transparency as MASK, blended transparency as BLEND and everything else as OPAQUE, and
  is double-sided where the game does not cull. Tiles are saved at their wrapped size with a clamped, repeated or mirrored
  sampler, so mirrored textures that store only half of the image are reproduced correctly.
- **OBJ.** OBJ has no bones, vertex colours or mirrored sampler. The export contains the current pose or room, mirrored tiles
  are doubled and their UVs halved, the constant colour goes to `Kd`, and `vt` is flipped for OBJ's bottom-left origin. Rooms
  lose their baked lighting, and clamped tiles repeat in tools that always repeat.
- **Not exported:** reflective parts' texture generation (frozen at the export's camera position), second textures, fog,
  flames and spinning props.

## The viewer

**Left tabs.** Models (filtered with **Show**: Brian, Monsters, Bosses or NPCs), Maps and Textures. Each list returns to what
you last had open in it, down to the animation or room.

**Right tabs.**

- **Info:** where the model or room is stored, and details of the selected animation.
- **Bones:** the skeleton as a tree. Select a bone to see its pivot, parent, display list and keyframes and to highlight it.
- **Display lists** (models): the display list table. Selecting one draws only that list; the other lists still run without
  drawing, for the rendering state they leave.
- **Objects** (rooms): the actors and placed objects. Selecting one draws only that object.
- **Textures** and **Edits**: see [Textures and palettes](#textures-and-palettes). Each texture a model or room draws names
  the file that holds its bytes (`fileAt`); `test_page.js` checks Hell Hound's textures against the files the index assigns
  it. **Save this texture** saves the stored image, which can be smaller than the tile the game draws from it (a 24 x 16
  image wrapped to a 32 x 16 tile, for example).

**Actors in rooms** (on by default): the NPCs and the boss that the game places in the room, in their idle animations and the
game's actor lighting. Room exports include them while they are shown. The viewer places only the NPCs from the room's NPC
records, at their recorded positions, in their standing animation. In the game, wandering NPCs (`NPC_KIND_WANDERS`) walk
around (`UpdateNPCs`), and the ending places NPCs of its own, which the viewer does not show.

**Other controls.** **Sky** and **Fog** (rooms): see [Sky and fog](#sky-and-fog). **N64 depth** (rooms): when on, each surface
uses the depth compare, depth update and decal offset that the game sets for it; when off, a standard depth buffer.
**Transparent** removes the background, and **Save PNG** keeps the transparency. **Forget saved ROM** deletes the copy of the
ROM that the application stores in the browser; the copy never leaves the computer.

**Export GIF** saves one loop of the animation at the game's rate multiplied by the chosen speed, at 320 x 240, 480 x 360 or
640 x 480, optionally with a transparent background (GIF supports only fully transparent or opaque pixels, so edges are
hard). It keeps your camera, and an image narrower than the window still shows the window's width. The whole loop uses one
256-colour palette. GIF export is available for models only.

**Playback.** Loop is on by default. When it is off, an animation plays once and stops at frame 0; Play starts it again, and
selecting another animation plays that one. Animations play at the game's rate, so a walk at rate 10 shows every tenth frame
(of 200 frames, the last one shown is 190); the slider reaches every frame. The game itself never stops an animation: when one
ends, it plays the next one it was given, usually the idle. Turning Loop off is a way to examine one animation.

## Known limitations

- Monsters are drawn with the viewer's default lights, not those of their region or battle. Their display lists set their own
  render modes.
- Some animations move Brian a long way by design (root motion): in animation 9 he lies on the ground, and in 16 he leaps. Zoom
  out or use **In place**. The game zeroes the root's x and z only in states 0xA and 0xB, so **In place** is off by default for
  Brian.
- Brian's animation labels are the index's roles, derived from the decompilation's source. Animations 4, 5, 6 and 19 have
  none. No label has been verified by watching the game.
- A model's lights are taken from one frame of map 0, not chosen per map. Fog is not drawn on models, although the game's model
  rendering mode has fog enabled.
- Billboard parts (flag 1) are drawn as ordinary parts. None of Brian's 30 animations uses one.
- Texture generation (16 of Brian's vertices per frame) follows the camera. In the test frame, the game's look-at axes equal
  its view matrix's right and up vectors, including signs, and the viewer derives its axes the same way. Scale:
  `gSPTexture(size << 6)` corresponds to `size` texels (`src/graphics/effects.c`).
- Blending is a simplified interpretation of the render mode: opaque, cut-out or alpha blend.
- A headless browser cannot operate a native dialog, so the folder picker and the permission prompt after a reload are
  untested. The checks run the same folder code on the browser's private file system through a local server.
- The checks open the ROM through the file input, but dragging a file onto the window, and orbiting, panning, zooming and
  flying, are not tested.
- Actors were compared with a captured frame only in Melrode room 0 (around the NPC: a median difference of 11 with it drawn
  and 67 without it).
