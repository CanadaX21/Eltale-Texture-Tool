// What every check needs: the repository, the ROM, a folder for output, and the application's modules loaded as the page loads them.
export const REPO = decodeURIComponent(new URL('../../', import.meta.url).pathname).replace(/^\/(.:)/, '$1').replace(/\/$/, '');
export const OUT = REPO + '/tests/out';

/** Your original Japanese ROM, from ELTALE_ROM. */
export function romPath() {
    const p = Deno.env.get('ELTALE_ROM');
    if (!p) throw new Error('Set ELTALE_ROM to the path of your original Japanese ROM (tests/README.md)');
    return p;
}

/** The page's modules without the page: the catalogue, the index, the colours and the images (and with models, the readers and the exports). */
export async function loadApp(models = false) {
    globalThis.window = globalThis;
    const mods = models ? ['model_core.js', 'model_export.js'] : [];
    for (const m of [...mods, 'catalogue.js', 'index.js', 'colours.js', 'images.js', 'decomp_edits.js']) await import('file:///' + REPO.replace(/^\//, '') + '/app/' + m);
    return globalThis.EltaleImages;
}

/** A fresh folder under tests/out. */
export function fresh(name) {
    const d = OUT + '/' + name;
    try { Deno.removeSync(d, { recursive: true }); } catch { /* first run */ }
    Deno.mkdirSync(d, { recursive: true });
    return d;
}

/** A Python script of the repository, run with this Python ('python' or PYTHON). */
export function python(args) {
    const r = new Deno.Command(Deno.env.get('PYTHON') || 'python', { args: ['-I', ...args], stdout: 'piped', stderr: 'piped' }).outputSync();
    return { ok: r.success, out: new TextDecoder().decode(r.stdout), err: new TextDecoder().decode(r.stderr) };
}

export const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Every file under a folder: [{ path from it, with / between folders, bytes }]. */
export function walk(dir, prefix = '') {
    const out = [];
    for (const e of [...Deno.readDirSync(dir)].sort((a, b) => (a.name < b.name ? -1 : 1))) {
        if (e.isDirectory) out.push(...walk(dir + '/' + e.name, prefix + e.name + '/'));
        else out.push({ path: prefix + e.name, bytes: Deno.readFileSync(dir + '/' + e.name) });
    }
    return out;
}

/** manifest.csv as rows of objects. */
export function csv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
        else if (c === '"') q = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
        else cell += c;
    }
    const head = rows.shift();
    return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
