"""Apply the edits that Eltale Asset Explorer saved for the decompilation ("Save for the decompilation") to a clone of the decompilation.

    python3 apply_to_decomp.py EDITS.zip [--clone CLONE] [--check]

Run it where the clone builds (Linux or WSL), in the clone's directory or with --clone. The clone must have been configured (./configure).
See README.md.

It changes nothing until it has validated everything:
- Each file is located by its asset identity, wherever the clone now stores it.
- The reference is what the clone keeps: a file's unmodified extracted copy plus your kept change (asset_patches/). A file with an edit
  that is not yet kept, or a kept change that is not applied to its file, is named, and nothing is written: keep or discard it first.
- That kept state must be the image the edit was made from, or already the edited one. A display list must set exactly the colours that
  the application saw, in the same order, and use the colours being changed for the same surfaces. Anything else is other work of yours.
- The clone's own converter (tools/image_converter.py) must produce exactly the bytes that the application produced.
Only then does it copy the files of yours that it is about to replace to asset_explorer_before/, write the new files, and keep them with
the clone's own tools/asset_patches.py. If anything fails, it restores its own files, and only those. If it is terminated, run it again:
it completes what is missing.

Requires only the Python standard library and what the clone provides.
"""
import argparse, contextlib, datetime, hashlib, importlib, json, os, re, shutil, signal, struct, subprocess, sys, tempfile, zipfile, zlib

WHAT, VERSION = 'Eltale Asset Explorer: edits for the Eltale decompilation', 1
LIST = 'eltale_decomp_edits.json'
STATE, RUNNING, LOCK = 'assets/.asset_state.tsv', 'assets/.split_running', 'assets/.asset_explorer.lock'
CONVERTER, KEEPER, ROM = 'tools/image_converter.py', 'tools/asset_patches.py', 'build/eltail.jp.z64'
KEPT, SAFE, TEMP = 'asset_patches', 'asset_explorer_before', '.asset_explorer'
IDENT, SHA = re.compile(r'asset-\d{5}'), re.compile(r'[0-9a-f]{40}')
# a format's PNG as the decompilation writes it: (colour type, samples a pixel), 8 bits each
FORMATS = {'rgba16': (6, 4), 'ci4': (3, 1), 'ci8': (3, 1), 'i4': (0, 1), 'i8': (0, 1), 'ia4': (4, 2)}
LISTS = ('.gfx.inc.c', '.gfxrecords.inc.c')
BIG = 16 << 20
PNG = b'\x89PNG\r\n\x1a\n'


class Stop(Exception):
    """nothing is written, or everything is put back; the text says why"""


class Left(Exception):
    """not everything could be put back; the text says what"""


class Signalled(BaseException):
    """the script was told to end"""


sha = lambda b: hashlib.sha1(b).hexdigest()
shown = lambda s: re.sub(r'[\x00-\x1f\x7f-\x9f]', '?', str(s))


def read(path):
    with open(path, 'rb') as f:
        return f.read()


def write(path, data, mode=None):
    """whole or not at all; a link stays a link, and the file keeps its mode"""
    path = os.path.realpath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if mode is None and os.path.exists(path):
        mode = os.stat(path).st_mode & 0o7777
    with open(path + TEMP, 'wb') as f:
        f.write(data)
    if mode is not None:
        os.chmod(path + TEMP, mode)
    os.replace(path + TEMP, path)


def drop(path):
    with contextlib.suppress(FileNotFoundError):
        os.remove(path)


# ---------------------------------------------------------------- the edits
def is_colour(c):
    return isinstance(c, list) and len(c) == 3 and all(type(v) is int and 0 <= v <= 255 for v in c)


def good_picture(p):
    return (isinstance(p, dict) and IDENT.fullmatch(str(p.get('id'))) and isinstance(p.get('path'), str) and p.get('format') in FORMATS
            and all(type(p.get(k)) is int and 0 < p[k] <= 4096 for k in ('width', 'height')) and all(SHA.fullmatch(str(p.get(k))) for k in ('before', 'after'))
            and (p.get('palette') is None or isinstance(p['palette'], dict) and IDENT.fullmatch(str(p['palette'].get('id'))) and SHA.fullmatch(str(p['palette'].get('sha1')))
                 and p['palette'].get('colours') in (16, 256)))


