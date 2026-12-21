"""Put edited texture PNGs back into a new copy of the original Japanese ROM. Your ROM file is never changed.

    python import_textures.py MY_FOLDER --rom "my rom.z64" [--out my_mod.z64] [--strict] [--all-copies] [--catalogue CATALOGUE]

See README.md.
"""
import argparse, collections, hashlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import texture_catalogue as TC
import n64crc

try:
    from PIL import Image
except ImportError:
    raise SystemExit('This tool needs Pillow, the Python image library. Install it with:  python -m pip install pillow')

TO5 = lambda v: (v * 31 + 127) // 255


class Refused(Exception):
    """this file cannot be imported"""


def pixels(im):
    return list(im.get_flattened_data()) if hasattr(im, 'get_flattened_data') else list(im.getdata())


def key5(c):
    return TO5(c[0]), TO5(c[1]), TO5(c[2]), 1 if c[3] >= 128 else 0


def tail_of(name):
    m = TC.TAIL.search(name)
    return m and (int(m[1], 16), int(m[2]), int(m[3]), m[4], int(m[5]), m[6])


class Importer:
    def __init__(self, rom, strict=False, all_copies=False, catalogue=None):
        self.src, self.strict, self.all_copies = rom, strict, all_copies
        self.cat, self.build, self.records, self.unavailable, retired = TC.load(rom, catalogue)
        self.by_key = collections.defaultdict(list)
        self.by_md5 = collections.defaultdict(set)
        for t in self.records:
            self.by_key[(t['key'], t['fmt'].lower(), t['siz'])].append(t)
            self.by_md5[(hashlib.md5(TC.raw(rom, t)).hexdigest(), t['fmt'], t['siz'], t['w'], t['h'])].add(t['rom'])
        self.retired = {tail_of(t['file']): t for t in retired}
        self.gone = {}          # a definition this build can't serve, by its file name's tail: to say why, not "no exported texture"
        for name, why in self.unavailable:
            self.gone[tail_of(name.rsplit('/', 1)[-1])] = why
        # every exported file's bytes, to name the other files an edit changes too (a window drawn past its image, rows of one table that overlap)
        self.spans = sorted((t['rom'], t['rom'] + t['rb'] * t['h'], t['folder'] + '/' + t['file']) for t in self.records)

    def record(self, name):
        if name.startswith('en_'):
            raise Refused('its name starts with en_: another tool exported it, and it builds only on the ROM that tool exported')
        k = tail_of(name)
        if not k:
            raise Refused('its name does not end in _<ROM offset>_<W>x<H>_<format>.png, so the tool can\'t tell which texture it replaces')
        if k in self.retired:
            return self.retired[k]
        o, w, h, fmt, siz, pal = k
        rows = self.by_key.get((o, fmt, siz))
        if not rows:
            if k in self.gone:
                raise Refused('this build has no such texture: %s' % self.gone[k])
            raise Refused('no exported texture has this offset and format (0x%06X, %s%d)' % (o, fmt, siz))
        if pal:
            rows = [t for t in rows if t['pal_key'] == int(pal, 16)]
        if len(rows) != 1:
            raise Refused('it doesn\'t match exactly one exported texture: keep the _pal part of its name, which says which palette it is drawn with')
        return rows[0]

    def by_index(self, t, im):
        """a palette PNG whose palette is still the texture's: its indices; else None (it is read by its colours)"""
        if t['fmt'] != 'CI' or im.mode != 'P':
            return None
        want = TC.palette_rgba(self.src, t)
        got = im.getpalette() or []
        tr = im.info.get('transparency')
        alpha = (lambda i: tr[i] if i < len(tr) else 255) if isinstance(tr, (bytes, bytearray)) else (lambda i: 0 if tr == i else 255)
        if len(got) < 3 * len(want) or any(tuple(got[3 * i:3 * i + 3]) != want[i][:3] or alpha(i) != want[i][3] for i in range(len(want))):
            return None
        idx = pixels(im)
        return idx if max(idx) < len(want) else None

    def encode(self, t, im):
        """{ROM offset: new byte} for the texels that changed, plus counts for the report"""
        w, h, fmt, siz = t['w'], t['h'], t['fmt'], t['siz']
        if im.size != (w, h):
            raise Refused('it is %dx%d; it must stay %dx%d' % (im.width, im.height, w, h))
        info = collections.Counter()
        out = {}
        row, rom, base = t['rb'], self.src, t['rom']

        def nibble(y, x, v):
            at = base + y * row + x // 2
            cur = out.get(at, rom[at])
            out[at] = (cur & 0x0F) | v << 4 if x % 2 == 0 else (cur & 0xF0) | v

        idx = self.by_index(t, im)
        if idx is not None:
            old = TC.indices(rom, t)
            for i, (a, b) in enumerate(zip(old, idx)):
                if a != b:
                    y, x = divmod(i, w)
                    if siz == 8:
                        out[base + y * row + x] = b
                    else:
                        nibble(y, x, b)
                    info['texels'] += 1
            return self.finish(t, out, info)
        new = pixels(im.convert('RGBA'))
        old = TC.decode(rom, t)
        if new == old:
            return out, info
        slots = None
        if fmt == 'CI':
            if t['pal'] is None:
                raise Refused('its palette is not known, so colours cannot be matched')
            slots = [(TO5(c[0]), TO5(c[1]), TO5(c[2]), 1 if c[3] else 0) for c in TC.palette_rgba(rom, t)]
        for i, (a, b) in enumerate(zip(old, new)):
            if a == b or (a[3] == 0 and b[3] == 0):             # an editor may clear the colour under a transparent pixel
                continue
            y, x = divmod(i, w)
            if (fmt, siz) == ('RGBA', 16):
                at = base + y * row + 2 * x
                cur = rom[at] << 8 | rom[at + 1]
                if t.get('opaque'):
                    if b[3] < 128:
                        info['erased pixels left as they were (the game draws this texture opaque)'] += 1
                        continue
                    alpha = cur & 1                             # shown opaque, as drawn: the stored bit stays
                else:
                    alpha = 1 if b[3] >= 128 else 0
                r5, g5, b5, _ = key5(b)
                v = r5 << 11 | g5 << 6 | b5 << 1 | alpha
                if v != cur:
                    out[at], out[at + 1] = v >> 8, v & 255
                    info['texels'] += 1
            elif fmt == 'CI':
                k = key5(b)
                if k == key5(a) or (k[3] == 0 and key5(a)[3] == 0):
                    continue
                if k in slots:
                    n = slots.index(k)
                else:
                    if self.strict:
                        raise Refused('pixel (%d, %d) uses a colour not in its palette (--strict)' % (x, y))
                    same = [m for m, s in enumerate(slots) if s[3] == k[3]]
                    if not same:
                        same = list(range(len(slots)))
                        info['pixels whose transparency no palette colour has'] += 1
                    n = min(same, key=lambda m: sum((slots[m][c] - k[c]) ** 2 for c in range(3)))
                    info['pixels moved to the nearest palette colour'] += 1
                if siz == 8:
                    out[base + y * row + x] = n
                else:
                    nibble(y, x, n)
                info['texels'] += 1
            elif (fmt, siz) == ('RGBA', 32):
                out.update({base + y * row + 4 * x + c: b[c] for c in range(4)})
                info['texels'] += 1
            else:                                               # I and IA: greyscale
                if len({b[0], b[1], b[2]}) > 1:
                    info['coloured pixels stored as their brightness'] += 1
                g = (b[0] * 299 + b[1] * 587 + b[2] * 114) // 1000
                if (fmt, siz) == ('I', 4):
                    nibble(y, x, (g + 8) // 17)
                elif (fmt, siz) == ('I', 8):
                    out[base + y * row + x] = g
                elif (fmt, siz) == ('IA', 4):
                    nibble(y, x, (g * 7 + 127) // 255 << 1 | (1 if b[3] >= 128 else 0))
                elif (fmt, siz) == ('IA', 8):
                    out[base + y * row + x] = (g + 8) // 17 << 4 | (b[3] + 8) // 17
                else:
                    out[base + y * row + 2 * x], out[base + y * row + 2 * x + 1] = g, b[3]
                info['texels'] += 1
        return self.finish(t, out, info)

    def finish(self, t, out, info):
        out = {k: v for k, v in out.items() if self.src[k] != v}
        if t.get('writable') is not None and any(k >= t['rom'] + t['writable'] for k in out):
            raise Refused('its last row is not part of the texture: %s Edit %s instead' % (t['retired'], t['replaced_by']))
        return out, info

    def shared_with(self, t, changes):
        """the other exported files whose bytes this edit changes: not the same image under another palette or format (the same bytes, start to end)"""
        if not changes:
            return []
        lo, hi = min(changes), max(changes) + 1
        own = (t['rom'], t['rom'] + t['rb'] * t['h'])
        hit = []
        for a, b, name in self.spans:
            if a >= hi:
                break
            if b > lo and (a, b) != own and any(a <= k < b for k in changes):
                hit.append(name)
        return hit

    def run(self, folder):
        """(ROM bytes, report lines); raises SystemExit with the list if anything is refused"""
        refused, done, ignored = [], [], 0
        read = 0
        writes = {}
        for d, _, files in sorted(os.walk(folder)):
            if os.path.basename(d) == 'palettes' or 'palettes' in os.path.relpath(d, folder).split(os.sep):
                continue
            for f in sorted(files):
                if not f.lower().endswith('.png'):
                    continue
                if f == '_sheet.png':
                    ignored += 1
                    continue
                path = os.path.join(d, f)
                read += 1
                try:
                    t = self.record(f)
                    with Image.open(path) as im:
                        im.load()
                        changes, info = self.encode(t, im)
                except Refused as e:
                    refused.append('%s: %s' % (os.path.relpath(path, folder), e))
                    continue
                except OSError as e:
                    refused.append('%s: unreadable (%s)' % (os.path.relpath(path, folder), e))
                    continue
                if not changes and not info:
                    continue
                key = (hashlib.md5(TC.raw(self.src, t)).hexdigest(), t['fmt'], t['siz'], t['w'], t['h'])
                others = sorted(self.by_md5[key] - {t['rom']}) if not t.get('retired') else []
                targets = dict(changes)
                if self.all_copies:
                    for o in others:
                        targets.update({k - t['rom'] + o: v for k, v in changes.items()})
                clash = next((k for k, v in targets.items() if k in writes and writes[k][1] != v), None)
                if clash is not None:
                    refused.append('%s: writes a different value to ROM 0x%06X than %s' % (os.path.relpath(path, folder), clash, writes[clash][0]))
                    continue
                for k, v in targets.items():
                    writes[k] = (f, v)
                done.append((f, t, changes, list(targets), info, others, self.shared_with(t, changes)))
        if not read:
            raise SystemExit('No texture PNGs found in "%s". Nothing was written.' % folder)
        if refused:
            raise SystemExit('Nothing was written. %d file(s) could not be imported:\n  ' % len(refused) + '\n  '.join(refused))
        rom = bytearray(self.src)
        for k, (_, v) in writes.items():
            rom[k] = v
        crc_changed = False
        if writes:
            before = bytes(rom[0x10:0x18])
            n64crc.fix(rom)
            crc_changed = bytes(rom[0x10:0x18]) != before
        return bytes(rom), self.report(done, writes, ignored, crc_changed)

    def report(self, done, writes, ignored, crc_changed):
        out = ['%d file(s) changed, %d ROM byte(s) written; the checksum in the ROM header %s.' % (len(done), len(writes), 'was updated' if crc_changed else 'did not need to change'), '']
        for f, t, changes, keys, info, others, shared in done:
            out.append('%s  (ROM 0x%06X, %d pixels, %d bytes)' % (f, t['rom'], info['texels'], len(changes)))
            for k in sorted(info):
                if k != 'texels':
                    out.append('  %s: %d' % (k, info[k]))
            if t['pal_src'] == 'runtime':
                out.append('  the game fades its palette while it runs, so these colours shift through the day')
            elif t['pal_src'] == 'inherited':
                out.append('  its palette was inferred, not read from its own display list: check its colours in the game')
            if t.get('retired'):
                out.append('  an older name: read as that version exported it. %s New exports name it %s' % (t['retired'], t['replaced_by']))
            if shared:
                out.append('  it shares bytes with %s, so those change too' % ', '.join(shared))
            index = self.build['index']
            out += ['  ' + line for line in index.consequences(index.reach(keys), t['asset'])]
            if others:
                out.append('  the same picture is also stored at %s: %s' % (' '.join('0x%06X' % o for o in others),
                                                          'changed there too (--all-copies)' if self.all_copies else 'left as it is there (use --all-copies to change it)'))
        if not done:
            out.append('No edited pixels found: the new ROM is identical to the original.')
        return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('folder', help='the folder holding the edited PNGs')
    ap.add_argument('--rom', help='your original Japanese ROM (.z64, .v64 or .n64), or a ROM you built from the decompilation (with --catalogue)')
    ap.add_argument('--out', default='my_mod.z64', help='the new ROM to write (default: my_mod.z64)')
    ap.add_argument('--strict', action='store_true', help='refuse a PNG with a colour that is not in its palette, instead of moving it to the nearest palette colour')
    ap.add_argument('--all-copies', action='store_true', help='also write the edit to identical copies of the picture elsewhere in the ROM')
    ap.add_argument('--catalogue', help='the catalogue your decompilation build wrote (build/eltail.jp.catalogue.json), for the ROM it built')
    a = ap.parse_args()
    if not a.rom:
        raise SystemExit('Give the path to your original Japanese ROM:  python import_textures.py my_folder --rom "my rom.z64" --out my_mod.z64')
    src = TC.load_rom(a.rom)
    if not a.catalogue and hashlib.sha1(src).hexdigest() != TC.JP_SHA1:
        import export_textures as ET
        raise SystemExit(ET.not_original(a.rom, src))
    if os.path.exists(a.out) and os.path.samefile(a.out, a.rom):       # also catches another spelling of the same file
        raise SystemExit('--out is the input ROM. The original is never overwritten. Nothing was written.')
    if not os.path.isdir(a.folder):
        raise SystemExit('%s is not a folder. Nothing was written.' % a.folder)
    try:
        importer = Importer(src, a.strict, a.all_copies, a.catalogue)
    except TC.CatalogueError as e:
        raise SystemExit('%s Nothing was written.' % e)
    for w in importer.build['warnings']:
        print('Note: ' + w)
    rom, lines = importer.run(a.folder)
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
