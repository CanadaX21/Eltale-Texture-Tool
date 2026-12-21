# Developing Eltale Asset Explorer

How the application is organized, where its knowledge of the game comes from, how to check it and how to prepare a release.
The [README](../README.md) describes what it does for its users, and [TECHNICAL.md](TECHNICAL.md) how it reads the game. The
game's own formats and systems are documented by the [Eltale decompilation](https://github.com/CanadaX21/Eltale), which this
application follows: its documents aren't repeated here.

## What is where

| Path | What it is |
|---|---|
| `Eltale Asset Explorer.html` | The application: one page, opened from disk, with no build step. It loads the scripts of `app/` as classic scripts, not modules, because a browser refuses modules on a page opened from `file://`: first `model_core.js`, `model_export.js` and `renderer.js`, then `catalogue.js`, `index.js`, `colours.js`, `images.js`, `decomp_edits.js`, `workspace.js` and `app.js`. Each sets one global (`ModelCore`, `ModelExport`, `ELTALE_CATALOGUE`, `EltaleIndex`, `EltaleColours`, `EltaleImages`, `DecompEdits`, `Workspace`); all but `renderer.js`, `workspace.js` and `app.js` use no DOM, so the checks load them in Deno (`tests/lib/setup.js`) |
| `app/catalogue.js` | The decompilation's catalogue of the original ROM, cut down to what the application reads. Generated: never edit it by hand |
| `app/index.js` | The index of the game, read from the catalogue: what each file is, whom it belongs to, names, what a change reaches |
| `app/images.js` | The files: the catalogue and ROM checks, one record per texture and palette, export, PNG reading and writing, the decompilation's conversion rules, building a ROM from edited files |
| `app/colours.js` | The colours of grey textures and `colours.json` |
| `app/decomp_edits.js` | "Save for the decompilation": the zip that `python/apply_to_decomp.py` reads |
| `app/workspace.js` | The working folder and the browser's storage, and what an earlier version left in them |
| `app/model_core.js` | The readers: models, animations, maps, rooms, sky, and the display-list interpreter (`Rsp`). Every address comes from the catalogue's records |
| `app/renderer.js` | WebGL2 drawing |
| `app/model_export.js` | glTF, OBJ, GIF and zip writing |
| `app/app.js` | The page: its controls and panels |
| `python/` | The command-line version: `images.py` (the page's `images.js` and `colours.js`), `game_index.py` (`index.js`), `png_files.py` (PNG reading and writing, standard library only), `export_images.py`, `build_rom.py`, `apply_to_decomp.py`, `n64crc.py`, and the Windows drag-and-drop helper with its two `.bat` files |
| `tools/make_catalogue.py` | Makes `app/catalogue.js` from a build of the decompilation |
| `tools/make_release.py` | Checks the repository and makes the release ZIP |
| `tests/` | The checks ([tests/README.md](../tests/README.md)) |
| `docs/` | This guide and the technical notes |

The page and the command-line version follow the same rules and write the same reports and file refusals: a report line or a
refusal changed in one is changed in the other, and `tests/test_images.py` compares them. Only the names of the two command-line
options differ from the page's checkboxes; messages that belong to one front end alone (how to open a ROM, the drag-and-drop
helper's) are worded for it.

## Where the application's knowledge comes from

**From the decompilation.** Everything about the game's files comes from the catalogue that a build of the decompilation writes
(`build/eltail.jp.catalogue.json`; its `docs/CATALOGUE.md` describes it): every texture and palette with its permanent identity,
its bytes in the original ROM, its format and size, its path in `assets/`, whom it belongs to and what reads it; the records the
model and map readers take every address and layout from; the names of monsters, people, places and items; the animations'
roles. The application keeps no list of its own of any of these. A ROM built from the decompilation brings its own catalogue, and
the application then follows that build.

The files' content and the conversion rules are the decompilation's too: the export writes what its extraction writes (splat's
`n64img`), and an edited file is read as its `tools/image_converter.py` reads it. If the decompilation ever changes either, change
`content` and `convert` in `app/images.js` and `python/images.py` to match, and run `test_decomp_files.py` and `test_decomp.py`.

**Kept here, because the decompilation doesn't give it yet:**
- the shape of each palette image (16 x 16 for 256 colours, and so on): `tools/make_catalogue.py` reads it from the decompilation's
  own PNG and writes it into `app/catalogue.js`;
- what the viewer needs to draw as the game does, taken from frames captured from the running game: the render state a model and
  a room are drawn in (`ACTOR_STATE` in `app/app.js`, `ROOM_STATES` in `app/model_core.js`), Brian's scale (`BRIAN_SCALE`), the
  rate of the monsters' fast animations (`MONSTER_FAST_RATE`), the near and far planes of the fog (15 and 2400, `gameClip`), and
  the textures that rooms scroll, with their heights (`SCROLL_TEXTURE_NAMES`, `SCROLL_HEIGHTS`);
- the story order of the maps and the outdoor area each belongs to (`MAP_STORY` in `app/model_core.js`), and the order of the
  monsters' areas (`WALKTHROUGH`); `test_world.js` holds both against the ROM (its doors, its bosses, its encounter tables and the Map page's
  region images);
- the playback rates of two of Brian's animations, which the game sets from the stick (`BRIAN_RATES` in `app/app.js`).

If the decompilation comes to give one of these, take it from there and remove it here.

### Making the catalogue again

When the decompilation changes, make `app/catalogue.js` again from a clone of it that has built the original ROM. Building the
decompilation needs Linux or WSL; its `docs/BUILDING.md` says how. Then, in the clone:

```
ninja -f catalogue.ninja build/eltail.jp.catalogue.json
python3 /path/to/Eltale-Asset-Explorer/tools/make_catalogue.py .
```

