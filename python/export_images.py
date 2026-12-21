"""Export every texture and palette of Eltale Monsters as the decompilation's files: each at its path under assets/, with a manifest.

    python export_images.py ROM [--out FOLDER] [--overwrite] [--catalogue CATALOGUE]

ROM is the original Japanese ROM (.z64, .v64 or .n64), or a ROM you built from the decompilation, with the catalogue its build wrote. See README.md.
"""
import argparse, csv, hashlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import images as IM

DEFAULT_OUT = 'eltale_export'


def not_original(path, rom):
    return ('"%s" is not the original Japanese ROM of Eltale Monsters (expected SHA-1 %s, this file is %s). Another dump, or a ROM that was already changed, '
            'holds other bytes. For a ROM you built from the decompilation, give the catalogue your build wrote with --catalogue. Nothing was written.'
            % (path, IM.JP_SHA1, hashlib.sha1(rom).hexdigest()))


def earlier_export(out):
    """'3' for a folder that holds an export of this version, '2' for one of Texture Tool 1 or 2, 'other' for a folder that holds anything
    else, None for no folder or an empty one"""
    # files a system keeps in every folder it shows don't make it a folder of someone's files
    if not os.path.isdir(out) or not [n for n in os.listdir(out) if n not in ('.DS_Store', 'Thumbs.db', 'desktop.ini')]:
        return None
    p = os.path.join(out, 'manifest.csv')
    if not os.path.isfile(p):
        return 'other'
    with open(p, encoding='utf-8', newline='') as f:
        head = next(csv.reader(f), [])
    return '3' if head == IM.MANIFEST_HEAD else '2'


def export(opened, out):
    """write every file and manifest.csv into out"""
    for t in opened.records:
        p = os.path.join(out, *t['path'].split('/'))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'wb') as f:
            f.write(IM.file_png(opened.rom, t))
    with open(os.path.join(out, 'manifest.csv'), 'w', newline='', encoding='utf-8') as f:
        f.write(IM.manifest(opened))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('rom', nargs='?', help='your original Japanese ROM (.z64, .v64 or .n64), or a ROM you built from the decompilation (with --catalogue)')
    ap.add_argument('--out', default=DEFAULT_OUT, help='the folder to write (default: %s)' % DEFAULT_OUT)
    ap.add_argument('--overwrite', action='store_true', help='write over an earlier export of this version: changes you made inside it are lost')
    ap.add_argument('--catalogue', help='the catalogue your decompilation build wrote (build/eltail.jp.catalogue.json), for the ROM it built')
    a = ap.parse_args(argv)
    if not a.rom:
        raise SystemExit('Give the path to your original Japanese ROM:  python export_images.py "my rom.z64"')
    rom = IM.load_rom(a.rom)
    if not a.catalogue and hashlib.sha1(rom).hexdigest() != IM.JP_SHA1:
        raise SystemExit(not_original(a.rom, rom))
    before = earlier_export(a.out)
    if before == '2':
        raise SystemExit('"%s" holds an export of Texture Tool 1 or 2, whose files this version does not use. Export into another folder; the earlier one '
                         'stays as it is. Nothing was written.' % a.out)
    if before == 'other':
        raise SystemExit('"%s" already holds files that aren\'t an export, and an export could write over them. Export into a new or empty folder. '
                         'Nothing was written.' % a.out)
    if before and not a.overwrite:
        raise SystemExit('"%s" already holds an export, and changes you made inside it would be lost. Choose another --out, or add --overwrite. '
                         'Nothing was written.' % a.out)
    try:
        opened = IM.Opened(rom, a.catalogue)
    except IM.CatalogueError as e:
        raise SystemExit('%s Nothing was written.' % e)
    export(opened, a.out)
    kinds = [t['kind'] for t in opened.records]
    print('%d textures and %d palettes -> %s' % (kinds.count('texture'), kinds.count('palette'), os.path.abspath(a.out)))
    for w in opened.warnings:
        print('Note: ' + w)
    for path, why in opened.unavailable:
        print('Not exported, not available in this build: %s (%s)' % (path, why))
    print('Copy the files you want to change into a folder of your own, keeping their folders from assets/ down, and edit them there with the same width '
          'and height. Then:')
    print('  python build_rom.py my_folder --rom "%s"%s --out my_mod.z64' % (a.rom, ' --catalogue "%s"' % a.catalogue if a.catalogue else ''))


if __name__ == '__main__':
    main()
