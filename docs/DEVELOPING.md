# Developing Eltale Asset Explorer

This guide describes how Eltale Asset Explorer is organized, where its knowledge of the game comes from, how to run its checks
and how to prepare a release. The [README](../README.md) describes the application for its users, and
[TECHNICAL.md](TECHNICAL.md) describes how it reads and writes the game's data. The game's formats and systems are documented
by the [Eltale decompilation](https://github.com/CanadaX21/Eltale), which Asset Explorer follows; this guide does not repeat
that documentation.

## Repository structure

| Path | Contents |
|---|---|
| `Eltale Asset Explorer.html` | The application: a single HTML file that opens from disk, with no build step. It loads the scripts in `app/` as classic scripts rather than modules, because browsers do not load modules into a page opened from `file://`. The load order is `model_core.js`, `model_export.js` and `renderer.js`, then `catalogue.js`, `index.js`, `colours.js`, `images.js`, `decomp_edits.js`, `workspace.js` and `app.js`. Each library script defines its globals (`ModelCore`, `ModelExport`, `Renderer`, `ELTALE_CATALOGUE`, `EltaleIndex`, `EltaleColours`, `EltaleImages`, `DecompEdits`, `Workspace` and `ExplorerStore`); `app.js` defines none apart from the test hook `window.eltaleSeen`. All except `renderer.js`, `workspace.js` and `app.js` are independent of the DOM, so the checks load them in Deno (`tests/lib/setup.js`) |
| `app/catalogue.js` | The decompilation's catalogue of the original ROM, reduced to the data the application reads. Generated; never edit it by hand |
| `app/index.js` | The index of the game, read from the catalogue: what each file is, what it belongs to, names, animation roles, and which assets a change affects |
| `app/images.js` | Texture and palette files: the catalogue and ROM checks, one record per texture and palette, export, PNG reading and writing, the decompilation's conversion rules, and building a ROM from edited files |
| `app/colours.js` | Colour commands in display lists, and `colours.json` |
| `app/decomp_edits.js` | **Save for the decompilation**: the zip that `python/apply_to_decomp.py` reads |
| `app/workspace.js` | The working folder and the browser's storage |
| `app/model_core.js` | The readers for models, animations, maps, rooms and sky, and the display list interpreter (`Rsp`). Every address comes from the catalogue's records |
| `app/renderer.js` | WebGL2 rendering |
| `app/model_export.js` | glTF, OBJ, GIF and zip writing |
| `app/app.js` | The user interface: controls and panels |
| `python/` | The command-line version: `images.py` (the counterpart of `images.js` and `colours.js`), `game_index.py` (of `index.js`), `png_files.py` (PNG reading and writing with the standard library only), `export_images.py`, `build_rom.py`, `apply_to_decomp.py`, `n64crc.py`, and the Windows drag-and-drop helper with its two `.bat` files |
| `tools/make_catalogue.py` | Generates `app/catalogue.js` from a build of the decompilation |
| `tools/make_release.py` | Validates the repository and creates the release ZIP |
| `tests/` | The checks ([tests/README.md](../tests/README.md)) |
| `docs/` | This guide and the technical reference |

The browser application and the command-line version apply the same rules and produce the same reports and rejection
messages: a report line or message changed in one must be changed in the other, and `tests/test_images.py` compares them.
Only the names of the two command-line options differ from the corresponding checkboxes, and messages that concern one front
end alone (how to open a ROM, the drag-and-drop helper) are worded for it.

## Where the application's knowledge comes from

**From the decompilation.** Everything about the game's files comes from the catalogue that a build of the decompilation writes
(`build/eltail.jp.catalogue.json`, described in its `docs/CATALOGUE.md`):

- every texture and palette, with its permanent identity, its bytes in the original ROM, its format and dimensions, its path
  under `assets/`, what it belongs to and what reads it;
- the records from which the model and map readers take every address and layout;
- the names of monsters, people, places and items, and the animations' roles.

Asset Explorer maintains no separate list of these. A ROM built from the
decompilation is opened with the catalogue from that build.

The file content and the conversion rules also come from the decompilation: exports reproduce the files that the
decompilation's extraction writes (splat's `n64img`), and edited files are converted with the rules of the decompilation's
`tools/image_converter.py`. If the decompilation
changes either, update `content` and `convert` in `app/images.js` and `python/images.py` to match, and run
`test_decomp_files.py` and `test_decomp.py`.

