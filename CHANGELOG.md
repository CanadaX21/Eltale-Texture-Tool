# Changelog

## 3.0.0: Eltale Asset Explorer, on the decompilation's files

The Eltale Texture Tool is now **Eltale Asset Explorer**, and version 3 starts a new format: its files are the Eltale
decompilation's own. **Begin with a fresh export.** Files, folders and colour changes made with version 1 or 2 aren't read: they
are named and refused, and left as they are.

**The decompilation's files**
- Every texture and palette is exported as the file the decompilation keeps for it, at the same path under `assets/`
  (`assets/actors/monsters/were_hare/tex_073.rgba16.png`), with the same content: the same size, kind of PNG, palette and pixels.
  An unedited export copied into a clone of the decompilation is no edit there.
- An edited file is read by the decompilation's own rules (its `tools/image_converter.py`), so it gives the same bytes in both.
  Colours of a newly painted pixel round as there (each channel keeps its top 5 bits; grey is the Rec. 709 luma), and every
  pixel counts, transparent ones too. A PNG that breaks the PNG standard (a damaged or misplaced chunk, image data cut short or
  longer than its size) is refused by name, where the decompilation's reader might read it another way.
- A file is found by its path. The names of version 1 and 2 (`tex_86F770_16x1_i4.png`) are gone, and with them the tool's own
  list of 3,308 files: the windows, second palettes, views and second formats that it exported as files of their own. The
  textures tab shows how a model draws a stored file, and says when it draws it another way.
- The 205 palette images are exported too, in place of the palette swatches. They can't be changed here.
- Transparency is exported as the game stores it, also for the textures the game draws opaque.
- The 7 textures of the intro and the Controller Pak menu that earlier versions left out are exported.
- `manifest.csv` lists each file by path and identity, with its format, size, palette, place in the ROM and what uses it.
  `rom.json` and the contact sheets are gone.
- Colour changes are kept in `colours.json`, by the display list they're in and their place in it. The command-line version
  now builds them too.
- The working folder holds `edits/` (your changed files and `colours.json`: a folder the command-line version builds as it is),
  `export/`, `build/` and `for_the_decompilation/`. A working folder of version 1 or 2 isn't used, and what version 2 kept in
  the browser is offered back as it was.
- An export never writes over your files. The command-line version exports only into a new or empty folder, or over an export
  of its own with `--overwrite`; the page leaves a file in `export/` that differs from the game's as it is, and says so.

**What a change affects, and your edits into the decompilation**
- **Shared textures and colours.** The Textures tab shows what uses a texture or colour, from the decompilation's index of the
  game. If a change would show on more than the one character or picture you're working on, the page lists everything it
  affects and asks you to confirm first.
- **Save for the decompilation** saves your textures and colours as a zip, and `python/apply_to_decomp.py` puts them into your
  clone of the decompilation. It checks every file first and never overwrites other work of yours. If everything could be
  moved, and the clone held nothing but what the ROM you had open held, the clone then builds the same ROM as the application.
- **One search** covers every character, monster, map and texture, in English or Japanese.
- **Colours on a ROM you built** from the decompilation can be changed and built, as on the original ROM.
- The names of characters, monsters, bosses, items and maps, and what each animation is, are the decompilation's.

**Fixed**
- A model no longer offers a texture in a format other than the one it draws: 105 characters were offered the small grey
  strip that most of them share as a colour file, and an edit saved through it could also change the texture stored after it.
- A ROM you built opens again after you change a texture that the original game reads past into.
- Choosing a colour on a ROM you built no longer stops the whole build.
- PNGs dropped anywhere on the page are added, also when the page is opened from your disk.
- Choosing a working folder that already has another version of an edit no longer loses the browser's version: it goes into
  a folder of its own, by date and time, under `from_the_browser`.
- A colour file that can't be read is named and left as it is, and two files for the same texture are refused by name.

**Changed**
- The page's wording was revised throughout. Renamed: **Catalogue** is now **Open catalogue**, **Stop on new colours** is
  **Refuse colours not in the palette** (the command line's `--strict`), the **Source** list is **Show**, the tabs
  **Properties** and **DLs** are **Info** and **Display lists** (**Objects** for a room), and **Add files or a zip** is
  **Add a zip**.
- The command-line version needs Python 3 alone: Pillow is no longer used. Its scripts are `export_images.py` and
  `build_rom.py`.
- The page keeps only the original ROM in your browser's storage: a ROM you built opens with its catalogue each time.
- The bundled catalogue is the one of the decompilation's version 1.0, and only catalogues of version 1.0 or later (schema 3,
  with the index) are read.
- The repository now holds what a developer needs: the checks, the generator of the catalogue, and a guide
  ([docs/DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md)).

## Before 3.0.0: the Eltale Texture Tool

## 2.4.1: a ROM built from today's decompilation opens again

The decompilation gave some of its records, tables and blocks better names. 2.4.0 looked for the old ones, so a ROM you
built from its 1.0 release or later opened without its models and maps, and with one texture missing.

