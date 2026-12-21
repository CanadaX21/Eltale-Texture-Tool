# Eltale Asset Explorer

Version 3.0.1

Eltale Asset Explorer is a browser application for exploring and modifying the assets of Eltale Monsters, the expanded
Japanese release of Quest 64 for the Nintendo 64. It displays every model in the game with its animations, and every room,
shows which characters and objects use each texture, exports textures and palettes, and lets you replace textures and change
the colours the game draws them in. Each change appears on the model immediately, and when you are finished, Asset Explorer
builds a new ROM that you can play. It runs from a single HTML file and requires no installation.

You can use Asset Explorer with an original Japanese Eltale Monsters ROM or a ROM built from the [Eltale
decompilation](https://github.com/CanadaX21/Eltale). If you're using a custom build, you'll also need the asset catalogue
generated from that build.

Exported textures and palettes follow the same file formats and directory structure as the decompilation. This allows you to
transfer your edits directly into the source project and incorporate them into your own builds.

You don't need the decompilation to explore or modify the original ROM.

No game data is distributed with the application. You need your own legally obtained copy of the game.

**Download Asset Explorer from the [Releases](../../releases) page**, extract it anywhere, and open
`Eltale Asset Explorer.html`.

## Requirements

- **A browser.** Microsoft Edge on Windows is the tested browser. Chrome uses the same engine but is not tested. Other
  browsers cannot open a folder on your computer, so your work is stored in the browser and files are downloaded.
- **The original Japanese ROM of Eltale Monsters**, from this dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  The `.z64`, `.v64` and `.n64` byte orders are all accepted. Any other dump, and any ROM that has already been patched, is
  rejected, because Asset Explorer would read its data from the wrong locations.

Your ROM is read in the browser and never leaves your computer. Asset Explorer stores a copy of the original ROM in the
browser so that it can reopen it automatically next time; **Forget saved ROM** deletes that copy. A ROM built from the
decompilation is not stored: open it with its catalogue each time.

## Exploring the game

Browsing, viewing and exporting do not modify your ROM and do not create edits.

- **Models:** Brian, the 67 monsters, the 8 bosses and 141 NPC models, with their animations. Use
  the **Show** dropdown to filter the list of models. Monsters are grouped by the area where you first meet them, in the order of a Quest 64 walkthrough.
- **Maps:** all 36 maps and their 258 rooms in story order, with the sky, the fog, the doors and their destinations, and the
  NPCs and bosses at the positions where the game places them.
- **Textures** (on the left): every texture and palette in the game, in the decompilation's directory structure, including
  those that no model uses, such as the font, the menus and the spell effects.
- **Tabs on the right:**
  - **Info:** where the model or room is stored in the ROM, and details of the selected animation.
  - **Bones:** the model's skeleton.
  - **Display lists** (for a model) or **Objects** (for a room): draw a single display list or object on its own. A display
    list is the sequence of rendering commands that draws one part of a model; see [Changing a colour](#changing-a-colour).
  - **Textures:** the textures used by the current model or room. **Edits:** your changes.
- **Saving what you see:** **Save PNG** saves an image of the view, **Export GIF** saves an animation, and **Export glTF**
  or **Export OBJ** exports a model or room for Blender and other 3D tools. A glTF file (`.glb`) includes the skeleton and
  every animation.

Animations that the game's code never plays are marked **not played**. For monsters and bosses, these are the entries of the
animation table to which the decompilation's index assigns no role. For NPCs, the decompilation shows that every call that
sets an NPC's animation is in the game's resident main code, not in an overlay or event script, and that those calls select
only the standing animation, the walking or turning animation, and the talk animation named in an NPC's record. The other 182
of the 466 entries in the NPCs' animation tables are never selected. These labels rest on static analysis of the decompilation, not on observing every scene.

Animations play at the rate that the game's code sets for them. Some rates depend on conditions in the running game: Brian's
walk and run follow the analog stick, and monsters walk and react at a slower rate in boss battles. For these, the viewer
uses a fixed representative rate and notes the game's behaviour beside the animation. An animation that the game never plays
has no rate of its own; for monsters, one with the same length as the walk or hit animation is shown at the walk rate, marked
as an assumption. The rates are listed in [TECHNICAL.md](docs/TECHNICAL.md#models-and-animation).

The search box finds characters, monsters, maps and textures by English or Japanese name, location, directory, filename or
ROM offset. Drag to orbit, right-drag or Shift-drag to pan, and scroll to zoom. To fly, use W, A, S and D or the arrow keys,
E or Space to rise, Q or C to descend, and hold Shift to move faster. The **?** button at the top summarises this at any time.

## Replacing a texture

A texture is an image that the game maps onto the triangles of a model or a room. To replace one:

1. **Select a model or room** in the **Models** or **Maps** tab on the left.
2. **Open the Textures tab on the right.** It shows every texture that the model can draw in any of its animations. Select
   one to see its file, dimensions and format, and everything that uses it.
3. **Press Save this texture** to save the selected texture, or **Export all** to save every texture of the model. Edit your
   copy in any image editor without changing its width or height.
4. **Select the texture and press Replace**, then choose your PNG, or drop the PNG onto the texture. The filename does not
   matter here. The model updates immediately, and an orange border marks each replaced texture.
5. **Press Build ROM** at the top. Asset Explorer writes a new ROM that you can play; the ROM you opened is never modified.

**Undo replace** restores the original texture. The **Edits** tab lists all of your changes.

## Changing a colour

Some textures in Eltale Monsters store only brightness values, and the game applies colour separately when it draws the
model. Brian's hair, for example, uses a greyscale I4 texture (4-bit intensity; see [Exported files](#exported-files)), and a
`gsDPSetPrimColor` command in his head's display list supplies the brown you see in the game. The graphics processor
multiplies each texel by that *primitive colour* (and by the model's lighting), so the texture determines the pattern and
shading and the command determines the colour.

Editing such a texture changes the pattern and shading drawn across the hair, but not the hair's shape: the shape comes from
the model's geometry, its vertices and triangles, which Asset Explorer does not edit. Any colour you add to the PNG is
discarded when the texture is converted back to its greyscale format. To change the colour, select the texture in the Textures tab: when a
display list colours it, the texture details list those colours. Choose a new one and the model updates immediately. **Undo**, beside
a changed colour, restores it, and the Edits tab lists changed colours together with your textures. The colour controls also
appear for a full-colour texture when the colour combiner (the stage of the graphics processor that mixes texture, vertex and
constant colours) multiplies it by a primitive colour other than white, because that colour then tints the texture in the same
way.

A colour command stays in effect until the next one, so a single command can colour several textures, and parts of the model
that have no texture at all. Before you apply a change, Asset Explorer lists every texture, model and room that the command
affects. Each colour change is recorded by the identity of the display list that contains the command (its permanent asset name in the
decompilation, such as `asset-10983`) and the position of the command in that list (in `colours.json`). The same change therefore also applies to a ROM built from the decompilation,
and it can be transferred to the decompilation's display list source (`*.gfx.inc.c`).

Colours that the game's code sets while it runs, rather than through a command in a display list, are not listed and cannot
be changed here.

## Shared textures and colours

The game reuses much of its art. A texture is stored once in the ROM, and every display list that uses it reads the same ROM data, so
editing a shared texture changes every model that uses it. One small greyscale strip
(`assets/actors/people/shared/held_objects/tex_01.i4.png`), for example, is drawn by 106 characters. Because it is
greyscale, each display list that draws it can give it a colour of its own; editing its pixels changes all 106, while
changing a colour command changes only the display lists that contain that command. Files in a `shared` directory belong to
several models.

Asset Explorer determines which models use a texture from the decompilation's **asset index**, a record of what every file in
the game is, what it belongs to and what else references it. The index is bundled with the application as part of its copy of
the decompilation's catalogue. In a clone of the decompilation, `tools/asset_index.py uses FILE` answers the same question
for any file.

- **Used by** names the models, rooms and other parts of the game that use the texture: the first few by name, then the
  number of others.
- If your change would affect more than the model you are working on, Asset Explorer lists every affected model and asks you
  to confirm before it changes anything. The same check applies to colours, to folders and zips of edited files, and to
  **Also change identical copies**.

The game sometimes stores the same image more than once, at different locations. These identical copies are separate
textures: changing one leaves the others unchanged unless you tick **Also change identical copies**, and the build report
lists them.

Some of what Asset Explorer reports can seem unexpected, but each case follows from how the original game is built:

- **A model can draw a texture differently from how its file stores it:** in another format, starting partway into the file,
  or with a different palette. The Textures tab then shows **Drawn here as**. An edit to the file appears on that model as
  the game interprets those bytes, which may not resemble your PNG. Edgar, for example, draws the 16 x 1 greyscale strip
  above as an RGBA16 colour image. That load reads 32 bytes, but the strip occupies only 8, so the remaining 24 bytes come
  from the texture stored after it. The same happens at a few other points in the original game, where a load reads past the
  end of a texture into the next one; an edit to the second texture then appears there too, and Asset Explorer tells you
  where.
- **For a few shared textures, Asset Explorer cannot tell which models draw them.** The game's code selects them while it
  runs, and the decompilation's index can only follow the references in the data. Asset Explorer tells you when this applies.

## Exported files

Every texture and palette that the decompilation stores as an image is exported as that file, at the same path under
`assets/`:

```
assets/actors/monsters/were_hare/tex_073.rgba16.png
assets/actors/people/shared/held_objects/tex_01.i4.png
assets/interface/menus/sheet/menu_sheet_palette.tlut.rgba16.png
```

The directory identifies what the file belongs to, and the end of the filename gives its **format**, the way the
Nintendo 64 stores its pixels. The content of each file (dimensions, PNG colour type, palette and pixels) is exactly what the decompilation writes. When you
edit a file, Asset Explorer converts it back to the N64 format with the same rules as the decompilation's converter, so the
same PNG produces the same ROM data in both. Copying an unmodified texture into the corresponding directory of the decompilation leaves the resulting ROM
unchanged. **Export all 3,466 files**, in the **Textures** tab on the left, exports everything, together with a
`manifest.csv` that lists each file with its [identity](https://github.com/CanadaX21/Eltale/blob/main/docs/CATALOGUE.md#identity)
in the decompilation (a permanent name of the form `asset-01643`), its format, its palette and what uses it.

Asset Explorer writes changes into a copy of your ROM in place, so a replacement must keep the width, height and format of
the original; [Building directly or through the decompilation](#building-directly-or-through-the-decompilation) explains why,
and what the decompilation allows instead. Palettes cannot be edited here: change them in the decompilation.


- **RGBA16** textures, the majority, store a colour for every pixel, with 5 bits each for red, green and blue and 1 bit for
  transparency. Each colour channel of your PNG keeps its top 5 bits, and a pixel becomes transparent when its alpha is below
  128.
- **CI4 and CI8** textures are **colour-indexed**: each pixel stores an index into a **palette**, a table of 16 colours (CI4)
  or 256 colours (CI8) stored elsewhere in the ROM. They are exported as indexed-colour PNGs that carry their palette.
  - If your image editor preserves that palette, each pixel's index is read exactly, as the decompilation reads it.
  - If your editor saves the image with a different palette, or as an ordinary colour image, each pixel is mapped to the palette entry with the same colour or, if
    there is none, to the nearest entry. The build report counts the pixels that needed the nearest entry. A colour far from
    every palette entry can change noticeably, so check the result. Tick **Reject colours outside the palette**, in the Edits tab, to have such a file
    rejected instead. When an edit is transferred to the decompilation, it is written as an indexed-colour PNG, the only form
    the decompilation accepts.
  - The game can draw the same indices with more than one palette. Many of the maps' CI8 textures, for example, are
    exported with the daytime palette (`assets/world/palettes/day_palettes/pal_0`), but the game fades the map palette to a
    second set of colours in the evening and a third at night
    ([VIEW.md](https://github.com/CanadaX21/Eltale/blob/main/docs/VIEW.md)). An edited map texture therefore changes colour
    with the time of day, just as the original does.
- **I4, I8 and IA4** textures are greyscale: they store intensity (I), or intensity and one bit of transparency (IA). A
  coloured pixel becomes its intensity, the Rec. 709 luma of its colour. To change the colour these textures appear in, see
  [Changing a colour](#changing-a-colour).
- **Palettes** (`.tlut.rgba16.png`; "TLUT", texture look-up table, is the N64 term for a palette) are exported so that you
  can inspect them, but Asset Explorer does not edit them: change palettes in the decompilation. An unchanged palette file in
  a folder of edits is accepted; a changed one is rejected. The palettes of the maps and of the spell effects are
  stored in the decompilation's record source files rather than as images, so they have no PNG file.
- **Transparency is exported as the game stores it.** Some textures store transparency that the game ignores, because it
  draws them fully opaque, and their files include it all the same. If a texture looks empty in your image editor, this is
  why: keep its transparency as it is, and edit its colours. The colours of transparent pixels matter too, because the game
  stores them and may display them. Some image editors discard them when saving, which turns such a texture black in the
  game. In GIMP, tick **Save color values from transparent pixels** when you export the PNG.
- **Textures that are swapped during animation:** some models draw several textures in turn from the same part. Brian's
  face, for example, uses three textures: eyes open, closed and half closed, which the game alternates to make him blink, and
  the closed version throughout his dodge, hit and defeat animations
  ([PLAYER.md](https://github.com/CanadaX21/Eltale/blob/main/docs/PLAYER.md)). To change his face, edit all three, or the
  original face reappears whenever he blinks.

## The working folder

In the **Edits** tab, press **Choose folder** to store your work as files on your computer. This is recommended; the first
time you use **Export all**, Asset Explorer asks for a folder anyway. The folder contains:

| Directory | Contents |
|---|---|
| `edits/` | Your changes: each changed file at its path from `assets/` downwards, and `colours.json` with your changed colours. You can continue editing the files here; Asset Explorer reads them again when you return to its window |
| `export/` | The files that **Export** saved, at the same paths. Asset Explorer does not read them: only `edits/` is read. Export never overwrites a file here whose image differs from the original, and reports how many it skipped |
| `build/` | Your new ROMs, each with a report of what changed |
| `for_the_decompilation/` | The zips that **Save for the decompilation** created, if you use it |
| `from_the_browser/` | Created only if you had edits stored in the browser when you chose a folder that already contained other versions of the same files: the browser's versions, in a subdirectory named by date and time |

Files of your own already in the folder are left untouched. After a restart, the browser may ask you to grant access to the
folder again. If you cancel the folder dialog, **Export all** produces a zip instead. Without a folder, your work is stored in
the browser, and exports and new ROMs are downloaded; clearing the browser's data for this page deletes that work, so choose a
folder to keep it safe.

Every build starts again from your ROM, so to undo a change you only need to remove it from `edits/`. **Back up `edits/`:**
it is the only part of your work that cannot be recreated from the ROM.

**Add a folder** and **Add a zip**, in the Edits tab, add a folder or zip of edited files at once, such as an edited export
or another person's `edits` folder. Each file must keep its path from `assets/` downwards, as exported: the path identifies
the texture, because many files share a name, such as `tex_00.rgba16.png`. Unchanged files are skipped, and a file whose path matches no texture or palette is rejected, and the message names the file.

## Testing your edit in the game

Load the built ROM in your emulator and start from the title screen or from an in-game save. Do not use an emulator save
state: it restores the memory contents from when it was made, including the original textures. If your emulator still has the
ROM open, close it before you build over that file.

## Sharing your edits

Please do not share the modified ROM. Share your `edits` folder instead: anyone with the same original ROM can build exactly
the same result from it, with Asset Explorer (**Add a folder**) or with the command-line version. Its PNG files contain the
game's artwork with your changes, so share them only with people who own the game.

## Building directly or through the decompilation

There are two ways to turn your edits into a modified game:

- **Build ROM** writes your changes into a copy of your ROM in place: the new texels over the old ones, and the three bytes of
  each changed colour. Nothing else moves. This is why a texture must keep its dimensions and format, and why models, display lists and the game's records cannot be
  changed here. Asset Explorer does not edit palettes either. You need nothing but your ROM.
- **The [Eltale decompilation](https://github.com/CanadaX21/Eltale)** builds the ROM from source code. There you can also
  resize a texture together with the display lists that load it, edit palettes, display lists, records and code, and add
  new content, and the linker relocates everything that follows
  ([ASSETS.md](https://github.com/CanadaX21/Eltale/blob/main/docs/ASSETS.md) explains how). Transfer your edits to the
  decompilation when you want to go beyond textures and colours, or to maintain your modification as source alongside other
  changes.

Asset Explorer supports the decompilation in both directions: it opens ROMs built from the decompilation, and it transfers
edits into a clone of it.

### Opening a ROM built from the decompilation

A decompilation build can place textures at different ROM addresses, so Asset Explorer needs to know where your build put
them. The decompilation records this in a **catalogue**, a file that lists every texture and palette in your build and its
location ([CATALOGUE.md](https://github.com/CanadaX21/Eltale/blob/main/docs/CATALOGUE.md) describes it). Build your ROM as
usual (`ninja`, then `python3 tools/n64crc.py build/eltail.jp.z64`;
see [below](#transferring-edits-to-the-decompilation)), then generate the catalogue in your clone (the decompilation's build files use the name `eltail`):

```
ninja -f catalogue.ninja build/eltail.jp.catalogue.json
```

Then press **Open catalogue** at the top of the window, choose `build/eltail.jp.catalogue.json`, and open the ROM from the
same build. If your clone is in WSL, you can find it in the file dialog under `\\wsl.localhost\` followed by the name of your Linux
distribution.

- Asset Explorer verifies, asset by asset, that the catalogue describes that ROM, and reports any mismatch.
- You then see the build's textures, colours, models and maps, read from the locations your build gave them and at the paths
  your build assigned. Characters and items you added appear under the names you gave them.
- If your build reported a problem, Asset Explorer rejects the catalogue and shows the first problem. There is one exception: the original game
  reads past the end of four textures, at six points in its display lists, into the texture stored after each. When your build changes
  the data there, it reports this. Because that is the original game's behaviour, Asset Explorer opens the ROM anyway and
  tells you where the change appears.
- The catalogue must come from version 1.0 of the decompilation (released 2026-12-19) or later.
- Opening the original ROM again returns to the catalogue included with the application.

The command-line version does the same with `--catalogue`.

### Transferring edits to the decompilation

**Save for the decompilation**, in the Edits tab, saves your textures and colours as a zip for your clone. Keep the zip
unchanged, and run this command in your clone's directory, where you build (on Linux or in WSL):

```
python3 "/path/to/Eltale Asset Explorer/python/apply_to_decomp.py" "my_mod_for_the_decompilation.zip"
```

On Windows with WSL, run the command in WSL and give both paths as WSL sees them: a directory on drive C is under `/mnt/c/`,
for example `"/mnt/c/Users/you/Downloads/Eltale Asset Explorer/python/apply_to_decomp.py"`.

The script:

- **It validates everything before changing anything.** If a file it would change contains other work of yours, it names
  the file and makes no changes at all. Add `--check` to see what it would do without changing anything.
- **It uses the decompilation's mechanism for preserving edits.** `./configure` extracts the game's files from your ROM
  again, which would overwrite edited files, so the decompilation's `tools/asset_patches.py` stores each edit as a
  **kept change** (for a text file, a patch against the extracted file; for an image, the whole edited PNG) and reapplies it
  after every extraction. The script records each file it changes in that way. If a file it needs contains an edit of yours
  that is not yet kept, it stops: save that edit first with `python3 tools/asset_patches.py save FILE`.
- **It backs up what it replaces.** Before it replaces a file or one of your kept changes, it copies your version to
  `asset_explorer_before/`. If an error occurs, it restores everything; if it is interrupted, run it again and it completes
  the transfer.
- **It reproduces Asset Explorer's ROM.** The README in the zip, and the script once it has changed your files, give the SHA-1 that
  your ROM will have after the build steps below, provided that every edit was transferred and your clone contained no other
  changes.
- **Edits that cannot be transferred are listed before you save,** with the reason. These are colours in display lists that the decompilation stores as raw data because no known code draws them, so a change there may have no visible effect in the
  game. Make such a change in the decompilation by hand if you need it.
- **It can still stop at a display list it cannot change safely:** one with parts that are compiled only under a condition
  (`#if`), one with a colour not written as three numeric values, or one whose colour commands now apply to different
  surfaces than in the original game. It names the list and changes nothing; change that colour by hand.
- **It warns you about palettes.** A colour-indexed texture is transferred as palette indices. If your clone has changed that
  texture's palette, the same indices produce different colours, and the script reports this in a line starting with
  `LOOK:`. It does the same for a texture whose palette the decompilation stores in a record file, where it cannot compare the
  colours.

Then build as usual:

```
ninja
python3 tools/n64crc.py build/eltail.jp.z64
```

`ninja` ends with `FAILED`, because the ROM no longer matches the original game; that is expected for a modified build.
`n64crc.py` then updates the checksum in the ROM header.

Because the files use the decompilation's format, you can also copy an edited file directly into your clone's `assets/`
directory at the same path, and keep it with `python3 tools/asset_patches.py save FILE`. A colour-indexed file must then be
an indexed-colour PNG with the palette it was exported with, the only form the decompilation reads.

## The command-line version

The [python](python) directory contains a command-line version that exports the files and builds ROMs with the same rules
and the same results as the browser application, colours included. It requires only Python 3. Its
[README](python/README.md) explains how to use it, including drag and drop on Windows.

## Troubleshooting

| Message | What to do |
|---|---|
| `not the original Japanese ROM` | Your dump differs from the one above: compare its hashes. For a ROM built from the decompilation, open its catalogue first |
| `must remain ...` | The PNG's dimensions changed. Restore its original width and height |
| `the path matches no texture or palette in the game` | A file added by folder or zip lost its directory structure. Keep its path from `assets/` downwards, or use **Replace**, which accepts any filename |
| `until these problems are fixed` | The Edits tab lists the files and colours that prevent a ROM from being built. Correct or remove each one |
| `has an edit that is not kept` | A file in your clone contains an edit that `./configure` would lose. Keep it with `python3 tools/asset_patches.py save FILE`, or discard it with `restore`, then run the script again |
| `contains a different image from the one the edit was made from` | A file in your clone contains other work of yours. Build your clone, open that ROM here with its catalogue, and make the edit there |
| The browser asks for folder access again | Press **Reconnect** in the Edits tab. Browsers ask again after a restart |
| The model looks wrong, or nothing is drawn | Asset Explorer requires WebGL2. Check that hardware acceleration is enabled in your browser |

## Known limitations

- A ROM built by Asset Explorer has been tested in the ares emulator with its changes visible. Real hardware is untested.

- Flames, spinning props and spell effects are not drawn in the viewer. You can still change their textures.
- Rooms are shown at midday. The game changes its lighting, sky, fog and map palette through the day.
- Images that the game creates only at run time are not exported.
- If you edit files in `edits/` with another program, Asset Explorer cannot ask you to confirm changes to shared textures
  before they take effect. Check the Edits tab and the build report to see which models they affect.

## For developers

The [repository](https://github.com/CanadaX21/Eltale-Asset-Explorer) also contains the checks, the catalogue generator and
the developer guide, [docs/DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md),
which describes the architecture, the origin of the application's definitions and how to regenerate them, the checks and the
release process.
[docs/TECHNICAL.md](docs/TECHNICAL.md) describes how Asset Explorer reads the game's models, maps and textures, and how that
was verified.

## License

The application's code is released under the [MIT License](LICENSE): you can use, modify and share it, provided you keep the
license and copyright notice. The license covers this application only. Eltale Monsters and its artwork, including anything
you export from it, belong to their rights holders.

## Credits

Eltale Asset Explorer is built on the [Eltale decompilation](https://github.com/CanadaX21/Eltale): its catalogue and index of
the game, its asset filenames and directory structure, and its rules for converting images. The decompilation's
[CREDITS.md](https://github.com/CanadaX21/Eltale/blob/main/CREDITS.md) lists the community projects that it builds on.

This is an AI-assisted project: Anthropic's Claude wrote most of the code and documentation, under the direction, review and
testing of CanadaX21.

This is a fan project, not affiliated with or endorsed by Imagineer, THQ or any other rights holder. No ROMs are distributed:
you need your own copy of the game.
