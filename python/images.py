"""The game's textures and palettes as files, and edited files back into a new copy of the ROM: the page's app/images.js and app/colours.js in Python,
with the same rules and the same words (tests/test_images.py compares them).

Every file is one of the decompilation's: a texture or palette that it keeps as an image, at the same path under assets/ and with the same content (size,
bit depth, colour type, palette and pixels) as its ./configure writes. An edited file is read back by the rules of the decompilation's
tools/image_converter.py. What exists comes from the catalogue: the one this application comes with (app/catalogue.js), or the one a build of the
decompilation wrote for its ROM. Whom a file belongs to comes from the catalogue's index (game_index.py). docs/TECHNICAL.md has the whole of it.
"""
import hashlib, json, math, os, re

import game_index as GI
import png_files

JP_SHA1 = '4161b5c100ec82b0241b20ca8f81366e23564ccb'
SCHEMA = 3
HERE = os.path.dirname(os.path.abspath(__file__))
# the decompilation's image formats as its file names write them (tex_00.rgba16.png), and as the catalogue does
FORMATS = {'rgba16': ('RGBA', 16), 'ia4': ('IA', 4), 'i4': ('I', 4), 'i8': ('I', 8), 'ci4': ('CI', 4), 'ci8': ('CI', 8)}
# how Texture Tool 1 and 2 named an exported texture: by its place in the original ROM
OLD_NAME = re.compile(r'_[0-9A-F]{6}_\d+x\d+_[a-z]+\d+(?:_pal[0-9A-F]{6})?\.png$')
MANIFEST_HEAD = ['path', 'identity', 'kind', 'format', 'width', 'height', 'palette', 'rom', 'used_by']
COLOURS_FILE, COLOURS_FORMAT = 'colours.json', 1
KEY = re.compile(r'(asset-\d{5}):(\d+)')
hx = lambda v: int(v, 16) if isinstance(v, str) else v
# a load of the original game that reads past a picture's end, as a build reports it once the bytes there changed
PAST_READ = re.compile(r"(asset-[0-9]{5}): (\S+) \(command [0-9]+\) reads 0x([0-9A-F]+) bytes past its end, and they are no longer the original ROM's: "
                       r"what follows it changed or moved, so that load draws something else")


class CatalogueError(Exception):
    """the catalogue can't be used, or doesn't describe this ROM"""


class Refused(Exception):
    """this file cannot be used; the text says why"""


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
    """a catalogue: plain JSON, or JSON in a script for the page (globalThis.NAME = {...};)"""
    try:
        with open(path, encoding='utf-8') as f:
            text = f.read()
    except OSError as e:
        raise CatalogueError('Could not read "%s": %s.' % (path, e.strerror or e))
    except UnicodeDecodeError:
        raise CatalogueError('%s is not a catalogue this application can read.' % os.path.basename(path))
    if not text.lstrip().startswith('{') and '{' in text:
        text = text[text.index('{'):text.rindex('}') + 1]
    try:
        return json.loads(text)
    except ValueError:
        raise CatalogueError('%s is not a catalogue this application can read.' % os.path.basename(path))


def shipped_catalogue():
    """the catalogue this application comes with, in the page's app folder beside this one"""
    p = os.path.join(os.path.dirname(HERE), 'app', 'catalogue.js')
    if not os.path.exists(p):
        raise SystemExit('app/catalogue.js is missing: it comes with the application, in its app folder. Nothing was written.')
    return read_data(p)


# ---------------------------------------------------------------- the catalogue and the ROM
def past_reads(problems, shipped):
    """(the problems that are loads of the original game reading past a picture into bytes this build changed, all others)"""
    known = {(p['asset'], p['symbol'], p['bytes']) for p in shipped.get('past_reads', [])}
    ours, others = [], []
    for text in problems:
        m = PAST_READ.fullmatch(text) if isinstance(text, str) else None
        if m and (m[1], m[2], int(m[3], 16)) in known:
            ours.append(dict(asset=m[1], symbol=m[2], bytes=int(m[3], 16)))
        else:
            others.append(text)
    return ours, others


def past_read_text(p, index):
    over = index.files.get(p['asset'])
    who = [e for f in index.files.values() for r in f.get('read_past_by') or [] if r['symbol'] == p['symbol'] for e in index.owners(r['file'])]
    return 'The game\'s display list %s reads %d bytes past the end of %s, and your build changed what lies there: the change shows wherever that list draws%s.' % (
        p['symbol'], p['bytes'], over['path'][len('assets/'):] if over else p['asset'], ' (%s)' % GI.listed([index.label(e) for e in who]) if who else '')


