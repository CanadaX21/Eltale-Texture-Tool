"""What belongs to what: the decompilation's index of the game (its docs/CATALOGUE.md, "The index"), read from the open ROM's catalogue.

The page's tool/index.js in Python, as far as the command-line tool needs it: the source's folders, the names of the things a texture belongs to, and
what else a change reaches. The same rules and the same words, since both write the same manifest and the same report.
A catalogue written before the index existed has none: then the index of the catalogue this tool comes with answers, by the same identities.
"""
import bisect, re

hx = lambda v: int(v, 16) if isinstance(v, str) else v


RAW_LIST = re.compile(r'/raw_gfx[^/]*\.records\.inc\.c$')


def is_list(f):
    """a file of drawing commands: a display list, Brian's lists among records, or a list the source keeps as raw words"""
    return f['kind'] == 'display-list' or f['path'].endswith('.gfxrecords.inc.c') or bool(RAW_LIST.search(f['path']))


def key_of(e):
    return e.get('id') or e.get('told_by')      # something a build added has no identity yet: the index names it by its record


def listed(names, most=4):
    """"Edgar", "Edgar and Kain", "Edgar, Kain, Sandra and 103 more\""""
    names = list(dict.fromkeys(names))
    if len(names) > most:
        return '%s and %d more' % (', '.join(names[:most - 1]), len(names) - most + 1)
    return ''.join(names) if len(names) < 2 else '%s and %s' % (', '.join(names[:-1]), names[-1])


class Index:
    def __init__(self, cat, shipped, written=()):
        own = isinstance(cat.get('files'), list) and isinstance(cat.get('entities'), list)
        src = cat if own or shipped is None else shipped
        self.own, self.written = own, written
        self.assets = sorted(((hx(a['build']['rom']), hx(a['build']['rom']) + hx(a['build']['size']), a) for a in cat['assets']), key=lambda x: x[0])
        self.files = {f['id']: f for f in src.get('files', [])}
        self.things = {key_of(e): e for e in src.get('entities', [])}
        self.before = None if shipped is None or not own else Index(shipped, None, written)     # for a picture this build no longer has

    def label(self, e):
        n = e.get('name') or {}
        for w in self.written:
            if w['kind'] == e['kind'] and w['was'] == n.get('en') and n.get('en_source') == 'constant':
                return w['say']
        return n.get('en') or n.get('ja') or (e.get('game') or {}).get('constant') or e.get('told_by') or 'unnamed'

    def owners(self, ident):
        """whom a file belongs to, and who draws it all the same: the Horse draws lists that are Marmaduke's, which the index counts to him alone. So this follows
        `used_by` from the picture through drawing lists to the animations and maps that use them, and no further. A file that holds the animations of
        several says nothing of which of them draws it, so only one that is a single thing's counts (the page's index.js, owners)"""
        f = self.files.get(ident) or {}
        keys = dict.fromkeys(f.get('belongs_to') or [])
        more = set(self.drawers(f)) - set(keys)
        return [self.things[k] for k in keys if k in self.things] + ([e for k, e in self.things.items() if k in more] if more else [])

    def drawers(self, f):
        if 'used_by' not in f:
            return f.get('drawn_also') or []
        out, seen, todo = [], {f['id']}, list(f['used_by'])
        while todo:
            i = todo.pop()
            g = None if i in seen else self.files.get(i)
            seen.add(i)
            if g is None:
                continue
            if is_list(g):
                todo += g.get('used_by') or []
            elif re.search(r'\.(anim|maprecords)\.inc\.c$', g['path']) and len(g.get('belongs_to') or []) == 1:
                out += g['belongs_to']
        return out

    def folder(self, ident):
        """where the source has the file, under its assets folder: actors/monsters/were_hare"""
        f = self.files.get(ident)
        if f is None:
            return self.before.folder(ident) if self.before else ''
        p = f['path']
        return (p[len('assets/'):] if p.startswith('assets/') else p).rpartition('/')[0]

    def used_by(self, ident):
        """who the file belongs to, in words; the code that reads it where it belongs to no thing"""
        o = self.owners(ident)
        if o:
            return '; '.join(self.label(e) for e in o)
        f = self.files.get(ident) or {}
        return '; '.join(dict.fromkeys(c['symbol'] for c in (f.get('code') or []) + (f.get('loaded_by') or [])))

    def reach(self, offsets):
        """(pictures, rest): each picture or palette that holds some of these ROM bytes, with its owners and the lists of the original game that read
        past another picture into those very bytes; the bytes that no picture holds"""
        keys, pictures, held = sorted(offsets), [], set()
        for lo, hi, a in self.assets:
            i, j = bisect.bisect_left(keys, lo), bisect.bisect_left(keys, hi)
            if i == j:
                continue
            held.update(keys[i:j])
            f = self.files.get(a['id'])
            past = [dict(symbol=r['symbol'], owners=self.owners(r['file'])) for r in (f or {}).get('read_past_by') or [] if keys[i] < lo + r['bytes']]
            pictures.append(dict(id=a['id'], file=f, owners=self.owners(a['id']), past=past))
        return pictures, [k for k in keys if k not in held]

    def consequences(self, reach, own):
        """the reach in words, line by line (the page's index.js, consequences)"""
        pictures, rest = reach
        out = []

        def short(p):
            return p['file']['path'][len('assets/'):] if p['file'] else p['id']

        def whom(o):
            return ('' if len(o) == 1 else '%d: ' % len(o)) + listed([self.label(e) for e in o]) if o else ''

        for p in pictures:
            if p['id'] == own:
                if len(p['owners']) > 1:
                    out.append('Used by %s. The change shows on all of them.' % whom(p['owners']))
            else:
                w = whom(p['owners'])
                out.append('%s %s%s.' % ('It also changes' if own else 'It changes', short(p), ', used by ' + w if w else ''))
            if not p['owners'] and p['file'] and '/shared/' in p['file']['path']:
                out.append("The decompilation's index doesn't say who shows %s. It is stored among shared art, so it may show in more than one place."
                           % ('this texture' if p['id'] == own else short(p)))
            for r in p['past']:
                out.append("It also shows on %s: the game's display list %s reads past the end of the texture stored before %s."
                           % (listed([self.label(e) for e in r['owners']]) or 'whatever draws ' + r['symbol'], r['symbol'],
                              'this one' if p['id'] == own else short(p)))
        if rest:
            out.append('%d of the changed bytes lie outside every texture and palette in the decompilation\'s catalogue.' % len(rest))
        return out
