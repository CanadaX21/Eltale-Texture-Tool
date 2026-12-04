"""The Texture Tool's textures: a catalogue of the game's assets, and the tool's own definitions beside it.

The catalogue (catalogue_jp.js, or the catalogue a decomp build writes: build/eltail.jp.catalogue.json) says what each image and palette is:
its identity, its bytes in the original ROM and where the build that wrote the catalogue put them, its format and size, and the palettes
and windows the game's own references draw it with. The tool's definitions (texture_defs.js) say what the tool exports and how it shows it:
file names, folders, names, and its own readings where the catalogue has none, each with its evidence: a window inside a stored image, a
palette or format a record draws it with (a "supplement", a texture no catalogued asset holds, is still read, but
the packager refuses one). load() checks the catalogue, checks the
ROM against it, and joins the two into one record per exported file; the exporter and the importer read only those records.

What is shown, and what is stored:
- An RGBA16 texture whose stored alpha the game ignores is shown opaque, as it is drawn ("opaque"); the importer keeps its stored alpha bits.
- A colour-indexed texture whose colour 0 the game draws transparent shows colour 0 transparent ("clear0"); its indices are what is stored.
- A colour-indexed texture is written as a palette PNG: its indices are the texels, its palette the game's colours.
"""
import collections, csv, hashlib, io, json, os, re

JP_SHA1 = '4161b5c100ec82b0241b20ca8f81366e23564ccb'
SCHEMAS = (2, 3)
HERE = os.path.dirname(os.path.abspath(__file__))
TAIL = re.compile(r'_([0-9A-F]{6})_(\d+)x(\d+)_([a-z]+)(\d+)(?:_pal([0-9A-F]{6}))?\.png$')
PRESENTATION = dict(name='', name_source='', users='', also='', rm='', source='', note='', pal_src='', clear0=False, opaque=False)
MANIFEST_HEAD = ['id', 'file', 'folder', 'name', 'name_source', 'rom', 'ram', 'format', 'width', 'height', 'row_bytes', 'bytes', 'palette_rom',
                 'palette_source', 'md5', 'used_by', 'also_loaded_as', 'render_mode', 'source', 'note',
                 'asset', 'definition', 'palette_asset', 'stored_alpha', 'shown']
hx = lambda v: int(v, 16) if isinstance(v, str) else v


class CatalogueError(Exception):
    """the catalogue can't be used, or doesn't describe this ROM"""


class Unavailable(Exception):
    """one definition can't be used with this catalogue and ROM"""


# ---------------------------------------------------------------- files
def normalize(d):
    """a ROM's bytes in .z64 order; .v64 and .n64 are put right in memory"""
    head = d[:4]
    if head == b'\x37\x80\x40\x12':
        o = bytearray(len(d))
        o[0::2], o[1::2] = d[1::2], d[0::2]
        return bytes(o)
    if head == b'\x40\x12\x37\x80':
        o = bytearray(len(d))
        o[0::4], o[1::4], o[2::4], o[3::4] = d[3::4], d[2::4], d[1::4], d[0::4]
        return bytes(o)
    return bytes(d)


def load_rom(path):
    try:
        with open(path, 'rb') as f:
            return normalize(f.read())
    except OSError as e:
        raise SystemExit('Could not read the ROM "%s": %s. Nothing was written.' % (path, e.strerror or e))


def read_data(path):
    """a catalogue or the tool's definitions: plain JSON, or JSON in a script for the page (globalThis.NAME = {...};)"""
    try:
        with open(path, encoding='utf-8') as f:
            text = f.read()
    except OSError as e:
        raise CatalogueError('Could not read "%s": %s.' % (path, e.strerror or e))
    except UnicodeDecodeError:
        raise CatalogueError('%s is not a catalogue this tool can read.' % os.path.basename(path))
    if not text.lstrip().startswith('{') and '{' in text:
        text = text[text.index('{'):text.rindex('}') + 1]
    try:
        return json.loads(text)
    except ValueError:
        raise CatalogueError('%s is not a catalogue this tool can read.' % os.path.basename(path))


