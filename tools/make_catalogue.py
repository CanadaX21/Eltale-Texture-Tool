"""make_catalogue.py: the catalogue this application comes with, made from a build of the Eltale decompilation.

    python3 tools/make_catalogue.py DECOMP [--out app/catalogue.js]

DECOMP is a clone of the public decompilation (github.com/CanadaX21/Eltale) that has built the original ROM: its build writes
build/eltail.jp.catalogue.json, the catalogue of everything the ROM holds (the decompilation's docs/CATALOGUE.md), and its
baserom.jp.z64 is the original Japanese ROM. This writes app/catalogue.js: that catalogue cut down to what the application
reads, as a script that a page opened from disk can load. It holds offsets, sizes, formats, hashes, names and paths, and no
bytes of the ROM.

What it keeps:
- every texture and palette, with where the build put it and its format. A palette that the decompilation keeps as an image
  gets the shape of that image (16 x 16 for 256 colours), read from the PNG's header in DECOMP/assets: the catalogue does not
  give it, and the application must write the same image;
- the byte ranges that lists and tables read beyond any asset, each with its hash, so that a ROM changed only there is told apart;
- the records the model and map readers take every address from (layouts, regions, blocks, tables, symbols), whole;
- the index of the game: the path, kind and owners of every texture and palette; the display lists that set a colour
  (gsDPSetPrimColor, found in the ROM's bytes as the page finds them) or read past a picture; every thing with its names,
  places and models; and the loads of the original game that read past a picture's end (`past_reads`).

It stops, writing nothing, when the catalogue is not of the original ROM as built (a modified build), reports a problem, or
gives two files a path that ends another (the application finds a file by the end of its path). Run it when the
decompilation's catalogue changes, then run the checks (tests/README.md). Standard library only.
"""
import argparse, collections, hashlib, json, os, re, struct, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, 'python'))
import game_index as GI

JP_SHA1 = '4161b5c100ec82b0241b20ca8f81366e23564ccb'
GENERATOR = 'make_catalogue.py 1'
RECORDS = ('layouts', 'regions', 'blocks', 'tables', 'symbols')


def stop(why):
    raise SystemExit('make_catalogue.py: %s Nothing was written.' % why)


def png_shape(path):
    """(width, height) from a PNG's header"""
    with open(path, 'rb') as f:
        head = f.read(24)
    if head[:8] != b'\x89PNG\r\n\x1a\n' or head[12:16] != b'IHDR':
        stop('%s is not a PNG.' % path)
    return struct.unpack('>II', head[16:24])


def colour_commands(rom, start, size):
    """whether a file of drawing commands sets a colour: a gsDPSetPrimColor command (0xFA) at an 8-byte step, as app/colours.js finds them"""
    return any(rom[start + i] == 0xFA and rom[start + i + 1] == 0 for i in range(0, size - 7, 8))