**Defined in Asset Explorer, because the catalogue does not provide it:**

- **Palette image dimensions** (16 x 16 for 256 colours, and so on). `tools/make_catalogue.py` reads them from the
  decompilation's PNG files and writes them into `app/catalogue.js`.
- **Rendering details measured from frames captured from the running game:**
  - the render state in which models and rooms are drawn (`ACTOR_STATE` in `app/app.js`, `ROOM_STATES` in
    `app/model_core.js`);
  - Brian's scale (`BRIAN_SCALE`) and the rate of the monsters' fast animations (`MONSTER_FAST_RATE`);
  - the fog's near and far planes (15 and 2400, `gameClip`);
  - the textures that rooms scroll, with their heights (`SCROLL_TEXTURE_NAMES`, `SCROLL_HEIGHTS`).
- **The story order of the maps**, with the outdoor area each belongs to (`MAP_STORY` in `app/model_core.js`), and the order
  of the monsters' areas (`WALKTHROUGH`). The decompilation derives a story order in its `docs/WORLD.md` ("The order this
  makes") and `tools/world.py`, but the catalogue does not include it. `test_world.js` checks the map order against the ROM (its doors and boss numbers) and
  checks that each monster area's maps belong to one region of the in-game map screen; the order of the monster areas is not
  checked.
- **The playback rates of two of Brian's animations**, which the game sets from the analog stick (`BRIAN_RATES` in
  `app/app.js`).

When the decompilation's catalogue comes to provide one of these, take it from there and remove the local definition.

### Regenerating the catalogue

When the decompilation changes, regenerate `app/catalogue.js` from a clone that has built the original ROM. Building the
decompilation requires Linux or WSL, as described in its `docs/BUILDING.md`. Then, in the clone:

```
ninja -f catalogue.ninja build/eltail.jp.catalogue.json
python3 /path/to/Eltale-Asset-Explorer/tools/make_catalogue.py .
```

`make_catalogue.py` reads the clone's `build/eltail.jp.catalogue.json`, its `baserom.jp.z64` (the original ROM, to find the
display lists that set colours) and the headers of its palette PNGs. It writes no ROM bytes into the catalogue, only offsets,
sizes, hashes, names and paths. It stops without writing anything if the catalogue describes a modified build, reports a
problem, or gives a file a path that ends another file's path. It records the decompilation commit it was generated from
(`made.decompilation`).