**Fixed**
- The models and maps of such a ROM open. The tool reads the present names, and still takes the earlier ones from the
  catalogue of an older build.
- The message window's edge, two of the sky's day palettes and the rotating palette come from images that the
  decompilation now holds. The catalogue of an older build does not have them, so an export from such a build is without
  these four.

**Changed**
- The bundled catalogue is the one of the decompilation's twenty-seventh snapshot: 3,491 images and palettes.
- Evidence and notes name the decompilation's source files where they are now: `src/world/map.c`, for example, which was
  `src/game/map.c`.

For the original ROM nothing changes in what you export: the same files, with the same pixels.

## 2.4.0: alpha as the game's lists draw it, and every byte a view reads checked

Exports now show each texture's transparency the way the game draws it, and the bytes a view reads that no image
holds are checked as an image's are.

**Changed**
- A texture is exported opaque only where the game's display lists draw it ignoring its stored alpha. The tool now
  takes that from the decompilation's catalogue, which reads the render state each list sets before it draws. 2.3.0
  followed an earlier scan that took the render mode at the texture's load instead of at its draw, and counted
  translucent modes as ignoring alpha.
  - 93 textures the game draws cut out or translucent were exported opaque; they now keep their alpha.
  - 9 textures the game draws ignoring their alpha were exported with it; they are now opaque, as drawn.
  - 313 RGBA16 textures are exported opaque (397 in 2.3.0). `manifest.csv` says so for each (`shown`), and its
    `render_mode` is the one the texture's lists set.
- The tool now checks the bytes a view reads that no image holds, by the hashes the catalogue gives them, as it
  checks an image's bytes. Those bytes are the message window's edge (1 byte), effect_033's first 0x108 bytes, and the
  ten menu-sheet entries' own stored bytes with the end-command words and zero bytes between the images they reach
  (0x10 to 0xA0 an entry).
  - A ROM changed only there is now told apart, in the same words in the page and the command-line tool.
  - Bytes that several views read count once.
  - A catalogue without these hashes, from an older decompilation build, reads as before.
- The bundled catalogue is the decompilation's fourteenth snapshot's: 3,487 images and palettes.

**Fixed**
- 2.3.0's known limitation is gone (above). Its notes gave the menu-sheet entries' unchecked bytes as 8 each; they are
  0x10 to 0xA0 an entry, and its entry below now says so.

## 2.3.0: the tool's own textures from the decompilation's catalogue

The tool defines no texture of its own any more: every texture it exports is a catalogued image, or a view the
catalogue gives.

**Changed**
- The five textures the tool still defined itself now come from the decompilation's catalogue, which has come to hold
  them. Their files, names and pixels are the same as in 2.2.0.
  - Three textures of the shared world blocks are catalogued images: gameplay_common's 32 x 32 at 0x0767A0, and region
    0's and region 4's 32 x 64 at 0x0CC490 and 0x0E8180. The meshes that load them are typed now.
  - The message window's edge and spell texture effect_033 are views: table entries the catalogue gives with no image
    of their own, drawn at the size the window frame's tables or projectile material 33 gives.
- A view's definition in `manifest.csv` reads "catalogue: a table entry at the size the code draws it" (it was "... at
  its parallel table's size"): a view's size may come from the record that names it.
- The bundled catalogue is the decompilation's thirteenth snapshot's: 3,487 images and palettes.

**Known limitation**
- The tool checks every catalogued image's bytes against the catalogue's hash. It does not check the bytes a view starts
  in that no image holds: the message window's edge (1 byte), effect_033's first 0x108 bytes, and the ten menu-sheet
  entries' bytes outside any image, 0x10 to 0xA0 an entry (these notes first said 8 each). The catalogue holds no
  hash for those bytes, and the tool does not make one up, so a ROM the tool built that changed only them is not
  told apart by them. 2.4.0 checks them.

## 2.2.0: models and maps from the decompilation's records

The viewer now finds everything it reads through the catalogue's records: the monster sets, the boss files and their tables, Brian's animations, the NPC files, the maps, their rooms and skies, at the tables, blocks and RAM areas where the build put them, each record read by the layout the decompilation's C types give it. It used to carry the original ROM's addresses itself.

**New**
- A ROM you built from the decompilation opens with its models and maps too, read through the catalogue its build wrote. A catalogue without records, or one whose records don't hold the ROM, opens the textures only, and the page says why.