def good_colour(c):
    return (isinstance(c, dict) and IDENT.fullmatch(str(c.get('list'))) and isinstance(c.get('path'), str) and type(c.get('number')) is int and is_colour(c.get('was'))
            and is_colour(c.get('to')) and isinstance(c.get('in_list'), list) and all(is_colour(x) for x in c['in_list']) and 0 <= c['number'] < len(c['in_list'])
            and c['in_list'][c['number']] == c['was'])


def load_edits(path):
    """(the list, {picture's path in the zip: its PNG}); everything it says is checked for form here, so the rest can rely on it"""
    try:
        z = zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile) as e:
        raise Stop('%s cannot be read as a zip: %s' % (path, e))
    with z:
        def member(name):
            try:
                if z.getinfo(name).file_size > BIG:
                    raise Stop('%s in the zip is too large to be an edit' % shown(name))
                return z.read(name)
            except KeyError:
                raise Stop('the zip has no %s: was it saved by "Save for the decompilation"?' % shown(name))
            except (zipfile.BadZipFile, zlib.error, RuntimeError, NotImplementedError, EOFError) as e:
                raise Stop('%s in the zip is damaged: %s' % (shown(name), e))
        try:
            e = json.loads(member(LIST).decode('utf-8'))
        except (ValueError, RecursionError):
            raise Stop('%s in the zip is damaged' % LIST)
        if not isinstance(e, dict) or e.get('what') != WHAT:
            raise Stop('the zip\'s %s is not a list of edits for the decompilation' % LIST)
        if e.get('version') != VERSION:
            raise Stop('these edits use format version %s, but this script reads version %d: use the apply_to_decomp.py that came with the version of Eltale Asset Explorer that saved them' % (shown(e.get('version')), VERSION))
        pics, cols, left, base = e.get('pictures'), e.get('colours'), e.get('not_carried'), e.get('made_from')
        if not (all(isinstance(x, list) for x in (pics, cols, left)) and all(good_picture(p) for p in pics) and all(good_colour(c) for c in cols) and all(isinstance(n, dict) for n in left)
                and isinstance(base, dict) and SHA.fullmatch(str(base.get('rom_sha1'))) and (e.get('builds') is None or SHA.fullmatch(str(e['builds'])))
                and len({p['id'] for p in pics}) == len(pics) and len({(c['list'], c['number']) for c in cols}) == len(cols)):
            raise Stop('the zip\'s %s is damaged' % LIST)
        return e, {p['path']: member(p['path']) for p in pics}


# ---------------------------------------------------------------- PNGs
def chunks(data, name):
    if data[:8] != PNG:
        raise Stop('%s is not a PNG' % name)
    out, o = [], 8
    while o + 12 <= len(data):
        n, kind = struct.unpack('>I4s', data[o:o + 8])
        body = data[o + 8:o + 8 + n]
        if len(body) < n or o + 12 + n > len(data) or struct.unpack('>I', data[o + 8 + n:o + 12 + n])[0] != zlib.crc32(kind + body):
            raise Stop('%s is a damaged PNG' % name)
        out.append((kind, body))
        o += 12 + n
    return out


def carried(png, p):
    """the zip's picture, if it is of the form that the application writes: its size, its colour type, and no more data than that takes"""
    name, (ctype, per) = shown(p['path']), FORMATS[p['format']]
    cs = chunks(png, name)
    if not cs or cs[0] != (b'IHDR', struct.pack('>IIBBBBB', p['width'], p['height'], 8, ctype, 0, 0, 0)):
        raise Stop('%s in the zip is not the image that its list describes: the zip is damaged or was modified' % name)
    want, d = (p['width'] * per + 1) * p['height'], zlib.decompressobj()
    try:
        raw = d.decompress(b''.join(b for k, b in cs if k == b'IDAT'), want + 1)
    except zlib.error as e:
        raise Stop('%s is a damaged PNG: %s' % (name, e))
    if len(raw) != want:
        raise Stop('%s in the zip is not the image that its list describes: the zip is damaged or was modified' % name)
    return cs