Run all the checks afterwards. `test_catalogue.py` confirms that the file in the repository is what the generator produces from
that commit. If the decompilation's content changed, counts in the documents and checks may change with it:
- the number of files (README, TECHNICAL.md, and `test_page.js`'s "Export all 3,466 files");
- the number of greyscale textures and palettes (TECHNICAL.md);
- the number of models, maps and rooms (README, `test_models.js`, `test_world.js`).

## Checks

[tests/README.md](../tests/README.md) lists every check and how to run it. In summary:

- **Requirements:**
    - [git](https://git-scm.com), [Deno](https://deno.com) and [Python 3](https://www.python.org/downloads/) (the checks run Python
    as `python`; set `PYTHON` to use another command);
  - Microsoft Edge or Google Chrome for the browser check (set `BROWSER` to use another executable);
  - Pillow for `test_gif.py` only (`python -m pip install pillow`);
    - your original Japanese ROM, with its path in `ELTALE_ROM`.
- **For the checks against the decompilation:** a clone at the commit that `app/catalogue.js` was generated from (its
  `made.decompilation`; for 3.0.1, version 1.0, `0e08a87`), built for the original ROM with its catalogue, on Linux or WSL as
  its `docs/BUILDING.md` describes:

  ```
  git clone --recursive https://github.com/CanadaX21/Eltale.git && cd Eltale
  git checkout 0e08a87                  # the commit that app/catalogue.js names
  cp "<your ROM>" baserom.jp.z64
  tools/setup.sh && ./configure && ninja
  ninja -f catalogue.ninja build/eltail.jp.catalogue.json
  ```

  Set `ELTALE_DECOMP` to its path. These checks run with the clone's Python, `.venv/bin/python3`, which includes pypng.
- **Order:** run `test_images.py`, `test_models.js`, `test_gif.py`, `test_world.js` and `test_page.js` with the ROM alone.
  Then, where the decompilation builds, run `test_decomp_files.py`, `test_catalogue.py`, and `test_decomp.py` with the zips
  that `decomp_zips.js` creates. Finally run `test_images.py` again, which then also compares the browser's conversion with
  the decompilation's converter.
- **Output** is written to `tests/out/`, which git ignores. It contains exported artwork, ROMs and reports, which are game
  data: keep them on your computer.

The renderer was also compared with the running game, using frames and RAM contents captured from an emulator. Those captures
cannot be published, so those comparisons are not part of these checks; [TECHNICAL.md](TECHNICAL.md#how-the-implementation-was-verified)
gives their results.

### Test parameters and hooks

The application reads a few URL parameters, and defines one hook, that only the checks use:

- `?nopicker=1` makes Export produce a zip instead of asking for a folder.
- `?opfs=1` uses the browser's private file system in place of a chosen folder, because a headless browser cannot answer the
  folder dialog.
- `window.eltaleSeen()` returns what the Textures tab has collected.
- `?rom=URL`, with `map`, `room`, `npc`, `boss`, `set`, `monster`, `anim`, `frame`, `vp`, `lookat`, `lights` and related
  parameters, opens a specific view with a specific camera. The renderer's comparisons with captured frames used them.

## Extending the application

- **Keep the two front ends consistent.** A rule, a report line or a rejection message goes into both, in the same words, and
  into the cases of `test_images.py`. The messages that reject an image during pixel conversion (16-bit samples, an sBIT chunk, palette
  indices, an odd width) are the decompilation's `tools/image_converter.py` wording, which `test_decomp_files.py` compares; change
  them only together with the decompilation.
- **Follow the decompilation.** Identities, paths, names, formats and conversions come from it, and the terminology follows its
  documentation (display list, colour-indexed, kept change, catalogue, index). Where the application needs something the
  decompilation does not provide, define it in one visible place, document why, and list it above.
- **Protect users' files.** Nothing a user created is changed or removed without their action. A file that cannot be used is
  named and rejected, and the folder is left unchanged.
- **Keep game data out of the repository.** `tests/out/` and the working folders are ignored, and `tools/make_release.py` rejects a ROM or a PNG in the release.

## Preparing a release

1. Set the version in `Eltale Asset Explorer.html` (`#version`), `README.md`, `python/README.md` and `tools/make_release.py`
   (`VERSION`), and add a section for it at the top of `CHANGELOG.md`.
2. Run every check, as described above, from a clean checkout.
3. Create the ZIP:

   ```
   python tools/make_release.py
   ```

   The script stops if a tracked file is modified or a file is neither tracked nor ignored, if the version differs between the
   files listed above, if `app/` or `python/` contains a file that its list does not name, or if a listed file is a ROM, a PNG or
   a ZIP. Otherwise it writes `dist/Eltale-Asset-Explorer-<version>.zip` from that list, which contains what a user needs: the
   HTML file and `app/`, every file in `python/`, `README.md`, `CHANGELOG.md`, `LICENSE` and `docs/TECHNICAL.md`, under one
   folder named "Eltale Asset Explorer". On the same machine, the same commit produces a byte-identical ZIP. Another Python's
   zlib may compress the same files differently, so the script also prints a digest of the files themselves, which is identical
   everywhere for the same commit, alongside the ZIP's size and SHA-256.
4. Check the ZIP itself: extract it into a new folder and run the browser check on its contents,
   `deno run -A tests/test_page.js "<that folder>/Eltale Asset Explorer"`.
5. Tag the commit `v<version>` and publish a GitHub release with the ZIP and concise release notes: what the version changes
   for its users, and how to get started. `CHANGELOG.md` holds the details.