def check_index(cat):
    """the catalogue's index, as far as this reads it (the page checks the same, with the same words)"""
    if 'files' not in cat and 'entities' not in cat:
        raise CatalogueError('This catalogue has no index of the game\'s files: a build of version 1.0 of the decompilation, or later, writes one.')
    is_int = lambda v: type(v) is int
    is_str = lambda v: isinstance(v, str)
    listed = lambda v, ok: v is None or isinstance(v, list) and all(ok(x) for x in v)
    where = lambda v: v is None or isinstance(v, dict) and all(is_str(v.get(k)) and re.fullmatch(r'0x[0-9A-Fa-f]+', v[k]) for k in ('rom', 'size'))
    path = lambda v: is_str(v) and re.fullmatch(r'assets/[^\\:]+', v) and not any(p in ('', '.', '..') for p in v.split('/'))

    def bad(what):
        raise CatalogueError('This catalogue is damaged: its index of the game%s.' % what)

    if not all(isinstance(cat.get(k), list) and cat[k] for k in ('files', 'entities')):
        bad(' is empty')
    for i, f in enumerate(cat['files'], 1):
        if not (isinstance(f, dict) and is_str(f.get('id')) and path(f.get('path')) and is_str(f.get('kind')) and all(listed(f.get(k), is_str) for k in ('belongs_to', 'used_by', 'drawn_also'))
                and all(listed(f.get(k), lambda c: isinstance(c, dict) and is_str(c.get('symbol'))) for k in ('code', 'loaded_by'))
                and listed(f.get('read_past_by'), lambda r: isinstance(r, dict) and all(is_str(r.get(k)) for k in ('symbol', 'file', 'past_the_end_of')) and is_int(r.get('bytes')))
                and where(f.get('original')) and where(f.get('build'))):
            bad(', file %d' % i)
    for i, e in enumerate(cat['entities'], 1):
        if not (isinstance(e, dict) and is_str(e.get('kind')) and (is_str(e.get('id')) or is_str(e.get('told_by'))) and all(e.get(k) is None or isinstance(e[k], dict) for k in ('name', 'game'))
                and (e.get('folder') is None or path(e['folder']))
                and (e['kind'] not in ('monster', 'boss', 'item', 'map') or isinstance(e.get('game'), dict) and is_int(e['game'].get('number')) and (e['kind'] != 'monster' or is_int(e['game'].get('set'))))
                and listed(e.get('models'), lambda m: isinstance(m, dict) and isinstance(m.get('animations'), list) and all(isinstance(a, dict) and is_int(a.get('number')) for a in m['animations']))
                and all(listed(e.get(k), lambda p: isinstance(p, dict) and is_str(p.get('room'))) for k in ('placed', 'met_in')) and listed(e.get('places'), lambda p: isinstance(p, dict))):
            bad(', thing %d' % i)