def with_palette(cs, original, name):
    """a colour-indexed picture with the palette that the clone's own file has: the build reads the indices alone, and asset_patches.py keeps no other palette"""
    own = [c for c in chunks(original, name) if c[0] in (b'PLTE', b'tRNS')]
    out = []
    for c in cs:
        if c[0] == b'IDAT' and own is not None:
            out, own = out + own, None
        if c[0] not in (b'PLTE', b'tRNS'):
            out.append(c)
    return PNG + b''.join(struct.pack('>I', len(b)) + k + b + struct.pack('>I', zlib.crc32(k + b)) for k, b in out)


# ---------------------------------------------------------------- display lists
def without_comments(text):
    """the text with its comments blanked, every other character in its place"""
    return re.sub(r'/\*.*?\*/|//[^\n]*', lambda m: re.sub(r'[^\n]', ' ', m[0]), text, flags=re.S)


def commands(text):
    """[(name, start of its arguments, end, [argument spans])] of the macros of a display list, comments already blanked"""
    out = []
    for m in re.finditer(r'\b(gs[A-Z]\w*)\s*\(', text):
        depth, i, at, args = 1, m.end(), m.end(), []
        while i < len(text) and depth:
            c = text[i]
            if c in '([{':
                depth += 1
            elif c in ')]}':
                depth -= 1
            if c == ',' and depth == 1 or not depth:
                args.append((at, i))
                at = i + 1
            i += 1
        out.append((m[1], m.end(), i, args))
    return out


NUMBER = re.compile(r'(\s*\(*\s*)(0[xX][0-9a-fA-F]+|\d+)(\s*\)*\s*)')
DRAWS = re.compile(r'Load|Vertex|Triangle|DisplayList|SetTextureImage|SetCombine|SetTile|BranchList')


def colours_of(text, f):
    """[((r, g, b), their argument spans, what is drawn on either side of it)] of a list's colour commands, in their order"""
    bare = without_comments(text)
    if re.search(r'^[ \t]*#[ \t]*(if|ifdef|ifndef|elif|else)\b', bare, re.M):
        raise Stop('%s contains parts that are compiled only under a condition (#if): change its colours by hand' % f)
    cs, out = commands(bare), []
    at = [i for i, c in enumerate(cs) if c[0] == 'gsDPSetPrimColor']
    for n, i in enumerate(at):
        args = cs[i][3]
        ms = [NUMBER.fullmatch(text[a:b]) for a, b in args[2:5]]
        if len(args) != 6 or not all(ms):
            line = text.count('\n', 0, cs[i][1]) + 1
            raise Stop('%s, line %d: a colour is not written as three numeric values: change the colours in this display list by hand' % (f, line))
        # what a colour belongs to is what is loaded and drawn around it: from the colour before to the colour after
        near = cs[(at[n - 1] + 1 if n else 0):i] + [None] + cs[i + 1:(at[n + 1] if n + 1 < len(at) else len(cs))]
        around = tuple(c and (c[0], re.sub(r'\s+', '', bare[c[1]:c[2]]) if DRAWS.search(c[0]) else '') for c in near)
        out.append(([int(m[2], 0) for m in ms], args[2:5], around))
    return out