**Changed**
- On the original ROM, every model, room and texture comes out as in 2.1.0.
- 83 textures the tool defined itself now come from the catalogue, which has come to hold them: the Controller Pak menu's, the flames, the map dust's and the spirit sparkle's frames (windows of their strips) and ten menu-sheet sprites the catalogue gives as table entries. 5 remain the tool's own, each with its evidence. A catalogue from an older decompilation build, which doesn't hold those textures yet, can't serve them, and the page lists them. The swatches of the sky's day palettes and rotating palette come from the catalogue too.
- Two Controller Pak files have new names. The up arrow is 16 x 15, as stored: the game draws it 16 x 22, and the last 7 rows it draws are the down arrow's first 7, which the down arrow's file holds. The glyph sheet starts 4 bytes earlier, at 0xDA9BFC, and is 64 x 204, shown on the glyphs' first colours, as the decompilation's asset is. Your files with the old names still build as before.
- `manifest.csv` names a menu-sheet table entry in its asset column (`gMenuDigitTextures[2]`); `rom.json` and `coverage.txt` give the schema of the catalogue used (3).
- Evidence and notes name the decompilation's source files as its published repository does: `src/game/map.c`, for example, which 2.1.0 called `src/E2A0.c`. The technical notes say where each one's ROM-offset name is.

## 2.1.0: textures from the decompilation's catalogue

What the tool knows about each texture now comes from the Eltale Monsters decompilation: a catalogue its build writes of every image and palette, which the tool ships for the original ROM. It used to come from the tool's own scan of the ROM.

**Fixed**
- The title cursor is 16 x 11, as the game loads it. The 12th row was the end of a display list.
- The HUD font is shown on its real palette. The 32 bytes it was paired with aren't loaded by any code.
- The HUD sheet's second copy, under the enemy marker's palette, is gone. The game draws the sheet on one palette.
- The intro's glowing orb is 64 x 63, as it is stored. Its 64th row was 8 bytes after the image and the first 24 bytes of its palette.
- Your files from 2.0.0 with those four names still build as before, and the report says what changed. Two exceptions: an edit in the old cursor's 12th row, which 2.0.0 wrote over the display list after the cursor, and an edit in the old orb's 64th row, which it wrote over the orb's palette, are now refused.

**Changed**
- CI4 and CI8 textures are saved as palette PNGs: each pixel is the texture's own colour number, so an editor that keeps the palette gives back exactly what you painted. A file without its palette is still read by its colours, as before.
- `manifest.csv` has five new columns: the catalogue asset each file comes from, how its definition was made, its palette's asset, its stored alpha and how it's shown.
- Textures whose transparency the game ignores are still shown opaque, as the game draws them. A build keeps their stored alpha bits, and the manifest now says how many are clear.

**New**
- 9 textures the catalogue holds that 2.0.0 didn't export: 6 item icons and 3 title images.
- The intro's images come from the catalogue too, now that the decompilation types them. 88 textures that no catalogued asset holds yet are still defined by the tool, each with its evidence: the Controller Pak menu's, flames and particles the game's code sets, rows of one menu table, the spells' projectile textures, and a few that raw display lists load.
- A ROM you built from the decompilation opens with the catalogue its build wrote (the **Catalogue** button, or `--catalogue`), for its textures.
- When an edit changes bytes another exported file also holds (a window drawn past its image, rows of one table that overlap), the report names that file.

## 2.0.0: a complete overhaul

This is a new tool, not an update. Version 1 was a pair of command-line scripts: export every texture to a folder, edit some, build a ROM, and only then see the result in an emulator. Version 2 is one page in your browser, with nothing to install, that shows you the game
as you change it. You pick a model or a room, replace what you want, watch it change, and build your ROM. The repository, the README and the way you work have all been redone around that.

**New way of working**
- There's no Python or Pillow to install. You open a page.
- You start from what you're looking at, not from a folder of 3,300 files.
- You see every change on the model straight away, before you build anything.
- Your work lives in one working folder, with your replacements, exports and new ROMs side by side.

**Textures**
- Pick a model or a room, then save one texture or export all of them.
- Replace textures one at a time, under any file name. The model changes straight away.
- A working folder keeps your replacements, exports and new ROMs as files on your computer.
- Build a new ROM from the page.
- Change the colours the game gives its grey textures, like Brian's hair. New in this version: the command-line tool can't do this.
- All 3,300 textures are still there in the same folders, under the same names.

**Viewer**
- Brian, 67 monsters, 8 bosses and 141 NPCs with their animations at the game's speed.
- All 36 maps and 258 rooms in story order, with the sky, fog, doors, and the NPCs and bosses where the game places them.
- Bones, display lists and textures for whatever you're looking at.
- Save PNG, Export GIF, and Export glTF or OBJ.

**The repository**
- The page and its code are now the tool. They're at the top of the repository, with technical notes in `docs`.
- The command-line tool moved to the `python` folder. It works as before, but new features go in the page.

**Compatibility**
- Mods from version 1 still work, and the same files build the same ROM, byte for byte.
- An export from the page leaves out the `_sheet.png` contact sheets and `coverage.txt`, because the Textures tab does their job. The command-line tool still writes them.

## 1.1.1

- Named the monster folders after the maps each set is met on, from the game's encounter tables.

## 1.1

- Added drag and drop on Windows: drop a ROM to export, drop a folder to build. The build finds the original ROM by itself.

## 1.0.1

- Added the mod workflow to the README: your folder is your mod, and every build starts from the original ROM.

## 1.0

- Export every texture from the original Japanese ROM as PNGs in named folders, edit them, and build a new playable ROM.
