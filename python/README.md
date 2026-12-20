# The command-line version

Version 2.5.0

Since 2.0.0 the main tool is a page you open in your browser: see the [README](../README.md). These scripts are the command-line version, for
anyone who prefers a terminal or drag and drop. They need Python and Pillow, and they build the same ROM as the page from the same files. They can't change
the colours of grey textures, and they don't read `tints.json`.

It exports every texture from the Japanese ROM of Eltale Monsters as a PNG, in the decompilation's folders, such as `actors/monsters/were_hare`. You edit the ones you like, and it puts them back into a new copy
of the ROM that you can play.

It works on the **original Japanese ROM**, so the result is still the Japanese game, and on a ROM you built yourself from the
Eltale Monsters decompilation, with the catalogue that build wrote (see [A ROM you built](#a-rom-you-built-from-the-decompilation)). It doesn't work on my
[English translation](https://github.com/CanadaX21/Eltale-English).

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

  `.z64`, `.v64` and `.n64` byte orders all work. Any other dump, or a ROM that's already patched, is refused, because the
  addresses would be wrong.

## The easy way on Windows: drag and drop

After installing Python and Pillow:

1. **Drag your ROM onto `Drop ROM here to export.bat`.** Your textures appear in a folder called `exported_textures`, next to the ROM.
2. **Copy the PNGs you want to change into a folder of your own,** such as `my_mod`, next to the ROM, and edit them there. Keep the same
   width and height.
3. **Drag your folder onto `Drop folder here to build.bat`.** You get `my_mod.z64` next to the folder, ready to play.

To make more changes, edit your folder and drag it on again. The tool remembers your ROM from step 1. If it can't find the ROM, it checks
next to your folder, then asks you for it. It always checks that it's the right ROM.

A file path containing `&` can stop drag and drop working. If that happens, rename the folder or use the commands below.

## Using the commands

Mac and Linux users, or anyone who prefers a terminal, can do the same with commands. Open a terminal in a folder where you want to work. In the commands below, replace `path/to/` with where you unpacked this tool.

**1. Export the textures**

```
python path/to/export_textures.py "my rom.z64"
```

That's all it needs. It creates a folder called `exported_textures` in the folder you're working in and writes about 3,300 PNGs
there, then prints the full path. Each folder has a `_sheet.png`, a contact sheet that makes browsing easy. To export somewhere else,
add `--out FOLDER`.

**2. Edit copies, not the export**

Copy the PNGs you want to change into a folder of your own, such as `my_folder`, and edit them there. Keep each file's width and
height exactly the same. The end of each name is how the tool finds it (the address, size and format), so don't change that part.

**3. Build your ROM**

```
python path/to/import_textures.py my_folder --rom "my rom.z64" --out my_mod.z64
```

You get `my_mod.z64` and `my_mod.z64.report.txt`, which lists every file changed and anything worth checking. Your original ROM
is never changed.

## Your folder is your mod

**Every build starts fresh from the original ROM and applies every PNG in your folder.** You never build on top of a modded ROM,
and the tool refuses one if you try. So you don't apply edits one at a time. You keep them all in one folder, add to it as you go,
and rebuild.

| To do this | Do this, then run step 3 again |
|---|---|
| Add another edit | Copy the next PNG from `exported_textures` into your folder and edit it. Your earlier edits stay. |
| Change an edit | Open your copy in your folder again. Don't re-copy it from `exported_textures`, or you'll replace your work with the original. |
| Undo an edit | Delete that PNG from your folder. That texture goes back to the original. |
| Try something on its own | Put just that PNG in a separate folder and build from that. Your main folder isn't touched. |

This stays quick however big your mod gets: on my PC, a build takes about 1 second for one file and about 5 seconds for 1,000.

Some tips:

- **Back up your folder.** It's the only thing you can't rebuild. The ROM can always be made again from your folder and the original.
- **Keep the export as your reference.** Don't edit inside `exported_textures`: exporting again would overwrite those files, which is why the
  tool asks for `--overwrite` first.
- **Use subfolders if you like,** such as `brian/` or `town_walls/`. The tool reads them all and ignores their names. That includes the
  folders of every older version, like `monsters/4_normoon`, so a mod you've already started still builds the same.
- **Files from 2.0.0 still work.** Four of its files had a mistake, so new exports name them differently: the title cursor (`_16x11_`, it was
  one row too tall), the intro's glowing orb (`_64x63_`, the same), the HUD font (now on its real palette, `_palD7DBE8`) and the HUD sheet's second copy under the wrong palette (gone: edit
  the sheet itself). Your old copies still build as before, with two exceptions: an edit in the old cursor's 12th row, which 2.0.0 wrote over the display list after the cursor, and an edit in the old orb's 64th row, which it wrote over the orb's palette, are now refused. The report says what changed.
  In 2.2.0 two of the Controller Pak menu's files take the shape the decompilation gives them: the up arrow is `_16x15_`, the rows stored (the game draws 22, the last 7 the down arrow's), and the glyph sheet starts 4 bytes earlier, `pak_note_font_DA9BFC_64x204_ci4.png`. Your files with the old names still build as before; an edit in the old arrow's last 7 rows is refused.
- **Fix anything it refuses, then rerun.** One unusable file stops the build and nothing is written, so an edit can't silently go missing. The
  message lists every problem at once.
- **Checking your edit in the game:** reset the game or load an in-game save. An emulator save state can bring back the old textures, because
  it restores what was already in memory. If your emulator has the ROM open, you may need to close it before rebuilding.

## The rules

- **Size:** width and height must stay the same. If any file can't be used, the import stops and writes nothing, so an edit
  can't silently go missing.
- **Colours:**
  - **RGBA16** files (most of the game) take nearly any colour, reduced to 5 bits per channel.
  - **CI4 and CI8** files can only use the colours already in their palette. They're saved as palette PNGs, so each pixel is the texture's own
    colour number: an editor that keeps the palette gives back exactly the numbers you painted. A file saved without its palette is read by its
    colours instead, and a new colour snaps to the closest one; the report counts those pixels. Bright colours can come out quite different, so
    check the result. Add `--strict` to stop instead.
  - **I and IA** files are greyscale, so a coloured pixel becomes its brightness.
  - The format is at the end of each file name.
- **Palettes** can't be edited, because other art may share them. The `palettes` folder is only for reference.
- **Transparency:** some textures store transparency the game ignores. Their PNGs show them opaque, as the game draws them, not the
  stored alpha, and building keeps those stored alpha bits exactly, colour edits included. So erasing pixels there does nothing. The report
  tells you, and `manifest.csv` says which files these are and how many of their stored bits are clear (`stored_alpha`, `shown`).
- **Duplicate art:** the same image can be stored in several places, such as a hand texture shared between characters. Only the
  copy you edited changes, and the report lists the others. Add `--all-copies` to change them all.

## Finding things

- `manifest.csv` lists every texture: address, format, size, palette, what uses it, the decompilation's catalogue asset it comes from, and how
  it's shown.
- `coverage.txt` counts the files by where their definition comes from.
- Most files are named `tex_` plus their address, because nobody has named them yet.
- The folders are the decompilation's: a folder for each monster, boss, person and map, under their English names, and a `shared` folder beside them for what several use.
- `used_by` in `manifest.csv` names everyone a texture belongs to, or the game's code that reads it.

## A ROM you built from the decompilation

If you build Eltale Monsters from its decompilation, `ninja -f catalogue.ninja build/eltail.jp.catalogue.json` writes a catalogue of every image
and palette and where that build put it (`build/eltail.jp.catalogue.json`). Give it to both commands with `--catalogue`:

```
python path/to/export_textures.py "built.z64" --catalogue path/to/eltail.jp.catalogue.json
python path/to/import_textures.py my_folder --rom "built.z64" --catalogue path/to/eltail.jp.catalogue.json --out my_mod.z64
```

The tool checks that the catalogue describes that ROM, texture by texture, and says so if it doesn't. File names keep the original ROM's
addresses, so a folder you made on the original ROM builds on your ROM too: each file goes wherever that build put its texture. A texture your
build resized, or stored in another format, gets its new size and format in its name.

### Into the source

`apply_to_source.py` puts edits into a clone of the decompilation. They come from the page: press **Save for the source** there, which also takes your
colours along. The [README](../README.md#put-your-edits-into-the-source) says how. It needs only the clone, not Pillow:

```
python3 path/to/apply_to_source.py my_mod_for_the_source.zip --source path/to/your/clone [--check]
```

## Sharing your mod

Please don't share the modded ROM. Share your folder of edited PNGs instead: anyone with the same original ROM can run step 3
on it and get exactly the same result.

## If something goes wrong

| Message | What to do |
|---|---|
| `This tool needs Pillow` | Run `python -m pip install pillow` |
| `is not the original Japanese ROM` | Your dump differs from the one above; compare its hash |
| `already holds an export` | Export to another folder with `--out`, or add `--overwrite` if you have no edits in it |
| `it must stay ...` | That PNG changed size; restore its original width and height |
| `cannot be matched` | That PNG's name lost its address; restore the name |
| `Could not write` | Your emulator may have that ROM open; close it, or use another `--out` name |

## Known limits

- I've tested this on Windows and Linux, and tested the resulting ROMs in Project64. Real hardware is untested.
- Some textures share bytes with others: a window the game draws past the end of its image, rows of one table that overlap. The report names
  the other files an edit changes too, and who they belong to.
- Art that the game only builds while running isn't exported.

## License

The tool's code is under the [MIT License](../LICENSE), so you can use, change and share it, as long as you keep the license and
copyright notice. That covers this tool only. Eltale Monsters and its art, including anything you export from it, belong to their
rights holders.

## Credits

- **Planning, design and testing:** CanadaX21.
- **Claude** (Anthropic's AI model): the tool I used to build this. Claude wrote the code to my direction.
- **Mallos31:** the Eltale Monsters and Quest 64 decompilations, and the boss, HUD and marker texture names.
- **Rainchus, vbhayden:** Quest 64 decompilation work this builds on.

This is a fan project. It is not affiliated with or endorsed by Imagineer, THQ or any rights holder. Apart from me, the
people credited above didn't take part in making it, and crediting their work doesn't mean they endorse it. No ROMs are
distributed. You need your own copy of the game.
