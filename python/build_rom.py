"""Build a new copy of the ROM from a folder of edited files. Your ROM file is never changed.

    python build_rom.py FOLDER --rom ROM [--out NEW_ROM] [--strict] [--all-copies] [--catalogue CATALOGUE]

FOLDER holds files of an export, edited, at their paths from assets/ down, and the colours.json the page writes, if any (every colours.json in
FOLDER counts, as when the page is given the folder). Every run starts from ROM, so
FOLDER is the whole change and running it again gives the same ROM. It writes NEW_ROM and a report beside it (NEW_ROM.report.txt). The rules:
- A file is found by its path: it must end with a texture's or palette's path in the decompilation, as the export wrote it. A name alone is not enough.
- Its width and height stay as exported. A file is read as the decompilation's tools/image_converter.py reads it, so it gives the same bytes there.
- A colour-indexed texture keeps its palette. A palette image with the palette it was exported with gives its indices, exactly. Any other image is read
  by its colours: a colour not in the palette moves to the nearest, and the report counts them; --strict stops instead.
- A palette file is accepted only unchanged: palettes are changed in the decompilation.
- The same picture stored elsewhere is left as it is and listed; --all-copies writes it too. Two files writing different values to one byte stop it.
- Any file it cannot use stops the whole build, and nothing is written. Files from earlier versions (named by a ROM offset, tints.json) are refused.
- The checksum in the ROM header is recomputed.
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
