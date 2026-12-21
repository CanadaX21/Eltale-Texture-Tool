"""Export every texture of the original Japanese Eltale Monsters ROM as PNGs in named folders, with a manifest.

    python export_textures.py "my rom.z64" [--out FOLDER] [--overwrite] [--no-sheets] [--catalogue CATALOGUE]

See README.md.
"""
import argparse, collections, csv, hashlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import texture_catalogue as TC

try:
    from PIL import Image, ImageDraw
except ImportError:
    raise SystemExit('This tool needs Pillow, the Python image library. Install it with:  python -m pip install pillow')

JP_SHA1 = TC.JP_SHA1
load_rom = TC.load_rom


def identify(rom):
    """'jp' for the original Japanese ROM, else None"""
    return 'jp' if hashlib.sha1(rom).hexdigest() == JP_SHA1 else None


def not_original(path, rom):
    return ('"%s" is not the original Japanese ROM of Eltale Monsters (expected SHA-1 %s, this file is %s). A different dump or an already patched ROM has '
            'different contents, so the addresses here would be wrong. For a ROM you built from the decompilation, give the catalogue your build wrote with --catalogue. '
            'Nothing was written.' % (path, JP_SHA1, hashlib.sha1(rom).hexdigest()))


OLD_MONSTER_FOLDERS = ['0_holyplains', '1_dondoran', '2_bluecave', '3_desert', '4_normoon', '5_mammon']      # before 1.1.1


def retire_earlier_export(out):
    """An export written over an earlier one would otherwise keep that one's files beside the new, as duplicates: a version may name a folder anew (2.5.0
    follows the decompilation's folders). Only what the earlier export's own manifest lists goes, with its contact sheets, and --overwrite has already said
    that edits inside an export are lost. The PNGs in the monster folders of before 1.1.1 go whether it lists them or not, as they have since 1.1.1: an
    export written over one of those may have left them. Anything else stays, with the folders that hold it."""
    with open(os.path.join(out, 'manifest.csv'), encoding='utf-8', newline='') as f:
        rows = [(r.get('folder') or '', r.get('file') or '') for r in csv.DictReader(f)]
    top, gone = os.path.abspath(out), 0
    for folder in sorted({r[0] for r in rows}, key=len, reverse=True):
        d = os.path.abspath(os.path.join(out, *folder.split('/')))
        try:
            if not folder or d == top or os.path.commonpath([top, d]) != top or not os.path.isdir(d):
                continue
        except ValueError:          # another drive
            continue
        for name in {r[1] for r in rows if r[0] == folder} | {'_sheet.png'}:
            p = os.path.join(d, name)
            if name.lower().endswith('.png') and os.path.basename(name) == name and os.path.isfile(p):
                os.remove(p)
                gone += 1
        while d != top and not os.listdir(d):
            os.rmdir(d)
            d = os.path.dirname(d)
    for name in OLD_MONSTER_FOLDERS:
        for d, _, files in os.walk(os.path.join(out, 'monsters', name), topdown=False):
            for f in files:
                if f.lower().endswith('.png'):
                    os.remove(os.path.join(d, f))
                    gone += 1
            if not os.listdir(d):
                os.rmdir(d)
    if os.path.isdir(os.path.join(out, 'monsters')) and not os.listdir(os.path.join(out, 'monsters')):
        os.rmdir(os.path.join(out, 'monsters'))
    return gone


def sheet(rom, rows, path):
    W, gap, scale = 1400, 6, 2 if max(t['w'] for t in rows) < 200 else 1
    places, x, y, rowh = [], gap, gap, 0
    for t in rows:
        iw, ih = t['w'] * scale, t['h'] * scale
        cw = max(iw, 44)
        if x + cw + gap > W:
            x, y, rowh = gap, y + rowh + 12 + gap, 0
        places.append((t, x, y, iw, ih))
        x += cw + gap
        rowh = max(rowh, ih)
    out = Image.new('RGBA', (W, y + rowh + 14 + gap), (40, 40, 70, 255))
    dr = ImageDraw.Draw(out)
    for t, x, y, iw, ih in places:
        im = Image.new('RGBA', (t['w'], t['h']))
        im.putdata(TC.decode(rom, t))
        out.alpha_composite(im.resize((iw, ih), Image.NEAREST), (x, y))
        dr.text((x, y + ih + 1), '%06X' % t['key'], fill=(220, 220, 220, 255))
    out.save(path)