def find_data(name):
    """the tool's own data: beside this file, or in the page's tool/ folder next to it"""
    for d in (HERE, os.path.join(os.path.dirname(HERE), 'tool')):
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    raise SystemExit('%s is missing: it comes with the tool, in its tool folder. Nothing was written.' % name)


# ---------------------------------------------------------------- the catalogue and the ROM
def check_catalogue(cat):
    """the catalogue's own checks: what it is, its schema, the ROM it was made from, its build's verdict"""
    if not isinstance(cat, dict) or 'schema' not in cat or 'assets' not in cat:
        raise CatalogueError('This is not an asset catalogue: it has no schema or assets.')
    if cat['schema'] not in SCHEMAS:
        raise CatalogueError('This catalogue has schema %s; this tool reads schema %s. Use the tool that came with that build, or rebuild the catalogue.'
                             % (cat['schema'], ', '.join(map(str, SCHEMAS))))
    if cat.get('original_rom_sha1') != JP_SHA1:
        raise CatalogueError('This catalogue is of another ROM (its original ROM has SHA-1 %s): this tool is for Eltale Monsters (Japan).' % cat.get('original_rom_sha1'))
    if cat.get('problems'):
        raise CatalogueError('The build that wrote this catalogue reported %d problem(s), so it is not used.' % len(cat['problems']))
    # its structure, as far as the tool reads it (the page checks the same, with the same words)
    if not isinstance(cat['assets'], list) or not isinstance(cat.get('references'), list):
        raise CatalogueError('This catalogue is damaged: it has no list of assets or of references.')
    seen = set()
    for a in cat['assets']:
        ok = (isinstance(a, dict) and isinstance(a.get('id'), str) and a['id'] not in seen and a.get('kind') in ('texture', 'palette')
              and all(isinstance(a.get(k), dict) for k in ('original', 'build', 'format'))
              and all(isinstance(a[layer].get(k), str) for layer in ('original', 'build') for k in ('rom', 'size', 'sha1')))
        if not ok:
            raise CatalogueError('This catalogue is damaged: asset %s.' % (a.get('id') if isinstance(a, dict) else '?'))
        seen.add(a['id'])
    for r in cat['references']:
        # schema 3: a table entry that starts in no asset (a parallel table's view) has asset None and names where it starts
        view = isinstance(r, dict) and r.get('asset') is None and r.get('by') == 'table' and isinstance(r.get('start'), dict) and isinstance(r.get('drawn'), dict)
        if not isinstance(r, dict) or not (view or r.get('asset') in seen and isinstance(r.get('offset'), str)):
            raise CatalogueError('This catalogue is damaged: a reference of %s.' % (r.get('asset') if isinstance(r, dict) else '?'))
        # the bytes its drawn window reads that no asset holds, each with its hash (the decomp's catalogue, `unheld`)
        un = r.get('unheld')
        if un is not None and not (isinstance(un, list) and all(isinstance(u, dict) and all(isinstance(u.get(k), str) for k in ('rom', 'size', 'sha1'))
                                                               for u in un)):
            who = r['asset'] if r.get('asset') is not None else '%s[%s]' % ((r.get('in') or {}).get('symbol'), r.get('entry'))
            raise CatalogueError('This catalogue is damaged: the window bytes of a reference of %s.' % who)


def fingerprint(cat):
    """the catalogue's identity: SHA-1 of its assets' build layer and formats, in identity order (the page computes the same)"""
    h = hashlib.sha1()
    for a in sorted(cat['assets'], key=lambda a: a['id']):
        b, f = a['build'], a['format']
        h.update(('%s %s %s %s %s|' % (a['id'], b['rom'], b['size'], b['sha1'], json.dumps(f, sort_keys=True))).encode())
    return h.hexdigest()


def span_ok(rom, o, n, sha1):
    return 0 <= o and o + n <= len(rom) and hashlib.sha1(rom[o:o + n]).hexdigest() == sha1


