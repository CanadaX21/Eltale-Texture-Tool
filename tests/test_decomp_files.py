"""Checks the exported files against the files the decompilation extracts, and the conversion of edited files against its converter.

    ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_decomp_files.py      (Linux or WSL; after test_images.py, which makes the exports)

CLONE: a clone of the public decompilation that has built the original ROM. It is only read.
- Every file that test_images.py exported, from the page and from the command-line version, has the content key of the clone's own file at the same path
  (tools/asset_patches.py, image_key: size, depth, colour type, palette, transparency and pixel rows), and the exports hold no other file.
- Edge-case images: what the clone's tools/image_converter.py makes of each, in every format, is written to tests/out/edge/reference.tsv, and this
  repository's Python reading gives the same texels, warnings and refusals. test_images.py then checks the page's reading against the same reference.
"""
import glob, hashlib, os, random, struct, sys, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
CLONE = os.path.abspath(os.environ.get('ELTALE_DECOMP') or sys.exit('Set ELTALE_DECOMP to your built clone of the decompilation'))
sys.path.insert(0, os.path.join(CLONE, 'tools'))
sys.path.insert(1, os.path.join(REPO, 'python'))
sys.dont_write_bytecode = True
import asset_patches as AP
import image_converter as IC
import png
import images as IM
fails = 0


def check(ok, text):
    global fails
    print(('ok   ' if ok else 'FAIL ') + text, flush=True)
    fails += not ok


# ---------------------------------------------------------------- the exports
ref = {}
for p in glob.glob(os.path.join(CLONE, 'assets', '**', '*.png'), recursive=True):
    rel = os.path.relpath(p, CLONE).replace(os.sep, '/')
    if not rel.startswith('assets/.original/'):
        ref[rel] = AP.image_key(open(p, 'rb').read(), rel)[0]
for side in ('py_export', 'js_export'):
    d = os.path.join(HERE, 'out', 'images', side)
    if not os.path.isdir(d):
        check(False, '%s: no export there; run test_images.py first' % side)
        continue
    mine = {os.path.relpath(p, d).replace(os.sep, '/'): p for p in glob.glob(os.path.join(d, 'assets', '**', '*.png'), recursive=True)}
    differ = [k for k in ref if k not in mine or AP.image_key(open(mine[k], 'rb').read(), k)[0] != ref[k]]
    check(not differ and len(mine) == len(ref), '%s: all %d files have the content of the decompilation\'s own%s' % (side, len(ref), ': not %s' % differ[:3] if differ else ''))

# ---------------------------------------------------------------- edge cases, against the clone's converter
out = os.path.join(HERE, 'out', 'edge')
os.makedirs(out, exist_ok=True)
for f in glob.glob(os.path.join(out, '*')):
    os.remove(f)
rnd, made = random.Random(415), []


def save(name, w, h, rows, **kw):
    with open(os.path.join(out, name + '.png'), 'wb') as f:
        png.Writer(w, h, **kw).write(f, rows)
    made.append(name)


def raw_png(name, chunks):
    data = b'\x89PNG\r\n\x1a\n' + b''.join(struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d)) for k, d in chunks)
    open(os.path.join(out, name + '.png'), 'wb').write(data)
    made.append(name)
    return data


for w, h in ((8, 4), (7, 3), (16, 16)):
    tag = '%dx%d' % (w, h)
    save('rgba_rand_' + tag, w, h, [[rnd.randrange(256) for _ in range(4 * w)] for _ in range(h)], alpha=True, greyscale=False)
    save('rgba_opaque_' + tag, w, h, [[v for x in range(w) for v in (rnd.randrange(256), rnd.randrange(256), rnd.randrange(256), 255)] for _ in range(h)], alpha=True, greyscale=False)
    save('rgba_edges_' + tag, w, h, [[v for x in range(w) for v in (rnd.choice((0, 7, 8, 127, 128, 129, 247, 248, 255)),) * 3 + (rnd.choice((0, 127, 128, 129, 255)),)] for _ in range(h)], alpha=True, greyscale=False)
    save('rgb_rand_' + tag, w, h, [[rnd.randrange(256) for _ in range(3 * w)] for _ in range(h)], greyscale=False)
    save('rgb_trns_' + tag, w, h, [[v for x in range(w) for v in ((10, 20, 30) if (x + y) % 3 == 0 else (rnd.randrange(256),) * 3)] for y in range(h)], greyscale=False, transparent=(10, 20, 30))
    save('grey8_' + tag, w, h, [[rnd.randrange(256) for _ in range(w)] for _ in range(h)], greyscale=True)
    save('grey8_trns_' + tag, w, h, [[17 if (x + y) % 2 else rnd.randrange(256) for x in range(w)] for y in range(h)], greyscale=True, transparent=17)
    save('greya8_' + tag, w, h, [[rnd.randrange(256) for _ in range(2 * w)] for _ in range(h)], greyscale=True, alpha=True)
    save('grey4_' + tag, w, h, [[rnd.randrange(16) for _ in range(w)] for _ in range(h)], greyscale=True, bitdepth=4)
    save('rgba16bit_' + tag, w, h, [[rnd.randrange(65536) for _ in range(4 * w)] for _ in range(h)], alpha=True, greyscale=False, bitdepth=16)
    save('rgba_interlaced_' + tag, w, h, [[rnd.randrange(256) for _ in range(4 * w)] for _ in range(h)], alpha=True, greyscale=False, interlace=True)
    pal16 = [(rnd.randrange(256), rnd.randrange(256), rnd.randrange(256), rnd.choice((0, 255, 100))) for _ in range(16)]
    pal256 = [(rnd.randrange(256), rnd.randrange(256), rnd.randrange(256), 255) for _ in range(256)]
    save('pal16_' + tag, w, h, [[rnd.randrange(16) for _ in range(w)] for _ in range(h)], palette=pal16)
    save('pal16_4bit_' + tag, w, h, [[rnd.randrange(16) for _ in range(w)] for _ in range(h)], palette=pal16, bitdepth=4)
    save('pal256_' + tag, w, h, [[rnd.randrange(256) for _ in range(w)] for _ in range(h)], palette=pal256)
    save('pal256_rgbonly_' + tag, w, h, [[rnd.randrange(256) for _ in range(w)] for _ in range(h)], palette=[p[:3] for p in pal256])
    save('pal_interlaced_' + tag, w, h, [[rnd.randrange(16) for _ in range(w)] for _ in range(h)], palette=pal16, interlace=True)
