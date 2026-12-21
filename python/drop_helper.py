"""Drag and drop on Windows, started by the two .bat files beside this script: "export" when a ROM was dropped, "build" when a folder of
edited files was dropped."""
import hashlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, 'reconfigure'):
        stream.reconfigure(errors='replace')                # a file name the console cannot show must not stop it

import images as IM
import export_images as EX
import build_rom as BR

REMEMBER = os.path.join(HERE, 'last_rom.txt')
ROM_SIZE = 0x1000000
EXPORT_BAT, BUILD_BAT = 'Drop ROM here to export.bat', 'Drop folder here to build.bat'


def remember(path):
    try:
        with open(REMEMBER, 'w', encoding='utf-8') as f:
            f.write(os.path.abspath(path))
    except OSError:
        pass                                                # only a convenience: the build can still find or ask for the ROM


def is_original(path):
    try:
        if not os.path.isfile(path) or os.path.getsize(path) != ROM_SIZE:
            return False
        return hashlib.sha1(IM.load_rom(path)).hexdigest() == IM.JP_SHA1
    except (OSError, SystemExit):
        return False


def candidates(folder):
    """where the original ROM may be, most likely first: the one last used, then beside the edits folder, then inside it"""
    if os.path.exists(REMEMBER):
        try:
            with open(REMEMBER, encoding='utf-8') as f:
                yield f.read().strip()
        except OSError:
            pass
    for d in (os.path.dirname(folder), folder):
        try:
            names = sorted(os.listdir(d))
        except OSError:
            continue
        for n in names:
            if n.lower().endswith(('.z64', '.v64', '.n64')):
                yield os.path.join(d, n)


def find_rom(folder):
    for p in candidates(folder):
        if is_original(p):
            return p
    print('Your original Japanese ROM was not found.')
    for _ in range(3):
        try:
            p = input('Drag your ROM into this window and press Enter: ').strip().strip('"')
        except EOFError:
            break
        if is_original(p):
            return os.path.abspath(p)
        print('That is not the original Japanese ROM (see the hashes in README.md).')
    raise SystemExit('Without the original ROM, nothing was written.')


def export(rom):
    if os.path.isdir(rom):
        raise SystemExit('That is a folder. Drop your ROM onto this file; edited folders go onto "%s".' % BUILD_BAT)
    out = os.path.join(os.path.dirname(rom), EX.DEFAULT_OUT)
    if os.path.exists(os.path.join(out, 'manifest.csv')):
        raise SystemExit('"%s" already contains an export. To protect any files you edited there, it was not overwritten. Rename or delete that folder to export again. '
                         'Nothing was written.' % out)
    EX.main([rom, '--out', out])
    remember(rom)
    print('\nDone. The textures and palettes are in:\n  %s' % out)
    print('\nCopy the files you want to change into a separate folder, keeping their paths from assets downwards, and edit them there')
    print('without changing their width or height. Then drag that folder onto "%s".' % BUILD_BAT)


def build(folder):
    if not os.path.isdir(folder):
        raise SystemExit('That is a file. Drop the folder that contains your edited files onto this file; your ROM goes onto "%s".' % EXPORT_BAT)
    folder = os.path.abspath(folder)
    rom = find_rom(folder)
    out = folder.rstrip('\\/') + '.z64'
    print('Using this ROM: %s\n' % rom)
    BR.main([folder, '--rom', rom, '--out', out])
    remember(rom)
    print('\nDone. Load this in your emulator:\n  %s' % out)


def main():
    what, paths = sys.argv[1], sys.argv[2:]
    use = {'export': (export, 'your original ROM'), 'build': (build, 'the folder holding your edited files')}[what]
    if len(paths) != 1:
        raise SystemExit('Drag %s onto this file, one at a time.' % use[1] if not paths else 'Please drop just one item: %s.' % use[1])
    try:
        use[0](os.path.abspath(paths[0]))
    except OSError as e:
        raise SystemExit('Could not write there: %s. Move the ROM, or your folder, to a location you can write to, such as Documents. Your ROM was not changed.' % (e.strerror or e))


if __name__ == '__main__':
    main()