# ---------------------------------------------------------------- the clone
class Clone:
    """the clone, whose folder is the current one"""

    def __init__(self):
        for need in (CONVERTER, KEEPER, 'eltail.jp.yaml'):
            if not os.path.isfile(need):
                raise Stop('%s is not a clone of the decompilation (it has no %s): run this script in your clone\'s directory, or pass its path with --clone' % (os.getcwd(), need))
        if os.path.exists(RUNNING):
            raise Stop('the clone\'s last ./configure run was interrupted (%s still exists): run ./configure again first' % RUNNING)
        if not os.path.isfile(STATE):
            raise Stop('the clone has no %s: run ./configure in it first, using version 1.0 of the decompilation (released on 2026-12-19) or later' % STATE)
        sys.path.insert(0, os.path.abspath('tools'))
        sys.dont_write_bytecode = True
        self.conv, self.keeper = importlib.import_module('image_converter'), importlib.import_module('asset_patches')
        self.work = tempfile.TemporaryDirectory(prefix='asset_explorer_')
        self.look()
        if not self.plan.names.path:
            raise Stop('the clone does not record the identity of each asset file (assets/.files.tsv): run ./configure in it again')
        moving = getattr(self.keeper, '_moving', None)
        if moving and moving('.'):
            raise Stop('the clone is partway through `tools/asset_patches.py migrate --write`: run that command again first')

    def look(self):
        """what the clone keeps, as it stands now"""
        self.plan, self.state = self.keeper.Plan('.'), self.keeper._read_state('.')

    def file(self, ident, path):
        rel = self.plan.names.path.get(ident)
        f = rel and os.path.normpath(os.path.join('assets', rel)).replace(os.sep, '/')
        if not f or not os.path.isfile(f):
            raise Stop('%s (%s): the clone has no such file' % (shown(path), ident))
        return f

    def original(self, f):
        p = 'assets/.original/' + f[len('assets/'):]
        if not os.path.isfile(p):
            raise Stop('%s: the clone has no unmodified copy of it: run ./configure' % f)
        return p

    def mine(self, f):
        """the kept changes that go into this file"""
        return [k for k in self.plan.kept if os.path.normpath(f) in [os.path.normpath(x) for x in k.files]]

    def kept(self, f):
        """(what the clone keeps for this file: its untouched copy with your kept change, whether the file holds just that)"""
        key, was = os.path.normpath(f), self.state.get(f)
        if was and was.original and was.original != sha(read(self.original(f))):
            raise Stop('%s: its unmodified copy has changed since the last ./configure run: run ./configure again first' % f)
        for k in self.mine(f):
            if k.path in self.plan.errors:
                raise Stop('%s: your kept change %s no longer applies (%s): resolve that first' % (f, k.path, self.plan.errors[k.path][1]))
            if len(k.files) > 1:
                raise Stop('%s: your kept change %s now applies to several files: run `python3 tools/asset_patches.py migrate --write` first' % (f, k.path))
        want = self.plan.expected(key)
        return want, self.keeper.same_content(key, want)

    def unkept(self, f):
        """why a file that does not hold just what is kept is left alone"""
        if self.mine(f) and self.keeper.same_content(os.path.normpath(f), self.untouched(f)):
            return '%s: your kept change %s is not applied to the file: run `python3 tools/asset_patches.py restore %s` to apply it, then run this script again' % (f, self.mine(f)[0].path, f)
        return ('%s has an edit that is not kept: keep it with `python3 tools/asset_patches.py save %s`, or discard it with `restore`, then run this script again' % (f, f))

    def untouched(self, f):
        p = self.original(f)
        return read(p) if f.endswith('.png') else self.keeper._read(p)

    def texels(self, fmt, data, name):
        """the bytes the clone's build would make of this PNG"""
        p = os.path.join(self.work.name, 'picture.png')
        with open(p, 'wb') as o:
            o.write(data)
        try:
            got = self.conv.convert(fmt, p)
        except self.conv.Refused as e:
            raise Stop('%s: the clone\'s image converter rejects it: %s' % (name, e))
        return bytes(got[0] if isinstance(got, tuple) else got)

    def built(self, f, made_from):
        """whether the edits were made on a ROM that this clone built itself, changed, and after it last wrote this file"""
        if made_from.get('original') is not False or not os.path.isfile(ROM) or os.stat(f).st_mtime > os.stat(ROM).st_mtime:
            return False
        if not hasattr(self, '_rom'):
            self._rom = sha(read(ROM))
        return self._rom == made_from['rom_sha1']


