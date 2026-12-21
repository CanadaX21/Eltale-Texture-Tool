"""Eltale Asset Explorer with the decompilation: edits saved for it go into a clone with python/apply_to_decomp.py, and the clone builds the ROM the
application builds from the same edits. Above all, what the script must never do to a developer's files.

    deno run -A tests/decomp_zips.js ZIPS                                        (first, where Deno and your ROM are)
    ELTALE_DECOMP=CLONE CLONE/.venv/bin/python3 tests/test_decomp.py ZIPS        (Linux or WSL)

CLONE: a clone of the public decompilation (github.com/CanadaX21/Eltale) that has built the original ROM. It is only read: every case works on a
throwaway copy, and compares that copy's whole tree before and after, modes and links included. The last part builds in one more copy, with the
clone's own build, for each zip: the clone must build, byte for byte, the ROM that decomp_zips.js wrote beside it.
"""
import errno, hashlib, json, os, re, shutil, signal, subprocess, sys, tempfile, time, zipfile, zlib, struct

SCRIPT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'python', 'apply_to_decomp.py')
CLONE, ZIPS = os.path.abspath(os.environ.get('ELTALE_DECOMP') or sys.exit('Set ELTALE_DECOMP to your built clone of the decompilation')), os.path.abspath(sys.argv[1])
TOP = tempfile.mkdtemp(prefix='ae_apply_')
PY = sys.executable
fails = 0


def check(ok, text):
    global fails
    print(('ok   ' if ok else 'FAIL ') + text, flush=True)
    fails += not ok


def rd(*p):
    with open(os.path.join(*p), 'rb') as f:
        return f.read()


def wr(data, *p):
    p = os.path.join(*p)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'wb') as f:
        f.write(data)


def copy(src=None):
    """a copy of the clone without its build and without any kept change, its state file saying so"""
    d = tempfile.mkdtemp(dir=TOP)
    subprocess.run(['bash', '-c', 'tar -C "$1" --exclude=./build --exclude=./.git --exclude=./.venv -cf - . | tar -C "$2" -xf -', 'x', src or CLONE, d], check=True)
    os.symlink(os.path.join(CLONE, '.venv'), os.path.join(d, '.venv'))
    if not src:
        reset(d)
    return d


def reset(d):
    """no kept change, every file its untouched copy, and the clone's state file saying so"""
    shutil.rmtree(os.path.join(d, 'asset_patches'), ignore_errors=True)
    out = []
    for l in rd(d, 'assets/.asset_state.tsv').decode().splitlines(True):
        r = l.rstrip('\n').split('\t')
        if not l.startswith('#') and len(r) > 4 and os.path.isfile(orig(d, r[0])):
            o = rd(orig(d, r[0]))
            if rd(d, r[0]) != o:
                wr(o, d, r[0])
            r[1], r[2], r[3] = hashlib.sha1(o).hexdigest(), hashlib.sha1(o).hexdigest(), ''
            l = '\t'.join(r) + '\n'
        out.append(l)
    wr(''.join(out).encode(), d, 'assets/.asset_state.tsv')


def orig(d, f):
    return os.path.join(d, 'assets', '.original', f[len('assets/'):])


def where(d):
    with open(os.path.join(d, 'assets/.files.tsv'), encoding='utf-8') as f:
        return {r[0]: 'assets/' + r[1] for r in (l.split('\t') for l in f if not l.startswith('#'))}


def tree(d):
    out = {}
    for base, dirs, names in os.walk(d):
        for x in list(dirs):
            p = os.path.join(base, x)
            if x in ('.venv', '__pycache__'):
                dirs.remove(x)
            elif os.path.islink(p):
                out[os.path.relpath(p, d)] = 'link ' + os.readlink(p)
            elif not os.listdir(p):
                out[os.path.relpath(p, d)] = 'empty folder'
        for n in names:
            p = os.path.join(base, n)
            out[os.path.relpath(p, d)] = ('link ' + os.readlink(p) + ' ' if os.path.islink(p) else '') + oct(os.stat(p).st_mode & 0o7777) + hashlib.sha1(rd(p)).hexdigest()
    return out


def apart(a, b):
    return sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))


