# The command-line version

Version 3.0.1

Eltale Asset Explorer is a browser application, described in the [README](../README.md). These scripts are its command-line
version, for anyone who prefers a terminal or drag and drop. Given the same files, they build the same ROM as the browser
application, colour changes included. They require only Python 3.

The scripts export every texture and palette of the Japanese ROM of Eltale Monsters in the decompilation's format: each file
at its path under `assets/`, such as `assets/actors/monsters/were_hare/tex_073.rgba16.png`, with the content the
decompilation writes. You edit the files you want to change, and the scripts write them into a new copy of the ROM that you
can play.

They accept the **original Japanese ROM**, and a ROM built from the
[Eltale decompilation](https://github.com/CanadaX21/Eltale) together with the catalogue that the build wrote (see
[ROMs built from the decompilation](#roms-built-from-the-decompilation)). They do not read translation patches or other
modified ROMs.

No game data is distributed with the application. You need your own legally obtained copy of the game.

**Download Eltale Asset Explorer from the [Releases](../../../releases) page** and extract it anywhere. These scripts are in its
`python` folder.

## Requirements

- **[Python 3](https://www.python.org/downloads/)**. Nothing else needs to be installed.
- **The original Japanese ROM of Eltale Monsters**, from this dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  The `.z64`, `.v64` and `.n64` byte orders are all accepted. Any other dump, and any ROM that has already been patched, is
  rejected, because its data would be read from the wrong locations.

## Drag and drop on Windows

1. **Drag your ROM onto `Drop ROM here to export.bat`.** The files are written to a folder named `eltale_export`, next to the
   ROM.
2. **Copy the files you want to change into a separate folder,** such as `my_mod` next to the ROM, keeping their paths from
   `assets/` downwards (`my_mod/assets/actors/monsters/were_hare/tex_073.rgba16.png`), and edit them there without changing
   their width or height. You can also copy the whole export and edit within the copy: unchanged files have no effect.
3. **Drag your folder onto `Drop folder here to build.bat`.** It writes `my_mod.z64` next to the folder, ready to play.

To make further changes, edit your folder and drag it onto `Drop folder here to build.bat` again. The helper remembers the
ROM from step 1; if that ROM is no longer there, it looks next to your folder and inside it, and otherwise asks you for it.
It always verifies that it has the correct ROM.

A path that contains `&` can prevent drag and drop from working. In that case, rename the folder or use the commands below.
Drag and drop supports the original ROM only; for a ROM built from the decompilation, use the commands with `--catalogue`.

## Using the commands

Open a terminal in the directory where you want to work. In the commands below, replace `path/to/` with the location where you
extracted the application.

**1. Export the files**

```
python path/to/python/export_images.py "my rom.z64"
```

This writes `eltale_export/`: every texture and palette at its path from `assets/` downwards, and `manifest.csv`, which lists
each file with its identity in the decompilation, its format, its dimensions, its palette, its location in the ROM and what uses
it. The script will not write into a folder that already contains an export, because any changes made there would be lost:
choose another `--out`, or add `--overwrite`. It never writes into a folder that contains other files; export into a new or
empty folder.

**2. Edit**

Copy the files you want to change into a separate folder, keeping their paths from `assets/` downwards, and edit them there:
`my_mod/assets/actors/monsters/were_hare/tex_073.rgba16.png`, for example. The path identifies the texture, because many files
share a name.

**3. Build**

```
python path/to/python/build_rom.py my_mod --rom "my rom.z64" --out my_mod.z64
```

This writes `my_mod.z64` and a report beside it, `my_mod.z64.report.txt`. Every build starts again from the ROM you specify, so
`my_mod` contains your entire modification, and building again produces the same ROM. Your ROM file is never modified.

## Folders of edits

A folder of edits contains the files you changed, at their paths from `assets/` downwards, and the `colours.json` file that the
browser application writes when you change a colour. The command-line version applies `colours.json` but cannot create it;
every `colours.json` in the folder is applied, as in the browser application. The `edits/` directory of the browser application's working folder has
this structure, so you can pass it to `build_rom.py` unchanged.

- `--strict`: reject an image that contains a colour outside its palette, instead of mapping it to the nearest palette colour.
- `--all-copies`: also write each change to identical copies of the image elsewhere in the ROM.
- `--catalogue`: the catalogue written by your decompilation build, for a ROM from that build.

## Rules

- **A file is identified by its path:** the path must end with the path of a texture or palette in the decompilation, as
  exported. The filename alone is not enough.
- **The width and height must remain as exported.**
- **A file is converted by the decompilation's rules** (its `tools/image_converter.py`), so it produces the same ROM data as in the decompilation.
- **A colour-indexed texture** keeps its palette. An indexed-colour PNG with the palette it was exported with supplies its
  palette indices exactly. Any other image is matched by colour: a colour outside the palette is mapped to the nearest one, and
  the report counts those pixels; `--strict` rejects the file instead.
- **A palette file** is accepted only if unchanged.
- **Identical copies of an image stored elsewhere** are left unchanged and listed; `--all-copies` writes to them too. Two files
  that write different values to the same byte stop the build.
- **Anything that cannot be used stops the whole build,** and nothing is written. A PNG whose path matches no texture or
  palette is rejected by name; other files in the folder are ignored.
- **The checksum in the ROM header** is updated.

The README's [Exported files](../README.md#exported-files) section explains the formats.

## ROMs built from the decompilation

Pass the catalogue written by your build (`build/eltail.jp.catalogue.json`) with `--catalogue` to both scripts:

```
python path/to/python/export_images.py my_build.z64 --catalogue build/eltail.jp.catalogue.json
python path/to/python/build_rom.py my_mod --rom my_build.z64 --catalogue build/eltail.jp.catalogue.json --out my_mod.z64
```

The files then use your build's paths and are read from the locations your build gave them. The README's
[Building directly or through the decompilation](../README.md#building-directly-or-through-the-decompilation) section covers
the rest, including `apply_to_decomp.py`, which transfers edits saved by the browser application into your clone.

## Sharing your modification

Please do not share the modified ROM. Share your folder of edits instead: anyone with the same original ROM can build exactly
the same result from it. Its PNG files contain the game's artwork with your changes, so share them only with people who own the
game.

## Troubleshooting

| Message | What to do |
|---|---|
| `not the original Japanese ROM` | Your dump differs from the one above: compare its hashes |
| `already contains an export` | Choose another `--out`, or add `--overwrite` if you made no changes inside the export. With drag and drop, rename or delete `eltale_export` |
| `already contains files that are not an export` | Export into a new or empty folder |
| `must remain ...` | The PNG's dimensions changed. Restore its original width and height |
| `the path matches no texture or palette in the game` | The file lost its directory structure. Keep its path from `assets/` downwards |
| `Could not write` | An emulator may have the ROM open. Close it, or use another `--out` name |

## Known limitations

The README's [Known limitations](../README.md#known-limitations) apply here too.

## License

MIT, as stated in [LICENSE](../LICENSE). The license covers the application only. Eltale Monsters and its artwork, including
anything you export, belong to their rights holders.

## Credits

See the [README](../README.md#credits).