def check_rom(cat, rom):
    """which build this ROM is, by the catalogue: every asset's bytes where the catalogue's build layer says, with its hash.
    Returns {kind: original | modified, moved, changed, assets}; raises CatalogueError with what is wrong otherwise."""
    sha = hashlib.sha1(rom).hexdigest()
    bad = [a for a in cat['assets'] if not span_ok(rom, hx(a['build']['rom']), hx(a['build']['size']), a['build']['sha1'])]
    # the bytes drawn windows read that no asset holds (a view's own bytes, the words between the images it reaches): each range by its hash, as an
    # asset's bytes are, so a ROM changed only there is told apart too
    spans, seen = [], set()                     # each range once, though several views read it
    for r in cat['references']:
        for u in r.get('unheld') or []:
            if (u['rom'], u['size'], u['sha1']) not in seen:
                seen.add((u['rom'], u['size'], u['sha1']))
                spans.append(u)
    ubad = [u for u in spans if not span_ok(rom, hx(u['rom']), hx(u['size']), u['sha1'])]
    moved = sum(1 for a in cat['assets'] if a['build'].get('moved'))
    changed = sum(1 for a in cat['assets'] if a['build'].get('changed'))
    original_layout = not moved and not changed and all(a['build']['rom'] == a['original']['rom'] and a['build']['sha1'] == a['original']['sha1'] for a in cat['assets'])
    if ubad:
        first = ', '.join((['%s at 0x%X' % (a['id'], hx(a['build']['rom'])) for a in bad] + ['window bytes at 0x%X' % hx(u['rom']) for u in ubad])[:3])
        both = '%d of its %d assets and %d of the %d byte ranges its drawn windows read beyond them' % (len(bad), len(cat['assets']), len(ubad), len(spans))
        if sha == JP_SHA1:
            raise CatalogueError('This is the original Japanese ROM, but the catalogue describes a modified build: %s differ in this ROM (first %s). '
                                 'Open the ROM that build wrote.' % (both, first))
        if original_layout:
            raise CatalogueError('This ROM is not the original Japanese ROM (its SHA-1 is %s), and %s hold other bytes in it (first %s). A ROM this tool '
                                 'built, or a patched ROM, is not a starting point: open the original, or a decomp build with the catalogue it wrote.'
                                 % (sha, both, first))
        raise CatalogueError('This catalogue does not describe this ROM: %s are not where it says, or hold other bytes (first %s). '
                             'Open the ROM the same build wrote, or load the catalogue that build wrote.' % (both, first))
    if not bad:
        # with the original layout and another ROM, every asset is as in the original but other bytes differ: load() also checks the tool's own
        # textures there, which a ROM this tool built changes; code or display lists alone it cannot see
        return dict(kind='original' if sha == JP_SHA1 else 'modified', moved=moved, changed=changed, assets=len(cat['assets']), sha1=sha,
                    original_layout=original_layout)
    first = ', '.join('%s at 0x%X' % (a['id'], hx(a['build']['rom'])) for a in bad[:3])
    if sha == JP_SHA1:
        raise CatalogueError('This is the original Japanese ROM, but the catalogue describes a modified build: %d of its %d assets are moved or changed there '
                             '(%d differ in this ROM, first %s). Open the ROM that build wrote.' % (moved + changed, len(cat['assets']), len(bad), first))
    if original_layout:
        raise CatalogueError('This ROM is not the original Japanese ROM (its SHA-1 is %s), and %d of the %d catalogued assets hold other bytes in it '
                             '(first %s). A ROM this tool built, or a patched ROM, is not a starting point: open the original, or a decomp build with the '
                             'catalogue it wrote.' % (sha, len(bad), len(cat['assets']), first))
    raise CatalogueError('This catalogue does not describe this ROM: %d of its %d assets are not where it says, or hold other bytes (first %s). '
                         'Open the ROM the same build wrote, or load the catalogue that build wrote.' % (len(bad), len(cat['assets']), first))


# ---------------------------------------------------------------- the join
def row_bytes_of(w, siz):
    return (w * siz + 7) // 8


