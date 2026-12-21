"""The page and the command-line tool against each other, and each against itself: the same files, the same ROMs, the same words.

    ELTALE_ROM=<your ROM> python tests/test_images.py

- Export: every file from both, the same content (size, colour type, palette, transparency, pixels) and the same manifest.csv, byte for byte.
- Export, then build from the whole export unedited: the ROM you started from, from both.
- Edits of every kind, as folders a person makes: the same ROM, report and refusals from both. Among them what an earlier version left behind (files named
  by a ROM offset, tints.json), which both refuse, and the folders, which they leave as they were.
- Exporting into a folder that holds an export, of this version or of an earlier one.
- Damaged and foreign catalogues: refused by both, in the same words.
Needs Python 3 and Deno. What it writes goes to tests/out/images: it is game data.
"""
import hashlib, json, os, re, shutil, struct, subprocess, sys, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, 'python'))
sys.dont_write_bytecode = True
import images as IM
import png_files
import export_images as EX

ROM = os.environ.get('ELTALE_ROM') or sys.exit('Set ELTALE_ROM to the path of your original Japanese ROM (tests/README.md)')
OUT = os.path.join(HERE, 'out', 'images')
shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)
rom = IM.load_rom(ROM)
opened = IM.Opened(rom)
fails = 0


def check(ok, text):
    global fails
    print(('ok   ' if ok else 'FAIL ') + text, flush=True)
    fails += not ok
    return ok


def deno(*args):
    r = subprocess.run(['deno', 'run', '-A', os.path.join(HERE, 'lib', 'images_js.js'), *args], capture_output=True, text=True, encoding='utf-8')
    if r.returncode:
        raise SystemExit('the page side failed: ' + r.stderr[-2000:])
    return r.stdout


def py(script, *args):
    r = subprocess.run([sys.executable, '-I', '-X', 'utf8', os.path.join(REPO, 'python', script), *args], capture_output=True, text=True, encoding='utf-8')
    return r.returncode, r.stdout + r.stderr


def files_under(d):
    out = {}
    for base, _, names in os.walk(d):
        for n in names:
            p = os.path.join(base, n)
            out[os.path.relpath(p, d).replace(os.sep, '/')] = open(p, 'rb').read()
    return out


def content(data):
    img = png_files.read(data)
    return (img.w, img.h, img.type, img.depth, img.plte, img.trns, img.samples)


def tree(d):
    return {k: hashlib.sha1(v).hexdigest() for k, v in files_under(d).items()}


# ---------------------------------------------------------------- export
pyx, jsx = os.path.join(OUT, 'py_export'), os.path.join(OUT, 'js_export')
code, said = py('export_images.py', ROM, '--out', pyx)
check(code == 0, 'the command-line export: ' + said.splitlines()[0])
deno('export', ROM, jsx)
a, b = files_under(pyx), files_under(jsx)
check(sorted(a) == sorted(b) and len(a) == len(opened.records) + 1, 'both export the same %d files, at the same paths' % len(a))
check(a.get('manifest.csv') == b.get('manifest.csv'), 'manifest.csv, byte for byte')
apart = [p for p in a if p.endswith('.png') and content(a[p]) != content(b.get(p, a[p][:8]))]
check(not apart, 'every file the same content from both' + (': not %s' % apart[:3] if apart else ''))
t = opened.records[0]
check(content(a[t['path']]) == content(IM.file_png(rom, t)), 'and the content images.py gives')

# ---------------------------------------------------------------- the whole export, built back
code, said = py('build_rom.py', pyx, '--rom', ROM, '--out', os.path.join(OUT, 'roundtrip.z64'))
check(code == 0 and open(os.path.join(OUT, 'roundtrip.z64'), 'rb').read() == rom and 'No edited pixels found' in said, 'the whole export, built back by the command-line tool: the ROM you started from')
cases = [dict(name='roundtrip', folder=pyx)]

# ---------------------------------------------------------------- edits, as folders
by = {}
for r in opened.records:
    by.setdefault((r['kind'], r['conv']), []).append(r)
pick = lambda kind, conv, i=0: by[(kind, conv)][i]


def folder(name, files=(), colours=None, raw=None):
    d = os.path.join(OUT, 'mods', name)
    for path, data in files:
        p = os.path.join(d, *path.split('/'))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(data)
    os.makedirs(d, exist_ok=True)
    if colours is not None or raw is not None:
        open(os.path.join(d, 'colours.json'), 'w', encoding='utf-8').write(raw if raw is not None else json.dumps(colours))
    return d


