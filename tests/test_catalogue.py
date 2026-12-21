"""The catalogue this application comes with is the one tools/make_catalogue.py makes from the decompilation: made again, byte for byte the same.

    ELTALE_DECOMP=CLONE python3 tests/test_catalogue.py      (where the clone builds: Linux or WSL)

CLONE: a clone of the public decompilation that has built the original ROM. It is only read. A difference means that app/catalogue.js was made from
another version of the decompilation, or edited by hand: make it again (docs/DEVELOPING.md) and run the checks.
"""
import os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
clone = os.environ.get('ELTALE_DECOMP') or sys.exit('Set ELTALE_DECOMP to your built clone of the decompilation')
with tempfile.TemporaryDirectory() as d:
    out = os.path.join(d, 'catalogue.js')
    r = subprocess.run([sys.executable, '-B', os.path.join(REPO, 'tools', 'make_catalogue.py'), clone, '--out', out], capture_output=True, text=True)
    print(r.stdout.strip() or r.stderr.strip())
    made = open(out, 'rb').read() if r.returncode == 0 else b''
    shipped = open(os.path.join(REPO, 'app', 'catalogue.js'), 'rb').read()
    head = subprocess.run(['git', '-C', clone, 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip()
    ok = r.returncode == 0 and made == shipped
    print(('ok   ' if ok else 'FAIL ') + 'app/catalogue.js is what make_catalogue.py makes from the decompilation at %s' % head)
print('RESULT: OK' if ok else 'RESULT: FAILED (1)')
sys.exit(0 if ok else 1)