`make_catalogue.py` uses the clone's `build/eltail.jp.catalogue.json`, its `baserom.jp.z64` (the original ROM; to find the display
lists that set a colour) and the headers of its palette PNGs. It writes no ROM bytes into the catalogue, only offsets, sizes,
hashes, names and paths. It stops without writing anything if the catalogue is of a modified build, reports a problem, or gives two
files a path that ends another. It records the decompilation's commit it was made from (`made.decompilation`). Run all the checks
afterwards; `test_catalogue.py` confirms that the file in the repository is what the generator makes from that commit. If the
decompilation's content changed, numbers in the documents and the checks may change with it: the files' count (README, TECHNICAL.md,
`test_page.js`'s "Export all 3,466 files"), the grey textures' and palettes' counts (TECHNICAL.md), and the models', maps' and rooms'
counts (README, `test_models.js`, `test_world.js`).

## The checks

[tests/README.md](../tests/README.md) lists them and how to run each. In short:

- **What you need:** [git](https://git-scm.com), [Deno](https://deno.com) and [Python 3](https://www.python.org/downloads/);
  Microsoft Edge or Google Chrome for the page's check (`BROWSER` names another program); Pillow for `test_gif.py` only
  (`python -m pip install pillow`); your original Japanese ROM, its path in `ELTALE_ROM`. The checks run Python as `python`;
  set `PYTHON` to use another command.
- **For the checks against the decompilation:** a clone of it at the commit that `app/catalogue.js` was made from (its
  `made.decompilation`; for 3.0.0, version 1.0, `0e08a87`), built for the original ROM with its catalogue, where it builds (Linux
  or WSL; its `docs/BUILDING.md`):

  ```
  git clone --recursive https://github.com/CanadaX21/Eltale.git && cd Eltale
  git checkout 0e08a87                  # the commit app/catalogue.js names
  cp "<your ROM>" baserom.jp.z64
  tools/setup.sh && ./configure && ninja
  ninja -f catalogue.ninja build/eltail.jp.catalogue.json
  ```

  Its path goes in `ELTALE_DECOMP`, and these checks run with its Python, `.venv/bin/python3`, which has pypng.
- **Order:** `test_images.py`, `test_models.js`, `test_gif.py`, `test_world.js`, `test_page.js` with the ROM alone; then, where the
  decompilation builds, `test_decomp_files.py`, `test_catalogue.py`, and `test_decomp.py` with the zips that `decomp_zips.js` makes;
  then `test_images.py` once more, which now also checks the page's reading against the decompilation's converter.
- **Output** goes to `tests/out/`, which git ignores: it holds exported art, ROMs and reports, which are game data. Keep it on your
  computer.

The renderer was also compared with the running game, from frames and RAM captured from an emulator. Those captures can't be
published, so those comparisons aren't part of these checks; [TECHNICAL.md](TECHNICAL.md#how-it-was-checked) gives their
results.

### Test hooks in the page

The page reads a few URL parameters that only the checks use. `?nopicker=1` makes Export give a zip instead of asking for a folder,
and `?opfs=1` uses the browser's private folder in place of a chosen one (a headless browser can't answer the folder dialog);
`window.eltaleSeen()` lists what the Textures tab collected. `?rom=URL` with `map`, `room`, `npc`, `boss`, `set`, `monster`, `anim`,
`frame`, `vp`, `lookat`, `lights` and the like opens a given view with a given camera: the renderer's comparisons with captured
frames used them.

## Extending

- **Keep the page and the command-line version in step.** A rule, a report line or a refusal goes into both, in the same words,
  and into `test_images.py`'s cases.
- **Follow the decompilation.** Identities, paths, names, formats and conversions come from it; terms follow its documents
  (display list, colour-indexed, kept change, catalogue, index). Where the application needs something the decompilation doesn't
  give, keep it in one visible place, say why, and list it above.
- **Protect people's files.** Nothing a person made is changed or removed without their action: a file that can't be used is named
  and refused, and the folder is left as it was. Old forms are refused by name, never converted.
- **No game data in the repository.** `tests/out/` and the working folders are ignored; `tools/make_release.py` refuses a ROM or a
  PNG in the release.

## Preparing a release

1. Set the version in `Eltale Asset Explorer.html` (`#version`), `README.md`, `python/README.md` and `tools/make_release.py`
   (`VERSION`), and add its section at the top of `CHANGELOG.md`.
2. Run every check, as above, from a clean checkout.
3. Make the ZIP:

   ```
   python tools/make_release.py
   ```

   It refuses to go on if a tracked file is changed or a file is neither tracked nor ignored, if the version differs between the
   files above, if `app/` or `python/` holds a file that its list doesn't name, or if a listed file is a ROM, a PNG or a ZIP. Then
   it writes `dist/Eltale-Asset-Explorer-<version>.zip` from that list, which holds what a user needs: the page and `app/`, every
   file of `python/`, `README.md`, `CHANGELOG.md`, `LICENSE` and `docs/TECHNICAL.md`, under one folder, "Eltale Asset Explorer".
   On one machine, the same commit gives the same ZIP. Another Python's zlib may compress the same files differently, so it also
   prints a digest of the files themselves, which is the same everywhere for the same commit, beside the ZIP's size and SHA-256.
4. Check the ZIP itself: unpack it into a new folder and run the page's check on what it holds,
   `deno run -A tests/test_page.js "<that folder>/Eltale Asset Explorer"`.
5. Tag the commit `v<version>` and publish a GitHub release with the ZIP and short release notes: what the version changes for its
   users, and how to start. `CHANGELOG.md` keeps the details.