def rgba(t, fn):
    """the file of t as an RGBA image, each pixel through fn(i, (r, g, b, a))"""
    ctype, s, plte, trns = IM.content(rom, t)
    n = t['w'] * t['h']
    if ctype == 6:
        px = [tuple(s[4 * i:4 * i + 4]) for i in range(n)]
    elif ctype == 3:
        px = [(plte[3 * k], plte[3 * k + 1], plte[3 * k + 2], trns[k]) for k in s]
    elif ctype == 4:
        px = [(s[2 * i],) * 3 + (s[2 * i + 1],) for i in range(n)]
    else:
        px = [(v, v, v, 255) for v in s]
    return png_files.write(t['w'], t['h'], 6, [v for i, p in enumerate(px) for v in fn(i, p)])


def indexed(t, fn):
    """the file of t as a palette image with its palette, each index through fn(i, k)"""
    ctype, s, plte, trns = IM.content(rom, t)
    return png_files.write(t['w'], t['h'], 3, [fn(i, k) for i, k in enumerate(s)], plte, trns)


paint = lambda i, p: ((p[0] + 90 + i * 7) & 255, (p[1] + 40) & 255, p[2] ^ 0x55, 255) if i < 40 else p
odd = lambda i, p: (13 + i % 7, 201, 77, 255) if i % 3 == 0 else p         # colours no palette is likely to have
half = lambda i, p: (p[0], p[1], p[2], 100 if i % 2 else p[3])
grey_paint = lambda i, p: (200, 60, 30, 255) if i < 16 else p
rgb16, ci4, ci8, i4, i8, ia4, pal = pick('texture', 'rgba16', 7), pick('texture', 'ci4', 3), pick('texture', 'ci8', 5), pick('texture', 'i4', 2), pick('texture', 'i8', 1), pick('texture', 'ia4'), pick('palette', 'rgba16')
copied = next(r for r in by[('texture', 'rgba16')] if len(IM.Importer(opened).copies(r)) > 0)
lst = next(f for f in opened.index.files.values() if f['id'] == 'asset-10983')
first = opened.colours.at(opened.colours.commands(lst)[0])
mods = [
    ('rgba16', [(rgb16['path'], rgba(rgb16, paint))]),
    ('rgba16_partial_alpha', [(rgb16['path'], rgba(rgb16, half))]),
    ('ci4_indices', [(ci4['path'], indexed(ci4, lambda i, k: (k + 1) % 16 if i < 30 else k))]),
    ('ci8_indices', [(ci8['path'], indexed(ci8, lambda i, k: (k + 3) % 256 if i < 30 else k))]),
    ('ci8_by_colour', [(ci8['path'], rgba(ci8, odd))]),
    ('ci4_by_colour', [(ci4['path'], rgba(ci4, odd))]),
    ('i4_coloured', [(i4['path'], rgba(i4, grey_paint))]),
    ('i8_partly_clear', [(i8['path'], rgba(i8, half))]),
    ('ia4', [(ia4['path'], rgba(ia4, lambda i, p: (255 - p[0], 255 - p[1], 255 - p[2], p[3])))]),
    ('several', [(rgb16['path'], rgba(rgb16, paint)), (ci8['path'], rgba(ci8, odd)), (i8['path'], rgba(i8, grey_paint))]),
    ('copies', [(copied['path'], rgba(copied, paint))]),
    ('under_another_folder', [('my mod/somewhere/' + rgb16['path'], rgba(rgb16, paint))]),
    ('without_assets', [(rgb16['path'][len('assets/'):], rgba(rgb16, paint))]),
    ('palette_unchanged', [(pal['path'], IM.file_png(rom, pal)), (rgb16['path'], rgba(rgb16, paint))]),
    ('colours', [], {'format': 1, 'colours': {'asset-10983:0': {'was': first, 'to': [16, 160, 64]}}}),
    ('colours_and_files', [(rgb16['path'], rgba(rgb16, paint))], {'format': 1, 'colours': {'asset-10983:0': {'was': first, 'to': [16, 160, 64]}}}),
    # refused, each with its reason
    ('palette_changed', [(pal['path'], rgba(pal, lambda i, p: (255 - p[0], p[1], p[2], p[3])))]),
    ('wrong_size', [(rgb16['path'], png_files.write(3, 3, 6, [0] * 36))]),
    ('damaged_png', [(rgb16['path'], IM.file_png(rom, rgb16)[:-30])]),
    ('no_game_path', [('assets/actors/monsters/were_hare/nothing.rgba16.png', IM.file_png(rom, rgb16))]),
    ('a_bare_name', [(rgb16['file'], rgba(rgb16, paint))]),
    ('twice', [(rgb16['path'], rgba(rgb16, paint)), ('again/' + rgb16['path'], rgba(rgb16, paint))]),
    ('old_names', [('monsters/hell_hound/tex_ABA838_32x56_rgba16.png', rgba(rgb16, paint)), ('tints.json', b'{"ad74e8": [16, 160, 64]}')]),
    ('old_colours_form', [], None, '{"format": 2, "colours": {}}'),
    ('colours_unreadable', [], None, '{"format": 1, "colours": '),
    ('colours_nan', [], None, '{"format": 1, "colours": {"asset-10983:0": {"was": [NaN, 0, 0], "to": [0, 0, 0]}}}'),
    ('colour_made_from_another', [], {'format': 1, 'colours': {'asset-10983:0': {'was': [1, 2, 3], 'to': [16, 160, 64]}}}),
    ('colour_of_no_list', [], {'format': 1, 'colours': {'asset-99999:0': {'was': [1, 2, 3], 'to': [16, 160, 64]}}}),
]
for m in mods:
    name, files, colours, raw = (m + (None, None))[:4]
    cases.append(dict(name=name, folder=folder(name, files, colours, raw)))