def rename(name, w, h, fmt, siz):
    """the file name for this build: v2.0.0's name, its size and format made the build's (the original ROM's offset kept); the palette part only
    while the image is colour-indexed"""
    m = TAIL.search(name)
    if not m or ((int(m[2]), int(m[3]), m[4], int(m[5])) == (w, h, fmt.lower(), siz) and (fmt == 'CI' or not m[6])):
        return name
    return '%s_%s_%dx%d_%s%d%s.png' % (name[:m.start()], m[1], w, h, fmt.lower(), siz, '_pal' + m[6] if m[6] and fmt == 'CI' else '')


def view_of(cat, view):
    """the catalogue's reference for a table entry that starts in no asset (schema 3): {"table", "entry"} -> the reference, or None"""
    for r in cat.get('references', []):
        if r.get('asset') is None and r.get('by') == 'table' and r['in'].get('symbol') == view['table'] and r.get('entry') == view['entry']:
            return r
    return None


def join(cat, defs, rom, shipped=None):
    """(records, unavailable, retired): one record per file the tool exports, in the definitions' order; the definitions this catalogue and
    ROM can't serve, with the reason; the retired file names' old definitions where the ROM still holds their bytes"""
    A = {a['id']: a for a in cat['assets']}
    refs = collections.defaultdict(list)
    for r in cat['references']:
        if r['asset'] is not None:
            refs[r['asset']].append(r)
    ship = {a['id']: a for a in shipped['assets']} if shipped else {}
    original = hashlib.sha1(rom).hexdigest() == JP_SHA1
    records, unavailable = [], []

    def palette_of(row, t, a):
        p = row['palette']
        n = p['colours']
        if a and a['id'] in ship and ship[a['id']]['format'].get('bits') != t['siz']:
            n = 16 if t['siz'] == 4 else 256       # a build that changed the image's depth: its palette is read as that depth reads it
        if 'asset' in p:
            P = A.get(p['asset'])
            if not P or P['kind'] != 'palette':
                raise Unavailable('the catalogue has no palette %s' % p['asset'])
            off = p.get('offset', 0)
            if off + 2 * n > hx(P['build']['size']):
                raise Unavailable('palette %s holds fewer than %d colours past +0x%X' % (P['id'], n, off))
            given = p['given']
            if given == 'catalogue default' and a['format'].get('palette') != P['id']:
                raise Unavailable('the catalogue no longer gives it palette %s' % P['id'])
            if given == 'catalogue reference' and not any(x.get('palette') == P['id'] or (isinstance(x.get('palette'), dict) and x['palette'].get('asset') == P['id']
                                                          and hx(x['palette'].get('offset', 0)) == off) for x in refs[a['id']]):
                raise Unavailable('no reference in this catalogue draws it on palette %s' % P['id'])
            t.update(pal=hx(P['build']['rom']) + off, pal_key=hx(P['original']['rom']) + off, palette_asset=P['id'] + ('+0x%X' % off if off else ''), palette_given=given)
        else:
            if not span_ok(rom, p['rom'], 2 * n, p['sha1']):
                raise Unavailable('its palette is not at 0x%X unchanged in this ROM' % p['rom'])
            t.update(pal=p['rom'], pal_key=p['rom'], palette_asset='', palette_given='tool')
        t['pal_n'] = n

    for row in defs['rows'] + defs.get('new_rows', []):
        t = dict(PRESENTATION)
        t.update({k: v for k, v in row.items() if k in PRESENTATION or k in ('file', 'folder')})
        t.update(pal=None, pal_key=None, pal_n=0, palette_asset='', palette_given='', overlaps=[], retired=None, new=bool(row.get('new')), view='')
        d = row['definition']
        try:
            if 'supplement' in d:
                s = d['supplement']
                if not span_ok(rom, s['rom'], s['row_bytes'] * s['h'], s['sha1']):
                    raise Unavailable('not found unchanged at its original offset 0x%X in this ROM' % s['rom'])
                t.update(rom=s['rom'], key=s['rom'], fmt=s['fmt'], siz=s['siz'], w=s['w'], h=s['h'], rb=s['row_bytes'], asset='', definition='supplement',
                         evidence=s['evidence'], overlaps=s.get('overlaps', []), ram=row.get('ram', 0) if original else 0)
            elif 'view' in d:
                # a table entry that starts in no catalogued asset (schema 3, a parallel table's or a record's view): where it starts and the size the
                # code draws it at, from the catalogue's reference; its bytes are those of the assets it reaches
                v, w = view_of(cat, d['view']), view_of(shipped, d['view']) if shipped else None
                if v is None or not v['start'].get('rom'):
                    raise Unavailable('the catalogue has no view %s[%d]' % (d['view']['table'], d['view']['entry']))
                dr, w = v['drawn'], w or v
                t.update(rom=hx(v['start']['rom']), key=hx(w['start']['rom']), fmt=dr['fmt'], siz=dr['bits'], w=dr['width'], h=dr['height'],
                         rb=row_bytes_of(dr['width'], dr['bits']), asset='', view='%s[%d]' % (d['view']['table'], d['view']['entry']),
                         definition="catalogue: a table entry at the size the code draws it", overlaps=list(v.get('reaches', [])),
                         evidence="%s[%d] (%s) starts at %s and is drawn at the size its table or record gives" % (d['view']['table'], d['view']['entry'],
                                                                                                         v['in']['file'], v['start']['symbol']))
                vram, base = hx(v['start'].get('vram') or 0), hx(w['start'].get('vram') or 0)
                t['ram'] = 0 if not row.get('ram') else row['ram'] if vram == base else vram if base and row['ram'] == base else 0
            else:
                a = A.get(d['asset'])
                if not a or a['kind'] != 'texture':
                    raise Unavailable('the catalogue has no texture %s' % d['asset'])
                f, use, off = a['format'], d['use'], 0
                f0 = ship[a['id']]['format'] if a['id'] in ship else f
                if use in ('window',) or 'fmt_as' in d:
                    # the tool's own readings were made for the image as the original build stores it
                    if (f.get('fmt'), f.get('bits'), f.get('row_bytes')) != (f0.get('fmt'), f0.get('bits'), f0.get('row_bytes')):
                        raise Unavailable('its image changed format in this build, so the tool\'s reading of it no longer applies')
                if use == 'stored':
                    if not f.get('width'):
                        raise Unavailable('%s has no stored size in this catalogue' % a['id'])
                    fmt = d.get('fmt_as', f['fmt'])
                    t.update(fmt=fmt, siz=f['bits'], w=f['width'], h=f['height'], rb=f['row_bytes'],
                             definition='catalogue: stored' if 'fmt_as' not in d else 'tool: the stored image read as %s%d' % (fmt, f['bits']))
                elif use == 'drawn':
                    off = d['offset']
                    want = (d['fmt'], d['siz'], d['w'], d['h'], d['row_bytes'])
                    if not any(hx(x['offset']) == off and ((x.get('drawn') or {}).get('fmt'), (x.get('drawn') or {}).get('bits'), (x.get('drawn') or {}).get('width'),
                               (x.get('drawn') or {}).get('height'), x.get('row_bytes')) == want for x in refs[a['id']]):
                        raise Unavailable('no reference in this catalogue draws its %s%d %dx%d window at +0x%X' % (d['fmt'], d['siz'], d['w'], d['h'], off))
                    t.update(fmt=d['fmt'], siz=d['siz'], w=d['w'], h=d['h'], rb=d['row_bytes'], definition='catalogue: a drawn window')
                elif use == 'window':
                    # the top-left w x h of the stored image, or from its row "row" down (a frame of a strip the code steps through)
                    first = d.get('row', 0)
                    if not f.get('width') or d['w'] > f['width'] or first + d['h'] > f['height']:
                        raise Unavailable('its %dx%d window no longer fits %s' % (d['w'], d['h'], a['id']))
                    off = first * f['row_bytes']
                    t.update(fmt=f['fmt'], siz=f['bits'], w=d['w'], h=d['h'], rb=f['row_bytes'], definition='tool: a window of the stored image')
                else:
                    raise Unavailable('unknown definition %r' % use)
                t.update(rom=hx(a['build']['rom']) + off, key=hx(a['original']['rom']) + off, asset=a['id'], evidence=d.get('evidence', ''))
                # RAM is v2.0.0's runtime address, where the game has the bytes when it draws them. Where that is the asset's link address, it moves
                # with the build's; where the code copies the bytes elsewhere (the sky, the font, the item icons), a build that moves them leaves it
                # unknown, so it is left out. New rows have none, as v2.0.0's own item icons had none.
                vram = hx(a['build'].get('vram') or 0)
                base = hx(ship[a['id']]['build'].get('vram') or 0) if a['id'] in ship else 0
                if not row.get('ram'):
                    t['ram'] = 0
                elif vram == base:
                    t['ram'] = row['ram']
                elif base and row['ram'] == base + off:
                    t['ram'] = vram + off
                else:
                    t['ram'] = 0
            if t['rom'] + t['rb'] * t['h'] > len(rom):
                raise Unavailable('it runs past the end of this ROM')
            t['stride'] = t['rb'] if t['rb'] != row_bytes_of(t['w'], t['siz']) else 0
            if t['fmt'] == 'CI':
                if 'palette' in row:
                    palette_of(row, t, A.get(d.get('asset')) if 'asset' in d else None)
                else:       # a build that made the image colour-indexed: the catalogue's own palette
                    P = A.get(A[d['asset']]['format'].get('palette')) if 'asset' in d else None
                    if not P or P['kind'] != 'palette':
                        raise Unavailable('it is colour-indexed in this build, and the catalogue gives it no palette')
                    n = 16 if t['siz'] == 4 else P['format'].get('colours', 256)
                    palette_of(dict(palette=dict(asset=P['id'], given='catalogue default', colours=n)), t, A[d['asset']])
            elif 'palette' in row and row['palette'].get('given') != 'catalogue default':
                raise Unavailable('its image is not colour-indexed in this build, so this palette variant has nothing to show')
            t['file'] = rename(t['file'], t['w'], t['h'], t['fmt'], t['siz'])
        except Unavailable as e:
            unavailable.append((row['folder'] + '/' + row['file'], str(e)))
            continue
        records.append(t)

    retired = []
    for r in defs.get('retired', []):
        o = r['definition']
        n = (o['stride'] or row_bytes_of(o['w'], o['siz'])) * o['h']
        if not span_ok(rom, o['rom'], n, o['sha1']) or (o['pal'] >= 0 and not span_ok(rom, o['pal'], 2 * o['pal_n'], o['pal_sha1'])):
            continue
        t = dict(PRESENTATION, file=r['file'], folder=r['folder'], rom=o['rom'], key=o['rom'], fmt=o['fmt'], siz=o['siz'], w=o['w'], h=o['h'],
                 rb=o['stride'] or row_bytes_of(o['w'], o['siz']), stride=o['stride'], pal=o['pal'] if o['pal'] >= 0 else None, pal_key=o['pal'] if o['pal'] >= 0 else None,
                 pal_n=o['pal_n'], clear0=o['clear0'], pal_src=o.get('pal_src', ''), asset='', definition='retired', retired=r['why'], writable=r.get('writable_bytes'), overlaps=[], ram=0,
                 palette_asset='', palette_given='', replaced_by=r.get('replaced_by', ''))
        retired.append(t)
    return records, unavailable, retired


