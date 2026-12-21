"""The page's GIF encoder, read back by another decoder, Pillow's. Run test_models.js first: it writes the sample.

    python tests/test_gif.py          (Pillow is needed for this check only: python -m pip install pillow)
"""
import json, os, sys
try:
    from PIL import Image
except ImportError:
    raise SystemExit('This check reads the GIF with Pillow, an independent decoder: python -m pip install pillow')

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'models')
want = json.load(open(os.path.join(OUT, 'gif_sample.json')))
im = Image.open(os.path.join(OUT, 'gif_sample.gif'))
bad = 0
for i, frame in enumerate(want['frames']):
    im.seek(i)
    rgba = im.convert('RGBA')
    for n, v in enumerate(frame):
        px = rgba.getpixel((n % want['w'], n // want['w']))
        if v == 0:                  # index 0 is the transparent one in the sample
            bad += px[3] != 0
        else:
            bad += px[:3] != tuple(want['pal'][v]) or px[3] != 255
print('%d frames, %d x %d, loop %s, delay %s ms; pixels wrong: %d' % (im.n_frames, im.size[0], im.size[1], im.info.get('loop'), im.info.get('duration'), bad))
print('RESULT: OK' if bad == 0 and im.n_frames == len(want['frames']) else 'RESULT: FAILED')
sys.exit(0 if bad == 0 else 1)
