# The command-line version

Version 2.5.0

The main tool is a page you open in your browser: see the [README](../README.md). These scripts are its command-line version,
for anyone who prefers a terminal or drag and drop. They need Python and Pillow, and from the same files they build the same ROM
as the page. They can't change the colours of greyscale textures, and they don't read `tints.json`.

They export every texture of the Japanese ROM of Eltale Monsters as a PNG, sorted into the same folders as in the decompilation,
such as `actors/monsters/were_hare`. You edit the ones you want to change, and the tool puts them back into a new copy of the ROM
that you can play.

They work on the **original Japanese ROM**, so the result is still the Japanese game. They also work on a ROM you built yourself
from the Eltale Monsters decompilation, together with the catalogue that build wrote: see
[A ROM you built from the decompilation](#a-rom-you-built-from-the-decompilation). They don't read translation patches or any
other modified ROM.

No game data comes with this tool. You need your own legally obtained copy of the game.

**Download it from the [Releases](../../../releases) page** and unpack it anywhere. These scripts are in its `python` folder.

## What you need

- **[Python 3](https://www.python.org/downloads/)**
- **Pillow**, the Python image library. Install it with: `python -m pip install pillow`
- **The original Japanese ROM of Eltale Monsters**, this exact dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  The `.z64`, `.v64` and `.n64` byte orders all work. The tool refuses any other dump, and any ROM that has already been
  patched, because it would read their data in the wrong places.

## The easy way on Windows: drag and drop

After installing Python and Pillow:

1. **Drag your ROM onto `Drop ROM here to export.bat`.** Your textures appear in a folder called `exported_textures`, next to the ROM.
2. **Copy the PNGs you want to change into a folder of your own,** such as `my_mod`, next to the ROM, and edit them there. Keep the same
   width and height.
3. **Drag your folder onto `Drop folder here to build.bat`.** You get `my_mod.z64` next to the folder, ready to play.

To make more changes, edit your folder and drag it on again. The tool remembers your ROM from step 1. If it can't find the ROM
there, it looks next to your folder, then asks you for it. It always checks that it's the right ROM.

A file path containing `&` can stop drag and drop working. If that happens, rename the folder or use the commands below.

## Using the commands

Mac and Linux users, or anyone who prefers a terminal, can do the same with commands. Open a terminal in a folder where you want to work. In the commands below, replace `path/to/` with where you unpacked this tool.

**1. Export the textures**

```
python path/to/export_textures.py "my rom.z64"
```

That's all it needs. It creates a folder called `exported_textures` in the folder you're working in, writes a PNG of each of the
game's 3,308 textures there, and prints the folder's full path. Each folder also gets a `_sheet.png`, a contact sheet that shows all of its textures at
once. To export somewhere else, add `--out FOLDER`.

**2. Edit copies, not the export**

Copy the PNGs you want to change into a folder of your own, such as `my_folder`, and edit them there. Keep each file's width and
height exactly the same. The end of each name (its ROM offset, size and format) is how the tool finds the texture, so don't
change that part.

**3. Build your ROM**

```
python path/to/import_textures.py my_folder --rom "my rom.z64" --out my_mod.z64
```

You get `my_mod.z64`, and `my_mod.z64.report.txt`, which lists every file that changed and anything worth checking. Your
original ROM is never changed.

## Your folder is your mod

**Every build starts again from the original ROM and applies every PNG in your folder.** You never build on top of a modified
ROM, and the tool refuses one if you try. So you don't apply edits one at a time: you keep them all in one folder, add to it as
you go, and build again.

| To do this | Do this, then run step 3 again |
|---|---|
| Add another edit | Copy the next PNG from `exported_textures` into your folder and edit it. Your earlier edits stay. |
| Change an edit | Open your copy in your folder again. Don't re-copy it from `exported_textures`, or you'll replace your work with the original. |
| Undo an edit | Delete that PNG from your folder. That texture goes back to the original. |
| Try something on its own | Put just that PNG in a separate folder and build from that. Your main folder isn't touched. |

This stays quick however big your mod gets: on an ordinary desktop PC, a build takes about 1 second for one file and about
5 seconds for 1,000.

Some tips:

- **Back up your folder.** It is the one part of your work that can't be made again: the ROM can always be rebuilt from your
  folder and the original.
- **Keep the export as your reference.** Don't edit inside `exported_textures`: exporting again would overwrite those files,
  which is why the tool asks for `--overwrite` first.
- **Use subfolders if you like,** such as `brian/` or `town_walls/`. The tool reads them all and ignores their names. That
  includes the folders of every older version, like `monsters/4_normoon`, so a mod you've already started still builds the
  same.
- **Mods made with earlier versions still work.** A mod made with 2.4.0 or later builds the same ROM, byte for byte. Before
  2.4.0, 102 textures with see-through parts were exported opaque, and some files have been renamed: the main README's
  [Mods made with earlier versions](../README.md#mods-made-with-earlier-versions) explains what to check.
- **Correct anything it refuses, then run it again.** One unusable file stops the build and nothing is written, so an edit
  can't go missing without your noticing. The message lists every problem at once.
- **Checking your edit in the game:** reset the game or load a save made in the game. An emulator's save state can bring back
  the old textures, because it restores what was already in memory. If your emulator has the ROM open, you may need to close
  it before you build over that file.

## The rules

The main README's [How textures are stored](../README.md#how-textures-are-stored) explains the formats in more detail.

- **Size:** width and height must stay the same. If any file can't be used, the build stops and writes nothing.
- **Colours:** the format is at the end of each file name.
  - **RGBA16** files, most of the game's, take nearly any colour, rounded to 5 bits each for red, green and blue.
  - **CI4 and CI8** files are colour-indexed: each pixel is a number that picks a colour from the texture's palette, so they
    can only use the colours already in it. They're saved as palette PNGs that keep those numbers, so an editor that keeps
    the palette gives back exactly the numbers you painted. A file saved without its palette is read by its colours instead,
    and each colour the palette doesn't have moves to the nearest one; the report counts those pixels. Bright colours can
    come out quite different, so check the result. Add `--strict` to have such a file refused instead (in the page, this is
    **Refuse colours not in the palette**).
  - **I and IA** files are greyscale, so a coloured pixel becomes its brightness.
- **Palettes** can't be edited, because other textures may use the same palette. The `palettes` folder is only for reference.
- **Transparency:** some textures store transparency that the game ignores, because it draws them fully opaque. Their PNGs show
  them opaque, as they appear in the game, and building keeps their stored transparency bits exactly, even where you change
  the colours. So erasing pixels in them has no effect. The report tells you, and `manifest.csv` says which files these are
  and how many of their stored bits are clear (the `stored_alpha` and `shown` columns).
- **Identical copies:** the same picture can be stored in several places, such as a hand texture that several characters use.
  Only the copy you edited changes, and the report lists the others. Add `--all-copies` to change them all (in the page, this
  is **Also change identical copies**).

## Finding things

- `manifest.csv` lists every texture: its ROM offset, format, size, palette, what uses it, the asset of the decompilation's
  catalogue it comes from, and how it's shown.
- `coverage.txt` counts the files by where their definition comes from.
- Most files are named `tex_` plus their ROM offset, because nobody has named them yet.
- The folders are the decompilation's: one for each monster, boss, person and map, under their English names, and a `shared`
  folder beside them for what several use.
- The `used_by` column of `manifest.csv` names everything a texture belongs to, or the game's code that reads it.

## A ROM you built from the decompilation

A build of the decompilation can move textures to other places in the ROM, so the tool needs to know where your build put
them. In your clone of the decompilation, `ninja -f catalogue.ninja build/eltail.jp.catalogue.json` writes a catalogue: a file
that lists every texture and palette of your build and where it lies. Give it to both commands with `--catalogue`:

```
python path/to/export_textures.py "built.z64" --catalogue path/to/eltail.jp.catalogue.json
python path/to/import_textures.py my_folder --rom "built.z64" --catalogue path/to/eltail.jp.catalogue.json --out my_mod.z64
```

The tool checks, texture by texture, that the catalogue describes that ROM, and says so if it doesn't. File names keep the
original ROM's offsets, so a folder you made on the original ROM builds on your ROM too: each file goes wherever your build put
its texture. A texture that your build resized, or stored in another format, gets its new size and format in its name.

### Moving edits into the decompilation

`apply_to_source.py` puts edits into your clone of the decompilation, so that the clone builds them from then on. The edits
come from the page: press **Save for the decompilation** there, which takes your colours along too. The main README's
[Move your edits into the decompilation](../README.md#move-your-edits-into-the-decompilation) explains what the script checks
and promises. It needs only the clone, not Pillow:

```
python3 path/to/apply_to_source.py my_mod_for_the_decompilation.zip --source path/to/your/clone [--check]
```

## Sharing your mod

Please don't share the modified ROM. Share your folder of edited PNGs instead: anyone with the same original ROM can run
step 3 on it and get exactly the same result.

## If something goes wrong

| Message | What to do |
|---|---|
| `This tool needs Pillow` | Run `python -m pip install pillow` |
| `is not the original Japanese ROM` | Your dump differs from the one above: compare its hashes. For a ROM you built from the decompilation, add `--catalogue` |
| `already holds an export` | Export to another folder with `--out`, or add `--overwrite` if you have no edits in it |
| `it must stay ...` | That PNG changed size. Give it back its original width and height |
| `its name does not end in ...` | That PNG's name lost its ROM offset, size or format. Give it back its exported name |
| `Could not write` | Your emulator may have that ROM open. Close it, or use another `--out` name |

## Known limits

- The scripts are tested on Windows and Linux, and the ROMs they build have been tested in Project64. Real hardware is untested.
- Some textures share bytes with others: the game draws some past the end of their image, and some rows of one table overlap.
  The report names the other files an edit changes too, and what they belong to.
- Art that the game only creates while it runs isn't exported.

## License

The tool's code is under the [MIT License](../LICENSE): you can use, change and share it, as long as you keep the license and
copyright notice. That covers this tool only. Eltale Monsters and its art, including anything you export from it, belong to their
rights holders.

## Credits

This is an AI-assisted project: Anthropic's Claude wrote most of the code and documentation, under the direction, review and
testing of CanadaX21.

The tool builds on the work of others:

- **The Eltale Monsters decompilation** supplies the catalogue and the index of the game that the tool reads.
- **Mallos31 (Eltale_Librarian):** the Eltale Monsters and Quest 64 decompilations, and the names of the boss, HUD and marker
  textures.
- **Rain (Rainchus) and schooliedee (vbhayden):** Quest 64 decompilation work that this builds on.

The people credited did not take part in making this tool. Credit acknowledges the work used here and implies no endorsement.

This is a fan project, not affiliated with or endorsed by Imagineer, THQ or any other rights holder. No ROMs are distributed:
you need your own copy of the game.