cases.append(dict(name='strict_off_palette', folder=folder('strict_off_palette', [(ci8['path'], rgba(ci8, odd))]), strict=True))
cases.append(dict(name='all_copies', folder=folder('all_copies', [(copied['path'], rgba(copied, paint))]), allCopies=True))
# a 16-bit PNG, written by hand
w_, h_ = rgb16['w'], rgb16['h']
c = lambda k, b_: struct.pack('>I', len(b_)) + k + b_ + struct.pack('>I', zlib.crc32(k + b_))
sixteen = b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w_, h_, 16, 6, 0, 0, 0)) + c(b'IDAT', zlib.compress(b''.join(b'\0' + bytes(w_ * 8) for _ in range(h_)))) + c(b'IEND', b'')
cases.append(dict(name='16_bit', folder=folder('16_bit', [(rgb16['path'], sixteen)])))
# PNGs that break the PNG standard: both refuse them in the same words, and neither crashes
good = IM.file_png(rom, rgb16)


def chunks_of(data):
    out, o = [], 8
    while o + 12 <= len(data):
        n = struct.unpack('>I', data[o:o + 4])[0]
        out.append([data[o + 4:o + 8], data[o + 8:o + 8 + n]])
        o += 12 + n
    return out


def png_of(chunks):
    return b'\x89PNG\r\n\x1a\n' + b''.join(c(k, d) for k, d in chunks)


def bent(fn):
    ch = chunks_of(good)
    fn(ch)
    return png_of(ch)


ihdr = lambda w_, h_, d_, t_, comp=0, filt=0, il=0: struct.pack('>IIBBBBB', w_, h_, d_, t_, comp, filt, il)
plain = zlib.compress(b''.join(b'\0' + bytes(w_ * 4) for _ in range(h_)))
pal_ = ci8 if ci8 else rgb16
malformed = {
    'empty_sbit': lambda ch: ch.insert(1, [b'sBIT', b'']),
    'long_sbit': lambda ch: ch.insert(1, [b'sBIT', b'\x08' * 300000]),
    'huge_header': lambda ch: ch.__setitem__(0, [b'IHDR', ihdr(65535, 65535, 8, 6)]),
    'no_iend': lambda ch: ch.pop(),
    'two_headers': lambda ch: ch.insert(1, [b'IHDR', ch[0][1]]),
    'trns_after_data': lambda ch: ch.insert(-1, [b'tRNS', b'\0\0\0\0\0\0']),
    'trns_with_alpha': lambda ch: ch.insert(1, [b'tRNS', b'\0\0\0\0\0\0']),
    'filter_method': lambda ch: ch.__setitem__(0, [b'IHDR', ihdr(w_, h_, 8, 6, filt=1)]),
    'extra_rows': lambda ch: ch.__setitem__(1, [b'IDAT', zlib.compress(b''.join(b'\0' + bytes(w_ * 4) for _ in range(h_ + 1)))]),
    'bytes_after_zlib': lambda ch: ch.__setitem__(1, [b'IDAT', plain + b'\0\0']),
    'no_adler': lambda ch: ch.__setitem__(1, [b'IDAT', plain[:-4]]),
    'palette_in_grey': lambda ch: (ch.__setitem__(0, [b'IHDR', ihdr(w_, h_, 8, 0)]), ch.insert(1, [b'PLTE', b'\0' * 3]), ch.__setitem__(2, [b'IDAT', zlib.compress(b''.join(b'\0' + bytes(w_) for _ in range(h_)))])),
}
for name, fn in malformed.items():
    cases.append(dict(name='malformed_' + name, folder=folder('malformed_' + name, [(rgb16['path'], bent(fn))])))