def plan_picture(clone, p, png):
    """(file, its new content or None where it stays as it is, whether it still has to be kept); raises Stop with what is in the way"""
    f, name = clone.file(p['id'], p['path']), shown(p['path'])
    if not f.endswith('.%s.png' % p['format']):
        raise Stop('%s: the clone stores it in a different format from the edit\'s %s' % (f, p['format']))
    cs = carried(png, p)
    new = with_palette(cs, read(clone.original(f)), f) if p['format'].startswith('ci') else png
    if sha(clone.texels(p['format'], new, name)) != p['after']:
        raise Stop('%s in the zip is not the image that its list describes: the zip is damaged or was modified' % name)
    base, settled = clone.kept(f)
    had = sha(clone.texels(p['format'], base, f))
    size = struct.unpack('>II', dict(chunks(base, f)).get(b'IHDR', bytes(8))[:8])
    if had not in (p['before'], p['after']) or size != (p['width'], p['height']):
        if not settled and sha(clone.texels(p['format'], read(f), f)) in (p['before'], p['after']):
            raise Stop(clone.unkept(f))
        raise Stop('%s contains a different image from the one the edit was made from: either it contains other work of yours, or the ROM you had open was not built from this clone' % f)
    if had == p['after'] or settled:
        if not settled:
            raise Stop(clone.unkept(f))
        return f, None if had == p['after'] else new, had != p['after']
    if sha(clone.texels(p['format'], read(f), f)) != p['after']:
        raise Stop(clone.unkept(f))
    return f, None, True            # this very edit, not kept yet: an earlier run was cut off, or somebody made it by hand


def plan_colours(clone, ident, cs, made_from):
    """the same for all the colours of one display list"""
    f = clone.file(ident, cs[0]['path'])
    if not f.endswith(LISTS):
        raise Stop('%s is not a display list' % f)
    seen, want = cs[0]['in_list'], {c['number']: c for c in cs}
    if any(c['in_list'] != seen for c in cs):
        raise Stop('the zip\'s colours for %s are inconsistent: the zip is damaged' % f)
    text, settled = clone.kept(f)
    have, first = colours_of(text, f), colours_of(clone.untouched(f), f)
    if len(have) != len(seen) or not all(rgb == seen[i] or i in want and rgb == want[i]['to'] for i, (rgb, _, _) in enumerate(have)):
        raise Stop('%s sets different colours from the display list the edit was made from (%d now, %d then): either it contains other work of yours, or the ROM you had open was not built from this clone. Requested: %s'
                   % (f, len(have), len(seen), '; '.join('colour %d from %s to %s' % (c['number'] + 1, c['was'], c['to']) for c in cs)))
    # the same colours in the same order, but do they colour the same? Where the list draws otherwise than the original's, only a ROM of this very clone tells
    if any(len(first) != len(have) or first[i][2] != have[i][2] for i in want) and not clone.built(f, made_from):
        raise Stop('%s uses the colours to be changed for different surfaces from the original. Build your clone, open its ROM and catalogue in Eltale Asset Explorer, and choose the colours there' % f)
    new, at = [], 0
    for i, (rgb, spans, _) in enumerate(have):
        if i in want and rgb != want[i]['to']:
            for (a, b), v in zip(spans, want[i]['to']):
                m = NUMBER.fullmatch(text[a:b])
                new += [text[at:a], m[1], '0x%02X' % v if m[2][:2] in ('0x', '0X') else str(v), m[3]]
                at = b
    new = ''.join(new) + text[at:]
    if new == text or settled:
        if not settled:
            raise Stop(clone.unkept(f))
        data = new.encode('utf-8')
        return f, None if new == text else data.replace(b'\n', b'\r\n') if b'\r\n' in read(f) else data, new != text
    if not clone.keeper.same_content(os.path.normpath(f), new):
        raise Stop(clone.unkept(f))
    return f, None, True