def run(d, z, *more, python=PY, wrap=None, wait=True):
    cmd = [python, *(['-c', wrap] if wrap else []), SCRIPT, z, '--clone', d, *more]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
    if not wait:
        return p
    out = p.communicate()[0].decode('utf-8', 'replace')
    return p.returncode, out


def keeper(d, *args):
    r = subprocess.run([PY, '-B', 'tools/asset_patches.py', *args], cwd=d, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    return r.returncode, r.stdout.decode('utf-8', 'replace')


def save(d, *files):
    code, out = keeper(d, 'save', *files)
    assert code == 0, out


def refused(d, z, what, says, *more):
    before = tree(d)
    code, out = run(d, z)
    code2, out2 = run(d, z, '--check')
    diff = apart(before, tree(d))
    check(code != 0 and says in out and 'Traceback' not in out and not diff and code2 != 0 and says in out2, '%s: refused, nothing changed, --check says the same: %s' % (what, ' '.join(out.split())[:200]) + (' DIFFERENT: %s' % diff[:4] if diff else ''))


def rezip(src, dst, change):
    with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, 'w') as b:
        files = {n: a.read(n) for n in a.namelist()}
        change(files)
        for n, v in files.items():
            if v is not None:
                b.writestr(n, v)
    return dst


def listed(z):
    with zipfile.ZipFile(z) as f:
        return json.loads(f.read('eltale_decomp_edits.json'))


def targets(d, e):
    w = where(d)
    return {w[p['id']] for p in e['pictures']} | {w[c['list']] for c in e['colours']}


def kept_names(files):
    return {'asset_patches/' + f[7:] + s for f in files for s in (('', '.base') if f.endswith('.png') else ('.patch',))}


z = lambda n: os.path.join(ZIPS, n + '.zip')
base = copy()
sys.path.insert(0, os.path.join(base, 'tools'))
sys.dont_write_bytecode = True
import image_converter as IC

# ---------------------------------------------------------------- what it does
clean = tree(base)
code, out = run(base, z('mixed'), '--check')
check(code == 0 and tree(base) == clean and 'would change' in out, '--check changes nothing')
done = {}
for name in ('every_format', 'colours', 'mixed'):
    d = copy()
    was, e = tree(d), listed(z(name))
    code, out = run(d, z(name), python='/usr/bin/python3' if name == 'mixed' else PY)
    now, want = tree(d), targets(d, e)
    check(code == 0 and {f for f in apart(was, now) if f in was} - {'assets/.asset_state.tsv'} == want, '%s: exactly the %d files of the list changed%s' % (name, len(want), ' (started by the system\'s python3, without pypng)' if name == 'mixed' else ''))
    check(all(hashlib.sha1(bytes(IC.convert(p['format'], os.path.join(d, where(d)[p['id']]))[0])).hexdigest() == p['after'] for p in e['pictures']), '%s: the clone\'s converter makes the application\'s bytes of all %d pictures' % (name, len(e['pictures'])))
    check({f for f in now if f not in was} == kept_names(want), '%s: each is kept in asset_patches, and nothing else is new' % name)
    code, out = keeper(d, 'check')
    check(code == 0 and '%d kept change' % len(want) in out, '%s: asset_patches.py check: %s' % (name, out.strip().splitlines()[-1][:100]))
    code, out = run(d, z(name))
    check(code == 0 and 'nothing to do' in out and tree(d) == now, '%s: a second time, nothing to do' % name)
    done[name] = {k: v for k, v in now.items() if k != 'assets/.asset_state.tsv'}

# ---------------------------------------------------------------- a developer's work: kept, not kept, and both
w = where(base)
one = listed(z('one_picture'))['pictures'][0]
f, g, h = w[one['id']], w['asset-10983'], w['asset-10989']
size = rd(base, f)[16:24]
other = next(p for p in sorted(w.values()) if p.endswith('.rgba16.png') and p != f and rd(base, p)[16:24] == size and rd(base, p) != rd(base, f))
third = next(p for p in sorted(w.values()) if p.endswith('.rgba16.png') and p not in (f, other) and rd(base, p)[16:24] == size and rd(base, p) not in (rd(base, f), rd(base, other)))