# colours.json as an editor may save it: both read it the same way
col = {'format': 1, 'colours': {'asset-10983:0': {'was': first, 'to': [16, 160, 64]}}}
cases.append(dict(name='colours_bom', folder=folder('colours_bom', [], None, '\ufeff' + json.dumps(col))))
cases.append(dict(name='colours_empty', folder=folder('colours_empty', [(rgb16['path'], rgba(rgb16, paint))], None, '')))
cases.append(dict(name='colours_float', folder=folder('colours_float', [], None, json.dumps(col).replace('[16, 160, 64]', '[16.0, 160, 64]'))))
cases.append(dict(name='colours_format_true', folder=folder('colours_format_true', [], None, json.dumps(col).replace('"format": 1', '"format": true'))))

json.dump(cases, open(os.path.join(OUT, 'cases.json'), 'w'))
before = {x['name']: tree(x['folder']) for x in cases}
deno('build', ROM, os.path.join(OUT, 'cases.json'), os.path.join(OUT, 'js'))
flag = lambda line: (line.replace('(refuse colours not in the palette is ticked)', '(--strict)').replace('(also change identical copies is ticked)', '(--all-copies)')
                     .replace('(tick also change identical copies to change it)', '(use --all-copies to change it)'))
want_refused = {'palette_changed': 'a palette cannot be changed', 'wrong_size': 'must stay', 'damaged_png': 'not a PNG that can be read', '16_bit': '16-bit samples',
                'no_game_path': 'no texture or palette of the game has this path', 'a_bare_name': 'no texture or palette of the game has this path',
                'twice': 'the same file as', 'old_names': 'Texture Tool 1 and 2', 'old_colours_form': 'is not one this version reads',
                'colours_unreadable': 'can\u2019t be read', 'colours_nan': 'can\u2019t be read', 'colour_made_from_another': 'the change was made from', 'colour_of_no_list': 'isn\u2019t a display list',
                'strict_off_palette': 'not in its palette', 'colours_format_true': 'is not one this version reads'}
want_refused.update({'malformed_' + k: 'not a PNG that can be read' for k in malformed})
for x in cases:
    js = json.load(open(os.path.join(OUT, 'js', x['name'] + '.json'), encoding='utf-8'))
    args = [x['folder'], '--rom', ROM, '--out', os.path.join(OUT, 'py', x['name'] + '.z64')] + (['--strict'] if x.get('strict') else []) + (['--all-copies'] if x.get('allCopies') else [])
    code, said = py('build_rom.py', *args)
    if 'refused' in js:
        py_lines = [l[2:] for l in said.splitlines() if l.startswith('  ')]
        js_lines = [flag(l).replace(x['folder'].replace(os.sep, '/') + '/', '') for l in js['refused']]
        words = lambda l: re.sub(r'can\u2019t be read \(.*\)', 'can\u2019t be read (the parser\'s own words)', l).split(': ', 1)[-1]     # each JSON parser words its own error
        same = code != 0 and [words(l) for l in py_lines] == [words(l) for l in js_lines]
        check(same and x['name'] in want_refused and want_refused[x['name']] in ' '.join(js['refused']),
              '%s: refused by both, in the same words: %s' % (x['name'], (js['refused'] or [''])[0][:150]) + ('' if same else ' | PYTHON: %s' % said.strip()[-300:]))
    else:
        got = os.path.join(OUT, 'py', x['name'] + '.z64')
        lines = open(got + '.report.txt', encoding='utf-8').read().splitlines() if code == 0 else []
        same = code == 0 and hashlib.sha1(open(got, 'rb').read()).hexdigest() == js['sha1'] and [flag(l) for l in js['lines']] == lines
        check(same and x['name'] not in want_refused, '%s: the same ROM and report from both: %s' % (x['name'], js['lines'][0] if js.get('lines') else js) + ('' if same else ' | PYTHON: %s' % said.strip()[-300:]))
    check(tree(x['folder']) == before[x['name']], '%s: its folder is as it was' % x['name']) if x['name'] in ('old_names', 'old_colours_form', 'colours_unreadable') or x['name'].startswith('malformed_') else None
