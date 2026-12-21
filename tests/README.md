# The checks

Each check prints one line per result, `ok` or `FAIL` (or `skip` where a prerequisite is not yet available), and ends with
`RESULT: OK` or `RESULT: FAILED (n)`; its exit status is 0 only for OK. The checks write their output to `tests/out/`, which git
ignores: it contains exported artwork, ROMs and reports from your copy of the game, so keep it on your computer.

## Requirements

- [Deno](https://deno.com) and [Python 3](https://www.python.org/downloads/). The checks run Python as `python`; set `PYTHON` to
  use another command (`python3`).
- Your original Japanese ROM of Eltale Monsters (SHA-1 `4161b5c100ec82b0241b20ca8f81366e23564ccb`), with its path in `ELTALE_ROM`. In
  PowerShell: `$env:ELTALE_ROM = "C:\path\to\your rom.z64"`; in cmd: `set ELTALE_ROM=C:\path\to\your rom.z64`; in bash:
  `export ELTALE_ROM=/path/to/rom.z64`.
- For `test_page.js`: Microsoft Edge or Google Chrome, found in their usual install locations; otherwise set `BROWSER` to the
  executable. The check uses the local ports 9350 and 9351, which must be free.
- For `test_gif.py`: Pillow (`python -m pip install pillow`), an independent GIF decoder.
- For the checks against the decompilation: a clone of [the decompilation](https://github.com/CanadaX21/Eltale) at the commit that
  `app/catalogue.js` was generated from (its `made.decompilation`), built for the original ROM with its catalogue as its
  `docs/BUILDING.md` describes, followed by `ninja -f catalogue.ninja build/eltail.jp.catalogue.json` (docs/DEVELOPING.md lists
  the commands). Set `ELTALE_DECOMP` to its path. These checks run where the decompilation builds (Linux or WSL), with the clone's
  Python (`.venv/bin/python3`), which includes pypng. The clone itself is only read; every change is made in temporary copies.

## Checks that need only the ROM

Run these from the repository's root directory:

```
python tests/test_images.py                 # browser and command line: the same files, ROMs, reports and rejections
deno run -A tests/test_models.js            # every model exported to glTF and compared with the game's transforms; a GIF sample
python tests/test_gif.py                    # that GIF, read back by Pillow
deno run -A tests/test_world.js             # every monster, boss, map and room read and drawn; the list order checked against the ROM
deno run -A tests/test_page.js              # the browser application in Edge, against the command-line version
deno run -A tests/test_page.js FOLDER       # the same for another copy of the application, such as an extracted release ZIP
```

Run `test_images.py` first: the checks against the decompilation read the exports it leaves in `tests/out/images`.

## Checks that need the decompilation

```
deno run -A tests/decomp_zips.js tests/out/decomp_zips                          # not a check: creates the edits, where Deno and your ROM are
ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_decomp_files.py         # where the decompilation builds
ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_catalogue.py
ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_decomp.py tests/out/decomp_zips
python tests/test_images.py                                                     # again: now also compares the browser's conversion with the converter
```

- `test_decomp_files.py`: every exported file, from the browser application and from the command-line version, has the same
  content as the decompilation's file at that path, and edge-case images are converted as its `tools/image_converter.py`
  converts them. It writes the reference against which `test_images.py` then checks the browser's conversion.
- `test_catalogue.py`: `app/catalogue.js` is identical to what `tools/make_catalogue.py` generates from the clone.
- `test_decomp.py`: edits saved for the decompilation are transferred into copies of the clone with
  `python/apply_to_decomp.py`, including the cases in which it must never change a developer's files, and the clone then builds
  Asset Explorer's ROM from them, byte for byte. It takes about ten minutes.

On Windows with WSL, give the clone's and the repository's paths as WSL sees them (`/mnt/c/...` for this repository).