d = copy()
wr(rd(d, other), d, f)
refused(d, z('one_picture'), 'a picture with an edit that is not kept', 'an edit that is not kept')
save(d, f)
refused(d, z('one_picture'), 'a picture with a kept edit', 'other work of yours')
wr(rd(d, third), d, f)
refused(d, z('one_picture'), 'a kept edit and another on top that is not kept', 'other work of yours')
wr(rd(orig(d, f)), d, f)
refused(d, z('one_picture'), 'a kept edit that is not in its file', 'is not applied to the file')
wr(b'\x89PNG\r\n\x1a\nbroken', d, f)
refused(d, z('one_picture'), 'a picture that cannot be read', 'problem(s) prevent this run')

d = copy()      # the kept edit is the very picture that the zip was made from: it must not be lost on the way
wr(rd(orig(d, f)), d, f)
text = rd(d, g).decode()
tex = text.replace('gsSPTexture(0x8000, 0x8000', 'gsSPTexture(0x4000, 0x8000', 1)
assert tex != text
wr(tex.encode(), d, g)
refused(d, z('colours'), 'a list with an edit that is not kept', 'an edit that is not kept')
save(d, g)
wr(text.encode(), d, g)
refused(d, z('colours'), 'a list whose kept change is not in the file', 'is not applied to the file')
assert keeper(d, 'restore', g)[0] == 0
before = tree(d)
code, out = run(d, z('colours'))
now = rd(d, g).decode()
check(code == 0 and 'gsSPTexture(0x4000' in now and '0x10, 0xA0, 0x40' in now, 'a kept change in the same list stays, beside the new colour')
safe = os.path.join(d, 'asset_explorer_before', os.listdir(os.path.join(d, 'asset_explorer_before'))[0])
check(rd(safe, g) == tex.encode() and b'0x4000' in rd(safe, 'asset_patches', g[7:] + '.patch'), 'and both the file and the kept change were copied first')

d = copy()      # the same edit, made by hand or left by a run that was cut off, and not kept
with zipfile.ZipFile(z('one_picture')) as a:
    wr(a.read(one['path']), d, f)
code, out = run(d, z('one_picture'))
check(code == 0 and 'now saved as a kept change' in out and kept_names({f}) <= set(tree(d)) and keeper(d, 'check')[0] == 0, 'this very edit, not kept: it is kept now')

# ---------------------------------------------------------------- colours: the right command, or none
first, second = [m[0] for m in re.finditer(r'gsDPSetPrimColor\([^)]*\)', text)][:2]
red = 'gsDPSetPrimColor(0, 0, 0x01, 0x02, 0x03, 0xFF)'
t5 = rd(base, h).decode()
greys = [m[0] for m in re.finditer(r'gsDPSetPrimColor\([^)]*\)', t5)]
a, b = 'gMonSet0Tex_079', 'gMonSet0Tex_075'
swapped = t5.replace(a, '@').replace(b, a).replace('@', b)
assert swapped != t5 and greys[2] == greys[4]
for what, p, new, says in (
        ('a list whose colour the developer changed', g, text.replace(first, red), 'sets different colours'),
        ('a list where another colour was made the same as the one to change', g, text.replace(second, first), 'sets different colours'),
        ('a list with the same colour command put in before', g, text.replace(first, first + ',\n    ' + first), 'sets different colours'),
        ('a colour command that is commented out', g, text.replace(first + ',', '/* ' + first + ', */'), 'sets different colours'),
        ('a colour command commented out, another in its place', g, text.replace(first + ',', '// ' + first + ',\n    ' + red + ','), 'sets different colours'),
        ('a list with parts under a condition', g, text.replace('    ' + first + ',', '#if 0\n    ' + first + ',\n#endif'), '#if'),
        ('a colour written with a name', g, text.replace(first, 'gsDPSetPrimColor(0, 0, RED, 0x51, 0x59, 0xFF)'), 'line '),
        ('two parts drawn in the other order, the colours the same', h, swapped, 'for different surfaces')):
    d = copy()
    assert new != rd(d, p).decode(), what
    wr(new.encode(), d, p)
    save(d, p)
    refused(d, z('colours'), what, says)