def check_catalogue(cat, shipped):
    """the catalogue's own checks. Returns the original game's own reads past a picture that the build reports: they are no fault. Anything else it
    reports is, and the catalogue is not used"""
    if not isinstance(cat, dict) or 'schema' not in cat or 'assets' not in cat:
        raise CatalogueError('This is not an asset catalogue: it has no schema or assets.')
    if cat['schema'] != SCHEMA:
        raise CatalogueError('This catalogue has schema %s; this version reads schema %d, which version 1.0 of the decompilation writes.' % (cat['schema'], SCHEMA))
    if cat.get('original_rom_sha1') != JP_SHA1:
        raise CatalogueError('This catalogue is of another ROM (its original ROM has SHA-1 %s): this application is for Eltale Monsters (Japan).' % cat.get('original_rom_sha1'))
    if cat.get('problems') is not None and not isinstance(cat['problems'], list):
        raise CatalogueError('This catalogue is damaged: its list of problems.')
    known, others = past_reads(cat['problems'], shipped) if cat.get('problems') else ([], [])
    if others:
        raise CatalogueError('The build that wrote this catalogue reported %d problem(s), so it is not used. The first: %s' % (len(others), others[0]))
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
    # the bytes that a list or table reads and no asset holds, each range with its hash (the decompilation's catalogue, `unheld`)
    for r in cat['references']:
        un = r.get('unheld') if isinstance(r, dict) else None
        if not isinstance(r, dict) or un is not None and not (isinstance(un, list) and all(isinstance(u, dict) and all(isinstance(u.get(k), str) for k in ('rom', 'size', 'sha1')) for u in un)):
            raise CatalogueError('This catalogue is damaged: a reference of %s.' % (r.get('asset') if isinstance(r, dict) else '?'))
    check_index(cat)
    return known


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
    """which build this ROM is, by the catalogue: every asset's bytes where its build layer says, with its hash. Returns {kind: original | modified, ...};
    raises CatalogueError with what is wrong otherwise"""
    sha = hashlib.sha1(rom).hexdigest()
    bad = [a for a in cat['assets'] if not span_ok(rom, hx(a['build']['rom']), hx(a['build']['size']), a['build']['sha1'])]
    # the bytes that lists and tables read beyond the assets, each range once, by its hash, so that a ROM changed only there is told apart too
    spans, seen = [], set()
    for r in cat['references']:
        for u in r.get('unheld') or []:
            if (u['rom'], u['size'], u['sha1']) not in seen:
                seen.add((u['rom'], u['size'], u['sha1']))
                spans.append(u)
    ubad = [u for u in spans if not span_ok(rom, hx(u['rom']), hx(u['size']), u['sha1'])]
    moved = sum(1 for a in cat['assets'] if a['build'].get('moved'))
    changed = sum(1 for a in cat['assets'] if a['build'].get('changed'))
    original_layout = not moved and not changed and all(a['build']['rom'] == a['original']['rom'] and a['build']['sha1'] == a['original']['sha1'] for a in cat['assets'])
    if not bad and not ubad:
        return dict(kind='original' if sha == JP_SHA1 else 'modified', moved=moved, changed=changed, assets=len(cat['assets']), sha1=sha, original_layout=original_layout)
    first = ', '.join((['%s at 0x%X' % (a['id'], hx(a['build']['rom'])) for a in bad] + ['bytes at 0x%X' % hx(u['rom']) for u in ubad])[:3])
    both = ('%d of its %d assets and %d of the %d byte ranges that lists read beyond them' % (len(bad), len(cat['assets']), len(ubad), len(spans)) if ubad
            else '%d of its %d assets' % (len(bad), len(cat['assets'])))
    if sha == JP_SHA1:
        raise CatalogueError('This is the original Japanese ROM, but the catalogue describes a modified build: %s differ in this ROM (first %s). '
                             'Open the ROM that build wrote.' % (both, first))
    if original_layout:
        raise CatalogueError('This ROM is not the original Japanese ROM (its SHA-1 is %s), and %s hold other bytes in it (first %s). A ROM this application '
                             'built, or a patched ROM, is not a starting point: open the original ROM, or a ROM built from the decompilation with the catalogue its build wrote.'
                             % (sha, both, first))
    raise CatalogueError('This catalogue does not describe this ROM: %s are not where it says, or hold other bytes (first %s). '
                         'Open the ROM the same build wrote, or load the catalogue that build wrote.' % (both, first))


