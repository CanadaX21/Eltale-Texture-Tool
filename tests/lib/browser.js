// A real Edge or Chrome, headless, driven through its local debugging port (the Chrome DevTools Protocol), for the page's checks.
// Clicks are real mouse events at the middle of the element, so what covers it or disables it counts. Nothing leaves this computer:
// the browser listens on 127.0.0.1 and its profile is a throwaway folder under tests/out.
//
// The browser: BROWSER if set, else the usual places of Edge and Chrome on Windows, macOS and Linux.

const CANDIDATES = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
export function findBrowser() {
    const given = Deno.env.get('BROWSER');
    if (given) return given;
    for (const p of CANDIDATES) { try { Deno.statSync(p); return p; } catch { /* not here */ } }
    throw new Error('No Edge or Chrome found: set BROWSER to its program file');
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
const native = p => (Deno.build.os === 'windows' ? p.replaceAll('/', '\\') : p);

export async function launch(out, port) {
    Deno.mkdirSync(out + '/downloads', { recursive: true });
    const proc = new Deno.Command(findBrowser(), {
        args: ['--headless=new', '--disable-gpu-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check',
            `--user-data-dir=${out}/profile`, `--remote-debugging-port=${port}`, '--window-size=1500,900', 'about:blank'],
        stdout: 'null', stderr: 'null',
    }).spawn();
    let target;
    for (let i = 0; i < 60 && !target; i++) {
        try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p => p.type === 'page'); } catch { /* not up yet */ }
        if (!target) await sleep(500);
    }
    if (!target) { proc.kill(); throw new Error('the browser did not open its debugging port'); }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => { ws.onopen = r; });
    let nextId = 1;
    const waiting = new Map(), errors = [];
    ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((ok, no) => {
        const id = nextId++;
        waiting.set(id, m => (m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)));
        ws.send(JSON.stringify({ id, method, params }));
    });
    const b = {
        errors, send,
        async js(code) {
            const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
            if (r.exceptionDetails) throw new Error(code.slice(0, 80) + ': ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
            return r.result.value;
        },
        async until(code, ms = 60000) {
            const end = Date.now() + ms;
            while (Date.now() < end) { if (await b.js(code)) return true; await sleep(150); }
            return false;
        },
        async click(selector) {
            const box = await b.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)), off: !!e.disabled }; })()`);
            if (!box) throw new Error('nothing matches ' + selector);
            if (!box.hit) throw new Error('something covers ' + selector);
            if (box.off) throw new Error(selector + ' is disabled');
            for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
        },
        /** The first element of scope whose text starts with text, clicked. */
        async clickText(scope, text) {
            await b.js(`document.getElementById('pickme')?.removeAttribute('id')`);
            const ok = await b.js(`(() => { const d = [...document.querySelectorAll(${JSON.stringify(scope)})].find(x => x.textContent.startsWith(${JSON.stringify(text)})); if (d) d.id = 'pickme'; return !!d; })()`);
            if (!ok) throw new Error(`no ${text} in ${scope}`);
            await b.click('#pickme');
            await b.js(`document.getElementById('pickme')?.removeAttribute('id')`);
        },
        text: sel => b.js(`document.querySelector(${JSON.stringify(sel)}).textContent`),
        type: (sel, v) => b.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`),
        select: (sel, v) => b.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`),
        async go(url) { await send('Page.navigate', { url }); await b.until(`document.readyState === 'complete'`); await sleep(300); },
        async shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); Deno.writeFileSync(`${out}/${name}.png`, Uint8Array.from(atob(r.data), c => c.charCodeAt(0))); },
        /** Files given to a file input, as a person choosing them would. */
        async feed(selector, files) {
            const { root } = await send('DOM.getDocument');
            const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
            await send('DOM.setFileInputFiles', { nodeId, files: files.map(native) });
        },
        /** The name of the next file the browser downloads after clicker() runs, or null: a new name, or one it wrote again. */
        async download(ext, clicker) {
            const stamp = name => { try { return Deno.statSync(out + '/downloads/' + name).mtime.getTime(); } catch { return 0; } };
            const seen = new Map([...Deno.readDirSync(out + '/downloads')].map(f => [f.name, stamp(f.name)]));
            await clicker();
            const end = Date.now() + 240000;
            while (Date.now() < end) {
                for (const f of Deno.readDirSync(out + '/downloads')) if (f.name.endsWith(ext) && (!seen.has(f.name) || stamp(f.name) > seen.get(f.name))) { await sleep(500); return f.name; }
                await sleep(250);
            }
            return null;
        },
        async close() {
            try { ws.close(); } catch { /* closed */ }
            proc.kill();
            await proc.status;
            await sleep(1000);
            try { Deno.removeSync(out + '/profile', { recursive: true }); } catch { /* the browser still letting go */ }
        },
    };
    await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: native(out + '/downloads') });
    return b;
}

/** A small server for the page, where a test needs http:// rather than file:// (the browser's private folder). Serves the page and app/ only. */
export function serve(repo, port) {
    const TYPES = { html: 'text/html', js: 'text/javascript' };
    return Deno.serve({ port, hostname: '127.0.0.1', onListen() {} }, req => {
        const name = decodeURIComponent(new URL(req.url).pathname.slice(1));
        if (!/^(Eltale Asset Explorer\.html|app\/[a-z_]+\.js)$/.test(name)) return new Response('no', { status: 404 });
        return new Response(Deno.readFileSync(repo + '/' + name), { headers: { 'content-type': TYPES[name.split('.').pop()] } });
    });
}

/** Counts checks and prints them as they come; RESULT at the end. */
export function checker() {
    let fails = 0;
    const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) fails++; return ok; };
    check.done = () => { console.log(fails ? `RESULT: FAILED (${fails})` : 'RESULT: OK'); return fails; };
    return check;
}