def palettes(clone, edits):
    """what to look at: a colour-indexed picture is kept as colour numbers, so in a clone with another palette its colours are others"""
    out = []
    for p in edits['pictures']:
        q = p.get('palette')
        if not q:
            continue
        with contextlib.suppress(Stop):
            pic = clone.file(p['id'], p['path'])
            rel = clone.plan.names.path.get(q['id'])
            if not rel or not rel.endswith('.png'):
                out.append('%s is drawn with palette %s, which the decompilation stores in a record file rather than as an image, so its colours cannot be compared here: '
                           'if your clone changed that palette, check the image in the game' % (pic, q['id']))
                continue
            f = clone.file(q['id'], q['id'])
            if sha(clone.texels('rgba16', read(f), f)[:2 * q['colours']]) != q['sha1']:
                out.append('%s is drawn with the colours of %s, which differ in this clone from the ROM the edit was made from: check the image in the game' % (pic, f))
    return sorted(set(out))


def make_plan(clone, edits, pngs):
    """({file: its new content, or None: only to be kept}, [file that has and keeps its edit already]); raises Stop with every obstacle"""
    todo, done, wrong, lists = {}, [], [], {}
    for c in edits['colours']:
        lists.setdefault(c['list'], []).append(c)
    jobs = [lambda p=p: plan_picture(clone, p, pngs[p['path']]) for p in edits['pictures']] + [lambda i=i, cs=cs: plan_colours(clone, i, cs, edits['made_from']) for i, cs in lists.items()]
    for n, job in enumerate(jobs, 1):
        if not n % 250:
            print('checked %d of %d' % (n, len(jobs)), flush=True)
        try:
            f, new, keep = job()
            if not os.access(f, os.W_OK):
                raise Stop('%s is write-protected' % f)
        except (Stop, clone.keeper.PatchError, OSError) as e:
            wrong.append(str(e))
            continue
        if keep:
            todo[f] = new
        else:
            done.append(f)
    if wrong:
        raise Stop('%d problem(s) prevent this run:\n  - %s' % (len(wrong), '\n  - '.join(wrong)))
    return todo, done


# ---------------------------------------------------------------- the writing
@contextlib.contextmanager
def alone():
    """one run at a time in a clone; the system lets go of the lock when a run ends, however it ends"""
    while True:
        fd = os.open(LOCK, os.O_RDWR | os.O_CREAT, 0o644)
        try:
            try:
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except ImportError:
                import msvcrt
                msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        except OSError:
            os.close(fd)
            raise Stop('another run of this script is in progress in this clone: wait for it to finish')
        with contextlib.suppress(OSError):
            if os.path.samestat(os.fstat(fd), os.stat(LOCK)):
                break
        os.close(fd)            # the run before took its lock file away in between
    try:
        yield
    finally:
        if os.name == 'nt':
            os.close(fd)
            with contextlib.suppress(OSError):
                os.remove(LOCK)
        else:
            drop(LOCK)
            os.close(fd)


def on_signals(handler):
    for s in ('SIGINT', 'SIGTERM', 'SIGHUP'):
        if hasattr(signal, s):
            with contextlib.suppress(ValueError, OSError):
                signal.signal(getattr(signal, s), handler)


def told_to_end(number, frame):
    raise Signalled(number)


def kept_files(clone, f):
    """every path in asset_patches/ that keeping this file may write or remove"""
    at = KEPT + '/' + f[len('assets/'):]
    out = [at, at + '.base', at + '.patch']
    for k in clone.mine(f):
        out += [k.path.replace(os.sep, '/'), k.path.replace(os.sep, '/') + '.base']
    return list(dict.fromkeys(out))


def state_rows(files):
    """{file: its line} of the clone's state file"""
    with open(STATE, encoding='utf-8', newline='') as f:
        lines = f.readlines()
    return {l.split('\t')[0]: l for l in lines if not l.startswith('#') and l.split('\t')[0] in files}, lines