idat = lambda rows: zlib.compress(b''.join(b'\0' + bytes(r) for r in rows))
ih = lambda w, h, d, t: struct.pack('>IIBBBBB', w, h, d, t, 0, 0, 0)
rows = [[rnd.randrange(256) for _ in range(16)] for _ in range(2)]
raw_png('sbit_5', [(b'IHDR', ih(4, 2, 8, 6)), (b'sBIT', bytes((5, 5, 5, 1))), (b'IDAT', idat(rows)), (b'IEND', b'')])
raw_png('sbit_8', [(b'IHDR', ih(4, 2, 8, 6)), (b'sBIT', bytes((8, 8, 8, 8))), (b'IDAT', idat(rows)), (b'IEND', b'')])
raw_png('pal_beyond', [(b'IHDR', ih(4, 2, 8, 3)), (b'PLTE', bytes(range(12))), (b'IDAT', idat([[0, 1, 2, 9], [3, 0, 1, 2]])), (b'IEND', b'')])
raw_png('pal_trns_short', [(b'IHDR', ih(4, 2, 8, 3)), (b'PLTE', bytes(range(48))), (b'tRNS', bytes((0, 128))), (b'IDAT', idat([[0, 1, 2, 15], [3, 0, 1, 2]])), (b'IEND', b'')])
good = raw_png('crc_ok', [(b'IHDR', ih(4, 2, 8, 6)), (b'IDAT', idat(rows)), (b'IEND', b'')])
bad = bytearray(good)
bad[30] ^= 1
open(os.path.join(out, 'crc_bad.png'), 'wb').write(bad)
open(os.path.join(out, 'cut.png'), 'wb').write(good[:-20])
made += ['crc_bad', 'cut']
raw_png('grey2', [(b'IHDR', ih(4, 2, 2, 0)), (b'IDAT', idat([[0x1B], [0xE4]])), (b'IEND', b'')])

unreadable = lambda m: m.startswith(('not a PNG that can be read', 'not a valid PNG file'))      # the converter's words, and the application's
lines, apart = [], []
for name in made:
    p = os.path.join(out, name + '.png')
    for fmt in IC.FORMATS:
        try:
            texels, warns = IC.convert(fmt, p)
            want = 'ok %s %s' % (hashlib.sha1(texels).hexdigest(), '|'.join(warns))
        except IC.Refused as e:
            want = 'refused unreadable' if unreadable(str(e)) else 'refused %s' % e
        try:
            texels, notes = IM.convert(fmt, IM.read_png(open(p, 'rb').read()))
            got = 'ok %s %s' % (hashlib.sha1(texels).hexdigest(), '|'.join('%d pixel(s) %s' % (v, k[len('pixels '):]) for k, v in notes.items()))
        except IM.Refused as e:
            got = 'refused unreadable' if unreadable(str(e)) else 'refused %s' % e
        lines.append('%s\t%s\t%s\n' % (name, fmt, want))
        if got != want:
            apart.append('%s %s: %s / %s' % (name, fmt, want[:60], got[:60]))
open(os.path.join(out, 'reference.tsv'), 'w', encoding='utf-8').writelines(lines)
check(not apart, 'the Python reading of %d edge-case images in %d formats is the decompilation\'s converter\'s (%d cases)%s'
      % (len(made), len(IC.FORMATS), len(lines), ': not ' + '; '.join(apart[:3]) if apart else ''))
print('RESULT: OK' if not fails else 'RESULT: FAILED (%d)' % fails)
sys.exit(1 if fails else 0)