# ---------------------------------------------------------------- the files
def files(cat, shipped, index, rom_size):
    """(records, unavailable): one record per texture or palette that the decompilation keeps as an image, at its path in this catalogue's index; what
    cannot be a file here, with why (the page's files)"""
    A = {a['id']: a for a in cat['assets']}
    ship = {a['id']: a for a in shipped['assets']}
    records, unavailable = [], []
    for a in cat['assets']:
        f = index.files.get(a['id'])
        if not f or not f['path'].endswith('.png'):
            continue                    # a palette kept in records is changed there, as text
        path, fmt = f['path'], a['format']
        m = re.search(r'\.([a-z0-9]+)\.png$', path)
        conv = m[1] if m else None
        t = dict(id=a['id'], kind=a['kind'], path=path, file=path.rpartition('/')[2], folder=index.folder(a['id']), conv=conv, rom=hx(a['build']['rom']),
                 size=hx(a['build']['size']), users=index.used_by(a['id']), palette='')
        try:
            if conv not in FORMATS:
                raise Refused('its file name gives no format this application reads (%s)' % conv)
            F, bits = FORMATS[conv]
            if a['kind'] == 'palette':
                s = fmt if fmt.get('width') else ship[a['id']]['format'] if a['id'] in ship and ship[a['id']]['format'].get('colours') == fmt.get('colours') else None
                if not s or not s.get('width'):
                    raise Refused('the catalogue does not give the shape of its image')
                if conv != 'rgba16' or s['width'] * s['height'] != fmt.get('colours') or t['size'] != 2 * fmt['colours']:
                    raise Refused('its image does not hold its colours')
                t.update(fmt='RGBA', siz=16, w=s['width'], h=s['height'], colours=fmt['colours'])
            else:
                if fmt.get('fmt') != F or fmt.get('bits') != bits:
                    raise Refused('the catalogue stores it as %s%s, its file name says %s' % (fmt.get('fmt'), fmt.get('bits'), conv))
                if not fmt.get('width') or fmt.get('row_bytes') != -(-fmt['width'] * bits // 8) or t['size'] != fmt['row_bytes'] * fmt['height']:
                    raise Refused('its stored size is not its image\'s')
                t.update(fmt=F, siz=bits, w=fmt['width'], h=fmt['height'])
                if F == 'CI':
                    P, n = A.get(fmt.get('palette')), 16 if bits == 4 else 256
                    if not P or P['kind'] != 'palette':
                        raise Refused('the catalogue gives it no palette')
                    if hx(P['build']['size']) < 2 * n:
                        raise Refused('its palette %s holds fewer than %d colours' % (P['id'], n))
                    t.update(pal=hx(P['build']['rom']), pal_n=n, palette=P['id'])
            if t['rom'] + t['size'] > rom_size:
                raise Refused('it runs past the end of this ROM')
        except Refused as e:
            unavailable.append((path, str(e)))
            continue
        records.append(t)
    records.sort(key=lambda t: t['path'])
    return records, unavailable


class Opened:
    """a ROM opened with its catalogue: the build, its files, its index and its colours"""

    def __init__(self, rom, catalogue=None):
        shipped = shipped_catalogue()
        cat = read_data(catalogue) if catalogue else shipped
        known = check_catalogue(cat, shipped)
        sha = hashlib.sha1(rom).hexdigest()
        if not catalogue and sha != JP_SHA1:
            raise CatalogueError('This is not the original Japanese ROM (its SHA-1 is %s). For a ROM you built from the decompilation, give the catalogue your '
                                 'build wrote (build/eltail.jp.catalogue.json) with --catalogue. A ROM this application built, or a patched ROM, is not a starting point.' % sha)
        self.rom, self.cat = rom, cat
        self.build = check_rom(cat, rom)
        self.build.update(fingerprint=fingerprint(cat), schema=cat['schema'])
        self.index = GI.Index(cat)
        self.warnings = [past_read_text(p, self.index) for p in known]
        self.records, self.unavailable = files(cat, shipped, self.index, len(rom))
        self.by_path = {t['path'][len('assets/'):]: t for t in self.records}
        self.by_id = {t['id']: t for t in self.records}
        self.colours = Colours(rom, self.index)


# ---------------------------------------------------------------- pixels, as the decompilation writes them (splat's n64img)
def up(v, top):
    return math.ceil(255 * (v / top))      # n64img: ceil(0xFF * (v / top)), in this order


def colours5551(data, o, n):
    out = []
    for i in range(n):
        v = data[o + 2 * i] << 8 | data[o + 2 * i + 1]
        out.append((up(v >> 11 & 31, 31), up(v >> 6 & 31, 31), up(v >> 1 & 31, 31), 255 if v & 1 else 0))
    return out


def texels_of(rom, t):
    return rom[t['rom']:t['rom'] + t['size']]


def palette_chunks(rom, t):
    """the PLTE and tRNS a colour-indexed file carries: its palette's colours, every entry, as the decompilation writes them"""
    P = colours5551(rom, t['pal'], t['pal_n'])
    return bytes(v for c in P for v in c[:3]), bytes(c[3] for c in P)


def content(rom, t):
    """the file's content as the decompilation's ./configure writes it: (colour type, samples, plte, trns), 8 bits a sample (the page's content)"""
    n, b = t['w'] * t['h'], texels_of(rom, t)
    nibble = lambda i: b[i >> 1] & 15 if i & 1 else b[i >> 1] >> 4
    if t['fmt'] == 'RGBA':
        return 6, [v for c in colours5551(b, 0, n) for v in c], None, None
    if t['fmt'] == 'CI':
        plte, trns = palette_chunks(rom, t)
        return 3, [b[i] if t['siz'] == 8 else nibble(i) for i in range(n)], plte, trns
    if t['fmt'] == 'IA':
        out = []
        for i in range(n):
            v = nibble(i)
            out += [up(v >> 1, 7), 255 if v & 1 else 0]
        return 4, out, None, None
    return 0, [b[i] if t['siz'] == 8 else up(nibble(i), 15) for i in range(n)], None, None


def file_png(rom, t):
    """the file of t, as the decompilation writes it"""
    ctype, samples, plte, trns = content(rom, t)
    return png_files.write(t['w'], t['h'], ctype, samples, plte, trns)


def read_png(data):
    try:
        return png_files.read(data)
    except png_files.Unreadable as e:
        raise Refused(str(e))


def rgba_of(img):
    """the image's pixels as 8-bit RGBA, as tools/image_converter.py reads them (rgba_pixels), or Refused with its words"""
    n, s = img.w * img.h, img.samples
    if img.depth == 16:
        raise Refused('16-bit samples; save it with 8 bits per sample')
    if img.sbit is not None and min(img.sbit) < 8:
        raise Refused('an sBIT chunk of %s significant bits, which would change what its samples mean; save it with full 8-bit samples and no sBIT chunk'
                      % '/'.join(str(v) for v in img.sbit))
    if img.type == 3:
        entries = len(img.plte) // 3
        out = []
        for i in range(n):
            k = s[i]
            if k >= entries:
                raise Refused('pixel (%d, %d) has index %d, beyond its %d palette entries' % (i % img.w, i // img.w, k, entries))
            out.append((img.plte[3 * k], img.plte[3 * k + 1], img.plte[3 * k + 2], img.trns[k] if img.trns and k < len(img.trns) else 255))
        return out
    if img.depth != 8:
        raise Refused('greyscale with %d bits per sample; save it with 8' % img.depth)
    t = img.trns
    key = ((t[0] << 8 | t[1],) if t and img.type == 0 and len(t) >= 2 else
           (t[0] << 8 | t[1], t[2] << 8 | t[3], t[4] << 8 | t[5]) if t and img.type == 2 and len(t) >= 6 else None)
    if img.type == 0:
        return [(g, g, g, 0 if key and g == key[0] else 255) for g in s]
    if img.type == 4:
        return [(s[2 * i], s[2 * i], s[2 * i], s[2 * i + 1]) for i in range(n)]
    if img.type == 2:
        return [(s[3 * i], s[3 * i + 1], s[3 * i + 2], 0 if key and tuple(s[3 * i:3 * i + 3]) == key else 255) for i in range(n)]
    return [tuple(s[4 * i:4 * i + 4]) for i in range(n)]


# ---------------------------------------------------------------- converting, as tools/image_converter.py does
def intensity(r, g, b):
    """Rec. 709 luma, rounded half to even; a grey pixel is its own value. The products are summed in this order, as there"""
    if r == g == b:
        return r
    return round(0.2126 * r + 0.7152 * g + 0.0722 * b)


TEXEL = {
    'rgba16': lambda r, g, b, a: (r >> 3) << 11 | (g >> 3) << 6 | (b >> 3) << 1 | (1 if a >= 128 else 0),
    'ia4': lambda r, g, b, a: (intensity(r, g, b) >> 5) << 1 | (1 if a > 128 else 0),
    'i4': lambda r, g, b, a: intensity(r, g, b) // 17,
    'i8': lambda r, g, b, a: intensity(r, g, b),
}


def nibbles(v):
    return bytes(v[i] << 4 | v[i + 1] for i in range(0, len(v), 2))


def warnings(conv, px):
    """the warnings image_converter.py gives for a direct format: {words: number of pixels}"""
    out = {}
    partial = sum(1 for p in px if 0 < p[3] < 255)
    coloured = sum(1 for p in px if not p[0] == p[1] == p[2])
    clear = sum(1 for p in px if p[3] < 255)
    if conv in ('rgba16', 'ia4') and partial:
        out['pixels partly transparent: %s keeps one alpha bit, set for alpha %s' % (conv, 'from 128' if conv == 'rgba16' else 'above 128')] = partial
    if conv in ('i8', 'i4', 'ia4') and coloured:
        out['pixels in colour, converted to their luma (0.2126 R + 0.7152 G + 0.0722 B)'] = coloured
    if conv in ('i8', 'i4') and clear:
        out['pixels not opaque: %s stores no alpha, so their transparency is lost' % conv] = clear
    return out


def convert(conv, img):
    """(texels, notes) that image_converter.py writes for this image in this format, or Refused with its words"""
    if conv in ('ia4', 'i4', 'ci4') and img.w % 2:
        raise Refused('%d pixels wide; %s puts two texels in a byte, so the width must be even' % (img.w, conv))
    if conv in ('ci4', 'ci8'):
        if img.type != 3:
            raise Refused('not a palette image; %s takes its texels from the palette indices' % conv)
        if conv == 'ci8':
            return bytes(img.samples), {}
        for i, v in enumerate(img.samples):
            if v > 15:
                raise Refused('pixel (%d, %d) has index %d; ci4 holds 0 to 15' % (i % img.w, i // img.w, v))
        return nibbles(img.samples), {}
    px = rgba_of(img)
    v = [TEXEL[conv](*p) for p in px]
    if conv == 'rgba16':
        texels = b''.join(x.to_bytes(2, 'big') for x in v)
    elif conv == 'i8':
        texels = bytes(v)
    else:
        texels = nibbles(v)
    return texels, warnings(conv, px)


# ---------------------------------------------------------------- the export
def csv_cell(v):
    s = str(v)
    return '"' + s.replace('"', '""') + '"' if re.search(r'[",\r\n]', s) else s


def manifest(opened):
    """manifest.csv: every file, what it is and who uses it, the same bytes the page writes"""
    lines = [','.join(MANIFEST_HEAD)]
    for t in opened.records:
        p = opened.by_id.get(t['palette']) if t['palette'] else None
        lines.append(','.join(csv_cell(v) for v in (t['path'], t['id'], t['kind'], t['conv'], t['w'], t['h'], p['path'] if p else t['palette'],
                                                    '0x%06X' % t['rom'], t['users'])))
    return '\r\n'.join(lines) + '\r\n'


# ---------------------------------------------------------------- colours (the page's app/colours.js)
def is_colour(c):
    """three whole numbers from 0 to 255; 16.0 is 16, as in the page, whose JSON has one kind of number"""
    return isinstance(c, list) and len(c) == 3 and all(type(v) in (int, float) and v == int(v) and 0 <= v <= 255 for v in c)


class Colours:
    """the colours the game draws grey textures in, and a person's changes to them, by the list's identity and which colour command of it"""

    def __init__(self, rom, index):
        self.rom, self.index, self.found = rom, index, {}

    def commands(self, f):
        """the colour commands of a list, in its order: their places in this ROM"""
        if f['id'] not in self.found:
            o, n = hx(f['build']['rom']), hx(f['build']['size'])
            self.found[f['id']] = [o + i for i in range(0, n - 7, 8) if self.rom[o + i] == 0xFA and self.rom[o + i + 1] == 0]
        return self.found[f['id']]

    def at(self, place):
        return list(self.rom[place + 4:place + 7])

    @staticmethod
    def name(f):
        return f['path'][len('assets/'):] if f['path'].startswith('assets/') else f['path']

    def place(self, key):
        """(list, n, place, now) of a key's command in this ROM; raises ValueError, saying why, where there is none"""
        m = KEY.fullmatch(key)
        f = m and self.index.files.get(m[1])
        if not m:
            raise ValueError('%s doesn\u2019t name a colour' % key)
        if not f or not GI.is_list(f) or not f.get('build'):
            raise ValueError('%s isn\u2019t a display list of this ROM' % m[1])
        found = self.commands(f)
        if int(m[2]) >= len(found):
            raise ValueError('%s has %d colours in this ROM, not %d' % (self.name(f), len(found), int(m[2]) + 1))
        return f, int(m[2]), found[int(m[2])], self.at(found[int(m[2])])

    def read(self, raw):
        """(colours {key: (was, to)}, refused [text]) of colours.json as read (None: there is none)"""
        colours, refused = {}, []
        if raw is None:
            return colours, refused
        if not isinstance(raw, dict):
            return colours, ['%s doesn\u2019t hold a list of colours. Correct it or take it out of the folder' % COLOURS_FILE]
        if raw.get('unreadable'):
            return colours, ['%s can\u2019t be read (%s). Correct it or take it out of the folder' % (COLOURS_FILE, raw['unreadable'])]
        if type(raw.get('format')) not in (int, float) or raw.get('format') != COLOURS_FORMAT or not isinstance(raw.get('colours'), dict):
            return colours, ['%s: its form (%s) is not one this version reads. Take it out of the folder' % (COLOURS_FILE, json.dumps(raw.get('format')))]
        for k, c in raw['colours'].items():
            if not KEY.fullmatch(k) or not isinstance(c, dict) or not is_colour(c.get('was')) or not is_colour(c.get('to')):
                refused.append('%s: %s needs the colour it was and the colour it is to become, each three numbers from 0 to 255' % (COLOURS_FILE, k))
            else:
                colours[k] = ([int(v) for v in c['was']], [int(v) for v in c['to']])
        return colours, refused

    def plan(self, colours):
        """(writes [(key, list, n, place, was, to)], refused [text]): a colour goes only over the one it was made from"""
        writes, refused = [], []
        for key, (was, to) in colours.items():
            try:
                f, n, place, now = self.place(key)
            except ValueError as e:
                refused.append('%s: %s: %s' % (COLOURS_FILE, key, e))
                continue
            if now == to:
                continue                    # this build has it already
            if now != was:
                refused.append('%s: colour %d of %s is %s in this ROM, but the change was made from %s. Take it out and choose the colour again'
                               % (COLOURS_FILE, n + 1, self.name(f), ', '.join(map(str, now)), ', '.join(map(str, was))))
                continue
            writes.append((key, f, n, place, now, to))
        return writes, refused


def no_constant(name):
    """NaN and Infinity, which JSON doesn't have (Python reads them; the page doesn't)"""
    raise ValueError('%s is not a number JSON has' % name)


def read_colours(path):
    """colours.json as JSON, None where there is none or it is empty, {'unreadable': why} where it can't be read: as the page reads it"""
    if not os.path.exists(path):
        return None
    try:
        with open(path, encoding='utf-8-sig') as f:
            text = f.read()
        return json.loads(text, parse_constant=no_constant) if text.strip() else None
    except (OSError, ValueError) as e:
        return dict(unreadable=str(getattr(e, 'strerror', None) or e))


# ---------------------------------------------------------------- building a ROM from edited files
def old_file(path):
    """why a file a person may have kept from an earlier version is not read, or None"""
    name = path.replace('\\', '/').rpartition('/')[2]
    if name == 'tints.json':
        return 'colour changes saved by Texture Tool 2, which this version does not read: make them again in the page, which keeps them in colours.json'
    if OLD_NAME.search(name):
        return ('named the way Texture Tool 1 and 2 named textures, by their place in the ROM: this version reads the decompilation\'s file names. '
                'Export again, and make the change in the new file')
    return None


class Importer:
    """the page's Importer: the same rules, the same report"""

    def __init__(self, opened, strict=False, all_copies=False):
        self.o, self.src, self.strict, self.all_copies = opened, opened.rom, strict, all_copies
        self.by_art = {}
        for t in opened.records:
            if t['kind'] == 'texture':
                self.by_art.setdefault(self.art_key(t), []).append(t)

    def art_key(self, t):
        return '%s|%s|%d|%d|%s' % (hashlib.sha1(texels_of(self.src, t)).hexdigest(), t['conv'], t['w'], t['h'], t['palette'])

    def find(self, path):
        """the file a path is: one whose path ends with a catalogued one, from assets/ or from the folder under it"""
        why = old_file(path)
        if why:
            raise Refused(why)
        parts = path.split('/')
        for i in range(len(parts)):
            t = self.o.by_path.get('/'.join(parts[i:]))
            if t:
                return t
        gone = next((u for u in self.o.unavailable if path.endswith(u[0][len('assets/'):])), None)
        if gone:
            raise Refused('this build has no such file: %s' % gone[1])
        raise Refused('no texture or palette of the game has this path: keep the folders the export made, from assets/ down to the file')

    def encode(self, t, img):
        """(changes {ROM offset: byte}, pixels, notes, by_colour): the bytes of the ROM that this file changes"""
        if img.w != t['w'] or img.h != t['h']:
            raise Refused('it is %dx%d; it must stay %dx%d' % (img.w, img.h, t['w'], t['h']))
        old = texels_of(self.src, t)
        if t['kind'] == 'palette':
            if convert('rgba16', img)[0] != old:
                raise Refused('the colours of a palette cannot be changed with this application: keep its file as exported, and change the palette in the decompilation')
            return {}, 0, {}, False
        if t['fmt'] == 'CI':
            texels, notes, by_colour = self.indexed(t, img)
        else:
            (texels, notes), by_colour = convert(t['conv'], img), False
        changes = {t['rom'] + i: v for i, v in enumerate(texels) if v != old[i]}
        if t['siz'] == 4:
            pixels = sum((1 if (a ^ b) >> 4 else 0) + (1 if (a ^ b) & 15 else 0) for a, b in zip(texels, old))
        else:
            per = t['siz'] // 8
            pixels = sum(1 for i in range(0, len(texels), per) if texels[i:i + per] != old[i:i + per])
        return changes, pixels, notes, by_colour

    def indexed(self, t, img):
        """a colour-indexed picture's (texels, notes, by_colour): a palette image carrying its palette as exported gives its indices, as the
        decompilation reads it; any other image is read by its colours (the page's indexed)"""
        plte, trns = palette_chunks(self.src, t)
        if img.type == 3 and bytes(img.plte) == plte and img.trns is not None and bytes(img.trns) == trns:
            return convert(t['conv'], img) + (False,)
        px, n, notes = rgba_of(img), t['w'] * t['h'], {}
        old = content(self.src, t)[1]
        k5 = lambda r, g, b, a: (r >> 3, g >> 3, b >> 3, 1 if a >= 128 else 0)
        slots = [k5(plte[3 * m], plte[3 * m + 1], plte[3 * m + 2], trns[m]) for m in range(t['pal_n'])]
        out = []
        for i in range(n):
            k = k5(*px[i])
            if slots[old[i]] == k:
                out.append(old[i])
                continue
            idx = slots.index(k) if k in slots else -1
            if idx < 0:
                if self.strict:
                    raise Refused('pixel (%d, %d) has a colour that is not in its palette (--strict)' % (i % t['w'], i // t['w']))
                pool = [m for m, s in enumerate(slots) if s[3] == k[3]]
                if not pool:
                    pool = list(range(len(slots)))
                    notes['pixels whose transparency no palette colour has'] = notes.get('pixels whose transparency no palette colour has', 0) + 1
                best = None
                for m in pool:
                    d = (slots[m][0] - k[0]) ** 2 + (slots[m][1] - k[1]) ** 2 + (slots[m][2] - k[2]) ** 2
                    if best is None or d < best:
                        best, idx = d, m
                notes['pixels moved to the nearest palette colour'] = notes.get('pixels moved to the nearest palette colour', 0) + 1
            out.append(idx)
        return (bytes(out) if t['siz'] == 8 else nibbles(out)), notes, True

    def copies(self, t):
        return [o for o in self.by_art[self.art_key(t)] if o is not t] if t['kind'] == 'texture' else []

    def run(self, files, colours=None):
        """files: [(path with / between folders, the file's bytes)]; colours: colours.json as read, or None. Returns (rom, lines) or raises Refused
        with every file it cannot use: anything it cannot use stops the whole build"""
        usable = sorted(((p.replace('\\', '/'), b) for p, b in files), key=lambda f: (f[0].rpartition('/')[0], f[0].rpartition('/')[2]))
        refused, done, writes, seen, read = [], [], {}, {}, 0
        for path, data in usable:
            name = path.rpartition('/')[2]
            if name == 'tints.json':
                refused.append('%s: %s' % (path, old_file(path)))
                continue
            if not name.lower().endswith('.png'):
                continue
            read += 1
            try:
                t = self.find(path)
                if t['path'] in seen:
                    raise Refused('it is the same file as %s: give each file once' % seen[t['path']])
                seen[t['path']] = path
                changes, pixels, notes, by_colour = self.encode(t, read_png(data))
            except Refused as e:
                refused.append('%s: %s' % (path, e))
                continue
            except Exception as e:
                refused.append('%s: could not be read (%s)' % (path, e))
                continue
            if not changes:
                continue
            others = self.copies(t)
            targets = dict(changes)
            if self.all_copies:
                for o in others:
                    targets.update({k - t['rom'] + o['rom']: v for k, v in changes.items()})
            clash = next((k for k, v in targets.items() if k in writes and writes[k][1] != v), None)
            if clash is not None:
                refused.append('%s: writes a different value to ROM 0x%06X than %s' % (path, clash, writes[clash][0]))
                continue
            for k, v in targets.items():
                writes[k] = (t['path'], v)
            done.append(dict(t=t, changes=changes, keys=list(targets), pixels=pixels, notes=notes, by_colour=by_colour, others=others))
        asked, r1 = self.o.colours.read(colours)
        cw, r2 = self.o.colours.plan(asked)
        refused += r1 + r2
        for key, f, n, place, was, to in cw:
            for i, v in enumerate(to):
                writes[place + 4 + i] = (COLOURS_FILE, v)
        if not read and not cw and not refused:
            return None, None
        if refused:
            raise Refused('\n'.join(refused))
        rom = bytearray(self.src)
        for k, (_, v) in writes.items():
            rom[k] = v
        crc_changed = False
        if writes:
            import n64crc
            before = bytes(rom[0x10:0x18])
            n64crc.fix(rom)
            crc_changed = bytes(rom[0x10:0x18]) != before
        lines = self.report(done, writes, crc_changed)
        if cw:
            if not done:
                del lines[2:]
            for key, f, n, place, was, to in sorted(cw, key=lambda c: c[3]):
                lines.append('colour %d of %s (ROM 0x%06X): %s -> %s' % (n + 1, Colours.name(f), place, ', '.join(map(str, was)), ', '.join(map(str, to))))
                o = self.o.index.owners(f['id'])
                if len(o) > 1:
                    lines.append('  Used by %d: %s. The change shows on all of them.' % (len(o), GI.listed([self.o.index.label(e) for e in o])))
        return bytes(rom), lines

    def report(self, done, writes, crc_changed):
        out = ['%d file(s) changed, %d ROM byte(s) written; the checksum in the ROM header %s.' % (len(done), len(writes), 'was updated' if crc_changed else 'did not need to change'), '']
        index = self.o.index
        for d in done:
            t = d['t']
            out.append('%s  (ROM 0x%06X, %d pixels, %d bytes)' % (t['path'][len('assets/'):], t['rom'], d['pixels'], len(d['changes'])))
            if d['by_colour']:
                out.append('  read by its colours: it is not a palette image with the palette it was exported with, which is the form the decompilation takes')
            for k in sorted(d['notes']):
                out.append('  %s: %d' % (k, d['notes'][k]))
            out += ['  ' + line for line in index.consequences(index.reach(d['keys']), t['id'])]
            if d['others']:
                out.append('  the same picture is also stored as %s: %s' % (', '.join(o['path'][len('assets/'):] for o in d['others']),
                                                                         'changed there too (--all-copies)' if self.all_copies else 'left as it is there (use --all-copies to change it)'))
        if not done:
            out.append('No edited pixels found: the new ROM is identical to the original.')
        return out