for what, new in (('a comment that holds a colour command', text.replace('    ' + first, '    // was ' + red + '\n    /* ' + red + ' */ ' + first)), ('numbers in brackets', text.replace('0x41, 0x51, 0x59', '(0x41), 81, ( 0x59 )')),
                  ('a command over several lines', text.replace(first, first.replace('0x41,', '0x41,\n        ')))):
    d = copy()
    assert new != text
    wr(new.encode(), d, g)
    save(d, g)
    code, out = run(d, z('colours'))
    got = rd(d, g).decode()
    check(code == 0 and '0x10' in got and re.search(r'0x40|64', got) and got.count(red) == new.count(red), '%s: the colour goes to the command itself' % what)
d = copy()
wr(text.replace('{', '{ /* \u8272 */', 1).encode('shift_jis'), d, g)
refused(d, z('colours'), 'a list in Shift-JIS', 'UTF-8')
d = copy()
wr(text.replace('\n', '\r\n').encode(), d, g)
code, out = run(d, z('colours'))
check(code == 0 and rd(d, g).count(b'\r\n') == text.count('\n'), 'a list with Windows line ends keeps them')

# ---------------------------------------------------------------- the files themselves
d = copy()
rows = rd(d, 'assets/.files.tsv').decode()
moved = 'assets/actors/monsters/renamed_hare/face.rgba16.png'
wr(rows.replace('\t' + f[7:] + '\t', '\t' + moved[7:] + '\t').encode(), d, 'assets/.files.tsv')
for x in (lambda p: os.path.join(d, p), lambda p: orig(d, p)):
    os.makedirs(os.path.dirname(x(moved)), exist_ok=True)
    shutil.copyfile(x(f), x(moved))         # the old path still there, as an update leaves it until `migrate`
old = rd(d, f)
code, out = run(d, z('one_picture'))
check(code == 0 and rd(d, moved) != old and rd(d, f) == old and os.path.isfile(os.path.join(d, 'asset_patches', moved[7:])), 'a file that an update renamed: the edit goes to the present one')
d = copy()
os.chmod(os.path.join(d, f), 0o444)
refused(d, z('one_picture'), 'a write-protected file', 'write-protected')
os.remove(os.path.join(d, f))
wr(old, TOP, 'elsewhere.png')
os.chmod(os.path.join(TOP, 'elsewhere.png'), 0o664)
os.symlink(os.path.join(TOP, 'elsewhere.png'), os.path.join(d, f))
code, out = run(d, z('one_picture'))
check(code == 0 and os.path.islink(os.path.join(d, f)) and rd(TOP, 'elsewhere.png') != old and os.stat(os.path.join(TOP, 'elsewhere.png')).st_mode & 0o777 == 0o664, 'a linked file stays a link, and keeps its mode')


def png(w_, h_, ctype, raw, *more):
    c = lambda k, b_: struct.pack('>I', len(b_)) + k + b_ + struct.pack('>I', zlib.crc32(k + b_))
    return b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w_, h_, 8, ctype, 0, 0, 0)) + b''.join(c(*m) for m in more) + c(b'IDAT', zlib.compress(raw)) + c(b'IEND', b'')


def pixels(data):
    n = b''.join(data[m.start() + 4:m.start() + 4 + struct.unpack('>I', data[m.start() - 4:m.start()])[0]] for m in re.finditer(b'IDAT', data))
    return zlib.decompress(n)


