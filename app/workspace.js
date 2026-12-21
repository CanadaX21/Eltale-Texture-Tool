// The working folder: where your changes live until a ROM is built from them.
//
// In a browser that can open a real folder (Edge, Chrome), that folder holds:
//     edits/                    your changes: each changed file at its path in the decompilation (edits/assets/actors/...), and colours.json.
//                               Edit the files there if you like: the page reads them again when it gets focus. It is a folder that
//                               python/build_rom.py builds from too.
//     export/                   what Export writes
//     build/                    the new ROM and its report
//     for_the_decompilation/    what Save for the decompilation writes
//     from_the_browser/<time>/  files this browser kept that differ from the folder's own at the same path, a folder for each time
// Without a chosen folder, or in a browser that can't open one, the changes live in this browser's own storage, and exports and ROMs come
// as downloads. A folder or browser storage of Texture Tool 1 or 2 is never read as changes, nor changed: oldFolder() and oldBrowserFiles() find them.
(function (root) {
    'use strict';
    const DB = 'eltale-asset-explorer', OLD_DB = 'eltale-tool', EDITS = 'edits', COLOURS = 'colours.json';

    function open(name = DB) {
        return new Promise((ok, no) => {
            const r = name === DB ? indexedDB.open(name, 1) : indexedDB.open(name);      // another's store at whatever version it has
            r.onupgradeneeded = () => {
                if (name !== DB) { r.transaction.abort(); return; }       // the old store is only ever read, never made
                for (const s of ['settings', 'edits']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
            };
            r.onsuccess = () => ok(r.result);
            r.onerror = () => no(r.error);
        });
    }
    async function act(store, mode, fn) {
        const db = await open();
        try {
            return await new Promise((ok, no) => {
                const tx = db.transaction(store, mode), q = fn(tx.objectStore(store));
                tx.oncomplete = () => ok(q && q.result);
                tx.onerror = tx.onabort = () => no(tx.error);
            });
        } finally { db.close(); }
    }
    const isPng = name => name.toLowerCase().endsWith('.png');
    const exists = async (d, name, kind) => { try { await (kind === 'directory' ? d.getDirectoryHandle(name) : d.getFileHandle(name)); return true; } catch (e) { return false; } };

    class Workspace {
        constructor() { this.dir = null; this.waiting = null; }
        get canChoose() { return typeof root.showDirectoryPicker === 'function'; }
        get label() { return this.dir ? this.dir.name || 'working folder' : this.waiting ? this.waiting.name : ''; }

        /** The folder from last time. Browsers may want a click before they give it back: see reconnect. */
        async init() {
            try {
                const h = await act('settings', 'readonly', s => s.get('workdir'));
                if (!h) return;
                if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') this.dir = h;
                else this.waiting = h;
            } catch (e) { /* no storage in this browser: nothing to come back to */ }
        }
        async reconnect() {
            if (!this.waiting) return false;
            if (await this.waiting.requestPermission({ mode: 'readwrite' }) !== 'granted') return false;
            this.dir = this.waiting; this.waiting = null;
            await this.movePngsIn();
            return true;
        }
        /**
         * Why a folder Texture Tool 1 or 2 worked in is not used, or ''. Its import/, tints.json and source/ hold that version's files, and its export/
         * that version's export: this one would mix its files in among them. The folder is left exactly as it is.
         */
        async oldFolder(handle) {
            const found = [];
            if (await exists(handle, 'import', 'directory')) found.push('import');
            if (await exists(handle, 'tints.json', 'file')) found.push('tints.json');
            if (await exists(handle, 'source', 'directory')) found.push('source');
            if (await exists(handle, 'export', 'directory')) {
                try {
                    const m = await (await (await handle.getDirectoryHandle('export')).getFileHandle('manifest.csv')).getFile();
                    if (!(await m.text()).startsWith('path,identity,')) found.push('export');
                } catch (e) { /* an export of this version, or none */ }
            }
            return found.length ? `“${handle.name}” is a working folder of Texture Tool 1 or 2 (it has ${found.join(', ')}), whose files this version does not use. Choose an empty folder, or one this version made; that one stays as it is.` : '';
        }
        /** handle: from showDirectoryPicker. Anything kept in the browser moves into it; a file already there wins. Throws, saying why, for an old working folder. */
        async use(handle) {
            const old = await this.oldFolder(handle);
            if (old) throw Object.assign(new Error(old), { name: 'OldFolder' });
            this.dir = handle; this.waiting = null;
            await act('settings', 'readwrite', s => s.put(handle, 'workdir'));
            await this.movePngsIn();
        }
        async leaveFolder() {
            this.dir = null; this.waiting = null;
            await act('settings', 'readwrite', s => s.delete('workdir'));
        }
        // the colours follow when a ROM is open (app.js, takeBrowserColours): only then can two files be told apart colour by colour
        async movePngsIn() {
            const kept = await this.browserList();
            if (!kept.length) return;
            const there = new Map((await this.list()).map(f => [f.path, f.bytes]));
            this.aside = [];
            // each move into a folder of its own, so that one set aside earlier is never written over
            const when = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
            this.asideFolder = 'from_the_browser/' + when;
            for (const f of kept) {
                const b = there.get(f.path);
                if (!b) await this.writeOut(EDITS + '/' + f.path, f.bytes);
                else if (b.length !== f.bytes.length || b.some((v, i) => v !== f.bytes[i])) { await this.writeOut(this.asideFolder + '/' + f.path, f.bytes); this.aside.push(f.path); }
                await act('edits', 'readwrite', s => s.delete(f.path));        // only once it is in the folder
            }
        }

        async browserList() {
            try {
                const db = await open();
                try {
                    return await new Promise((ok, no) => {
                        const out = [], c = db.transaction('edits').objectStore('edits').openCursor();
                        c.onsuccess = () => { const k = c.result; if (!k) return ok(out); out.push({ path: String(k.key), bytes: k.value, stamp: k.value.length }); k.continue(); };
                        c.onerror = () => no(c.error);
                    });
                } finally { db.close(); }
            } catch (e) { return this.memory ? [...this.memory.values()] : []; }
        }

        /** The changed files: [{ path from edits/ (assets/...), bytes, stamp }]. */
        async list() {
            if (!this.dir) return this.browserList();
            let folder;
            try { folder = await this.dir.getDirectoryHandle(EDITS); } catch (e) { return []; }
            const out = [];
            const walk = async (d, prefix) => {
                for await (const [name, h] of d.entries()) {
                    if (h.kind === 'directory') await walk(h, prefix + name + '/');
                    else if (isPng(name) || name === 'tints.json') {        // tints.json: Texture Tool 2's, which the build refuses by name
                        const file = await h.getFile();
                        out.push({ path: prefix + name, bytes: new Uint8Array(await file.arrayBuffer()), stamp: file.lastModified + ':' + file.size });
                    }
                }
            };
            await walk(folder, '');
            return out;
        }

        /** path: the file's path in the decompilation, assets/... */
        async put(path, bytes) {
            if (this.dir) return this.writeOut(EDITS + '/' + path, bytes);
            const copy = bytes.slice();
            try { await act('edits', 'readwrite', s => s.put(copy, path)); }
            catch (e) { (this.memory = this.memory || new Map()).set(path, { path, bytes: copy, stamp: copy.length }); }
        }
        async remove(path) {
            if (!this.dir) {
                if (this.memory) this.memory.delete(path);
                try { await act('edits', 'readwrite', s => s.delete(path)); } catch (e) { /* it was only in memory */ }
                return;
            }
            let d = await this.dir.getDirectoryHandle(EDITS);
            const parts = path.split('/'), last = parts.pop();
            for (const p of parts) d = await d.getDirectoryHandle(p);
            await d.removeEntry(last);
        }
        /** The colour changes, as colours.json has them (colours.js says in what form); null where there are none. */
        async getColours() {
            try {
                if (!this.dir) return (await this.browserColours()) || this.memoryColours || null;
                let h;
                try { h = await (await this.dir.getDirectoryHandle(EDITS)).getFileHandle(COLOURS); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
                const text = await (await h.getFile()).text();
                return text.trim() ? JSON.parse(text) : null;
            } catch (e) { return this.dir ? { unreadable: e.message } : this.memoryColours || null; }
        }
        async browserColours() { return (await act('settings', 'readonly', s => s.get('colours'))) || null; }
        async dropBrowserColours() { await act('settings', 'readwrite', s => s.delete('colours')); this.memoryColours = null; }
        async setColours(c) {
            if (this.dir) return this.writeOut(EDITS + '/' + COLOURS, new TextEncoder().encode(JSON.stringify(c, null, 1)));
            this.memoryColours = c;
            try { await act('settings', 'readwrite', s => s.put(c, 'colours')); } catch (e) { /* kept in memory */ }
        }
        /** A file under the chosen folder, or null where there is none. */
        async readOut(path) {
            try {
                let d = this.dir;
                const parts = path.split('/'), last = parts.pop();
                for (const p of parts) d = await d.getDirectoryHandle(p);
                return new Uint8Array(await (await (await d.getFileHandle(last)).getFile()).arrayBuffer());
            } catch (e) { return null; }
        }
        /** A file anywhere under the chosen folder. */
        async writeOut(path, bytes) {
            let d = this.dir;
            const parts = path.split('/'), last = parts.pop();
            for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
            const w = await (await d.getFileHandle(last, { create: true })).createWritable();
            await w.write(bytes);
            await w.close();
        }

        /**
         * What Texture Tool 1 or 2 kept in this browser: [{ path, bytes }] of its replaced textures and its colours, as it stored them, for a person to
         * download. They are not used, and never changed or removed here.
         */
        async oldBrowserFiles() {
            try {
                if (root.indexedDB.databases && !(await root.indexedDB.databases()).some(d => d.name === OLD_DB)) return [];
                const db = await open(OLD_DB);
                try {
                    const names = [...db.objectStoreNames], out = [];
                    if (names.includes('imports')) await new Promise((ok, no) => {
                        const c = db.transaction('imports').objectStore('imports').openCursor();
                        c.onsuccess = () => { const k = c.result; if (!k) return ok(); if (k.value instanceof Uint8Array) out.push({ path: 'textures/' + String(k.key), bytes: k.value }); k.continue(); };
                        c.onerror = () => no(c.error);
                    });
                    if (names.includes('files')) for (const key of ['tints', 'colours']) {
                        const v = await new Promise((ok, no) => { const q = db.transaction('files').objectStore('files').get(key); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
                        if (v && typeof v === 'object') out.push({ path: key + '.json', bytes: new TextEncoder().encode(JSON.stringify(v, null, 1)) });
                    }
                    return out;
                } finally { db.close(); }
            } catch (e) { return []; }
        }
    }
    root.Workspace = Workspace;
    root.ExplorerStore = { open: () => open() };
})(globalThis);
