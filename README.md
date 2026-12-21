# Eltale Asset Explorer

Version 3.0.0

Explore the assets of Eltale Monsters and change how the game looks. Eltale Asset Explorer is one page that you open in your
browser. With it you can walk through every model and room of the game's Japanese ROM, see what each texture belongs to,
export the game's textures and palettes, replace textures, change the colours the game draws them in, and see each change on
the model straight away. When you're done, it builds a new ROM that you can play. There's nothing to install.

It works on the **original Japanese ROM** of Eltale Monsters, and on ROMs you build yourself from the
[Eltale decompilation](https://github.com/CanadaX21/Eltale), the game's reconstructed source code. Its files are the
decompilation's own: every texture and palette has the decompilation's name and folder, and the same content. An edit you
make here can therefore go straight into the decompilation, and the decompilation builds the same ROM from it. You don't need
the decompilation to use this page, only your ROM.

No game data comes with this application. You need your own legally obtained copy of the game.

**Download it from the [Releases](../../releases) page**, unpack it anywhere, and open `Eltale Asset Explorer.html`.

**Version 3 starts a new format.** It was called the Eltale Texture Tool up to version 2. Files exported by version 1 or 2,
their folders, and the colour changes they saved (`tints.json`) aren't read by this version: it names them and refuses them,
and leaves them as they are. If your browser still holds what version 1 or 2 kept there, the Edits tab offers it as a download
(**Download them**); it isn't used. To carry an older mod over, export the textures again and make your changes on the new
files.

## What you need

- **A browser.** Microsoft Edge on Windows is tested. Chrome uses the same engine but isn't tested. Other browsers can't open
  a folder on your computer, so your work stays in the browser and files arrive as downloads.
- **The original Japanese ROM of Eltale Monsters**, this exact dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  The `.z64`, `.v64` and `.n64` byte orders all work. Any other dump, and any ROM that has already been patched, is refused,
  because its data would be read in the wrong places.

Your ROM is read inside the page and never leaves your computer. The page keeps a copy of the original ROM in your browser's
storage, so it can open it again by itself next time. **Forget saved ROM** removes that copy. A ROM you built from the
decompilation isn't kept: open it with its catalogue each time.

## Look around

Everything here works without changing anything.

- **Models:** Brian, 67 monsters, 8 bosses and 141 NPCs (the game's people), with their animations at the game's own speed.
  **Show** picks which of them the list holds. Monsters are listed by where you meet them, in story order.
- **Maps:** all 36 maps and their 258 rooms in story order, with the sky, the fog, the doors and where they lead, and the
  people and bosses standing where the game places them.
- **Textures** (on the left): every texture and palette of the game, in the decompilation's folders, including those no
  model shows, such as the font, the menus and the effects.
- **Tabs on the right:**
  - **Info:** where the model or room is stored in the ROM, and its animation's details.
  - **Bones:** the model's skeleton.
  - **Display lists** (for a model) or **Objects** (for a room): draw one display list (see [Change a colour](#change-a-colour)), or
    one object, on its own.
  - **Textures:** the textures of what you're looking at; **Edits:** your changes.
- **Save what you see:** **Save PNG** saves a picture, **Export GIF** an animation, and **Export glTF** or **Export OBJ** a
  model or room for Blender and other 3D tools. A glTF file (`.glb`) keeps the skeleton and every animation.

The search box finds characters, monsters, maps and textures by English or Japanese name, place, folder, file name or ROM
offset. Drag to orbit, right-drag or Shift-drag to pan, and scroll to zoom. To fly, use W, A, S, D or the arrow keys, E or
Space to go up, Q or C to go down, and hold Shift to go faster. The **?** button at the top shows this at any time.

## Change a texture

A texture is a small picture that the game wraps around a model or a room. To replace one:

1. **Pick a model or a room** from the **Models** or **Maps** tab on the left.
2. **Open the Textures tab on the right.** It shows every texture the model can draw in any of its animations. Click one to
   see its file, its size, its format and what uses it.
3. **Save this texture** saves the one you want to change, and **Export all** saves all of the model's textures. Paint on your copy in
   any image editor, and keep its width and height.
4. **Click the texture, then press Replace** and choose your PNG, or drop the PNG onto the texture. Your file can have any
   name here. The model changes straight away, and an orange edge marks the textures you've replaced.
5. **Press Build ROM** at the top. You get a new ROM to play. The ROM you opened is never changed.

**Undo replace** puts a texture back as it was. The **Edits** tab lists everything you've changed.

## Change a colour

The game colours many textures as it draws them, by a colour of its own that it multiplies the texture by. That is how
greyscale textures get their colour: Brian's hair, for example, is a grey texture that the game draws in brown. These textures
store only brightness, so painting colour into the PNG can't change the colour they appear in.

Instead, open the model and click the texture in the Textures tab on the right. Below it, the tab shows the colours the game
draws it in, if it colours it. Pick a new colour and the model changes straight away. **Undo**, beside a changed colour, puts it
back; the Edits tab lists your colours too. Your colours are built into the ROM together with your textures.

Each of these colours is set by a command in one of the game's **display lists**. A display list is the list of drawing
commands the game sends to the console's graphics chip: which texture to load, which colour to use, which triangles to draw.
Your colour is kept by the display list it's in and its place in that list (in `colours.json`), so the same change also works
on a ROM you built from the decompilation, and can be moved into it.

## Shared textures and colours

The game reuses a lot of its art. One small grey strip, for example, is part of 106 characters. Before you change a texture or a
colour, the Textures tab shows what else the change affects. It knows this from the decompilation's **index of the game**,
which comes with this application in its catalogue: a record of what every file of the game is, what it belongs to and what
else uses it.

- **Used by** names the models, rooms and other parts of the game that use the texture: the first few by name, then how many
  more.
- If your change would show on more than the one character or picture you're working on, the page lists everything it
  affects, with the full list of names, and asks you to confirm before it changes anything. The same applies to colours, to a
  folder or zip of edits, and to **Also change identical copies**.

Some things the page may tell you can seem odd. Each is how the original game is built:

- **A model can draw a texture differently from how its file stores it:** in another format, as a part of it, or with another
  palette. The panel then says **Drawn here as**, and your edit to the file shows there as the game reads those bytes. Edgar,
  for example, draws the grey strip above as a colour picture: that reads 32 bytes where the strip stores 8, so the rest comes
  from the texture stored after it.
- **The game sometimes reads past the end of a texture** into the one stored after it. Whatever draws the first texture then
  shows a piece of the second, and an edit to the second shows there too. The page tells you where.
- **For a few shared textures, the page can't tell who shows them.** The game's code picks them while it runs, and the
  decompilation's index can only follow what the data says. The page tells you when that is the case.

## The files

Every texture and palette is exported as the file the decompilation keeps for it, at the same place under `assets/`:

```
assets/actors/monsters/were_hare/tex_073.rgba16.png
assets/actors/people/shared/held_objects/tex_01.i4.png
assets/interface/menus/sheet/menu_sheet_palette.tlut.rgba16.png
```

The folder says what the file belongs to, and the end of the name its **format**: how the Nintendo 64 stores its pixels. The
file's content (its size, its kind of PNG, its palette and its pixels) is exactly what the decompilation writes, and an edited
file is read back by the decompilation's own rules, so a file gives the same bytes in both. **Export all 3,466 files**, in the
**Textures** tab on the left, exports them all, with a `manifest.csv` that lists every file with its identity in the
decompilation, its format, its palette and what uses it.

- **Size:** a replacement must keep the width and height of the original.
- **RGBA16** textures, most of the game's, store a colour for every pixel, with 5 bits each for red, green and blue and 1 bit
  for transparency. Each colour of your PNG keeps its top 5 bits, and a pixel is transparent when its alpha is below 128.
- **CI4 and CI8** textures are **colour-indexed**. Each pixel stores a number that picks a colour from a **palette**, a table
  of 16 colours (CI4) or 256 colours (CI8) stored elsewhere in the ROM. They are exported as palette PNGs (also called indexed
  PNGs) that carry their palette.
  - If your image editor keeps that palette, each pixel's colour number is read exactly, as the decompilation reads it.
  - If your editor saves the picture with another palette, or as an ordinary colour image, each pixel is matched to the
    palette colour it shows, or else moved to the nearest one, and the build report counts those pixels. Bright colours can
    come out quite different, so check the result. Tick **Refuse colours not in the palette**, in the Edits tab, to have such
    a file refused instead. When the edit goes into the decompilation, it goes as a palette PNG, the only form the
    decompilation takes.
- **I4, I8 and IA4** textures are greyscale: they store brightness (I), or brightness and one bit of transparency (IA). A
  coloured pixel becomes its brightness (its Rec. 709 luma). To change the colour they appear in, see
  [Change a colour](#change-a-colour).
- **Palettes** (`.tlut.rgba16.png`: "tlut" is the N64's name for a palette, a texture look-up table) are exported so that you
  can see them, but this application doesn't change them: change palettes in the decompilation. An unchanged palette file in a
  folder of edits is fine; a changed one is refused.
- **Transparency is what the game stores.** Some textures store transparency that the game ignores, because it draws them
  fully opaque, and their files show it all the same. If a texture looks empty in your image editor, it is because of this:
  keep its transparency as it is, and paint its colours. The colours under transparent pixels count too, because the game
  stores them and may show them: some image editors throw them away when they save, which turns such a texture black in the
  game. In GIMP, tick **Save color values from transparent pixels** when you export the PNG.
- **Identical copies:** the game sometimes stores the same picture in more than one place. Only the copy you replaced changes,
  and the build report lists the others. Tick **Also change identical copies** to change them all.

## Your working folder

In the **Edits** tab, press **Choose folder** to keep your work as files on your computer. This is recommended. The first time
you use **Export all**, the page asks for a folder anyway. The folder holds:

| Folder | What's in it |
|---|---|
| `edits/` | Your changes: each file you changed, at its path from `assets/` down, and `colours.json`, the colours you've changed. You can go on editing the files here: when you come back to the page, it picks up the changes |
| `export/` | What **Export** saved, at the same paths. It isn't read: only `edits/` is. Export never writes over a file there whose picture differs from the game's; it says how many it left |
| `build/` | Your new ROMs, each with a report of what changed |
| `for_the_decompilation/` | The zips that **Save for the decompilation** made, if you use it |
| `from_the_browser/` | Only if you had edits in the browser when you chose a folder that already had other versions of the same files: the browser's versions, in a folder named by the date and time |

After a restart, your browser may ask you to allow access to the folder again. If you cancel the folder dialog, **Export all**
gives you a zip instead. Without a folder, your work stays in this browser, and exports and new ROMs arrive as downloads.
Clearing your browser's data for this page removes that work, so choose a folder to keep it safe.

Every build starts again from your ROM, so to undo a change you only need to take it out of `edits/`. **Back up `edits/`:** it
is the one part of your work that can't be made again from the ROM. A folder that the Texture Tool (version 1 or 2) worked in
isn't used: choose an empty folder.

**Add a folder** and **Add a zip**, in the Edits tab, take a whole folder or zip of edited files, such as an export you painted
on, or someone's `edits` folder. Each file must keep its folders from `assets/` down, as the export wrote them: they say which
texture a file is, because many files share a name, such as `tex_00.rgba16.png`. Unchanged files are left out, and files from
an earlier version are named and refused.

## Checking your edit in the game

Reset the game or load a save made in the game. An emulator's save state can bring back the old textures, because it restores
what was already in memory. If your emulator has the ROM open, you may need to close it before you build over that file.

## Sharing your edits

Please don't share the modified ROM. Share your `edits` folder instead: anyone with the same original ROM can build exactly the
same result from it, with this page (**Add a folder**) or with the command-line version. Its PNGs are the game's art with your
changes: share them only with people who own the game.

## If you work with the decompilation

The [Eltale decompilation](https://github.com/CanadaX21/Eltale) rebuilds the game from source code, and it can build modified
versions of the game. This application works with it in both directions.

### Open a ROM you built

A build of the decompilation can move textures to other places in the ROM, so the page needs to know where your build put them.
The decompilation describes this in a **catalogue**, a file that lists every texture and palette of your build and where it
lies ([its docs/CATALOGUE.md](https://github.com/CanadaX21/Eltale/blob/main/docs/CATALOGUE.md) describes it). Build your ROM
as usual (`ninja`, then `python3 tools/n64crc.py build/eltail.jp.z64`; see [below](#move-your-edits-into-the-decompilation)),
then write the catalogue in your clone of the decompilation (its build files are named `eltail`):

```
ninja -f catalogue.ninja build/eltail.jp.catalogue.json
```

Then press **Open catalogue** at the top of the page, choose `build/eltail.jp.catalogue.json`, and open the ROM the same build
wrote. If your clone is in WSL, the file dialog reaches it under `\\wsl.localhost\` and the name of your Linux distribution.

- The page checks, file by file, that the catalogue describes that ROM, and says what doesn't match if it doesn't.
- You then have the build's textures, colours, models and maps, read where your build put them, and at the paths your build
  gives them. Characters and items you added appear under the names you gave them.
- If your build reported a problem, the page refuses the catalogue and says which problem. There is one exception: the original
  game reads past the end of four textures, in six places, into the texture stored after each. When your build changes what
  lies there, it reports it. That is how the original game works, so the page opens the ROM anyway and tells you where the
  change shows.
- The catalogue must come from version 1.0 of the decompilation (released 2026-12-19) or a later one.
- Opening the original ROM again goes back to the catalogue that comes with this application.

The command-line version does the same with `--catalogue`.

### Move your edits into the decompilation

**Save for the decompilation**, in the Edits tab, saves your textures and colours as a zip for your clone. Keep the zip as it
is, and run this in your clone's folder, where you build (on Linux or WSL):

```
python3 "/path/to/Eltale Asset Explorer/python/apply_to_decomp.py" "my_mod_for_the_decompilation.zip"
```

On Windows with WSL, run it in WSL, giving both paths as WSL sees them: a folder on drive C is under `/mnt/c/`, for example
`"/mnt/c/Users/you/Downloads/Eltale Asset Explorer/python/apply_to_decomp.py"`.

- **It checks everything before it changes anything.** If a file it would change holds other work of yours, it names the file
  and changes nothing at all. Add `--check` to see what it would do without changing anything.
- **It uses the decompilation's own way of keeping edits.** `./configure` extracts the game's files from your ROM again, which
  would overwrite edited files. The decompilation's `tools/asset_patches.py` therefore stores each edit as a **kept change**
  (for a text file, a patch against the extracted file; for a picture, the whole edited PNG) and puts it back after every
  extraction. The script keeps each file it changes in that way. If a file it needs has an edit of yours that isn't kept yet,
  it stops: keep that edit first with `python3 tools/asset_patches.py save FILE`.
- **It copies what it replaces.** Where it replaces a file, or one of your kept changes, your version goes to
  `asset_explorer_before/` first. If something fails on the way, it puts everything back. If it is interrupted, run it again
  and it finishes.
- **It gives the same ROM.** The zip's READ ME, and the script when it has changed your files, give the SHA-1 your ROM will
  have after the build steps below, provided your clone held nothing but what the ROM you had open held.
- **What can't be moved is listed before you save,** with the reason: colours in the few display lists that the decompilation
  stores as raw numbers rather than as commands. Make those changes in the decompilation by hand.
- **It can still stop at a display list it can't change safely:** one with parts that are built only under a condition (`#if`),
  one with a colour not written as three numbers, or one that now draws other things with the colours to change than the
  original game does. It names the list and changes nothing; change that colour by hand.
- **It may ask you to look.** A colour-indexed texture is moved as colour numbers. If your clone has changed that texture's
  palette, the same numbers show other colours, and the script says so in a line that starts with `LOOK:`.

Then build as usual:

```
ninja
python3 tools/n64crc.py build/eltail.jp.z64
```

`ninja` ends with `FAILED`, because the ROM no longer matches the original game: that is expected for a modified build.
`n64crc.py` then updates the checksum in the ROM's header.

Because the files are the decompilation's, you can also copy an edited file straight into your clone's `assets/` folder, at the
same path, and keep it with `python3 tools/asset_patches.py save FILE`. A colour-indexed file must then be a palette PNG with
the palette it was exported with, which is the only form the decompilation reads.

## The command-line version

The [python](python) folder has a command-line version, which exports the files and builds ROMs with the same rules and the
same results as the page, colours included. It needs Python 3 and nothing else. Its [README](python/README.md) explains how
to use it, including drag and drop on Windows.

## If something goes wrong

| Message | What to do |
|---|---|
| `not the original Japanese ROM` | Your dump differs from the one above: compare its hashes. For a ROM you built from the decompilation, open its catalogue first |
| `must stay ...` | That PNG changed size. Give it back its original width and height |
| `no texture or palette of the game has this path` | A file added by folder or zip lost its folders. Keep its path from `assets/` down, or use **Replace**, which takes any name |
| `named the way Texture Tool 1 and 2 named textures` | The file comes from an earlier version. Export the texture again and make your change on the new file |
| `until these are fixed` | The Edits tab lists the files and colours that keep a ROM from being built. Correct or take out each one |
| `has an edit that is not kept` | A file in your clone has an edit that `./configure` would lose. Keep it with `python3 tools/asset_patches.py save FILE`, or undo it with `restore`, then run the script again |
| `holds another picture than the one the edit was made from` | A file in your clone has other work of yours in it. Build your clone, open that ROM here with its catalogue, and make the edit there |
| The page asks for a folder again | Press **Reconnect** in the Edits tab. Browsers ask again after a restart |
| The model looks wrong, or nothing is drawn | The page needs WebGL2. Check that hardware acceleration is turned on in your browser |

## Known limits

- A ROM built by this page has run in the ares emulator with its changes showing. Real hardware is untested.
- The automated checks can't press the folder dialog or its permission prompt, so that part is tested with a stand-in folder.
- Flames, spinning props and spell effects aren't drawn in the viewer. You can still change their textures.
- Rooms are shown at midday. The game changes its lights, sky and fog through the day.
- Art that the game only creates while it runs isn't exported, and palettes kept inside records (the maps' palettes and the
  spell effects' palettes) have no file of their own: the decompilation keeps them as text.
- Files that you change in your working folder with another program can't be confirmed before they take effect. The Edits tab
  and the build report say what they affect.

## For developers

The [repository](https://github.com/CanadaX21/Eltale-Asset-Explorer) holds what a developer needs beside the application: its
guide, [docs/DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md), which explains how the application is organized, where its definitions
come from and how to make them again from the decompilation, how to run its checks and how to prepare a release; the checks; and
the generator of its catalogue. [docs/TECHNICAL.md](docs/TECHNICAL.md) describes how the page reads the game's models, maps and
textures, and how that was checked against the game.

## License

The application's code is under the [MIT License](LICENSE): you can use, change and share it, as long as you keep the license
and copyright notice. That covers this application only. Eltale Monsters and its art, including anything you export from it,
belong to their rights holders.

## Credits

This is an AI-assisted project: Anthropic's Claude wrote most of the code and documentation, under the direction, review and
testing of CanadaX21.

The application builds on the work of others:

- **The Eltale decompilation** supplies the catalogue and the index of the game that this reads: every texture and palette,
  its file, its name and folder, and what uses each, and the rules by which its files are written and read.
- **Mallos31 (Eltale_Librarian):** the Eltale Monsters and Quest 64 decompilations.
- **Rain (Rainchus) and schooliedee (vbhayden):** Quest 64 decompilation work that this builds on.
- **MARO (zmarotrix):** screenshots of MARO's Quest 64 Model Viewer gave the idea for the viewer. None of its code is used.

The people credited did not take part in making this application. Credit acknowledges the work used here and implies no
endorsement.

This is a fan project, not affiliated with or endorsed by Imagineer, THQ or any other rights holder. No ROMs are distributed:
you need your own copy of the game.
