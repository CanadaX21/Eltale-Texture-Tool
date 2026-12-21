"""make_release.py: the release ZIP of Eltale Asset Explorer, from a clean checkout.

    python tools/make_release.py [--out dist]

It goes on only when every check holds, and otherwise names what is wrong and writes nothing:
- the working tree is clean: no tracked file changed and no file that git doesn't track or ignore;
- the version is the same in the page, both READMEs and the changelog's first section as here (VERSION);
- every file of the release is tracked, and app/ and python/ hold no file that the list below doesn't name (a new file has to be
  added to it on purpose);
- no ROM, PNG or ZIP is among them.
Then it writes dist/Eltale-Asset-Explorer-<version>.zip: the files below under one folder, "Eltale Asset Explorer", in a fixed
order with the commit's time, so that on one machine the same commit gives the same ZIP. Another Python's zlib may compress the same
files differently, so it also prints a digest of the files themselves (their names and contents), which is the same everywhere for
the same commit, beside the ZIP's size and SHA-256. Standard library only.
"""
import argparse, datetime, hashlib, os, re, subprocess, sys, zipfile

VERSION = '3.0.1'
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOP = 'Eltale Asset Explorer'
APP = ['catalogue.js', 'index.js', 'colours.js', 'images.js', 'decomp_edits.js', 'workspace.js', 'model_core.js', 'model_export.js', 'renderer.js', 'app.js']
PYTHON = ['images.py', 'game_index.py', 'png_files.py', 'export_images.py', 'build_rom.py', 'apply_to_decomp.py', 'n64crc.py', 'drop_helper.py', 'README.md',
          'Drop ROM here to export.bat', 'Drop folder here to build.bat']
FILES = (['Eltale Asset Explorer.html', 'README.md', 'CHANGELOG.md', 'LICENSE', 'docs/TECHNICAL.md']
         + ['app/' + f for f in APP] + ['python/' + f for f in PYTHON])
NEVER = re.compile(r'\.(z64|v64|n64|png|zip|bps)$', re.I)


def git(*args):
    return subprocess.run(['git', '-C', REPO, *args], capture_output=True, text=True, check=True).stdout


def problems():
    out = []
    status = [l for l in git('status', '--porcelain', '--untracked-files=all').splitlines() if l.strip()]
    if status:
        out.append('the working tree is not clean: %s' % ', '.join(l[3:] for l in status[:5]) + (' and %d more' % (len(status) - 5) if len(status) > 5 else ''))
    tracked = set(git('ls-files').splitlines())
    for f in FILES:
        if f not in tracked:
            out.append('%s is not tracked' % f)
        if NEVER.search(f):
            out.append('%s may not be in the release' % f)
    for folder, names in (('app', APP), ('python', PYTHON)):
        extra = sorted(f for f in tracked if f.startswith(folder + '/') and f[len(folder) + 1:] not in names)
        if extra:
            out.append('%s/ has files the release list does not name: %s' % (folder, ', '.join(extra)))
    said = {
        'Eltale Asset Explorer.html': re.search(r'<span id="version">([^<]+)</span>', read('Eltale Asset Explorer.html')),
        'README.md': re.search(r'^Version (\S+)$', read('README.md'), re.M),
        'python/README.md': re.search(r'^Version (\S+)$', read('python/README.md'), re.M),
        'CHANGELOG.md': re.search(r'^## (\S+?):', read('CHANGELOG.md'), re.M),
    }
    for f, m in said.items():
        if not m or m[1] != VERSION:
            out.append('%s gives version %s, not %s' % (f, m[1] if m else 'none', VERSION))
    return out


def read(f):
    with open(os.path.join(REPO, f), encoding='utf-8') as h:
        return h.read()


def main(argv=None):
    ap = argparse.ArgumentParser(description='Make the release ZIP of Eltale Asset Explorer from a clean checkout.')
    ap.add_argument('--out', default=os.path.join(REPO, 'dist'), help='the folder to write the ZIP to (default: dist)')
    a = ap.parse_args(argv)
    wrong = problems()
    if wrong:
        raise SystemExit('make_release.py: no release made:\n  - ' + '\n  - '.join(wrong))
    when = datetime.datetime.fromtimestamp(int(git('log', '-1', '--format=%ct').strip()), datetime.timezone.utc).timetuple()[:6]
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, 'Eltale-Asset-Explorer-%s.zip' % VERSION)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in sorted(FILES):
            info = zipfile.ZipInfo('%s/%s' % (TOP, f), date_time=when)
            info.compress_type, info.external_attr, info.create_system = zipfile.ZIP_DEFLATED, 0o644 << 16, 3
            with open(os.path.join(REPO, f), 'rb') as h:
                z.writestr(info, h.read())
    data = open(path, 'rb').read()
    content = hashlib.sha256()
    for f in sorted(FILES):
        body = open(os.path.join(REPO, f), 'rb').read()
        content.update(('%s %d\n' % (f, len(body))).encode('utf-8') + body)
    print('%s: %d files, %d bytes, SHA-256 %s; files digest %s; from commit %s' % (path, len(FILES), len(data), hashlib.sha256(data).hexdigest(),
                                                                                content.hexdigest(), git('rev-parse', '--short', 'HEAD').strip()))


if __name__ == '__main__':
    main()
