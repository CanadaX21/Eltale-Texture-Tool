# Technical reference

This document describes how Eltale Asset Explorer reads the game's data, how it converts and writes textures, and how its
results were verified. It is intended for developers who want to understand or maintain the implementation. The
[README](../README.md) describes the application from a user's perspective, and
[DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md) describes its architecture,
checks and release process.

The [Eltale decompilation](https://github.com/CanadaX21/Eltale) is the authoritative description of the game. Function, type and symbol names in this document are those of version 1.0 of the decompilation, and source paths such as
`src/world/map.c` refer to its repository; its [guide to the source](https://github.com/CanadaX21/Eltale/blob/main/src/README.md) explains where each
system lives. Lower camelCase names such as `listAnims` and `fileAt` are Asset Explorer's functions. ROM offsets and RAM addresses
are those of the original Japanese ROM.

## How the implementation was verified

The model and map readers are ports of the decompilation's code. They were compared with the running game using frames and
RAM contents captured from an emulator. Those captures cannot be published, so the comparisons that use them are not part of
this repository. Their results:

| Subject | Result |
|---|---|
| Brian | His field idle animation matches the game: all 23 part matrices agree within 1/65536, and the frame has 273 triangles |
| Monsters | 11 captures of Hell Hounds in battle, one of them attacking, match the game. All 67 monsters and 440 animations run without errors and were inspected visually; the others were not compared with the game |
| Bosses | All 8 bosses and 47 animations were inspected visually but not compared with the game. They use the same drawing code as the monsters |
| NPCs | The 6 NPCs drawn in one frame of Melrode match the game's matrices. All 141 models and 466 animations run without errors |
| Maps | In that frame, all 62 static models match the placements read from the ROM, and 143 floor heights match the game's. All 36 maps and 258 rooms run without errors, and every door leads to a room that exists. A whole frame rendered by the viewer differs from the emulator's by a median of 6 of 255 per channel: close, but not pixel-identical |
| Actors in rooms | In the captured Melrode frame (room 0), the area covered by the NPC differs from the frame by a median of 11 with the NPC drawn and 67 without it. Other rooms were not compared |
| Fog | With the frame's own fog values, the share of pixels within 16 levels of the captured frame rises from 65% to 75% |
| Sky | The sky record, palette and flag match the frame, but no captured frame shows open sky, so the rendered sky has not been compared |
| Colour changes | A ROM with a changed colour command ran in the ares emulator with Brian's hair in the new colour |

The automated checks in [tests/](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/tests/README.md) require your
ROM, and those that involve the decompilation also require a clone of it:

- **Exports** (`test_models.js`, `test_gif.py`): all 217 models are exported, read back by an independent glTF reader and
  compared with the game's transforms over 4,913 poses, with a worst vertex error below 0.001 units. The GIF encoder's output
  is decoded by a separate decoder. The number of NPC animations marked "not played" is checked: 182 of 466, the 177 entries that the decompilation stores as
  raw data plus 5 declared entries that the code never selects.
- **The world** (`test_world.js`): all 67 monsters and 440 animations, the 8 bosses, and all 36 maps with their 258 rooms are
  read and drawn without errors, every texture load is resolved, and every door leads to an existing room. The story order of the maps is checked against the ROM: each map is reachable through a door from an earlier one, and
  boss numbers increase along the list. For the monsters, the checks confirm that each area's maps belong to one region of the
  in-game map screen and that the areas cover every battle map; the order of the areas comes from a Quest 64 walkthrough and is
  not checked.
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
  - `test_decomp_files.py` checks that every exported file has the same content key (computed by `image_key` in the
    decompilation's `tools/asset_patches.py`; see [Export](#export-the-same-content-as-the-decompilation)) as the file that
    the decompilation extracts. It also checks that 56 edge-case images, each converted to the six formats
    (336 cases), give the same texels, warnings and rejections as the decompilation's `tools/image_converter.py`.
    `test_images.py` then compares the browser's conversion
    with the same reference results.
  - `test_decomp.py` transfers edits of every format, colour changes and both together into a copy of a clone with
    `apply_to_decomp.py`, and checks that the script never overwrites or discards other work in the clone. The clone must then build the same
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
- the buffers declared in the game's main code (`gSkyPalettes`, `gSkyTexture` and others);
- every record's size and field offsets, generated from the decompilation's C types.

The application and the checks use the bundled catalogue for the original ROM (`setCatalogue`). The catalogue of a ROM built
from the decompilation supplies that build's addresses instead. The few rules that the catalogue does not describe remain in
Asset Explorer's code with their source references: `LoadMap`'s selection of what to load, the layout of a region block's three-word header,
and the scroll textures that `DrawMapTranslucent` names. Definitions that Asset Explorer maintains locally are listed in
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

- **Sampling.** An animation stores keyframes, not frames: each part is sampled with Kochanek-Bartels splines at
  `frame % part.frames` (`SampleSpline`).
- **Transforms.** A part's matrix is built by `BuildSRTMatrix(x, y, z, key+0x10, key+0xC, key+0x14, scales)` (the angle stored at +0x10 is passed first), then offset by its pivot (`ApplyPivotOffset`) and multiplied by its parent's (`MatrixMultiply`). Vertices are
  stored in model space, not relative to their bone. A part with no display list still positions its children: Brian's part
  22, for example, carries the cape.
- **Per-frame display lists.** A per-frame table selects a part's display list by the game's total frame counter, not by the
  animation frame.   Brian's head uses it for the blink: the 80-entry table selects list 0 (eyes open) everywhere except positions 20 and 28,
  which select list 23 (eyes closed), and 21 and 29, which select list 24 (half closed). Brian therefore blinks twice, eight
  frames apart, in every 80-frame cycle. Each list loads its own face texture and branches to the same head mesh, so an edit
  to Brian's face must be made to all three textures.
- **Vertex buffer.** Vertices are transformed when `G_VTX` loads them and keep the matrix they were loaded under, so the
  renderer uses a persistent vertex buffer.

**Monsters.** `gMonsterSets` (ROM 0x56DA0, 0x14 bytes per set: file start, file end, animation tables, base stats, names)
describes six sets. A set's whole file is loaded to 0x8020E6F0 with its pointers already absolute, and `tables[model ID]` is
that monster's `AnimEntry` array.

- The array's length is not stored. `listAnims` reads entries while each has a part count from 1 to 63, a non-zero
  frame count, and part and display list pointers inside the file, and while each shares the first entry's display list table;
  across all 67 monsters the second condition never ends the list. Each monster has between 4 and 10 animations.
- The base stats record (0x38 bytes) stores the monster's own model ID at +2, its scale at +0x20 and its hit animation at
  +0x28. Animations 0 and 1 are idle and walk (`src/actors/npc_enemy.c`); the `aiOptions` array (a pointer
  at +0x30, with its length `aiOptionCount` at +0x2C; 0x18 bytes per option: +8 animation, +0xA next animation, +0xC recovery
  animation) names the rest. The viewer's labels are the index's roles, which
  come from the same records: standing, walking, hit, move 0 and so on.
- An animation without a role is labelled "not played". Most monsters have two or three such animations, mostly of the same
  length as the monster's walk or hit animation. This follows from the tables and calls in the decompilation, not from running
  the game.
- Where a monster is met comes from the encounter tables (`monsterLocations`). A ROM set is not a region: set 4 contains the
  monsters of Windward Forest, Baragoon Tunnel and the Isle of Skye, and the map's area field selects the set per room.
- The list groups monsters by game area, not by ROM set. Which maps belong together comes from the region table of the in-game map screen (0x80060F30), and the
  order from a Quest 64 walkthrough (`WALKTHROUGH`); that order is not checked against Eltale's own data. A monster met in two areas is listed under both, and the Info tab gives its ROM set and model ID.
- `DrawEnemies` and `DrawBoss` call `DrawModel(1, ...)`, which keeps the root's x and z fixed, so **In place** is on by
  default for monsters and bosses.

**Bosses.** Each boss has its own file, loaded to 0x802A7BC0 (the `boss_file` region) and listed by boss number
(`bosses()` in `model_core.js`); the order of the files in the ROM differs, with Nepty's first. The file table, the
placements, the base data (0x38 bytes, as for monsters) and the animation tables are in the cutscene bank, and the checks
confirm that number, model ID and table agree across them. Every boss animation plays at rate 1 (the boss-battle flag, `gBattleState & 0x100`). The effect scripts that a boss's
attacks run create visual effects but never change its animation, so an animation that no record or call selects is marked
"not played" for bosses as well: Beigis's animations 7 and 8, for example.

**Playback rates.** Each animation has a playback rate: `AdvanceAnimation` advances the frame by the rate on each tick (and the
total frame counter by 1), and frame counts assume that rate, so a 700-frame walk at rate 10 takes 70 ticks. The `SetAnimation` calls set the rates in the game. Where a rate depends on conditions while the game runs, the viewer uses
one fixed rate and shows the game's behaviour beside the animation:

| Animation | Rate in the game | Rate in the viewer |
|---|---|---|
| Monster walk and hit | 10, or 1 in a boss battle (the boss-battle flag, `gBattleState & 0x100`) | 10, noted "1 in boss battles" |
| Other monster animations | 1 | 1 |
| Monster animations that are never played | none | 10 if the animation has the length of the walk or hit animation, marked as assumed from its length; otherwise 1 |
| Brian's walk | set from the analog stick as `want * 14 + 3`, where `want` is the requested speed: 3 to 24 | 10 |
| Brian's run | the same formula, up to 31 | 31 |
| Brian's other animations | 1, except that the walk through a door is animation 1 at rate 10 | 1 |
| Boss and NPC animations | 1 | 1 |

## NPCs

The NPC lists in the map headers contain 157 records, which place 141 distinct models. A record's model pointer leads directly to the model's `AnimEntry` array. An area's NPC data (its blob) is loaded to
0x8020E6F0, together with the held objects and Shannon, whose model has a block of its own (`shannon_actor`) that is loaded
with every area. Some NPCs use textures from Brian's block, so `npcMemory` maps Brian's block as well. NPCs are listed by the area where each is first met, in story order,
and named from the index by map and record.

**Which animations are played.** According to the decompilation (NPCS.md, "The animations the code plays"), every call that
sets an NPC's animation is in the game's resident main code (`SpawnNPCs`, `UpdateNPCs`, `StartNPCTalk`,
`ResumeNpcAfterTalk`); no overlay, event file or library routine sets one. Those calls select:

- animation 0, standing, for every NPC;
- animation 1 when the NPC wanders (`NPC_KIND_WANDERS`) or turns to face Brian when he talks to it (unless the record has
  `NPC_REC_NO_TURN`);
- the talk animation named in the NPC's record, once the turn is complete.

The decompilation declares each NPC's animation table up to its last played entry and stores the entries after it as raw
data: 177 of the 466. Five declared entries are never selected either: animation 2 of Sandra, Amanda, Davy, Rocks and
Annabell, whose talk animation is 3. The index gives the played entries their roles, and the viewer marks every entry that
has no role and is not a record's talk animation "not played", 182 in all. Like the monsters' labels, this rests on static
analysis of the code, not on observing every scene.

## Maps

Map names come from the index: Quest 64's official names where they exist, otherwise the decompilation's. For twelve maps the index derives the name from its C constant
alone, so the name lacks the punctuation of an official title (`Neptys Lair`); the viewer shows those names as the index gives
them.

The map list is in story order, grouped under the 8 outdoor areas (`MAP_STORY` in `model_core.js`). The catalogue does not include a story order, so Asset Explorer defines its own; the decompilation's
[WORLD.md](https://github.com/CanadaX21/Eltale/blob/main/docs/WORLD.md) and `tools/world.py` derive one from the game's
data. A map appears where the story first reaches it, so the ship and cabin rooms come before West Carmagh: the ferry from
Dondoran Flats is how Brian gets there. The order was first taken from a Quest 64 walkthrough and then checked against the
ROM: each map has a door from a map earlier in the list, and the game's boss numbers increase along it. This shows that the
order is possible and consistent with the bosses, not that it is the only possible order; several maps can be reached in
more than one order.

`LoadMap` (`src/world/map.c`) decides what is in RAM, and `mapMemory` copies the same blocks to the addresses the catalogue
gives: the map's file at its header's address and gameplay common at 0x80100000; interiors common at 0x8010FE00 when the map header's `flags & 2` is set; a region block at 0x801F8000
when `flags & 7` is non-zero; the shared field block at 0x801E0000 for maps 3, 5, 7 and 12; and
the room's sky record. The last word of a map's header is its room count.

- **Placed models.** A room's submap (the record that describes one room of a map) names a model set, whose placed models (0x18 bytes: x, y, z, angle, scale, geometry
  index, flags) are stored in lists: one per tile, or a single list when the set is not tiled, plus the untiled models. The
  game draws only the models near the camera; the viewer draws all of them.
- **Floor heights.** Models flagged 0x8000 (970 of them, mostly trees and some terrain) take their height from the floor
  when the map loads: `pollFloor` reimplements `PollWorldCollision`, `PollModelInstance` and `PollModelFaces`. Using the y
  stored in the file leaves them floating or buried.
- **Drawing passes.** The low byte of a placed model's flags selects how it is drawn, as in `SortMapModels`:

  | Flags (low byte) | In the game | In the viewer |
  |---|---|---|
  | 0 and 8 | ordinary models; flag 0x4000 moves one to a second pass | the same |
  | 1-3, 0x7F, 0x80 | translucent billboards; 1-3 sway | drawn at rest |
  | 0x40-0x44 | models with scrolling textures | drawn at rest |
  | 0x10 | trees and props, which share a layout (the index gives the type) and turn to face the camera | the same |
  | 0x11, 0x12 | flames | not drawn yet |
  | 0x82 | spinning props | not drawn yet |
  | 0x81, 0x83, 0x84 | draw nothing themselves | the same |
- **Lighting.** Each room uses its own light record. When the record has several keys, the viewer uses the midday key; the
  game interpolates between them through the day. The game also rotates its fill light with its camera, while the viewer uses
  a fixed one, so rooms are close to the game's colours but not exact.
- **Doors.** A door (0x24 bytes) leads to a map, room and entrance; a door with flag 0x10 requires an item, which the door's label names. Door and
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
  steps), so the viewer's time of 13,500 (midday: the game's clock counts 27,000 frames per day,
  VIEW.md) selects period 1. In a frame captured at time 7,996, RAM holds palette 0 of the
  record, as the table predicts.
- **Fog.** Fog is applied in the blender's first cycle, mix(input, fog colour, shade alpha), on surfaces that set `G_FOG` and
  use that blender. The alpha is computed per vertex from the game's z divided by **|w|**, so a vertex behind the camera
  receives none. Using z/w instead puts fog on all of the nearby ground, which the captured frame does not show.
- **Fog range.** The viewer's fog uses the game's near and far planes (15 and 2400, from the default camera setup) with the
  viewer's own camera. From far outside a room everything is fully fogged, so **Fog** is off by default; **Sky** is on. Fog is
  not drawn on models.

The fog comparison in the verification table used the frame's own values (fog 962 to 998, colour 75, 129, 156), which the
light keys predict to within rounding.

## Textures and palettes

### One file per stored image

Asset Explorer defines no image files of its own. It exports exactly the images that the decompilation stores as PNG files,
at the paths given by the catalogue's index (`files`): 3,261 textures and 205 palettes for the original ROM. Palettes that are stored in record files (the 21 map palettes in the map records and the 4 in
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
leaves the clone unchanged. The PNG encoders of the browser and of Python compress differently, but their content is the same.

**Exports always contain the original files,** even while a replacement is active, because your replacements are already in
the working folder. **Save this texture** saves the texture as currently shown, including any active replacement.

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
| RGBA16 | each channel keeps its top 5 bits; the alpha bit is set when alpha is 128 or more |
| IA4 | the top 3 bits of the intensity; the alpha bit is set when alpha is more than 128 (the decompilation's converter uses different thresholds for the two formats, and Asset Explorer follows it) |
| I4 | the intensity divided by 17 |
| I8 | the intensity |

The intensity is a greyscale pixel's value, or a colour pixel's Rec. 709 luma (0.2126 R + 0.7152 G + 0.0722 B, summed in that
order and rounded half to even, as Python's `round` does). Every pixel is converted, including transparent ones. The warnings
are the converter's: pixels that are partly transparent, coloured, or not opaque where the format stores no alpha.

**Colour-indexed images.** An indexed-colour PNG whose PLTE and tRNS match the exported palette exactly supplies its indices
directly, as in the decompilation, whose `asset_patches.py` also rejects a kept image with a different palette. Any other
image is matched by colour (`rgbaOf`, then `indexed`). Each pixel takes the palette entry with the same 5-bit colour and
alpha bit, preferring the entry it had before where several match; otherwise it takes the nearest entry with the same alpha
bit, and the report counts it. If no palette entry has the pixel's alpha bit, the nearest entry of any alpha is used, and the
report counts those pixels separately. `--strict` or **Reject colours outside the palette** rejects the file instead. The decompilation accepts only the first kind, so **Save for the decompilation** always writes an
indexed-colour PNG.

### Locating a file by its path

A file's path must end with a catalogued path, with or without its leading `assets/` (`find`).
`make_catalogue.py` rejects a catalogue in which one path ends another, so the end of a path always identifies one file. Two
files for the same path are rejected. A palette file is accepted if unchanged and rejected if changed, and a file whose
dimensions differ from the stored image is rejected. A PNG whose path matches no catalogued file is rejected by name; other
files in an edits folder are ignored.

### What else a change affects

`Index.reach` starts from the bytes that actually change, including those of identical copies when you ask for them, and
finds the images that contain them, the things those images belong to (`owners`), and the display lists of the original game
that read past another image into those same bytes (`read_past_by`, with the number of bytes). The browser application shows
this for a texture's whole file and asks for confirmation before a replacement or colour change that affects more than one entity (a character,
monster, boss, map, item or other thing that the index records), image or untextured surface; for a folder or zip it asks once. A file edited outside the application cannot be
confirmed in advance, so the Edits tab and the build report describe its effect instead.

**Used by** is the index's `belongs_to`, extended to whatever draws the image through a display list that belongs to
something else: the horse, for example, draws Marmaduke's textures. To find these, Asset Explorer follows the index's `used_by` references from the image through display lists
until it reaches an animation or map file that belongs to a single entity. Compared with what all 217 models and 258 rooms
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
says so), and one greyscale texture can appear in many colours. Because the RDP (the N64's Reality Display Processor) keeps the primitive colour until another
command changes it, one command can colour several textures and untextured surfaces.

The Textures tab lists the colours a texture is drawn under whenever the combiner of that draw uses the primitive colour: for a
greyscale texture always, and for a full-colour texture only when that colour is not white. For each colour, the renderer (`Rsp`)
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
the recorded location. These checks distinguish four cases: a decompilation build with its own changes (moved or changed assets, which its catalogue
records); a catalogue that does not describe the ROM; the original ROM paired with a modified build's catalogue; and a ROM
built by Asset Explorer. A ROM built by Asset Explorer is rejected as a starting point: its texture edits appear as
mismatches against the catalogue, and its colour changes, which alter display lists rather than catalogued assets, could not
be detected at all.

Exported files then use the paths that the build's catalogue assigns. The models and maps are read through the same catalogue's records, with the tables,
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

**Applying.** `apply_to_decomp.py` locates each file by its identity and compares the clone's file with its recorded state:
the extracted original plus any kept change, computed with the clone's copy of `asset_patches.py`. Before writing anything,
it checks that:

1. each target file matches that recorded state, so an unsaved edit stops the run;
2. for a texture, the recorded state is the image the edit was made from;
3. for a display list, the list sets the same colours in the same order (ignoring comments), and the colours being changed
   apply to the same surfaces as in the original, unless the edits were made on a ROM that this clone built;
4. the clone's `tools/image_converter.py` produces the same bytes as Asset Explorer.

Only then does the script back up the files it replaces to `asset_explorer_before/`, write the new files, and save each one
as a kept change with `asset_patches.py`. If it fails or is interrupted by a signal, it restores the files it wrote and the
rows it added to the clone's asset state table, and nothing else; after a forced termination
or a full disk, the next run completes what is missing. A lock file ensures that only one run works on a clone at a time. A
colour-indexed image is transferred as palette indices, so a hash of its palette is included, and the script warns
(`LOOK:`) when the clone's palette differs or cannot be compared.



## Exporting models and rooms

**Export glTF** saves a single `.glb` file with its textures embedded. **Export OBJ** saves a zip of `.obj`, `.mtl` and PNG
files. Nothing is uploaded. A file made from the ROM contains game data, so do not distribute it.

- **Skeleton and animation.** A model's `.glb` has a real skeleton and every animation, baked at the viewer's playback
  rates ([Playback rates](#models-and-animation)), one frame every 1/30 s, so a walk at rate 10 keeps every tenth frame. Bones sit at the game's pivots and follow its hierarchy, so
  each part's rotation and scale reproduce the game's. **In place** applies to the export as it does on screen. Models are
  exported at the game's scale, so a monster fits an exported room.
- **Changing part tables.** A model's part table can change between animations: parts appear and disappear, pivots move, and 7
  models change a parent, such as Brian's staff changing hands. Joints are keyed on what a part draws. A part that switches
  display lists (Brian's head, for the blink) gets one leaf bone per list, with scale 0 or 1 on STEP channels. A part whose matrix contains shear, which glTF's translation, rotation and scale cannot
  represent, gets a helper bone above it that carries one rotation and the scale, with the second rotation on the part's own
  bone. Its keys are exact; between keys it can differ, in the few animations that have such a part.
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
- **Not exported:** texture-coordinate generation on reflective parts (the coordinates are baked for the camera position at
  export), the second texture of two-texture materials, fog, flames and spinning props.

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

**Actors in rooms** (on by default): the NPCs and the boss that the game places in the room, in their standing animations and
the game's actor lighting. Room exports include them while they are shown. The viewer places only the NPCs from the room's NPC
records, at their recorded positions, in their standing animation. In the game, wandering NPCs (`NPC_KIND_WANDERS`) walk
around (`UpdateNPCs`), and the ending places NPCs of its own, which the viewer does not show.

**Other controls.** **Sky** and **Fog** (rooms): see [Sky and fog](#sky-and-fog). **N64 depth** (rooms): when on, each surface
uses the depth compare, depth update and decal offset that the game sets for it; when off, a standard depth buffer.
**Transparent** removes the background, and **Save PNG** keeps the transparency. **Forget saved ROM** deletes the copy of the
ROM that the application stores in the browser; the copy never leaves the computer.

**Export GIF** saves one loop of the animation at the viewer's playback rate multiplied by the chosen speed, at 320 x 240, 480 x 360 or
640 x 480, optionally with a transparent background (GIF supports only fully transparent or opaque pixels, so edges are
hard). It keeps your camera, and the GIF keeps the window's horizontal field of view even when it is narrower than the window. The whole loop uses one
256-colour palette. GIF export is available for models only.

**Playback.** Loop is on by default. When it is off, an animation plays once and stops at frame 0; Play starts it again, and
selecting another animation plays that one. Animations play at the viewer's playback rates (see [Models and animation](#models-and-animation)), so a walk at rate 10
shows every tenth frame
(of 200 frames, the last one shown is 190); the slider reaches every frame. The game itself never stops an animation: when one
ends, it plays the next one it was given, usually the idle. Turning Loop off is a way to examine one animation.

## Known limitations

- Monsters are drawn with the viewer's default lights, not those of their region or battle.
- Some animations move Brian a long way by design (root motion): in animation 9 he lies on the ground, and in 16 he leaps. Zoom
  out or use **In place**. The game zeroes the root's x and z only in two of Brian's player states
  (0xA and 0xB), so **In place** is off by default for Brian.
- Brian's animation labels are the index's roles, derived from the decompilation's source. Animations 4, 5, 6 and 19 have
  none. No label has been verified by watching the game.
- A model's lights are taken from one frame of map 0, not chosen per map. Fog is not drawn on models, although the game's model
  rendering mode has fog enabled.
- Billboard parts (flag 1) are drawn as ordinary parts. None of Brian's 30 animations uses one.
- Texture generation (16 of Brian's vertices per frame) follows the camera. In the test frame, the game's look-at axes equal
  its view matrix's right and up vectors, including signs, and the viewer derives its axes the same way. The texture scale follows `gSPTexture(size << 6)`, which corresponds to `size` texels (`src/graphics/effects.c`).
- Blending is a simplified interpretation of the render mode: opaque, cut-out or alpha blend.
- A headless browser cannot operate a native dialog, so the folder picker and the permission prompt after a reload are
  untested. The checks run the same folder code on the browser's private file system through a local server.
- The checks open the ROM through the file input, but dragging a file onto the window, and orbiting, panning, zooming and
  flying, are not tested.
- Actors were compared with a captured frame only in Melrode room 0 (see [How the implementation was verified](#how-the-implementation-was-verified)).