check(open(os.path.join(OUT, 'py', 'all_copies.z64'), 'rb').read() != open(os.path.join(OUT, 'py', 'copies.z64'), 'rb').read(), 'identical copies change only when asked')

# ---------------------------------------------------------------- exporting over an export
code, said = py('export_images.py', ROM, '--out', pyx)
check(code != 0 and 'already holds an export' in said, 'an export again into the same folder asks for --overwrite: ' + said.strip()[:90])
old = os.path.join(OUT, 'old_export')
os.makedirs(os.path.join(old, 'monsters'))
open(os.path.join(old, 'manifest.csv'), 'w').write('id,file,folder,name\n0x86F770,tex_86F770_16x1_rgba16.png,monsters,\n')
open(os.path.join(old, 'monsters', 'tex_86F770_16x1_rgba16.png'), 'wb').write(b'mine')
was = tree(old)
code, said = py('export_images.py', ROM, '--out', old, '--overwrite')
check(code != 0 and 'Texture Tool 1 or 2' in said and tree(old) == was, 'an export of Texture Tool 2 is refused, even with --overwrite, and left as it was')
mine = os.path.join(OUT, 'my_own_folder')
os.makedirs(os.path.join(mine, 'assets', 'actors'))
open(os.path.join(mine, 'assets', 'actors', 'my edit.png'), 'wb').write(b'mine')
was = tree(mine)
for extra in ([], ['--overwrite']):
    code, said = py('export_images.py', ROM, '--out', mine, *extra)
    check(code != 0 and 'aren\'t an export' in said and tree(mine) == was, 'a folder of other files is never exported into%s, and left as it was' % (' (even with --overwrite)' if extra else ''))
code, said = py('export_images.py', ROM, '--out', pyx, '--overwrite')
check(code == 0 and tree(pyx) == {k: hashlib.sha1(v).hexdigest() for k, v in a.items()}, 'with --overwrite, the same export again')

# ---------------------------------------------------------------- catalogues
shipped = IM.shipped_catalogue()


def variant(name, change):
    c = json.loads(json.dumps(shipped))
    change(c)
    p = os.path.join(OUT, 'catalogues', name + '.json')
    os.makedirs(os.path.dirname(p), exist_ok=True)
    json.dump(c, open(p, 'w'))
    return p


variants = [
    ('schema_2', lambda c: c.update(schema=2), 'schema 2'),
    ('no_index', lambda c: (c.pop('files'), c.pop('entities')), 'no index'),
    ('another_rom', lambda c: c.update(original_rom_sha1='0' * 40), 'another ROM'),
    ('a_problem', lambda c: c.update(problems=['something went wrong']), 'reported 1 problem'),
    ('damaged_asset', lambda c: c['assets'][3].pop('build'), 'asset'),
    ('damaged_index', lambda c: c['files'][5].update(path='../outside.png'), 'its index'),
    ('moved_asset', lambda c: c['assets'][3]['build'].update(rom='0x10'), 'original Japanese ROM'),
]
for name, change, says in variants:
    p = variant(name, change)
    js = json.loads(deno('catalogue', ROM, p))
    try:
        IM.Opened(rom, p)
        py_says = None
    except IM.CatalogueError as e:
        py_says = str(e)
    check(js.get('error') and js.get('error') == py_says and says in py_says, '%s: refused by both, in the same words: %s' % (name, (py_says or '')[:120]))
p = variant('as_shipped', lambda c: None)
check(json.loads(deno('catalogue', ROM, p)).get('ok') and len(IM.Opened(rom, p).records) == len(opened.records), 'the shipped catalogue, given as a file, is read the same by both')

# ---------------------------------------------------------------- edge cases, against the decompilation's converter (its reference: test_decomp_files.py)
edge = os.path.join(HERE, 'out', 'edge')
if os.path.isfile(os.path.join(edge, 'reference.tsv')):
    want = open(os.path.join(edge, 'reference.tsv'), encoding='utf-8').read().splitlines()
    got = deno('edge', ROM, edge).splitlines()
    apart = [w for w, g in zip(want, got) if w != g]
    check(len(got) == len(want) and not apart, 'the page reads %d edge-case cases as the decompilation\'s converter does%s' % (len(want), ': not ' + '; '.join(apart[:3]) if apart else ''))
else:
    print('skip the page against the decompilation\'s converter: run test_decomp_files.py where the decompilation builds, then this again')

print('RESULT: OK' if not fails else 'RESULT: FAILED (%d)' % fails)
sys.exit(1 if fails else 0)
