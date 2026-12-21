# The checks

Each check prints one line per result, `ok` or `FAIL` (and `skip` where a part needs what isn't there yet), and ends with
`RESULT: OK` or `RESULT: FAILED (n)`; its exit status is 0 only for OK.
What they write goes to `tests/out/`, which git ignores: it holds exported art, ROMs and reports from your copy of the game. Keep it
on your computer.

## What you need

- [Deno](https://deno.com) and [Python 3](https://www.python.org/downloads/). The checks run Python as `python`; set `PYTHON` to
  use another command (`python3`).
- Your original Japanese ROM of Eltale Monsters (SHA-1 `4161b5c100ec82b0241b20ca8f81366e23564ccb`), its path in `ELTALE_ROM`. In
  PowerShell: `$env:ELTALE_ROM = "C:\path\to\your rom.z64"`; in cmd: `set ELTALE_ROM=C:\path\to\your rom.z64`; in bash:
  `export ELTALE_ROM=/path/to/rom.z64`.
- For `test_page.js`: Microsoft Edge or Google Chrome. It is found in the usual places; set `BROWSER` to its program file otherwise.
  It uses the local ports 9350 and 9351, which must be free.
- For `test_gif.py`: Pillow (`python -m pip install pillow`), an independent GIF decoder.
- For the checks against the decompilation: a clone of [the decompilation](https://github.com/CanadaX21/Eltale) at the commit that
  `app/catalogue.js` was made from (its `made.decompilation`), built for the original ROM with its catalogue: its `docs/BUILDING.md`,
  then `ninja -f catalogue.ninja build/eltail.jp.catalogue.json` (docs/DEVELOPING.md has the commands). Its path goes in
  `ELTALE_DECOMP`. They run where it builds (Linux or WSL), with its Python (`.venv/bin/python3`), which has pypng. The clone is
  only read: every change happens in throwaway copies.

## With your ROM

Run these from the repository's folder:

```
python tests/test_images.py                 # the page and the command-line version: the same files, ROMs, reports and refusals
deno run -A tests/test_models.js            # every model exported to glTF and read back against the game's math; a GIF sample
python tests/test_gif.py                    # that GIF, read back by Pillow
deno run -A tests/test_world.js             # every monster, boss, map and room read and drawn; the lists' order against the ROM
deno run -A tests/test_page.js              # the page in a real browser, against the command-line version
deno run -A tests/test_page.js FOLDER       # the same for another copy of the application, such as an unpacked release ZIP
```

`test_images.py` comes first: the checks against the decompilation read the exports it leaves in `tests/out/images`.

## With the decompilation

```
deno run -A tests/decomp_zips.js tests/out/decomp_zips                          # not a check: it makes the edits, where Deno and your ROM are
ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_decomp_files.py         # where the decompilation builds
ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_catalogue.py
ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_decomp.py tests/out/decomp_zips
python tests/test_images.py                                                     # again: now also the page against the decompilation's converter
```

- `test_decomp_files.py`: every exported file, from the page and from the command-line version, has the content of the
  decompilation's own file at that path; edge-case images are read as its `tools/image_converter.py` reads them (it writes the
  reference that `test_images.py` then checks the page against).
- `test_catalogue.py`: `app/catalogue.js` is what `tools/make_catalogue.py` makes from the clone.
- `test_decomp.py`: edits saved for the decompilation go into copies of the clone with `python/apply_to_decomp.py`, including
  what it must never do to a developer's files, and the clone builds the application's ROM from them, byte for byte. It takes
  about ten minutes.

On Windows with WSL, give the clone's and the repository's paths as WSL sees them (`/mnt/c/...` for this repository).
