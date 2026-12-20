# Eltale Monsters Texture Tool

Version 2.5.0

I built this so anyone with the original game can look inside it and change how it looks. Open one page in your browser and you can walk through every model and room of the Japanese ROM of Eltale Monsters,
replace textures, change colours, watch the change appear on the model, and build a new ROM to play. There's nothing to install.

Version 2 is a complete overhaul. If you used the old command-line scripts, see [Coming from version 1](#coming-from-version-1) and the [changelog](CHANGELOG.md).

It works on the **original Japanese ROM**, so the result is still the Japanese game. It doesn't work on my [English translation](https://github.com/CanadaX21/Eltale-English). If you build the game yourself from the [Eltale Monsters decompilation](https://github.com/CanadaX21/Eltale), it reads and changes that ROM too, and can hand your edits to the source: see [If you work with the decompilation](#if-you-work-with-the-decompilation).

No game data comes with this tool. You need your own legally obtained copy of the game.

**Download it from the [Releases](../../releases) page**, unpack it anywhere, and open `Eltale Texture Tool.html`.

## What you need

- **A browser.** I test in Microsoft Edge on Windows, and Chrome should behave the same. Other browsers can't open a real folder, so your work stays in the browser and files come as downloads, and I haven't tested them.
- **The original Japanese ROM of Eltale Monsters**, this exact dump:

  | | |
  |---|---|
  | CRC32 | `24D937BF` |
  | MD5 | `9b456acb96291fc8b55232a08ae03346` |
  | SHA-1 | `4161b5c100ec82b0241b20ca8f81366e23564ccb` |

  `.z64`, `.v64` and `.n64` byte orders all work. Any other dump, or a ROM that's already patched, is refused, because the addresses would be wrong.

Your ROM is read in the page and never leaves your computer. The page keeps a copy in your browser's own storage so it can reopen by itself next time. **Forget saved ROM** removes that copy.

## Change a texture

1. **Pick a model or a room** from the **Models** or **Maps** tab on the left, or search: one search goes through every character, monster, room and texture, in English or Japanese.
2. **Open the Textures tab on the right.** A model shows every texture its animations can draw.
3. **Save the one you want**, or press **Export all** to get all of that model's textures. Paint on your copy in any image editor, and keep its width and height.
4. **Click the texture and press Replace**, or drop your PNG on it. Your file can have any name. The model changes straight away, and an orange edge marks what you've replaced.
5. **Press Build ROM** at the top. You get a new ROM to play. Your original is never changed.

**Undo replace** puts a texture back. The **Edits** tab lists everything you've changed.

## What a change reaches

The game uses a lot of its art more than once. One small strip of grey is drawn by 106 characters. So the Textures tab says who a texture belongs to, and what else a change to it would touch. If your change would show on more than the one character or picture, the page tells you who and what, and asks before it does anything. The same goes for colours, and for **Also change identical copies**.

For a few shared textures that only the game's code picks, nobody can say from the data who shows them. The page tells you that too.

Two things it can tell you about sound odd, and are how the original game works:

- **Two textures can overlap.** Edgar's strip is drawn from the same bytes as a grey texture that others use, so changing one changes the other.
- **The game sometimes reads past the end of a texture** into the next one. Whoever draws the first one shows a piece of the second.

## Change a colour

Some textures are grey, and the game colours them when it draws them. Brian's hair is a grey texture drawn in brown. A coloured PNG can't change that, because these textures only store brightness.

So click the texture on its model, and the Textures tab shows the colours the game uses for it. Pick a new one and the model changes straight away. It's built into your ROM along with your textures.

This works on a ROM you built from the decompilation too. The tool remembers a colour by the drawing list it's in, not by its place in the ROM.

## Your working folder

In the **Edits** tab, press **Choose folder** to keep your work as files on your computer. I recommend it. The first time you use Export all, the page asks for one anyway. The folder holds:

| Folder or file | What's in it |
|---|---|
| `import/` | Your replacement textures, under the names the tool needs. You can keep editing them here: when you come back to the page, it notices. |
| `tints.json` | The colours you've changed |
| `export/` | What Export all saved, one folder per model |
| `build/` | Your new ROM and a report of what changed |
| `source/` | What **Save for the source** made, if you use it |
| `from_the_browser/` | Only if you had edits in the browser when you chose the folder, and it already had other versions of the same textures: the browser's |

Your browser may ask you to allow the folder again after a restart. If you cancel the folder dialog, Export all gives you a zip instead. With no folder, your work stays in this browser, and exports and ROMs come as downloads.

Every build starts fresh from the original ROM, so to undo something you just take it out. **Back up your folder:** it's the only part you can't rebuild.

## Every other texture

The **Textures** tab on the left has all 3,308 textures, including what no model shows, like the font, menus and effects. They're in the folders the decompilation uses, such as `actors/monsters/were_hare`. You can save and replace them the same way, or export them all at once. **Add a folder** in the Edits tab takes a whole folder of edited PNGs, or a zip, as long as they keep the names Export gave them.

Search by name, folder, file name or ROM offset.

## The rules

- **Size:** width and height must stay the same. A file of the wrong size is refused right away.
- **Colours in a texture:**
  - **RGBA16** textures (most of the game) take nearly any colour, reduced to 5 bits per channel.
  - **CI4 and CI8** textures can only use the colours already in their palette. They're saved as palette PNGs, so each pixel is the texture's own colour number, and an editor that keeps the palette gives back exactly what you painted. If your editor saves without the palette, a new colour moves to the closest one, and the report counts those pixels. Bright colours can come out quite different, so check the result. Tick **Stop on new colours** to refuse them instead.
  - **I and IA** textures are grey, so a coloured pixel becomes its brightness. Change their colour as above.
- **Palettes** can't be edited, because other art may share them.
- **Transparency:** some textures store transparency the game ignores. Their PNGs show them opaque, as the game draws them, not the stored alpha, and a build keeps those stored alpha bits exactly, even where you change the colours. So erasing pixels there does nothing. The report tells you, and the export's `manifest.csv` lists these files.
- **Shared art:** see [What a change reaches](#what-a-change-reaches).
- **Duplicate art:** the same picture can be stored in several places. Only the one you replaced changes, and the report lists the others. Tick **Also change identical copies** to change them all.

## Look around

Everything here works without changing anything.

- **Models:** Brian, 67 monsters, 8 bosses and 141 NPCs, with their animations at the game's speed. Monsters are listed by where you meet them, in story order.
- **Maps:** all 36 maps and 258 rooms in story order, with the sky, fog, doors and where they lead, and the NPCs and bosses standing where the game puts them.
- **Tabs on the right:** Properties, Bones, DLs (draw one display list or one object alone), Textures and Edits.
- **Save your work elsewhere:** Save PNG, Export GIF, and Export glTF or OBJ for Blender and other 3D tools. A `.glb` keeps the skeleton and every animation.

Drag to orbit, right-drag or Shift-drag to pan, scroll to zoom. W, A, S, D or the arrow keys fly, E up, Q down, and Shift goes faster. The **?** button at the top shows this any time.

[docs/TECHNICAL.md](docs/TECHNICAL.md) has the formats, how each piece was checked against the game, and what isn't there yet.

## If you work with the decompilation

### Open the ROM you built

`ninja -f catalogue.ninja build/eltail.jp.catalogue.json` writes a catalogue of every image and palette and where that build put it (`build/eltail.jp.catalogue.json`; the decompilation's [docs/CATALOGUE.md](https://github.com/CanadaX21/Eltale/blob/main/docs/CATALOGUE.md) describes it). Press **Catalogue** at the top and pick that file, then open the ROM the same build wrote.

- The page checks that the catalogue describes that ROM, texture by texture, and says what doesn't match if it doesn't.
- Then you have its textures, colours, models and maps, read where your build put them. Characters and items you added are there under the names you gave them.
- File names keep the original ROM's offsets, so a mod folder made on the original builds on your ROM too: each file goes wherever your build put its texture.
- A texture your build resized, or stored in another format, gets its new size and format in its name.
- If the build reported a problem, the page refuses the catalogue and says which. There's one exception: the original game reads past the end of four textures into the next, and the build reports it when you change what lies there. That's how the game is, so the page opens the ROM and tells you who it shows on.
- Opening the original ROM again goes back to the catalogue the page comes with.

The command-line tool does the same with `--catalogue`.

### Put your edits into the source

**Save for the source**, in the Edits tab, saves your textures and colours as a zip for your clone of the decompilation. Keep it zipped, and run this in your clone's folder, where you build (Linux or WSL):

```
python3 "/path/to/Eltale-Texture-Tool/python/apply_to_source.py" "my_mod_for_the_source.zip"
```

- **It checks everything before it changes anything.** If a file in your clone has other work of yours in it, it names the file and changes nothing at all. An edit you haven't kept yet counts too: keep it with the decompilation's `tools/asset_patches.py save` first. Add `--check` to see what it would do.
- **It copies what it replaces.** Where a file or a kept change of yours is replaced by one that includes it, your version goes to `texture_tool_before/` first. If something fails on the way, it puts everything back. If it's cut off, run it again and it finishes.
- **It keeps each edit** with the decompilation's own `tools/asset_patches.py`, so `./configure` puts them back every time.
- **It gives the same ROM.** The zip holds each texture exactly as your ROM has it, with the transparency the game stores and the colour numbers it uses. At the end it tells you the SHA-1 to expect, if your clone has nothing else in it than the ROM you had open.
- **What can't go in is listed**, with the reason, before you save. That's only edits to bytes that the source keeps between two textures, and a few colours in drawing lists that it keeps as bare words.

It needs version 1.0 of the decompilation, as released on 2026-12-19, or a later one. Run `./configure` in it once first.

## Checking your edit in the game

Reset the game or load an in-game save. An emulator save state can bring back the old textures, because it restores what was already in memory. If your emulator has the ROM open, you may need to close it before saving over that file.

## Sharing your mod

Please don't share the modded ROM. Share your `import` folder and `tints.json` instead: anyone with the same original ROM can build exactly the same result. Versions before 2.5.0 can't read a `tints.json` from this one.

## Coming from version 1

Your mod folder still works. Press **Add a folder** in the Edits tab and pick it, or copy it into `import/` in your working folder. The names, offsets and rules haven't changed, and for the same files the page builds the same ROM, byte for byte.

Folders have never mattered: the tool finds a texture by the end of its file name. So a mod made in the folders of an older export works as it is. A `tints.json` from before 2.5.0 works too. The first time you change a colour it's saved in the new form, and the old file is kept as `tints.before-2.5.0.json`. If the tool can't read a `tints.json`, it says so and leaves the file alone.

Four files from 2.0.0 had a mistake, so new exports name them differently: the title cursor (`_16x11_`: it was one row too tall), the intro's glowing orb (`_64x63_`: the same), the HUD font (now on its real palette, `_palD7DBE8`) and a second copy of the HUD sheet under the wrong palette (gone: edit the sheet itself). Your old copies still build as they did, with two exceptions: an edit in the old cursor's 12th row, which 2.0.0 wrote over the display list after the cursor, and an edit in the old orb's 64th row, which it wrote over the orb's palette, are now refused. The report says what changed. In 2.2.0 two of the Controller Pak menu's files take the shape the decompilation gives them: the up arrow is `_16x15_`, the rows stored (the game draws 22, the last 7 the down arrow's), and the glyph sheet starts 4 bytes earlier, `pak_note_font_DA9BFC_64x204_ci4.png`. Your files with the old names still build as before; an edit in the old arrow's last 7 rows is refused.

The command-line tool is still here, in the [python](python) folder, if you'd rather use it. It needs Python and Pillow, and it doesn't read `tints.json`, so it won't apply colour changes.

## If something goes wrong

| Message | What to do |
|---|---|
| `This is not the original Japanese ROM` | Your dump differs from the one above; compare its hash |
| `this texture must stay ...` | That PNG changed size; restore its original width and height |
| `its name does not end in ...` | A file added by folder or zip lost its name. Rename it, or use Replace, which takes any name |
| `A ROM can't be built until these are fixed` | The Edits tab lists the files and colours. Fix or take out each one |
| `a colour this ROM has no place for` | It was made for another ROM. Take it out and choose the colour here, or open the ROM it was made for |
| `has an edit that is not kept` | Your clone has an edit in that file that `./configure` would lose. Keep it with `tools/asset_patches.py save`, or drop it with `restore`, then run the script again |
| `holds another picture than the one the edit was made from` | Your clone has other work in that file. Build it, open that ROM in the tool with its catalogue, and make the edit there |
| The page asks for a folder again | Press **Reconnect** in the Edits tab. Browsers ask again after a restart |
| The model looks wrong or nothing draws | The page needs WebGL2; check that your browser has hardware acceleration on |

## Known limits

- A ROM this page built has run in the ares emulator with its changes showing. Real hardware is untested.
- The folder dialog and its permission prompt are the one part my automated tests can't press, so that part has only been tested on a stand-in folder.
- Flames, spinning props and spell effects aren't drawn in the viewer. You can still change their textures.
- Rooms show midday. The game changes its lights, sky and fog through the day.
- Art that the game only builds while running isn't exported.
- Files you change in your folder with another program can't be asked about first. The Edits tab and the report say what they reach.
- A catalogue that the decompilation wrote before its version 1.0 of 2026-12-19 has no index of the game. Such a ROM opens, with the original game's names, but its colours can't be changed. One without records (schema 2) opens the textures only.

## License

The tool's code is under the [MIT License](LICENSE), so you can use, change and share it, as long as you keep the license and copyright notice. That covers this tool only. Eltale Monsters and its art, including anything you export from it, belong to their rights holders.

## Credits

- **Planning, design and testing:** CanadaX21.
- **Claude** (Anthropic's AI model): the tool I used to build this. Claude wrote the code to my direction.
- **Mallos31:** the Eltale Monsters and Quest 64 decompilations, and the boss, HUD and marker texture names.
- **Rainchus, vbhayden:** Quest 64 decompilation work this builds on.
- **MARO (zmarotrix):** the idea for the viewer comes from screenshots of MARO's Quest 64 Model Viewer. None of its code is used.

This is a fan project. It is not affiliated with or endorsed by Imagineer, THQ or any rights holder. Apart from me, the people credited above didn't take part in making it, and crediting their work doesn't mean they endorse it. No ROMs are distributed. You need your own copy of the game.