def decompilation_commit(decomp):
    """the clone's commit: from git, else read from .git itself (git refuses a clone another user owns); stops where neither tells"""
    try:
        return subprocess.run(['git', '-C', decomp, 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        pass
    g = os.path.join(decomp, '.git')
    try:
        head = open(os.path.join(g, 'HEAD'), encoding='utf-8').read().strip()
        if not head.startswith('ref: '):
            return head
        ref = head[5:]
        if os.path.isfile(os.path.join(g, *ref.split('/'))):
            return open(os.path.join(g, *ref.split('/')), encoding='utf-8').read().strip()
        for line in open(os.path.join(g, 'packed-refs'), encoding='utf-8'):
            if line.rstrip().endswith(' ' + ref):
                return line.split()[0]
    except OSError:
        pass
    stop('the clone\'s commit can\'t be read (git refused, and %s does not say): the catalogue names the commit it was made from.' % g)


def trim_index(cat, rom):
    """(files, entities, past_reads): the index, as much of it as the application reads, in the catalogue's own field names"""
    index = GI.Index(cat)
    assets = {a['id'] for a in cat['assets']}
    readers = {r['file'] for f in cat['files'] for r in f['read_past_by']}
    files = []
    for f in cat['files']:
        row = dict(id=f['id'], path=f['path'], kind=f['kind'])
        if f['id'] not in assets:
            if not GI.is_list(f):
                continue
            if not colour_commands(rom, int(f['original']['rom'], 16), int(f['original']['size'], 16)) and f['id'] not in readers:
                continue
            row.update(original=f['original'], build=f['build'])
        if f['belongs_to']:
            row['belongs_to'] = f['belongs_to']
        else:
            row.update({k: f[k] for k in ('code', 'loaded_by') if f[k]})
        own = set(f['belongs_to'])
        more = [GI.key_of(e) for e in index.owners(f['id']) if GI.key_of(e) not in own]
        if more:
            row['drawn_also'] = more
        if f['read_past_by']:
            row['read_past_by'] = f['read_past_by']
        files.append(row)
    things = []
    for e in cat['entities']:
        row = {k: e[k] for k in ('id', 'kind', 'name', 'told_by', 'game', 'folder', 'places') if e.get(k) is not None}
        if e.get('placed'):
            row['placed'] = [{k: p[k] for k in ('room', 'place', 'row') if k in p} for p in e['placed']]
        if e.get('met_in'):
            row['met_in'] = e['met_in']
        if e.get('models'):
            row['models'] = [dict(table=m['table'], animations=[{k: a[k] for k in ('number', 'role', 'parts', 'frames') if k in a} for a in m['animations']])
                             for m in e['models']]
        things.append(row)
    size = {a['id']: int(a['original']['size'], 16) for a in cat['assets']}
    past = sorted({(r['asset'], r['in']['symbol'], int(r['offset'], 16) + int(r['size'], 16) - size[r['asset']]) for r in cat['references']
                   if r['by'] == 'list' and r['asset'] in size and r.get('size') and int(r['offset'], 16) + int(r['size'], 16) > size[r['asset']]})
    return files, things, [dict(asset=a, symbol=s, bytes=n) for a, s, n in past]


def trim(cat, rom, decomp):
    paths = {f['id']: f['path'] for f in cat['files']}
    assets = []
    for a in cat['assets']:
        fmt = dict(a['format'])
        p = paths.get(a['id'], '')
        if a['kind'] == 'palette' and p.endswith('.png'):
            w, h = png_shape(os.path.join(decomp, p))
            if w * h != fmt.get('colours'):
                stop('%s: its image is %dx%d, for %s colours.' % (p, w, h, fmt.get('colours')))
            fmt.update(width=w, height=h)
        assets.append(dict(id=a['id'], kind=a['kind'], original=a['original'], build=a['build'], format=fmt,
                           source={k: a['source'][k] for k in ('segment', 'piece', 'symbol') if a['source'].get(k)}))
    keep = [r for r in cat['references'] if r.get('unheld')]
    out = dict(catalogue=cat['catalogue'] + ' (cut down for Eltale Asset Explorer)', schema=cat['schema'], original_rom_sha1=cat['original_rom_sha1'],
               made=dict(generator=GENERATOR, from_sha256=None, decompilation=decompilation_commit(decomp), assets=len(assets), references=len(keep),
                         of_references=len(cat['references'])),
               assets=assets, references=keep, problems=[])
    for k in RECORDS:
        out[k] = cat[k]
    out['files'], out['entities'], out['past_reads'] = trim_index(cat, rom)
    return out


def check_paths(c):
    """no file's path ends another's: a file is found by the end of its path"""
    images = sorted({f['path'][len('assets/'):] for f in c['files'] if f['path'].endswith('.png')})
    known = set(images)
    for p in images:
        parts = p.split('/')
        for i in range(1, len(parts)):
            if '/'.join(parts[i:]) in known:
                stop('the path %s ends the path %s, so a file could not be told by its path.' % ('/'.join(parts[i:]), p))


def dump(c):
    lines = ['{']
    for k in ('catalogue', 'schema', 'original_rom_sha1', 'made'):
        lines.append('%s: %s,' % (json.dumps(k), json.dumps(c[k], ensure_ascii=False)))
    for k in ('assets', 'references') + RECORDS + ('files', 'entities', 'past_reads'):
        lines.append('%s: [' % json.dumps(k))
        lines.append(',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in c[k]))
        lines.append('],')
    lines.append('"problems": []')
    lines.append('}')
    return '\n'.join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Make app/catalogue.js from a build of the Eltale decompilation.')
    ap.add_argument('decomp', help='a clone of the decompilation that has built the original ROM')
    ap.add_argument('--out', default=os.path.join(REPO, 'app', 'catalogue.js'))
    a = ap.parse_args(argv)
    src = os.path.join(a.decomp, 'build', 'eltail.jp.catalogue.json')
    try:
        data = open(src, 'rb').read()
        rom = open(os.path.join(a.decomp, 'baserom.jp.z64'), 'rb').read()
    except OSError as e:
        stop('cannot read %s (%s): build the decompilation first (its docs/BUILDING.md), then its catalogue: '
             'ninja -f catalogue.ninja build/eltail.jp.catalogue.json.' % (e.filename, e.strerror))
    if hashlib.sha1(rom).hexdigest() != JP_SHA1:
        stop('baserom.jp.z64 is not the original Japanese ROM.')
    cat = json.loads(data)
    if cat.get('schema') != 3 or cat.get('original_rom_sha1') != JP_SHA1:
        stop('this is not a catalogue of schema 3 for the original Japanese ROM.')
    if cat.get('problems'):
        stop('the build reported %d problem(s); the first: %s' % (len(cat['problems']), cat['problems'][0]))
    if any(x['build']['moved'] or x['build']['changed'] for x in cat['assets']):
        stop('this catalogue is of a modified build: the application comes with the original build\'s.')
    for k in RECORDS + ('files', 'entities'):
        if k not in cat:
            stop('the catalogue has no %s.' % k)
    small = trim(cat, rom, a.decomp)
    small['made']['from_sha256'] = hashlib.sha256(data).hexdigest()
    check_paths(small)
    text = ('// The Eltale decompilation\'s catalogue of the original Japanese ROM, cut down to what Eltale Asset Explorer reads '
            '(tools/make_catalogue.py). Offsets, sizes, formats, hashes, names and paths: no bytes of the ROM.\n'
            'globalThis.ELTALE_CATALOGUE = ' + dump(small) + ';\n')
    with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    kinds = collections.Counter(x['kind'] for x in small['assets'])
    images = sum(1 for f in small['files'] if f['path'].endswith('.png'))
    print('%d textures and %d palettes (%d of them image files), %d references, the index: %d files, %d things, %d reads past a picture; '
          '%d KB -> %s' % (kinds['texture'], kinds['palette'], images, len(small['references']), len(small['files']), len(small['entities']),
                           len(small['past_reads']), len(text) // 1024, a.out))


if __name__ == '__main__':
    main()