def export(rom, out, catalogue=None, sheets=True, over_export=False):
    """write the export; (records, unavailable, build). over_export: out holds an earlier export, whose own files go first"""
    cat, build, records, unavailable, retired = TC.load(rom, catalogue)
    if over_export:
        retire_earlier_export(out)     # only over a real export: a folder without a manifest may be someone's mod
    defs = TC.read_data(TC.find_data('texture_defs.js'))
    os.makedirs(out, exist_ok=True)
    folders = collections.defaultdict(list)
    for t in records:
        d = os.path.join(out, *t['folder'].split('/'))
        os.makedirs(d, exist_ok=True)
        TC.save_picture(TC.picture(rom, t), os.path.join(d, t['file']), t)
        folders[t['folder']].append(t)
    with open(os.path.join(out, 'manifest.csv'), 'w', newline='', encoding='utf-8') as f:
        f.write(TC.manifest(rom, records))
    with open(os.path.join(out, 'rom.json'), 'w', encoding='utf-8') as f:
        f.write(TC.rom_json(build))
    d = os.path.join(out, 'palettes')
    os.makedirs(d, exist_ok=True)
    for name, colours in TC.swatches(rom, cat, defs):
        im = Image.new('RGBA', (16, len(colours) // 16))
        im.putdata(colours)
        im.resize((16 * 12, len(colours) // 16 * 12), Image.NEAREST).save(os.path.join(d, name))
    if sheets:
        for fo, rows in folders.items():
            sheet(rom, rows, os.path.join(out, *fo.split('/'), '_sheet.png'))
    with open(os.path.join(out, 'coverage.txt'), 'w', encoding='utf-8') as f:
        f.write('Eltale Monsters (Japan): the textures of %s, by the catalogue (schema %d, %d assets; %d moved and %d changed from the original).\n\n'
                % ('the original Japanese ROM' if build['kind'] == 'original' else 'a modified build', build['schema'], build['assets'], build['moved'], build['changed']))
        f.write('%d files in %d folders:\n' % (len(records), len(folders)))
        for k, v in collections.Counter(t['definition'] for t in records).most_common():
            f.write('  %5d  %s\n' % (v, k))
        f.write('\nNot exported, because they are not available in this build: %d\n' % len(unavailable))
        for name, why in unavailable:
            f.write('  %s: %s\n' % (name, why))
        sup = [t for t in records if t['definition'] == 'supplement']
        f.write('\nThe supplement (textures no catalogued asset holds; each with its evidence in tool/texture_defs.js): %d\n' % len(sup))
        for t in sup:
            f.write('  %s/%s%s\n' % (t['folder'], t['file'], ('  (its bytes overlap %s)' % ', '.join(t['overlaps'])) if t['overlaps'] else ''))
    return records, unavailable, build


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('rom', nargs='?', help='your original Japanese ROM (.z64, .v64 or .n64), or a ROM you built from the decompilation (with --catalogue)')
    ap.add_argument('--out', help='the folder to write (default: exported_textures)')
    ap.add_argument('--overwrite', action='store_true', help='write over an earlier export. Any edits made inside it are lost')
    ap.add_argument('--no-sheets', action='store_true')
    ap.add_argument('--catalogue', help='the catalogue your decompilation build wrote (build/eltail.jp.catalogue.json), for the ROM it built')
    a = ap.parse_args()
    if not a.rom:
        raise SystemExit('Give the path to your original Japanese ROM:  python export_textures.py "my rom.z64"')
    rom = load_rom(a.rom)
    if not a.catalogue and identify(rom) != 'jp':
        raise SystemExit(not_original(a.rom, rom))
    out = a.out or 'exported_textures'
    if os.path.exists(os.path.join(out, 'manifest.csv')):
        if not a.overwrite:
            raise SystemExit('"%s" already holds an export, and any edits inside it would be lost. Choose another --out, or add --overwrite. Nothing was written.' % out)
    try:
        records, unavailable, build = export(rom, out, a.catalogue, not a.no_sheets, os.path.exists(os.path.join(out, 'manifest.csv')))
    except TC.CatalogueError as e:
        raise SystemExit('%s Nothing was written.' % e)
    folders = {t['folder'] for t in records}
    print('%d textures in %d folders -> %s' % (len(records), len(folders), os.path.abspath(out)))
    for w in build['warnings']:
        print('Note: ' + w)
    if unavailable:
        print('%d textures not available in this build were left out: see coverage.txt' % len(unavailable))
    print('Copy the ones you want to change into a folder of your own and edit them there, keeping the same width and height, then:')
    print('  python import_textures.py my_folder --rom "%s"%s --out my_mod.z64' % (a.rom, ' --catalogue "%s"' % a.catalogue if a.catalogue else ''))


if __name__ == '__main__':
    main()
