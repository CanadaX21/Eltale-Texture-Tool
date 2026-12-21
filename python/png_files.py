"""PNG files, read and written with the standard library alone (the page's app/images.js does the same: readPng, writePng).

read() gives an image as it is stored: its size, colour type, bit depth, palette (PLTE), transparency (tRNS), sBIT chunk and its samples, one value
each, row after row, an interlaced image put together. write() writes 8-bit samples as they are, each row unfiltered. What the decompilation's
tools/image_converter.py makes of the samples is images.py's business (rgba_of, convert).
"""
import struct, zlib

SIGNATURE = b'\x89PNG\r\n\x1a\n'
CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
DEPTHS = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8), 4: (8, 16), 6: (8, 16)}
PASSES = ((0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2))


class Unreadable(Exception):
    """not a PNG that can be read; the text says why"""


class Image:
    def __init__(self, w, h, type, depth, plte, trns, sbit, samples):
        self.w, self.h, self.type, self.depth, self.plte, self.trns, self.sbit, self.samples = w, h, type, depth, plte, trns, sbit, samples


def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else b if pb <= pc else c


def read(data):
    """the Image; raises Unreadable for what no PNG reader takes: a damaged chunk, header or image data"""
    def cannot(why):
        return Unreadable('not a PNG that can be read (%s)' % why)
    if data[:8] != SIGNATURE:
        raise cannot('it has no PNG signature')
    ihdr = plte = trns = sbit = None
    idat, o = [], 8
    while o + 12 <= len(data):
        n, kind = struct.unpack('>I4s', data[o:o + 8])
        name = kind.decode('latin-1')
        if o + 12 + n > len(data):
            raise cannot('its %s chunk is cut short' % name)
        if zlib.crc32(data[o + 4:o + 8 + n]) != struct.unpack('>I', data[o + 8 + n:o + 12 + n])[0]:
            raise cannot('its %s chunk is damaged' % name)
        d = data[o + 8:o + 8 + n]
        o += 12 + n
        if kind == b'IHDR':
            ihdr = d
        elif kind == b'PLTE':
            plte = d
        elif kind == b'tRNS':
            trns = d
        elif kind == b'sBIT':
            sbit = d
        elif kind == b'IDAT':
            idat.append(d)
        elif kind == b'IEND':
            break
    if ihdr is None or len(ihdr) != 13 or not idat:
        raise cannot('a chunk it needs is missing')
    w, h, depth, type, _, _, interlace = struct.unpack('>IIBBBBB', ihdr)
    channels = CHANNELS.get(type)
    if not channels or depth not in DEPTHS[type] or not w or not h or interlace > 1:
        raise cannot('its header is not valid')
    if type == 3 and (not plte or len(plte) % 3):
        raise cannot('its palette is missing')
    try:
        raw = zlib.decompress(b''.join(idat))
    except zlib.error:
        raise cannot('its image data is damaged')
    samples = [0] * (w * h * channels)
    bpp = max(1, channels * depth // 8)
    at = 0
    for x0, y0, dx, dy in (PASSES if interlace else ((0, 0, 1, 1),)):
        pw, ph = -(-(w - x0) // dx), -(-(h - y0) // dy)
        if pw <= 0 or ph <= 0:
            continue
        stride = -(-(pw * channels * depth) // 8)
        prev = bytearray(stride)
        for py in range(ph):
            if at + 1 + stride > len(raw):
                raise cannot('its image data is cut short')
            f, line = raw[at], bytearray(raw[at + 1:at + 1 + stride])
            at += 1 + stride
            if f > 4:
                raise cannot('a row has an unknown filter')
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                if f == 1:
                    line[i] = (line[i] + a) & 255
                elif f == 2:
                    line[i] = (line[i] + b) & 255
                elif f == 3:
                    line[i] = (line[i] + ((a + b) >> 1)) & 255
                elif f == 4:
                    line[i] = (line[i] + _paeth(a, b, c)) & 255
            prev = line
            row = (y0 + py * dy) * w
            for px in range(pw):
                for c in range(channels):
                    k = px * channels + c
                    if depth == 8:
                        v = line[k]
                    elif depth == 16:
                        v = line[2 * k] << 8 | line[2 * k + 1]
                    else:
                        bit = k * depth
                        v = (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1)
                    samples[(row + x0 + px * dx) * channels + c] = v
    return Image(w, h, type, depth, plte, trns, sbit, samples)


def _chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))


def write(w, h, type, samples, plte=None, trns=None):
    """a PNG of 8-bit samples as they are, each row unfiltered: type 0 grey, 3 indices into plte and trns, 4 grey and alpha, 6 RGBA"""
    n = CHANNELS[type] * w
    raw = b''.join(b'\0' + bytes(samples[y * n:(y + 1) * n]) for y in range(h))
    out = SIGNATURE + _chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, type, 0, 0, 0))
    if type == 3:
        out += _chunk(b'PLTE', bytes(plte)) + _chunk(b'tRNS', bytes(trns))
    return out + _chunk(b'IDAT', zlib.compress(raw)) + _chunk(b'IEND', b'')
