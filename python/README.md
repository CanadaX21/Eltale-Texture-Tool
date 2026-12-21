# The command-line version

Version 3.0.0

Eltale Asset Explorer is a page you open in your browser: see the [README](../README.md). These scripts are its command-line
version, for anyone who prefers a terminal or drag and drop. From the same files they build the same ROM as the page, colours
included. They need Python 3 and nothing else.

They export every texture and palette of the Japanese ROM of Eltale Monsters as the decompilation's files: each at its path
under `assets/`, such as `assets/actors/monsters/were_hare/tex_073.rgba16.png`, with the content the decompilation writes. You
edit the files you want to change, and the scripts put them back into a new copy of the ROM that you can play.

They work on the **original Japanese ROM**, and on a ROM you built yourself from the
[Eltale decompilation](https://github.com/CanadaX21/Eltale), together with the catalogue that build wrote: see
[A ROM you built from the decompilation](#a-rom-you-built-from-the-decompilation). They don't read translation patches or any
other modified ROM.

No game data comes with this application. You need your own legally obtained copy of the game.

**Download it from the [Releases](../../../releases) page** and unpack it anywhere. These scripts are in its `python` folder.

## What you need

- **[Python 3](https://www.python.org/downloads/)**. Nothing else needs installing.
- **The original Japanese ROM of Eltale Monsters**, this exact dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  The `.z64`, `.v64` and `.n64` byte orders all work. Any other dump, and any ROM that has already been patched, is refused,
  because its data would be read in the wrong places.

## The easy way on Windows: drag and drop

1. **Drag your ROM onto `Drop ROM here to export.bat`.** The files appear in a folder called `eltale_export`, next to the ROM.
2. **Copy the files you want to change into a folder of your own,** such as `my_mod`, next to the ROM, keeping their folders
   from `assets/` down (`my_mod/assets/actors/monsters/were_hare/tex_073.rgba16.png`), and edit them there. Keep the same width
   and height. You can also copy the whole export and edit inside the copy: files you didn't change, change nothing.
3. **Drag your folder onto `Drop folder here to build.bat`.** You get `my_mod.z64` next to the folder, ready to play.

To make more changes, edit your folder and drag it on again. The ROM from step 1 is remembered. If it can't be found there,
the build looks next to your folder, then asks you for it. It always checks that it's the right ROM.

A file path containing `&` can stop drag and drop working. If that happens, rename the folder or use the commands below.
Drag and drop works with the original ROM only; for a ROM you built from the decompilation, use the commands with `--catalogue`.

## Using the commands

Open a terminal in a folder where you want to work. In the commands below, replace `path/to/` with where you unpacked the
application.

**1. Export the files**

```
python path/to/python/export_images.py "my rom.z64"
```

This writes `eltale_export/`: every texture and palette at its path from `assets/` down, and `manifest.csv`, which lists each
file with its identity in the decompilation, its format, its size, its palette, its place in the ROM and what uses it. It
refuses to write into a folder that already holds an export, because your changes there would be lost: choose another `--out`,
or add `--overwrite`. A folder that holds other files, or an export of the Texture Tool (version 1 or 2), is never written into:
export into a new or empty folder.

**2. Edit**

Copy the files you want to change into a folder of your own, keeping their folders from `assets/` down, and edit them there:
`my_mod/assets/actors/monsters/were_hare/tex_073.rgba16.png`, for example. Their folders say which texture a file is: many files
share a name.

**3. Build**

```
python path/to/python/build_rom.py my_mod --rom "my rom.z64" --out my_mod.z64
```

This writes `my_mod.z64` and a report beside it, `my_mod.z64.report.txt`. Every build starts again from the ROM you give, so
`my_mod` is the whole of your change, and building again gives the same ROM. Your ROM file is never changed.

## Your folder is your mod

A folder of edits holds the files you changed, at their paths from `assets/` down, and the `colours.json` that the page writes
when you change a colour (the command-line version reads it, but doesn't make it; every `colours.json` in the folder counts, as
when you give the folder to the page). The page's working folder keeps exactly such a folder, `edits/`: you can build it here as
it is.

- `--strict`: refuse an image with a colour that isn't in its palette, instead of moving it to the nearest palette colour.
- `--all-copies`: also write the change to identical copies of the picture elsewhere in the ROM.
- `--catalogue`: the catalogue your decompilation build wrote, for a ROM it built.

## The rules

- **A file is found by its path:** it must end with a texture's or palette's path in the decompilation, as the export wrote it.
  A name alone isn't enough.
- **Its width and height must stay as exported.**
- **A file is read as the decompilation reads it** (its `tools/image_converter.py`), so it gives the same bytes there.
- **A colour-indexed texture** keeps its palette. A palette image with the palette it was exported with gives its colour
  numbers, exactly. Any other image is read by its colours: a colour that isn't in the palette moves to the nearest, and the
  report counts them; `--strict` refuses it instead.
- **A palette file** is accepted only unchanged.
- **The same picture stored elsewhere** is left as it is and listed; `--all-copies` writes it too. Two files writing different
  values to one byte stop the build.
- **Anything that can't be used stops the whole build,** and nothing is written. Files from earlier versions (named by a ROM
  offset, and `tints.json`) are refused by name, and left as they are.
- **The checksum in the ROM header** is updated.

The README's [The files](../README.md#the-files) explains the formats.

## A ROM you built from the decompilation

Give the catalogue your build wrote (`build/eltail.jp.catalogue.json`) with `--catalogue`, to both scripts:

```
python path/to/python/export_images.py my_build.z64 --catalogue build/eltail.jp.catalogue.json
python path/to/python/build_rom.py my_mod --rom my_build.z64 --catalogue build/eltail.jp.catalogue.json --out my_mod.z64
```

The files then have your build's paths, and are read where your build put them. The README's
[If you work with the decompilation](../README.md#if-you-work-with-the-decompilation) has the rest, including
`apply_to_decomp.py`, which puts edits that the page saved for the decompilation into your clone.

## Sharing your mod

Please don't share the modified ROM. Share your folder of edits instead: anyone with the same original ROM can build exactly the
same result from it. Its PNGs are the game's art with your changes: share them only with people who own the game.

## If something goes wrong

| Message | What to do |
|---|---|
| `not the original Japanese ROM` | Your dump differs from the one above: compare its hashes |
| `already holds an export` | Choose another `--out`, or add `--overwrite` if you made no changes inside the export. With drag and drop, rename or delete `eltale_export` |
| `already holds files that aren't an export` | Export into a new or empty folder |
| `holds an export of Texture Tool 1 or 2` | Export into another folder; the old one stays as it is |
| `must stay ...` | That PNG changed size. Give it back its original width and height |
| `no texture or palette of the game has this path` | The file lost its folders. Keep its path from `assets/` down |
| `named the way Texture Tool 1 and 2 named textures` | The file comes from an earlier version. Export again and make your change on the new file |
| `Could not write` | An emulator may have the ROM open. Close it, or use another `--out` name |

## Known limits

The README's [Known limits](../README.md#known-limits) apply here too.

## License

MIT, as the [LICENSE](../LICENSE) says. That covers the application only. Eltale Monsters and its art, including anything you
export, belong to their rights holders.

## Credits

See the [README](../README.md#credits).