def load(rom, catalogue=None):
    """(catalogue, build, records, unavailable, retired) for this ROM: the shipped catalogue for the original ROM, or the one given"""
    shipped = read_data(find_data('catalogue_jp.js'))
    defs = read_data(find_data('texture_defs.js'))
    cat = read_data(catalogue) if isinstance(catalogue, str) else (catalogue or shipped)
    check_catalogue(cat)
    if catalogue is None and hashlib.sha1(rom).hexdigest() != JP_SHA1:
        raise CatalogueError('This is not the original Japanese ROM (its SHA-1 is %s). For a ROM a decomp build wrote, give the catalogue that build wrote '
                             '(build/eltail.jp.catalogue.json) with --catalogue. A ROM this tool built, or a patched ROM, is not a starting point.'
                             % hashlib.sha1(rom).hexdigest())
    build = check_rom(cat, rom)
    build['fingerprint'] = fingerprint(cat)
    build['schema'] = cat['schema']
    records, unavailable, retired = join(cat, defs, rom, shipped)
    tool_bad = [u for u in unavailable if 'not found unchanged at its original offset' in u[1]]
    # only with the catalogue the tool ships: a decomp build's own catalogue may describe a build that changed bytes no asset holds, and then
    # those textures are left out as that build's (docs/TECHNICAL.md)
    if build['original_layout'] and build['kind'] != 'original' and tool_bad and cat.get('trimmed'):
        raise CatalogueError('This ROM is not the original Japanese ROM (its SHA-1 is %s). The catalogue describes the original layout, and %d of the '
                             'textures the tool defines itself hold other bytes in this ROM (first %s). A ROM this tool built, or a patched ROM, is not a '
                             'starting point: open the original, or a decomp build with the catalogue it wrote.' % (build['sha1'], len(tool_bad), tool_bad[0][0]))
    return cat, build, records, unavailable, retired


