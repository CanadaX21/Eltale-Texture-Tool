"""Build a new ROM from a folder of edited files. Your ROM file is never modified.

    python build_rom.py FOLDER --rom ROM [--out NEW_ROM] [--strict] [--all-copies] [--catalogue CATALOGUE]

FOLDER contains edited files from an export, at their paths from assets/ downwards, and any colours.json that the browser application
wrote (every colours.json in FOLDER is applied, as in the browser application). Every run starts again from ROM, so FOLDER contains the
whole modification and running the script again produces the same ROM. It writes NEW_ROM and a report beside it (NEW_ROM.report.txt).
The rules:
- A file is identified by its path, which must end with the path of a texture or palette in the decompilation, as exported. The
  filename alone is not enough.
- The width and height must remain as exported. A file is converted as the decompilation's tools/image_converter.py converts it, so it
  produces the same bytes there.
- A colour-indexed texture keeps its palette. An indexed-colour PNG with the palette it was exported with supplies its indices exactly.
  Any other image is matched by colour: a colour outside the palette is mapped to the nearest one, and the report counts those pixels;
  --strict rejects the file instead.
- A palette file is accepted only if unchanged: palettes are edited in the decompilation.
- Identical copies of an image stored elsewhere are left unchanged and listed; --all-copies writes to them too. Two files that write
  different values to the same byte stop the build.
- Any file that cannot be used stops the whole build, and nothing is written. A PNG whose path matches no texture or palette is
  rejected by name; other files are ignored.
- The checksum in the ROM header is recalculated.
See README.md.
"""
import argparse, hashlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import images as IM
import export_images as EX


def folder_files(folder):
    """[(path from the folder, with / between folders, bytes)] of every file in it"""
    out = []
    for d, dirs, names in os.walk(folder):
        dirs.sort()
        for n in sorted(names):
            p = os.path.join(d, n)
            with open(p, 'rb') as f:
                out.append((os.path.relpath(p, folder).replace(os.sep, '/'), f.read()))
    return out


def colours_of(folder, files):
    """the colour changes of every colours.json in the folder, as the page takes them from a folder or zip it is given: each one in the
    importer's order, a later one's colour counting where two name the same; a file that can't be read, or isn't of this form, as it is,
    so that the build refuses it by name. None where there is none"""
    found = sorted((p for p, _ in files if p.rpartition('/')[2] == IM.COLOURS_FILE), key=lambda p: (p.rpartition('/')[0], p))
    merged = None
    for p in found:
        raw = IM.read_colours(os.path.join(folder, *p.split('/')))
        if (not isinstance(raw, dict) or raw.get('unreadable') or type(raw.get('format')) not in (int, float) or raw.get('format') != IM.COLOURS_FORMAT
                or not isinstance(raw.get('colours'), dict)):
            return raw
        merged = dict(format=IM.COLOURS_FORMAT, colours={**(merged or {}).get('colours', {}), **raw['colours']})
    return merged


def build(rom, folder, catalogue=None, strict=False, all_copies=False):
    """(new ROM, report lines, the opened ROM); raises SystemExit with what is wrong"""
    try:
        opened = IM.Opened(rom, catalogue)
    except IM.CatalogueError as e:
        raise SystemExit('%s Nothing was written.' % e)
    files = folder_files(folder)
    try:
        new, lines = IM.Importer(opened, strict, all_copies).run(files, colours_of(folder, files))
    except IM.Refused as e:
        refused = str(e).split('\n')
        raise SystemExit('Nothing was written. %d file(s) could not be used:\n  %s' % (len(refused), '\n  '.join(refused)))
    if new is None:
        raise SystemExit('No texture or palette files were found in "%s". Nothing was written.' % folder)
    return new, lines, opened


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('folder', help='the folder that contains your edited files')
    ap.add_argument('--rom', help='your original Japanese ROM (.z64, .v64 or .n64), or a ROM built from the decompilation (with --catalogue)')
    ap.add_argument('--out', default='my_mod.z64', help='the new ROM to write (default: my_mod.z64)')
    ap.add_argument('--strict', action='store_true', help='reject an image that contains a colour outside its palette, instead of mapping it to the nearest palette colour')
    ap.add_argument('--all-copies', action='store_true', help='also write each change to identical copies of the image elsewhere in the ROM')
    ap.add_argument('--catalogue', help='the catalogue written by your decompilation build (build/eltail.jp.catalogue.json), for the ROM from the same build')
    a = ap.parse_args(argv)
    if not a.rom:
        raise SystemExit('Specify the path to your original Japanese ROM, for example:  python build_rom.py my_folder --rom "my rom.z64" --out my_mod.z64')
    src = IM.load_rom(a.rom)
    if not a.catalogue and hashlib.sha1(src).hexdigest() != IM.JP_SHA1:
        raise SystemExit(EX.not_original(a.rom, src))
    if os.path.exists(a.out) and os.path.samefile(a.out, a.rom):       # also another spelling of the same file
        raise SystemExit('--out names the input ROM, which is never overwritten. Nothing was written.')
    if not os.path.isdir(a.folder):
        raise SystemExit('%s is not a folder. Nothing was written.' % a.folder)
    rom, lines, opened = build(src, a.folder, a.catalogue, a.strict, a.all_copies)
    for w in opened.warnings:
        print('Note: ' + w)
    try:
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        with open(a.out, 'wb') as f:
            f.write(rom)
        with open(a.out + '.report.txt', 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines) + '\n')
    except OSError as e:
        raise SystemExit('Could not write "%s": %s. If an emulator has that ROM open, close it, or use another --out name.' % (a.out, e.strerror or e))
    print('\n'.join(lines))
    print('\n-> %s' % a.out)


if __name__ == '__main__':
    main()
