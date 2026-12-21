# Changelog

## 3.0.1: Revised documentation and interface, and technical corrections

This release revises the documentation and the interface text, corrects several technical descriptions and removes code that
is no longer needed. Exported files, edits and colour changes made with 3.0.0 remain valid, and building from them produces
the same ROM.

**Corrections**
- NPC animations that the game's code never selects are now marked **not played**, as monster animations already were.
  According to static analysis of the decompilation, every call that sets an NPC's animation is in the game's resident main
  code, and 182 of the 466 entries in the NPCs' animation tables are never selected. The documentation previously stated that
  such animations could not be identified.
- The Textures tab now explains the colour controls shown for a full-colour texture drawn under a primitive colour other than
  white, as it already did for greyscale textures. The technical reference describes when those controls appear.
- Colours that cannot be transferred to the decompilation because their display list is stored as raw data now show the
  reason: no known code draws such lists, so a change there may have no visible effect in the game.
- The technical reference no longer states that scripted scenes move NPCs. Wandering NPCs move, and the ending places NPCs of
  its own; the viewer shows each NPC at its recorded position.
- The `colours.json` example in the technical reference now identifies the display list it refers to.
- The documentation and the Info panel now distinguish the viewer's playback rate from the game's, which for some animations
  depends on conditions in the running game (Brian's walk and run follow the analog stick) or is inferred (animations the
  game never plays).

**Documentation and interface**
- The README, the technical reference, the developer guide, the command-line README and the checks' README have been revised
  throughout. They now explain:
  - the difference between building a ROM directly and building it through the decompilation;
  - why editing a shared texture affects every model that uses it, and why one colour command can colour several textures;
  - how the time-of-day palettes affect the maps' textures, and why Brian's face consists of three textures;
  - how exported files relate to the decompilation's asset identities.
  They link to the decompilation's documentation wherever it covers the same ground.
- The interface text, the build report, the error messages and the command-line help have been rewritten in plain technical
  language. The browser application and the command-line version still produce identical reports and messages.
- The option **Refuse colours not in the palette** is now **Reject colours outside the palette**.
- The README in the zip that **Save for the decompilation** creates is now named `README.txt`, has been rewritten, and
  includes the build steps.
- The credits now refer to the decompilation's `CREDITS.md`.

**Unsupported files**
- Unsupported files are handled more simply: a PNG whose path matches no texture or palette is rejected with a message that
  names it, other files in a folder of edits are ignored, and files of your own in a working folder are left untouched.

## 3.0.0: First release of Eltale Asset Explorer

The first release of Eltale Asset Explorer: a browser application, with a command-line version, for exploring and modifying
the assets of Eltale Monsters. Its exported files use the same filenames, directory structure and formats as the Eltale
decompilation.

**Viewing**
- Every model in the game with its animations: Brian, the 67 monsters, the 8 bosses and 141 NPC models.
- All 36 maps and their 258 rooms, with sky, fog, doors and the NPCs and bosses the game places in them.
- Export of models and rooms as glTF or OBJ, of animations as GIF, and of the view as PNG.

**Exporting and editing**
- Every texture, and every palette that the decompilation stores as an image, is exported with the decompilation's filename, at the same path under `assets/` (`assets/actors/monsters/were_hare/tex_073.rgba16.png`) and with the same content: the same
  dimensions, PNG colour type, palette and pixels. Copying an unmodified export into a clone of the decompilation leaves the
  resulting ROM unchanged.
- An edited file is converted with the rules of the decompilation's `tools/image_converter.py`, so both produce the same
  bytes. Pixel colours are rounded the same way (each channel keeps its top 5 bits; greyscale uses the Rec. 709 luma), and
  every pixel is converted, including transparent ones. A PNG that breaks the PNG specification is rejected with a message
  that names it.
- A file is identified by its path. The Textures tab shows how a model draws a stored file, and indicates when it draws the
  file differently from how it is stored.
- The 205 palette images are exported for inspection; they cannot be changed in the application.
- Transparency is exported as the game stores it, including in textures that the game draws opaque.
- `manifest.csv` lists each file with its path and identity, format, dimensions, palette, ROM location and what uses it.
- Colour changes are recorded in `colours.json` by the identity of the display list and the position of the colour command.
  The command-line version builds them too.
- The working folder contains `edits/` (your changed files and `colours.json`, which the command-line version can build
  unchanged), `export/`, `build/` and `for_the_decompilation/`.
- An export never overwrites your files. The command-line version exports only into a new or empty folder, or over its own
  earlier export with `--overwrite`, and the browser application leaves a file in `export/` that differs from the original
  untouched and reports it.

**Shared art and the decompilation**
- The Textures tab shows what uses a texture or colour, from the decompilation's index of the game. Before a change that would
  affect more than the model you are working on, the application lists everything affected and asks for confirmation.
- **Save for the decompilation** saves your textures and colours as a zip, and `python/apply_to_decomp.py` transfers them into
  your clone of the decompilation. It validates every file first and never overwrites other work of yours. If every edit could
  be transferred and the clone contained nothing else, the clone then builds the same ROM as the application.
- ROMs built from the decompilation open with their catalogue, and their colours can be changed and built as on the original
  ROM.
- One search covers every character, monster, map and texture, in English or Japanese, and the names of characters, monsters,
  bosses, items and maps, and of each animation, come from the decompilation's index.
- The bundled catalogue is that of version 1.0 of the decompilation, and catalogues of version 1.0 or later (schema 3, with the
  index) are accepted.

**Other**
- The command-line version requires only Python 3.
- The browser stores only the original ROM; a ROM built from the decompilation opens with its catalogue each time.
- The repository includes the checks, the catalogue generator and a developer guide
  ([docs/DEVELOPING.md](https://github.com/CanadaX21/Eltale-Asset-Explorer/blob/main/docs/DEVELOPING.md)).