d = copy()
import png as pypng
wd, ht, rowsx, _ = pypng.Reader(bytes=rd(d, f)).asRGBA8()
flat = b''.join(bytes(r) for r in rowsx)
wr(png(wd * 2, ht // 2, 6, b''.join(b'\0' + flat[i * wd * 8:(i + 1) * wd * 8] for i in range(ht // 2))), d, f)
save(d, f)
refused(d, z('one_picture'), 'the same bytes in another shape', 'contains a different image')

ci = next(p for p in listed(z('every_format'))['pictures'] if p.get('palette') and p['palette']['id'] in w)
d = copy()
pf = w[ci['palette']['id']]
pw, ph, prow, _ = pypng.Reader(bytes=rd(d, pf)).asRGBA8()
prow = [bytearray(r) for r in prow]
prow[0][0] ^= 0x80
wr(png(pw, ph, 6, b''.join(b'\0' + bytes(r) for r in prow)), d, pf)
save(d, pf)
code, out = run(d, z('every_format'))
check(code == 0 and 'LOOK: ' in out and pf in out, 'a palette that the clone changed: it says to look: ' + next((l for l in out.splitlines() if l.startswith('LOOK')), '')[:150])

# ---------------------------------------------------------------- ended on the way. The n-th file written is where it happens
CUT = '''
import os, sys, signal, runpy
n, how = [%d], %r
real = os.replace
def replace(a, b):
    n[0] -= 1
    if n[0] == 0:
        if how == 'full': sys.modules['builtins'].open = full
        else: os.kill(os.getpid(), getattr(signal, how))
    return real(a, b)
was = open
def full(p, mode='r', *a, **k):
    if 'w' in mode: raise OSError(28, 'No space left on device', str(p))
    return was(p, mode, *a, **k)
os.replace = replace
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name='__main__')
'''
e = listed(z('mixed'))
n_files = len(targets(base, e))
for how in ('SIGINT', 'SIGTERM', 'SIGHUP'):
    for n in (1, n_files):
        d = copy()
        before = tree(d)
        code, out = run(d, z('mixed'), wrap=CUT % (n, how))
        diff = apart(before, tree(d))
        check(code != 0 and not diff and 'Traceback' not in out and 'as it was' in out, '%s at file %d of %d: everything is as it was%s' % (how, n, n_files, ' DIFFERENT %s' % diff[:3] if diff else ''))
for n in (1, 3, n_files):
    d = copy()
    code, out = run(d, z('mixed'), wrap=CUT % (n, 'SIGKILL'))
    code2, out2 = run(d, z('mixed'))
    now = {k: v for k, v in tree(d).items() if k != 'assets/.asset_state.tsv'}
    check(code == -9 and code2 == 0 and now == done['mixed'] and keeper(d, 'check')[0] == 0, 'killed at file %d of %d: the next run finishes it, all %d kept%s' % (n, n_files, n_files, '' if now == done['mixed'] else ' DIFFERENT %s' % apart(now, done['mixed'])[:4]))
STUB = 'import sys, os, time\nimport asset_patches_real as real\nfrom asset_patches_real import *\nfrom asset_patches_real import _read_state, _read, _moving\nif __name__ == "__main__":\n    '


def stub(d, body):
    os.rename(os.path.join(d, 'tools/asset_patches.py'), os.path.join(d, 'tools/asset_patches_real.py'))
    wr((STUB + body + '\n').encode(), d, 'tools/asset_patches.py')


def unstub(d):
    os.replace(os.path.join(d, 'tools/asset_patches_real.py'), os.path.join(d, 'tools/asset_patches.py'))


d = copy()
stub(d, 'real.main(["save"] + sys.argv[2:5]); open("asset_patches/x.png.part", "w").close(); os.kill(os.getppid(), 9)')
run(d, z('mixed'))
unstub(d)
os.remove(os.path.join(d, 'asset_patches/x.png.part'))
code, out = run(d, z('mixed'))
now = {k: v for k, v in tree(d).items() if k != 'assets/.asset_state.tsv'}
check(code == 0 and now == done['mixed'], 'killed while the clone\'s tool was keeping them: the next run finishes it')
d = copy()
before = tree(d)
code, out = run(d, z('mixed'), wrap=CUT % (4, 'full'))
full = [code != 0, 'Traceback' not in out, 'COULD BE PUT BACK' in out, 'restore' in out, out.count('No space left') >= 3]
if not all(full):
    print(full, out)
check(all(full), 'a full disk that stays full: it says what is left: ' + ' '.join(out.split('NOT EVERYTHING')[-1].split())[:160])
code, out = run(d, z('mixed'))
now = {k: v for k, v in tree(d).items() if k != 'assets/.asset_state.tsv'}
check(code == 0 and now == done['mixed'], 'and with room again, the next run finishes it')

for how, body in (('keeps some and then fails', 'r = real.main(["save"] + sys.argv[2:4]); print("no room left"); sys.exit(1)'), ('keeps nothing', 'sys.exit(1)'), ('dies', 'real.main(["save"] + sys.argv[2:3]); os.kill(os.getpid(), 9)'), ('says it did and did not', 'sys.exit(0)')):
    d = copy()
    wr(tex.encode(), d, g)
    save(d, g)                              # a kept change of the developer's in one of the files
    run(d, z('one_picture'))
    if how == 'dies':                       # and the folder of kept changes is a link to another place
        shutil.move(os.path.join(d, 'asset_patches/actors'), os.path.join(TOP, 'my_changes'))
        os.symlink(os.path.join(TOP, 'my_changes'), os.path.join(d, 'asset_patches/actors'))
    stub(d, body)
    before, linked = tree(d), tree(os.path.join(TOP, 'my_changes')) if how == 'dies' else None
    code, out = run(d, z('colours'))
    diff = apart(before, tree(d)) + (apart(linked, tree(os.path.join(TOP, 'my_changes'))) if linked else [])
    check(code != 0 and not diff and 'as it was' in out and 'Traceback' not in out, 'the clone\'s tool %s: every file is as it was%s%s' % (how, ', through a link too' if linked else '', ' DIFFERENT: %s' % diff[:4] if diff else ''))

d = copy()
stub(d, 'open("../" + os.path.basename(os.getcwd()) + ".here", "w").close(); time.sleep(6); sys.exit(real.main(sys.argv[1:]) or 0)')
p = run(d, z('colours'), wait=False)
flag = os.path.join(TOP, os.path.basename(d) + '.here')
end = time.time() + 30
while not os.path.exists(flag) and time.time() < end:
    time.sleep(0.05)
code2, out2 = run(d, z('one_picture'))
mid = rd(d, f)
out = p.communicate()[0].decode()
check(code2 != 0 and 'another run' in out2 and mid == rd(orig(d, f)) and p.returncode == 0 and not os.path.exists(os.path.join(d, 'assets/.asset_explorer.lock')), 'two runs at once: the second waits its turn, the first goes through')

# ---------------------------------------------------------------- a zip that is not right
d = copy()
tmp = os.path.join(TOP, 'bad.zip')
pic = one['path']


def edit_list(fn):
    def change(files):
        e_ = json.loads(files['eltale_decomp_edits.json'])
        fn(e_)
        files['eltale_decomp_edits.json'] = json.dumps(e_)
    return change


with zipfile.ZipFile(z('mixed')) as a_:
    another = next(a_.read(p['path']) for p in listed(z('mixed'))['pictures'] if p['path'] != pic)
wav = next(i for i, p in w.items() if p.endswith('.wav'))
raw = rd(z('one_picture'))
wr(raw[:len(raw) // 2], tmp)
refused(d, tmp, 'half a zip', 'cannot be read as a zip')
bomb = png(one['width'], one['height'], 6, b'\0' * (200 << 20))
P, N = 'one_picture', 'eltale_decomp_edits.json'
for what, says, src, fn in (
        ('another picture under the name', 'not the image', P, lambda fs: fs.update({pic: another})), ('a picture that unpacks to 200 MB', 'not the image', P, lambda fs: fs.update({pic: bomb})),
        ('no list', 'has no ' + N, P, lambda fs: fs.update({N: None})), ('no picture', 'has no ' + pic, P, lambda fs: fs.update({pic: None})), ('a list that is no JSON', 'damaged', P, lambda fs: fs.update({N: b'{'})),
        ('a list of a hundred thousand brackets', 'damaged', P, lambda fs: fs.update({N: b'[' * 100000})), ('a later version', 'version 2', P, edit_list(lambda e_: e_.update(version=2))),
        ('another tool\'s list', 'not a list of edits', P, edit_list(lambda e_: e_.update(what='x'))), ('an identity that is a path', 'damaged', P, edit_list(lambda e_: e_['pictures'][0].update(id='../../etc/passwd'))),
        ('an identity the clone has not', 'no such file', P, edit_list(lambda e_: e_['pictures'][0].update(id='asset-99999'))), ('an identity of another kind of file', 'different format', P, edit_list(lambda e_: e_['pictures'][0].update(id='asset-10983'))),
        ('a wrong size', 'not the image', P, edit_list(lambda e_: e_['pictures'][0].update(width=4))), ('a picture twice', 'damaged', P, edit_list(lambda e_: e_['pictures'].append(dict(e_['pictures'][0])))),
        ('a hash that is none', 'damaged', P, edit_list(lambda e_: e_['pictures'][0].update(after='x'))), ('not_carried that is no list of reasons', 'damaged', P, edit_list(lambda e_: e_.update(not_carried=['x']))),
        ('no word of its ROM', 'damaged', P, edit_list(lambda e_: e_.pop('made_from'))), ('a colour past the end of its list', 'damaged', 'colours', edit_list(lambda e_: e_['colours'][0].update(number=40))),
        ('a colour out of range', 'damaged', 'colours', edit_list(lambda e_: e_['colours'][0].update(to=[1, 2, 300]))), ('true for a number', 'damaged', 'colours', edit_list(lambda e_: e_['colours'][0].update(to=[1, 2, True]))),
        ('a colour in a sound', 'not a display list', 'colours', edit_list(lambda e_: [c.update(list=wav, number=i, was=[i, 0, 0], in_list=[[0, 0, 0], [1, 0, 0], [2, 0, 0]]) for i, c in enumerate(e_['colours'])]))):
    refused(d, rezip(z(src), tmp, fn), what, says)
nothing = edit_list(lambda e_: (e_.update(pictures=[], builds=None), e_['not_carried'].append(dict(what='a\x1b[2Jb', why='a test', bytes=1, **{'from': []}))))
code, out = run(d, rezip(z('one_picture'), tmp, nothing))
check(code == 0 and '\x1b' not in out and 'nothing to do' in out, 'control codes in a name are not printed')
os.makedirs(os.path.join(TOP, 'nowhere'))
refused(os.path.join(TOP, 'nowhere'), z('mixed'), 'a folder that is no clone', 'not a clone')
wr(b'', d, 'assets/.split_running')
refused(d, z('mixed'), 'a clone whose ./configure was cut off', 'interrupted')
os.remove(os.path.join(d, 'assets/.split_running'))
os.remove(os.path.join(d, 'assets/.asset_state.tsv'))
refused(d, z('mixed'), 'a clone that was never configured', 'run ./configure')
code, out = run(base, rezip(z('one_picture'), tmp, nothing))
check(code == 0 and 'NOT TRANSFERRED' in out and 'nothing to do' in out, 'what could not be carried is said: ' + out.splitlines()[0][:140])

# ---------------------------------------------------------------- one ROM: the clone builds what the application built
b_ = tempfile.mkdtemp(dir=TOP)
subprocess.run(['bash', '-c', 'tar -C "$1" --exclude=./.git --exclude=./.venv -cf - . | tar -C "$2" -xf -', 'x', CLONE, b_], check=True)
os.symlink(os.path.join(CLONE, '.venv'), os.path.join(b_, '.venv'))
for name in ('every_format', 'colours', 'mixed'):
    reset(b_)
    code, out = run(b_, z(name))
    r = subprocess.run(['ninja'], cwd=b_, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    log = r.stdout.decode('utf-8', 'replace')
    subprocess.run([PY, '-B', 'tools/n64crc.py', 'build/eltail.jp.z64'], cwd=b_, stdout=subprocess.DEVNULL, check=True)
    got, want = hashlib.sha1(rd(b_, 'build/eltail.jp.z64')).hexdigest(), hashlib.sha1(rd(ZIPS, name + '.z64')).hexdigest()
    check(code == 0 and got == want, '%s: the clone builds the application\'s ROM, %s%s' % (name, got[:12], '' if got == want else ' (the application\'s %s; %s)' % (want[:12], ' '.join(l for l in log.splitlines() if 'rror' in l or 'FAIL' in l)[:200])))

shutil.rmtree(TOP, ignore_errors=True)
print('RESULT: OK' if not fails else 'RESULT: FAILED (%d)' % fails)
sys.exit(1 if fails else 0)