def put_in(clone, todo, name):
    """write the files and keep them; if any of it fails, put back what this run changed and nothing else. Returns the folder with copies of the
    developer's own versions, or None"""
    files = sorted(todo)
    ours = {p: None for f in files for p in [f] + kept_files(clone, f)}
    for p in ours:                  # what a run that was killed may have left half written
        drop(os.path.realpath(p) + TEMP)
        drop(p + '.part')
    for p in ours:
        if os.path.isfile(p):
            ours[p] = read(p), os.stat(p).st_mode & 0o7777
    rows, _ = state_rows(set(files))
    folders = {d for p in ours for d in parents(p) if os.path.isdir(d)}
    # a file that holds this very edit already is not replaced, so it is nothing to copy
    copies = {p: b for p, (b, _) in ((p, v) for p, v in ours.items() if v) if p.startswith(KEPT + '/') or todo[p] is not None and b != read(clone.original(p))}
    safe = None
    try:
        if copies:
            safe, n = '%s/%s-%s' % (SAFE, re.sub(r'[^\w.-]+', '_', name), datetime.datetime.now().strftime('%Y%m%d-%H%M%S')), 1
            while os.path.exists(safe if n == 1 else '%s.%d' % (safe, n)):
                n += 1
            safe = safe if n == 1 else '%s.%d' % (safe, n)
            for p, b in copies.items():
                write(os.path.join(safe, *p.split('/')), b)
        for f in files:
            if todo[f] is not None:
                write(f, todo[f])
        for i in range(0, len(files), 100):
            r = subprocess.run([sys.executable, '-B', KEEPER, 'save', *files[i:i + 100]], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
            said = [l for l in r.stdout.decode('utf-8', 'replace').splitlines() if l.strip()]
            odd = [l for l in said if not re.search(r': saved asset_patches.* (whole|\(\+\d+ -\d+ lines\))$', l)]
            if r.returncode:
                raise Stop('the clone\'s %s did not save the edits:\n  %s' % (KEEPER, '\n  '.join(odd or said or ['it ended with status %d' % r.returncode])))
            for l in odd:
                print('  ' + l)
            if len(files) > 100:
                print('saved %d of %d' % (min(i + 100, len(files)), len(files)), flush=True)
        clone.look()
        lost = [f for f in files if not clone.mine(f) or not clone.kept(f)[1] or todo[f] is not None and read(f) != todo[f]]
        if lost:
            raise Stop('these files were not kept as written: ' + ', '.join(lost))
    except BaseException as e:
        on_signals(signal.SIG_IGN)          # a second Ctrl-C must not cut this short
        left = put_back(ours, rows, folders)
        if left:
            raise Left('%s\nNOT EVERYTHING COULD BE PUT BACK:\n  - %s\n%sAn original file comes back with `python3 %s restore FILE`.'
                       % (why(e), '\n  - '.join(left), 'Your own versions are in %s\n' % os.path.abspath(safe) if safe else '', KEEPER)) from e
        if safe:
            shutil.rmtree(safe, ignore_errors=True)
            with contextlib.suppress(OSError):
                os.rmdir(SAFE)
        raise Stop('%s\nEvery file is as it was.' % why(e)) from e
    return safe


def why(e):
    return str(e) if isinstance(e, Stop) else 'stopped before completion' if isinstance(e, (Signalled, KeyboardInterrupt)) else '%s: %s' % (type(e).__name__, e)


def parents(p):
    out = []
    while '/' in p:
        p = p.rpartition('/')[0]
        out.append(p)
    return out


def put_back(ours, rows, folders):
    """this run's own files as they were, whatever goes wrong with one of them: [what could not be put back]. What is new goes first: that makes room"""
    left = []
    for p in ours:
        for x in (os.path.realpath(p) + TEMP, p + '.part') + ((p,) if ours[p] is None else ()):
            try:
                drop(x)
            except OSError as e:
                left.append('%s: %s' % (x, e.strerror))
    with contextlib.suppress(OSError):
        drop(STATE + '.part')
    for p, was in ours.items():
        if was is None:
            continue
        try:
            if not os.path.isfile(p) or read(p) != was[0] or os.stat(p).st_mode & 0o7777 != was[1]:
                write(p, *was)
        except OSError as e:
            left.append('%s: %s' % (p, e.strerror))
    try:
        # only this run's rows: another command may have written others since
        now, lines = state_rows({p for p in ours if p.startswith('assets/')})
        if now != rows:
            out = [rows.get(l.split('\t')[0], '') if l.split('\t')[0] in now else l for l in lines] + [l for f, l in rows.items() if f not in now]
            write(STATE, ''.join(out).encode('utf-8'))
    except OSError as e:
        left.append('%s: %s' % (STATE, e.strerror))
    for d in sorted({d for p in ours for d in parents(p)} - folders, key=len, reverse=True):
        with contextlib.suppress(OSError):
            os.rmdir(d)
    return left


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('edits', help='the zip saved by "Save for the decompilation" in Eltale Asset Explorer')
    ap.add_argument('--clone', default='.', help='your clone of the decompilation (default: the current directory)')
    ap.add_argument('--check', action='store_true', help='report what the script would do, without changing anything')
    a = ap.parse_args()
    sys.stdout.reconfigure(errors='replace')
    try:
        import png  # noqa: F401  the clone's converter reads PNGs with it
    except ImportError:
        own = os.path.join(os.path.abspath(a.clone), '.venv', 'bin', 'python3')
        if os.path.isfile(own) and not os.environ.get('ASSET_EXPLORER_AGAIN'):
            os.environ['ASSET_EXPLORER_AGAIN'] = '1'
            os.execv(own, [own, os.path.abspath(__file__), *sys.argv[1:]])
        raise SystemExit('The clone\'s tools need pypng, which its tools/setup.sh installs into .venv: run that first. Nothing was changed.')
    on_signals(told_to_end)
    zipped = os.path.abspath(a.edits)
    try:
        edits, pngs = load_edits(zipped)
        try:
            os.chdir(a.clone)
        except OSError as e:
            raise Stop('%s: %s' % (a.clone, e.strerror))
        clone = Clone()
        with contextlib.nullcontext() if a.check else alone():
            todo, done = make_plan(clone, edits, pngs)
            for n in edits['not_carried']:
                print('NOT TRANSFERRED (make this change in the decompilation by hand): %s: %s' % (shown(n.get('what')), shown(n.get('why'))))
            for f in sorted(done):
                print('%s: already contains this edit' % f)
            for f in sorted(todo):
                print('%s: %s' % (f, 'contains this edit; %s saved as a kept change' % ('would be' if a.check else 'now') if todo[f] is None else 'would change' if a.check else 'changed'))
            for w in palettes(clone, edits):
                print('LOOK: ' + w)
            if a.check or not todo:
                print('%d file(s) to change. %s' % (len(todo), 'Nothing was changed.' if todo else 'There is nothing to do.'))
                return
            sys.stdout.flush()
            safe = put_in(clone, todo, os.path.splitext(os.path.basename(zipped))[0])
    except Left as e:
        raise SystemExit(str(e))
    except Stop as e:
        raise SystemExit(str(e) if 'Every file is as it was' in str(e) else '%s\nNothing was changed.' % e)
    except (Signalled, KeyboardInterrupt):
        raise SystemExit('Stopped. Nothing was changed.')
    except OSError as e:
        raise SystemExit('%s\nNothing was changed.' % e)
    except (AttributeError, TypeError, ImportError) as e:
        raise SystemExit('This clone\'s tools are not a version that this script supports (%s). It supports version 1.0 of the decompilation, released on 2026-12-19. Nothing was changed.' % e)
    print('\n%d file(s) changed and saved as kept changes in %s/, so that ./configure reapplies them.' % (len(todo), KEPT))
    if safe:
        print('Your previous versions of the replaced files, and their kept changes, are in %s' % os.path.abspath(safe))
    print('To build the changed ROM:\n  ninja                                       (it ends with FAILED, because the ROM no longer matches the original: that is expected)\n  python3 tools/n64crc.py build/eltail.jp.z64     (updates the checksum in the ROM header)')
    if edits.get('builds'):
        print('If your clone contained no changes other than those already in the ROM you edited in Eltale Asset Explorer, it now builds the same ROM as the application\n'
              '(after ninja and python3 tools/n64crc.py build/eltail.jp.z64):\n  SHA-1 %s' % edits['builds'])


if __name__ == '__main__':
    main()