# ---------------------------------------------------------------- pictures
def c5(v):
    return v * 255 // 31


def pal5551(rom, o, n):
    out = []
    for i in range(n):
        v = rom[o + 2 * i] << 8 | rom[o + 2 * i + 1]
        out.append((c5(v >> 11 & 31), c5(v >> 6 & 31), c5(v >> 1 & 31), 255 if v & 1 else 0))
    return out


def palette_rgba(rom, t):
    """the colours a colour-indexed texture is shown in: its palette, colour 0 transparent where the game draws it so"""
    if t['pal'] is None:
        return [(c * 255 // (t['pal_n'] - 1),) * 3 + (255,) for c in range(t['pal_n'])]
    P = pal5551(rom, t['pal'], t['pal_n'])
    if t['clear0']:
        P[0] = P[0][:3] + (0,)
    return P


def raw(rom, t):
    return rom[t['rom']:t['rom'] + t['rb'] * t['h']]


def indices(rom, t):
    """a colour-indexed texture's texels"""
    w, h, row, o = t['w'], t['h'], t['rb'], t['rom']
    out = []
    for y in range(h):
        d = rom[o + y * row:o + (y + 1) * row]
        out += [n for b in d for n in (b >> 4, b & 15)][:w] if t['siz'] == 4 else list(d[:w])
    return out


def decode(rom, t):
    """the texture as it is shown: RGBA texels, w x h (the formulas of v2.0.0's export, unchanged)"""
    w, h, fmt, siz, row, o = t['w'], t['h'], t['fmt'], t['siz'], t['rb'], t['rom']
    if fmt == 'CI':
        P = palette_rgba(rom, t)
        return [P[i] for i in indices(rom, t)]
    px = []
    for y in range(h):
        d = rom[o + y * row:o + (y + 1) * row]
        if siz == 4:
            v = [n for b in d for n in (b >> 4, b & 15)][:w]
            px += [(x * 17, x * 17, x * 17, 255) for x in v] if fmt == 'I' else [((x >> 1) * 255 // 7,) * 3 + (255 if x & 1 else 0,) for x in v]
        elif siz == 8:
            px += [(x, x, x, 255) for x in d[:w]] if fmt == 'I' else [((x >> 4) * 17,) * 3 + ((x & 15) * 17,) for x in d[:w]]
        elif siz == 16:
            for x in range(w):
                a, b = d[2 * x], d[2 * x + 1]
                if fmt == 'RGBA':
                    v = a << 8 | b
                    px.append((c5(v >> 11 & 31), c5(v >> 6 & 31), c5(v >> 1 & 31), 255 if v & 1 else 0))
                else:
                    px.append((a, a, a, b))
        else:
            px += [tuple(d[4 * x:4 * x + 4]) for x in range(w)]
    if t['opaque']:
        px = [c[:3] + (255,) for c in px]
    return px


def picture(rom, t):
    """the PIL image the export writes: a palette image for colour-indexed textures, RGBA for the rest"""
    from PIL import Image
    if t['fmt'] == 'CI':
        im = Image.new('P', (t['w'], t['h']))
        P = palette_rgba(rom, t)
        im.putpalette([c for p in P for c in p[:3]])
        im.putdata(indices(rom, t))
        im.info['transparency'] = bytes(p[3] for p in P)
        return im
    im = Image.new('RGBA', (t['w'], t['h']))
    im.putdata(decode(rom, t))
    return im


def save_picture(im, path, t):
    if t['fmt'] == 'CI':
        im.save(path, transparency=im.info['transparency'], bits=4 if t['siz'] == 4 else 8)
    else:
        im.save(path)


def stored_alpha(rom, t):
    """(texels with the stored alpha bit 0, texels) for RGBA16; None otherwise"""
    if (t['fmt'], t['siz']) != ('RGBA', 16):
        return None
    clear = 0
    for y in range(t['h']):
        o = t['rom'] + y * t['rb']
        clear += sum(1 for x in range(t['w']) if not rom[o + 2 * x + 1] & 1)
    return clear, t['w'] * t['h']


# ---------------------------------------------------------------- the manifest
def manifest_row(rom, t):
    r = raw(rom, t)
    sa = stored_alpha(rom, t)
    shown = []
    if t['opaque']:
        shown.append('opaque, as drawn; import keeps the stored alpha bits')
    if t['clear0']:
        shown.append('colour 0 transparent, as drawn')
    return ['0x%06X' % t['key'], t['file'], t['folder'], t['name'], t['name_source'], '0x%06X' % t['rom'], '0x%08X' % t['ram'] if t['ram'] else '',
            '%s%d' % (t['fmt'], t['siz']), t['w'], t['h'], t['rb'], len(r), '0x%06X' % t['pal'] if t['pal'] is not None else '',
            t['pal_src'] or ('none found' if t['fmt'] == 'CI' else ''), hashlib.md5(r).hexdigest(), t['users'], t['also'], t['rm'], t['source'], t['note'],
            t['asset'] or t.get('view') or 'supplement', t['definition'] + ('; palette: the tool\'s' if t['palette_given'] == 'tool' and t['asset'] else ''), t['palette_asset'],
            ('all %d 0' % sa[1] if sa[0] == sa[1] else '%d of %d 0' % sa) if sa and sa[0] else '', '; '.join(shown)]


def manifest(rom, records):
    f = io.StringIO()
    c = csv.writer(f)
    c.writerow(MANIFEST_HEAD)
    for t in records:
        c.writerow(manifest_row(rom, t))
    return f.getvalue()


def rom_json(build):
    return json.dumps(dict(rom='the original Japanese ROM' if build['kind'] == 'original' else 'a modified build', sha1=build['sha1'],
                           ids_are_offsets_in='the original Japanese ROM', original_rom_sha1=JP_SHA1,
                           catalogue=dict(schema=build['schema'], fingerprint=build['fingerprint'], assets=build['assets'], moved=build['moved'], changed=build['changed'])), indent=1)


def swatches(rom, cat, defs):
    """(file name, colours) for the palette blocks the export draws as swatches"""
    A = {a['id']: a for a in cat['assets']}
    out = []
    for s in defs['swatches']:
        if 'asset' in s:
            P = A.get(s['asset'])
            if not P:
                continue
            o, key = hx(P['build']['rom']) + s['offset'], hx(P['original']['rom']) + s['offset']
        elif 'block' in s:
            # a palette inside a block of the catalogue's records (schema 3: the sky's day palettes, the rotating palette), where this
            # build put the block, while its bytes are the ones the catalogue says
            B = next((b for b in cat.get('blocks', []) if b['segment'] == s['block']), None)
            if not B or s['offset'] + 2 * s['colours'] > hx(B['build']['size']) or not span_ok(rom, hx(B['build']['rom']), hx(B['build']['size']), B['build']['sha1']):
                continue
            o, key = hx(B['build']['rom']) + s['offset'], hx(B['original']['rom']) + s['offset']
        elif span_ok(rom, s['rom'], 2 * s['colours'], s['sha1']):
            o = key = s['rom']
        else:
            continue
        out.append(('%s_%06X.png' % (s['name'], key), pal5551(rom, o, s['colours'])))
    return out
