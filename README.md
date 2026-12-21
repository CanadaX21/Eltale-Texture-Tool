# Eltale Monsters Texture Tool

Version 2.5.0

Look inside Eltale Monsters and change how it looks. The tool is one page that you open in your browser. With it you can walk
through every model and room of the game's Japanese ROM, replace textures, change the colours the game draws them in, and see
each change on the model straight away. When you're done, it builds a new ROM that you can play. There's nothing to install.

It works on the **original Japanese ROM** of Eltale Monsters, and the result is still the Japanese game. It doesn't read
translation patches or any other modified ROM. The exception is a ROM you built yourself from the
[Eltale Monsters decompilation](https://github.com/CanadaX21/Eltale), the game's reconstructed source code. The tool reads
that ROM too, and it can move your edits into the decompilation's source: see
[If you work with the decompilation](#if-you-work-with-the-decompilation).

No game data comes with this tool. You need your own legally obtained copy of the game.

**Download the tool from the [Releases](../../releases) page**, unpack it anywhere, and open `Eltale Texture Tool.html`.

Version 2 replaced the command-line scripts of version 1 with this page. If you made a mod with an earlier version, see
[Mods made with earlier versions](#mods-made-with-earlier-versions) and the [changelog](CHANGELOG.md).

## What you need

- **A browser.** The tool is tested in Microsoft Edge on Windows. Chrome uses the same engine and should behave the same.
  Other browsers can't open a folder on your computer, so your work stays in the browser and files arrive as downloads.
  They aren't tested.
- **The original Japanese ROM of Eltale Monsters**, this exact dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  The `.z64`, `.v64` and `.n64` byte orders all work. The tool refuses any other dump, and any ROM that has already been
  patched, because it would read their data in the wrong places.

Your ROM is read inside the page and never leaves your computer. The page keeps a copy in your browser's storage, so it can
open the ROM again by itself next time. **Forget saved ROM** removes that copy.

## Change a texture

A texture is a small picture that the game wraps around a model or a room. To replace one:

1. **Pick a model or a room** from the **Models** or **Maps** tab on the left. You can also use the search box: it searches
   every character, monster, map and texture, by English or Japanese name, place, folder, file name or ROM offset.
2. **Open the Textures tab on the right.** It shows every texture the model can draw in any of its animations. Hover over
   one to see its file name; click it to see its size, its format and what uses it.
3. **Save the texture you want to change**, or press **Export all** to save all of the model's textures. Paint on your copy in
   any image editor, and keep its width and height.
4. **Click the texture, then press Replace** and choose your PNG, or drop the PNG onto the texture. Your file can have any
   name. The model changes straight away, and an orange edge marks the textures you've replaced.
5. **Press Build ROM** at the top. You get a new ROM to play. Your original ROM is never changed.

**Undo replace** puts a texture back as it was. The **Edits** tab lists everything you've changed.

## Change a colour

Some textures are greyscale, and the game colours them when it draws them. Brian's hair, for example, is a grey texture that
the game draws in brown. These textures store only brightness, so painting colour into the PNG can't change the colour they
appear in.

Instead, open the model, and click the grey texture in the Textures tab on the right. Below it, the tab shows the colours the
game draws it in. Pick a new colour and the model changes straight away. Your colours are built into the ROM together with
your textures.

Each of these colours is set by a command in one of the game's **display lists**. A display list is the list of drawing
commands the game sends to the console's graphics chip: which texture to load, which colour to use, which triangles to draw.
The tool remembers your colour by the display list it's in and its place in that list, not by its position in the ROM, so the
same colour edit also works on a ROM you built from the decompilation.

## Shared textures and colours

The game reuses a lot of its art. One small grey strip, for example, is part of 106 characters. Before you change a texture or
a colour, the Textures tab shows what else the change affects. It knows this from the decompilation's **index of the game**,
which comes with the tool in its catalogue: a record of what every file of the game is, what it belongs to and what else uses
it.

- **Used by** names the models, rooms and other parts of the game that use the texture: the first few by name, then how many
  more.
- If your change would show on more than the one character or picture you're working on, the page lists everything it
  affects, with the full list of names, and asks you to confirm before it changes anything. The same applies to colours, to
  a folder or zip of edits, and to **Also change identical copies**.
- The page also shows where the decompilation keeps each texture (**In the decompilation**). Messages about how the original
  game reads its textures use those paths: the strip above is `actors/people/shared/held_objects/tex_01.i4.png` there.

Three things the page may tell you can seem odd. Each is how the original game is built:

- **Two textures can overlap in the ROM.** Edgar's strip is drawn from the same bytes as a grey texture that other
  characters use, so changing one also changes the other.
- **The game sometimes reads past the end of a texture** into the one stored after it. Whatever draws the first texture
  then shows a piece of the second, and an edit to the second shows there too.
- **For a few shared textures, nobody can say who shows them.** The game's code picks them while it runs, and the
  decompilation's index can only follow what the data says. The page tells you when that is the case.

## How textures are stored

The Nintendo 64 stores each texture in one of several **formats**, and a file's name ends in its format: `_rgba16.png`,
`_ci4.png` and so on. The format decides what your PNG can change.

- **Size:** a replacement must have the same width and height as the original. A file of another size is refused straight
  away.
- **RGBA16** textures, most of the game's, store a colour for every pixel, with 5 bits each for red, green and blue and
  1 bit for transparency. Nearly any colour works; the tool rounds it to the nearest colour the format can hold.
- **CI4 and CI8** textures are **colour-indexed**. Each pixel stores a number that picks a colour from a **palette**, a
  table of 16 colours (CI4) or 256 colours (CI8) stored elsewhere in the ROM. Such a texture can only use the colours of its
  palette.
  - The tool saves these textures as palette PNGs (also called indexed PNGs), so each pixel keeps its colour number. If
    your image editor keeps the palette, the build gives back exactly what you painted.
  - If your editor saves without the palette, or you paint in a colour the palette doesn't have, the tool moves each such
    pixel to the nearest palette colour, and the build report counts those pixels. Bright colours can come out quite
    different, so check the result. Tick **Refuse colours not in the palette**, in the Edits tab, to have such a PNG refused
    instead.
  - **Palettes can't be edited.** Other textures may use the same palette, and a change would show on all of them.
  - If you erase pixels of a texture whose palette has no transparent colour, they can't become transparent: they get the
    nearest colour, and the report counts them as "pixels whose transparency no palette colour has".
- **I and IA** textures are greyscale: they store brightness (I), or brightness and transparency (IA). A coloured pixel
  becomes its brightness. To change the colour they appear in, see [Change a colour](#change-a-colour).
- **Transparency:**
  - In an RGBA16 or IA texture, each pixel stores whether it is transparent.
  - In a colour-indexed texture, transparency comes from the palette: a pixel is transparent if its palette colour is. For
    some textures the game also draws colour 0 of the palette as transparent, and their PNGs show it so.
  - Some RGBA16 textures store transparency that the game ignores, because it draws them fully opaque. Their PNGs show them
    opaque, as they appear in the game. When you build, the tool keeps the stored transparency exactly as it was, even where
    you change the colours, so erasing pixels in these textures has no effect. The build report tells you when that happens.
  - **Export all textures**, in the Textures tab on the left, also writes a `manifest.csv`. Its `shown` column names the
    textures of both kinds: "opaque, as drawn" and "colour 0 transparent, as drawn".
- **Drawn as:** the game can draw a texture larger than it is stored, by repeating or mirroring it. The Textures tab then
  shows both sizes; your PNG keeps the stored one, **Size**.
- **Identical copies:** the game sometimes stores the same picture in more than one place. Only the copy you replaced
  changes, and the build report lists the others. Tick **Also change identical copies** to change them all.

## Your working folder

In the **Edits** tab, press **Choose folder** to keep your work as files on your computer. This is recommended. The first time
you use **Export all**, the page asks for a folder anyway. The folder holds:

| Folder or file | What's in it |
|---|---|
| `import/` | Your replacement textures, under the file names the tool needs. You can go on editing them here: when you come back to the page, it picks up the changes. |
| `tints.json` | The colours you've changed |
| `export/` | What **Export all** saved, one folder per model |
| `build/` | Your new ROMs, each with a report of what changed |
| `source/` | The zips that **Save for the decompilation** made, if you use it |
| `from_the_browser/` | Only if you had edits in the browser when you chose a folder that already had other versions of the same textures: the browser's versions |

After a restart, your browser may ask you to allow access to the folder again. If you cancel the folder dialog, **Export all**
gives you a zip instead. Without a folder, your work stays in this browser, and exports and new ROMs arrive as downloads.

Every build starts again from your original ROM, so to undo a change you only need to take it out of the folder. **Back up
your working folder:** it is the one part of your work that can't be made again from the ROM.

## Every other texture

The **Textures** tab on the left lists all 3,308 textures, including those no model shows, such as the font, the menus and the
effects. They are sorted into the same folders as in the decompilation, such as `actors/monsters/were_hare`. You can save and
replace them in the same way, or export them all at once.

**Add a folder**, in the Edits tab, takes a whole folder of edited PNGs, or **Add files or a zip** takes a zip of them, as long
as each file keeps the name it was exported with. The tool recognises a texture by the end of its file name, which holds its
ROM offset, size and format: `tex_86F770_16x1_i4.png`.

## Look around

Everything here works without changing anything.

- **Models:** Brian, 67 monsters, 8 bosses and 141 NPCs, with their animations at the game's own speed. Monsters are listed
  by where you meet them, in story order.
- **Maps:** all 36 maps and their 258 rooms in story order, with the sky, the fog, the doors and where they lead, and the
  NPCs and bosses standing where the game places them.
- **Tabs on the right:**
  - **Info:** where the model or room is stored in the ROM, and its animation's details.
  - **Bones:** the model's skeleton.
  - **Display lists** (for a model) or **Objects** (for a room): draw one display list, or one object, on its own.
  - **Textures** and **Edits**, described above.
- **Save what you see:** **Save PNG** saves a picture, **Export GIF** an animation, and **Export glTF** or **Export OBJ** a
  model or room for Blender and other 3D tools. A glTF file (`.glb`) keeps the skeleton and every animation.

Drag to orbit, right-drag or Shift-drag to pan, and scroll to zoom. To fly, use W, A, S, D or the arrow keys, E or Space to
go up, Q or C to go down, and hold Shift to go faster. The **?** button at the top shows this at any time.

[docs/TECHNICAL.md](docs/TECHNICAL.md) describes the formats, how each part of the tool was checked against the game, and what
it doesn't do yet.

## Checking your edit in the game

Reset the game or load a save made in the game. An emulator's save state can bring back the old textures, because it restores
what was already in memory. If your emulator has the ROM open, you may need to close it before you build over that file.

## Sharing your mod

Please don't share the modified ROM. Share your `import` folder and `tints.json` instead: anyone with the same original ROM can
build exactly the same result from them. Versions of the tool before 2.5.0 can't read a `tints.json` saved by this version.

## Mods made with earlier versions

**Your mod folder still works.** Press **Add a folder** in the Edits tab and pick it, or copy its files into `import/` in your
working folder. File names and offsets are unchanged, and a mod made with version 2.4.0 or later builds the same ROM as
before, byte for byte. Then check the sections below that apply to your mod: the first concerns mods made before 2.4.0, the
second any mod made before 2.5.0, and the third files from 2.0.0 and 2.1.0.

Folders have never mattered: the tool finds a texture by the end of its file name. A mod made in the folders of an older
export therefore works as it is, even though exports now use the decompilation's folders.

**A `tints.json` from before 2.5.0 works too.** The first time you change a colour, the tool saves the file in its new form and
keeps the old one beside it as `tints.before-2.5.0.json`. If the tool can't read a `tints.json`, it says so and leaves the
file as it is.

### Textures with see-through parts, exported before 2.4.0

Before 2.4.0, the tool exported 93 RGBA16 textures fully opaque, although the game draws them cut out or translucent, with
parts of them see-through. Since 2.4.0 their PNGs show the transparency the game uses, and a build takes the
transparency from your PNG. A file of one of these textures from an older export is opaque all over, so when you build it,
its see-through pixels become solid, even if you didn't edit the file.

[docs/TECHNICAL.md](docs/TECHNICAL.md#textures) lists the 93 files, under "Textures exported opaque before 2.4.0". If your mod has one of them,
export that texture again with this version, and copy your changes onto the new file, so that the see-through parts stay
transparent. Mods made with 2.4.0 or later aren't affected.

### Edits to the shared grey strip before 2.5.0

From 2.0.0 to 2.4.1, 106 models offered one of their textures in a different format from the one the model draws:

- **105 characters** draw a small grey strip, 16 pixels wide and stored in 8 bytes, as a greyscale texture: 104 of them as
  I4 (`tex_86F770_16x1_i4.png`) and Ryure as I8 (`tex_86F770_16x1_i8.png`). They were offered
  `tex_86F770_16x1_rgba16.png`, a colour (RGBA16) reading of the same place, which is 32 bytes long. An edit saved through
  it could therefore also change the 24 bytes stored after the strip, wherever it touched the right three quarters of the
  picture: they are part of another shared texture, `held_objects/tex_02.i4.png`, which 47 characters use. Only Edgar's
  model really draws the strip as RGBA16.
- **The Grand Abbot** was offered `tex_8A56D0_8x16_i4.png` for a texture his model draws as RGBA16
  (`tex_8A56D0_8x16_rgba16.png`).

From 2.5.0 on, a model always offers the file in the format it draws. Old mods still build exactly as before, so nothing
changes until you act:

- If your mod contains `tex_86F770_16x1_rgba16.png` and the edit wasn't meant for Edgar, take that file out, and make the
  edit again on the file of the format the character draws: `tex_86F770_16x1_i4.png`, or `tex_86F770_16x1_i8.png` for
  Ryure. These are greyscale, so if your edit changed the strip's colour, change it with
  [Change a colour](#change-a-colour) instead. Ryure's file is 16 bytes long, because his display list reads 8 bytes past
  the strip into `tex_02`: an edit to its right half shows on the characters who use `tex_02` too, and the page asks
  before it does that.
- If you made `tex_8A56D0_8x16_i4.png` for the Grand Abbot, take it out and make the edit again on
  `tex_8A56D0_8x16_rgba16.png`.

### Files renamed in earlier versions

Four files from 2.0.0 had a mistake, so exports since then name them differently: the title cursor (`_16x11_`: it was one row
too tall), the intro's glowing orb (`_64x63_`: the same), the HUD font (now on its real palette, `_palD7DBE8`), and a second
copy of the HUD sheet under the wrong palette (gone: edit the sheet itself). Your old copies still build as they did, with two
exceptions that are now refused: an edit in the old cursor's 12th row, which 2.0.0 wrote over the display list stored after
the cursor, and an edit in the old orb's 64th row, which it wrote over the 8 bytes after the orb and the start of its
palette.

In 2.2.0, two files of the Controller Pak menu took the shape the decompilation gives them. The up arrow's file is now
`_16x15_`: it holds the 15 rows the arrow stores. The game draws 22 rows, but the last 7 come from the down arrow's picture.
The glyph sheet's file starts 4 bytes earlier, as `pak_note_font_DA9BFC_64x204_ci4.png`. Files with the old names still
build as before, but an edit in the old arrow's last 7 rows is refused. In every case the build report says what changed.

## If you work with the decompilation

The [Eltale Monsters decompilation](https://github.com/CanadaX21/Eltale) rebuilds the game from source code, and it can build
modified versions of the game. The tool works with it in both directions.

### Open a ROM you built

A build of the decompilation can move textures to other places in the ROM, so the tool needs to know where your build put
them. The decompilation describes this in a **catalogue**, a file that lists every texture and palette of your build and where
it lies ([docs/CATALOGUE.md](https://github.com/CanadaX21/Eltale/blob/main/docs/CATALOGUE.md) describes it). To write it,
run this in your clone of the decompilation (its build files are named `eltail`); it builds whatever it needs first:

```
ninja -f catalogue.ninja build/eltail.jp.catalogue.json
```

Then press **Open catalogue** at the top of the page, choose `build/eltail.jp.catalogue.json`, and open the ROM the same build
wrote.

- The page checks, texture by texture, that the catalogue describes that ROM, and says what doesn't match if it doesn't.
- You then have the build's textures, colours, models and maps, read where your build put them. Characters and items you
  added appear under the names you gave them.
- **Mods made on the original ROM build on yours too.** File names keep the original ROM's offsets, and the tool puts each
  file wherever your build put its texture.
- A texture that your build resized, or stored in another format, gets its new size and format in its file name.
- If your build reported a problem, the page refuses the catalogue and says which problem. There is one exception. The
  original game reads past the end of four textures, in six places, into the texture stored after each. When your build
  changes what lies there, it reports it. That is how the original game works, so the page opens the ROM anyway and tells
  you where the change shows.
- Opening the original ROM again goes back to the catalogue that comes with the tool.

The command-line tool does the same with `--catalogue`.

### Move your edits into the decompilation

If you make your edits in the tool, you can put them into the decompilation's source, so that your clone builds them from then
on. **Save for the decompilation**, in the Edits tab, saves your textures and colours as a zip. Keep the zip as it is, and run
this in your clone's folder, where you build (on Linux or WSL):

```
python3 "/path/to/Eltale-Texture-Tool/python/apply_to_source.py" "my_mod_for_the_decompilation.zip"
```

Here is what the script does, and what it promises:

- **It checks everything before it changes anything.** If a file it would change holds other work of yours, it names the
  file and changes nothing at all. Add `--check` to see what it would do without changing anything.
- **It uses the decompilation's own way of keeping edits.** `./configure` extracts the game's files from your ROM again,
  which would overwrite edited files. The decompilation's `tools/asset_patches.py` therefore stores each edit as a **kept
  change** (for a text file, a patch against the extracted file; for a picture, the whole edited PNG) and puts it back after every extraction. The script keeps each file it
  changes in that way. If a file it needs has an edit of yours that isn't kept yet, the script stops; keep that edit first
  with `python3 tools/asset_patches.py save FILE`.
- **It copies what it replaces.** Where it replaces a file, or one of your kept changes, with a version that includes your
  earlier work, your version goes to `texture_tool_before/` first. If something fails on the way, it puts everything back.
  If it is interrupted, run it again and it finishes.
- **It gives the same ROM as the tool.** The zip holds each texture exactly as your ROM holds it: the transparency the game
  stores, and for colour-indexed textures the colour numbers, not only the colours they show. The N64's formats store
  fewer shades than a PNG, so a picture saved in any other form could be rounded differently when it is converted back;
  these come back byte for byte. If everything could be moved, the zip's READ ME, and the script when it has changed
  your files, give the SHA-1 your ROM will have after the build steps below, provided your clone held nothing but what the
  ROM you had open held.
- **What can't be moved is listed before you save,** with the reason for each. The usual cases are edits to bytes that the
  decompilation keeps between two textures rather than in a texture's file, and colours in the few display lists that it
  stores as raw numbers rather than as commands. Make those changes in the source by hand.
- **It can still stop at a display list it can't change safely:** one with parts that are built only under a condition
  (`#if`), one with a colour not written as three numbers, or one that now draws other things with the colours to change
  than the original game does. It names the list and changes nothing; change that colour in the source by hand.
- **It may ask you to look.** A colour-indexed texture is moved as colour numbers. If your clone has changed that
  texture's palette, the same numbers show other colours, and the script says so in a line that starts with `LOOK:`.

The script needs version 1.0 of the decompilation, released on 2026-12-19, or a later one, set up as its own instructions
describe (`tools/setup.sh`, then `./configure`). Then build as usual:

```
ninja
python3 tools/n64crc.py build/eltail.jp.z64
```

`ninja` ends with `FAILED`, because the ROM no longer matches the original game: that is expected for a modified build.
`n64crc.py` then updates the checksum in the ROM's header.

## The command-line tool

The [python](python) folder has a command-line version of the tool, which exports textures and builds ROMs with the same rules
and the same results. It needs Python and the Pillow library. It doesn't read `tints.json`, so it doesn't apply colour
changes. Its [README](python/README.md) explains how to use it.

## If something goes wrong

| Message | What to do |
|---|---|
| `not the original Japanese ROM` | Your dump differs from the one above: compare its hashes. For a ROM you built from the decompilation, open its catalogue first |
| `must stay ...` | That PNG changed size. Give it back its original width and height |
| `its name does not end in ...` | A file added by folder or zip lost its exported name. Rename it, or use **Replace**, which takes any name |
| `A ROM can't be built until these are fixed` | The Edits tab lists the files and colours. Correct or take out each one |
| `a colour for a place this ROM doesn't have` | The colour was made for another ROM. Take it out and choose the colour again here, or open the ROM it was made for |
| `has an edit that is not kept` | A file in your clone has an edit that `./configure` would lose. Keep it with `python3 tools/asset_patches.py save FILE`, or undo it with `restore`, then run the script again |
| `holds another picture than the one the edit was made from` | A file in your clone has other work of yours in it. Build your clone, open that ROM in the tool with its catalogue, and make the edit there |
| The page asks for a folder again | Press **Reconnect** in the Edits tab. Browsers ask again after a restart |
| The model looks wrong, or nothing is drawn | The page needs WebGL2. Check that hardware acceleration is turned on in your browser |

## Known limits

- A ROM built by this page has run in the ares emulator with its changes showing. Real hardware is untested.
- The automated tests can't press the folder dialog or its permission prompt, so that part has only been tested with a
  stand-in folder.
- Flames, spinning props and spell effects aren't drawn in the viewer. You can still change their textures.
- Rooms are shown at midday. The game changes its lights, sky and fog through the day.
- Art that the game only creates while it runs isn't exported.
- Files that you change in your working folder with another program can't be confirmed before they take effect. The Edits
  tab and the build report say what they affect.
- A catalogue written by a decompilation older than version 1.0 (2026-12-19) has no index of the game. A ROM built with it
  opens, with the original game's names, but its colours can't be changed. An even older catalogue, without the game's
  records (schema 2), opens the textures only.

## License

The tool's code is under the [MIT License](LICENSE): you can use, change and share it, as long as you keep the license and
copyright notice. That covers this tool only. Eltale Monsters and its art, including anything you export from it, belong to
their rights holders.

## Credits

This is an AI-assisted project: Anthropic's Claude wrote most of the code and documentation, under the direction, review and
testing of CanadaX21.

The tool builds on the work of others:

- **The Eltale Monsters decompilation** supplies the catalogue and the index of the game that the tool reads: every texture,
  name and folder, and what uses each.
- **Mallos31 (Eltale_Librarian):** the Eltale Monsters and Quest 64 decompilations, and the names of the boss, HUD and marker
  textures.
- **Rain (Rainchus) and schooliedee (vbhayden):** Quest 64 decompilation work that this builds on.
- **MARO (zmarotrix):** screenshots of MARO's Quest 64 Model Viewer gave the idea for the viewer. None of its code is used.

The people credited did not take part in making this tool. Credit acknowledges the work used here and implies no endorsement.

This is a fan project, not affiliated with or endorsed by Imagineer, THQ or any other rights holder. No ROMs are distributed:
you need your own copy of the game.
