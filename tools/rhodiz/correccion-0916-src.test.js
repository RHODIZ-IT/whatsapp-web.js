'use strict';
// Tests del autor 2026-12-15: Util/ffmpeg, RemoteAuth, fetch global y
// puppeteer perezoso, tras el NO PROCEDE del automator distinto.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync, spawnSync } = require('node:child_process');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');
const RemoteWebCache = require('../../src/webCache/RemoteWebCache');
const Puppeteer = require('../../src/util/Puppeteer');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const VID = {
    mimetype: 'video/mp4',
    data: Buffer.from('VIDEO').toString('base64'),
    filename: 'v.mp4',
};

function fakeFfmpeg(mode) {
    const dir = tmp('ff0916-');
    const bin = path.join(dir, 'ffmpeg');
    fs.writeFileSync(
        bin,
        '#!' +
            process.execPath +
            '\n' +
            "const fs=require('fs');const mode=" +
            JSON.stringify(mode) +
            ';\n' +
            'process.stdin.resume();\n' +
            "process.stdin.on('end',()=>{const out=process.argv[process.argv.length-1];" +
            'fs.writeFileSync(process.env.FF_REC,JSON.stringify(process.argv.slice(2)));' +
            "if(mode==='ok')fs.writeFileSync(out,Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64'));" +
            "else if(mode==='empty')fs.writeFileSync(out,'');" +
            "else if(mode==='big'){process.stderr.write('\\u20ac'.repeat(20000));process.exit(2);}" +
            "else if(mode==='sleep')setTimeout(()=>fs.writeFileSync(out,'tarde'),4000);" +
            "else if(mode==='signal')process.kill(process.pid,'SIGTERM');" +
            '});\n',
    );
    fs.chmodSync(bin, 0o755);
    process.env.FF_REC = path.join(dir, 'rec.json');
    Util.setFfmpegPath(bin);
    return dir;
}
async function convert(mode, media = VID, options) {
    const dir = fakeFfmpeg(mode);
    try {
        const out = await Util.formatVideoToWebpSticker(media, options);
        return { out, argv: JSON.parse(fs.readFileSync(process.env.FF_REC)) };
    } finally {
        Util.setFfmpegPath('ffmpeg');
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('ffmpeg: allowlist de contenedores y mimetype estricto', async () => {
    for (const m of [
        'video/hls',
        'video/concat',
        'video/lavfi',
        'video/mp4/extra',
        'video/x-unknown',
        'video/mp4 x',
    ]) {
        await assert.rejects(
            Util.formatVideoToWebpSticker({ ...VID, mimetype: m }),
            /Invalid video format/,
            m,
        );
    }
    for (const m of ['notvideo/mp4', 'x/video', 'image/png', undefined]) {
        await assert.rejects(
            Util.formatVideoToWebpSticker({ ...VID, mimetype: m }),
            /not a video|Invalid/,
            String(m),
        );
    }
    const mov = await convert('ok', { ...VID, mimetype: 'video/quicktime' });
    assert.deepEqual(mov.argv.slice(0, 2), ['-f', 'mov']);
    const mkv = await convert('ok', {
        ...VID,
        mimetype: 'Video/X-Matroska; codecs=avc1',
    });
    assert.deepEqual(mkv.argv.slice(0, 2), ['-f', 'matroska']);
});

test('ffmpeg: salida vacia/ausente, stderr en bytes, senal y deadline', async () => {
    await assert.rejects(convert('empty'), /ffmpeg.*(empty|vacia)/i);
    await assert.rejects(convert('none'), /ffmpeg.*(no output|sin salida)/i);
    await assert.rejects(convert('signal'), /SIGTERM/);
    let err;
    try {
        await convert('big');
    } catch (e) {
        err = e;
    }
    assert.ok(
        err && Buffer.byteLength(err.message) <= 8192 + 128,
        err.message.length,
    );
    const t0 = Date.now();
    await assert.rejects(
        convert('sleep', VID, { timeoutMs: 200 }),
        /ffmpeg timed out after 200ms/,
    );
    assert.ok(Date.now() - t0 < 3000, 'deadline real, no espera al proceso');
    await assert.rejects(
        Util.formatVideoToWebpSticker(VID, { timeoutMs: 0 }),
        /timeoutMs/,
    );
    await assert.rejects(
        Util.formatVideoToWebpSticker(VID, { timeoutMs: 'x' }),
        /timeoutMs/,
    );
});

test('Util: hash, defaults, imagen y sticker sin/con metadatos', async () => {
    assert.equal(Util.generateHash(32).length, 32);
    assert.deepEqual(Util.mergeDefault({ a: 1, b: { c: 2 } }, { b: {} }), {
        a: 1,
        b: { c: 2 },
    });
    assert.deepEqual(Util.mergeDefault({ a: 1 }), { a: 1 });
    assert.throws(() => new Util(), /may not be instantiated/);
    const webp = {
        mimetype: 'image/webp',
        data: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
        filename: 'a.webp',
    };
    // Ronda 4: sale normalizado, no el mismo objeto tal cual.
    assert.equal((await Util.formatImageToWebpSticker(webp)).data, webp.data);
    await assert.rejects(
        Util.formatImageToWebpSticker({ mimetype: 'video/mp4' }),
        /not a image/,
    );
    const page = {
        // La pagina devuelve un webp de verdad: desde la ronda 4 su
        // salida se valida igual que la de ffmpeg.
        evaluate: async (fn) => ({
            mimetype: 'image/webp',
            data: webp.data,
            via: typeof fn,
        }),
    };
    assert.equal(
        (await Util.formatImageToWebpSticker({ mimetype: 'image/png' }, page))
            .via,
        'function',
    );
    assert.equal(
        (await Util.formatToWebpSticker(webp, {})).mimetype,
        'image/webp',
    );
    const conMeta = await Util.formatToWebpSticker(
        { ...webp },
        { name: 'pack', author: 'rhodiz', categories: ['a'] },
    );
    assert.ok(Buffer.from(conMeta.data, 'base64').length > 0);
    await assert.rejects(
        Util.formatToWebpSticker({ mimetype: 'audio/ogg' }, {}),
        /Invalid media format/,
    );
    const dir = fakeFfmpeg('ok');
    try {
        assert.equal(
            (await Util.formatToWebpSticker(VID, {})).mimetype,
            'image/webp',
        );
    } finally {
        Util.setFfmpegPath('ffmpeg');
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

function sesion(setup) {
    const dataPath = tmp('ra0916-');
    const a = new RemoteAuth({
        clientId: 't',
        dataPath,
        store: {},
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = 'RemoteAuth-t';
    a.userDataDir = path.join(dataPath, 'RemoteAuth-t');
    const idx = path.join(a.userDataDir, 'Default', 'IndexedDB');
    fs.mkdirSync(idx, { recursive: true });
    fs.writeFileSync(path.join(idx, 'a.txt'), 'hola');
    if (setup) setup(dataPath, idx, a);
    return { dataPath, a, idx };
}
async function vuelta(a, dataPath) {
    const zip = await a.compressSession();
    const b = new RemoteAuth({
        clientId: 'u',
        dataPath,
        store: {},
        backupSyncIntervalMs: 60000,
    });
    b.sessionName = 'X';
    b.userDataDir = path.join(dataPath, 'restaurado');
    const copia = path.join(dataPath, 'copia.zip');
    fs.copyFileSync(zip, copia);
    await b.unCompressSession(copia);
    return b.userDataDir;
}

test('RemoteAuth: symlinks/rotos/FIFO fuera y permisos 0600/0700', async () => {
    const { dataPath, a } = sesion((d, idx) => {
        fs.writeFileSync(path.join(d, 'fuera.txt'), 'SINTETICO-FUERA');
        fs.symlinkSync(path.join(d, 'fuera.txt'), path.join(idx, 'enlace.txt'));
        fs.symlinkSync(path.join(idx, 'a.txt'), path.join(idx, 'interno.txt'));
        fs.symlinkSync(path.join(d, 'no-existe'), path.join(idx, 'roto.txt'));
        fs.mkdirSync(path.join(d, 'dirfuera'));
        fs.writeFileSync(path.join(d, 'dirfuera', 's.txt'), 'FUERA2');
        fs.symlinkSync(path.join(d, 'dirfuera'), path.join(idx, 'enlacedir'));
        execFileSync('mkfifo', [path.join(idx, 'fifo')]);
        fs.writeFileSync(path.join(idx, 'privado'), 'p');
        fs.chmodSync(path.join(idx, 'privado'), 0o600);
        fs.writeFileSync(path.join(idx, 'abierto'), 'p');
        fs.chmodSync(path.join(idx, 'abierto'), 0o666);
    });
    const r = await vuelta(a, dataPath);
    const idx = path.join(r, 'Default', 'IndexedDB');
    assert.equal(fs.readFileSync(path.join(idx, 'a.txt'), 'utf8'), 'hola');
    for (const n of [
        'enlace.txt',
        'interno.txt',
        'roto.txt',
        'fifo',
        'enlacedir',
    ]) {
        assert.equal(fs.existsSync(path.join(idx, n)), false, n);
    }
    for (const n of ['privado', 'abierto', 'a.txt']) {
        assert.equal(fs.statSync(path.join(idx, n)).mode & 0o777, 0o600, n);
    }
    assert.equal(fs.statSync(idx).mode & 0o777, 0o700);
});

function zipManual(entradas) {
    const tabla = [];
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        tabla[n] = c >>> 0;
    }
    const crc = (b) => {
        let c = 0xffffffff;
        for (const x of b) c = tabla[(c ^ x) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    };
    const locales = [];
    const centrales = [];
    let off = 0;
    for (const e of entradas) {
        const nombre = Buffer.from(e.nombre);
        const datos = Buffer.from(e.datos || '');
        const h = Buffer.alloc(30);
        h.writeUInt32LE(0x04034b50, 0);
        h.writeUInt16LE(20, 4);
        h.writeUInt32LE(crc(datos), 14);
        h.writeUInt32LE(datos.length, 18);
        h.writeUInt32LE(datos.length, 22);
        h.writeUInt16LE(nombre.length, 26);
        locales.push(h, nombre, datos);
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0);
        c.writeUInt16LE(0x031e, 4);
        c.writeUInt16LE(20, 6);
        c.writeUInt32LE(crc(datos), 16);
        c.writeUInt32LE(datos.length, 20);
        c.writeUInt32LE(datos.length, 24);
        c.writeUInt16LE(nombre.length, 28);
        c.writeUInt32LE(((e.modo || 0o100644) << 16) >>> 0, 38);
        c.writeUInt32LE(off, 42);
        centrales.push(c, nombre);
        off += 30 + nombre.length + datos.length;
    }
    const cen = Buffer.concat(centrales);
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(entradas.length, 8);
    fin.writeUInt16LE(entradas.length, 10);
    fin.writeUInt32LE(cen.length, 12);
    fin.writeUInt32LE(off, 16);
    return Buffer.concat([...locales, cen, fin]);
}

test('RemoteAuth: zip adversarial contenido y zip ausente/corrupto limpio', async () => {
    const { dataPath, a } = sesion();
    a.userDataDir = path.join(dataPath, 'destino');
    fs.mkdirSync(path.join(a.userDataDir, 'Default'), { recursive: true });
    fs.symlinkSync(dataPath, path.join(a.userDataDir, 'Default', 'plantado'));
    const zip = path.join(dataPath, 'malo.zip');
    fs.writeFileSync(
        zip,
        zipManual([
            { nombre: '../fuera0916.txt', datos: 'ESCAPE' },
            { nombre: '/abs0916.txt', datos: 'ESCAPE' },
            { nombre: 'Default\\..\\win0916.txt', datos: 'ESCAPE' },
            { nombre: 'Default/enlace', datos: '/etc', modo: 0o120777 },
            { nombre: 'Default/fifo', datos: '', modo: 0o010644 },
            { nombre: 'Default/plantado/robado.txt', datos: 'ESCAPE' },
            { nombre: 'Default/', datos: '', modo: 0o040755 },
            { nombre: 'Default/ok.txt', datos: 'ok', modo: 0o100666 },
        ]),
    );
    await a.unCompressSession(zip);
    assert.equal(fs.existsSync(path.join(dataPath, 'fuera0916.txt')), false);
    assert.equal(fs.existsSync(path.join(dataPath, 'robado.txt')), false);
    assert.equal(
        fs.existsSync(path.join(a.userDataDir, 'Default/enlace')),
        false,
    );
    assert.equal(
        fs.readFileSync(path.join(a.userDataDir, 'Default/ok.txt'), 'utf8'),
        'ok',
    );
    assert.equal(
        fs.statSync(path.join(a.userDataDir, 'Default/ok.txt')).mode & 0o777,
        0o600,
    );
    await assert.rejects(
        a.unCompressSession(path.join(dataPath, 'no.zip')),
        /ENOENT/,
    );
    const corrupto = path.join(dataPath, 'corrupto.zip');
    fs.writeFileSync(corrupto, 'esto no es un zip');
    await assert.rejects(a.unCompressSession(corrupto));
});

test('RemoteAuth: ciclo de vida con store sintetico', async () => {
    const dataPath = tmp('ra0916-vida-');
    const llamadas = [];
    const store = {
        sessionExists: async () => false,
        save: async (x) => llamadas.push(['save', x.session]),
        delete: async (x) => llamadas.push(['delete', x.session]),
        extract: async () => {},
    };
    const a = new RemoteAuth({
        clientId: 't',
        dataPath,
        store,
        backupSyncIntervalMs: 60000,
    });
    a.client = {
        options: { puppeteer: {} },
        emit: (e) => llamadas.push(['emit', e]),
    };
    await a.beforeBrowserInitialized();
    assert.ok(fs.existsSync(a.userDataDir));
    assert.equal(a.client.options.puppeteer.userDataDir, a.userDataDir);
    fs.mkdirSync(path.join(a.userDataDir, 'Default', 'IndexedDB'), {
        recursive: true,
    });
    fs.writeFileSync(
        path.join(a.userDataDir, 'Default', 'IndexedDB', 'a'),
        'x',
    );
    a.delay = async () => {};
    await a.afterAuthReady();
    await a.destroy();
    assert.ok(llamadas.some((x) => x[0] === 'save'));
    store.sessionExists = async () => true;
    await a.afterAuthReady();
    await a.destroy();
    await a.logout();
    assert.ok(llamadas.some((x) => x[0] === 'delete'));
    assert.equal(await a.isValidPath(path.join(dataPath, 'no')), false);
    await a.storeRemoteSession();
    const b = new RemoteAuth({ dataPath, store, backupSyncIntervalMs: 60000 });
    b.client = { options: { puppeteer: { userDataDir: '/otro' } } };
    await assert.rejects(b.beforeBrowserInitialized(), /not compatible/);
    assert.ok(
        (await new RemoteAuth({
            dataPath,
            store,
            backupSyncIntervalMs: 60000,
        }).delay(1)) === undefined,
    );
});

test('fetch global: MessageMedia.fromUrl y RemoteWebCache locales', async () => {
    const srv = http.createServer((req, res) => {
        if (req.url === '/a.png') {
            res.writeHead(200, {
                'Content-Type': 'image/png',
                'Content-Length': '3',
            });
            res.end(Buffer.from([1, 2, 3]));
        } else if (req.url.startsWith('/v/')) {
            res.end('version-' + req.url.slice(3));
        } else {
            res.writeHead(404);
            res.end('no');
        }
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
        const media = await MessageMedia.fromUrl(base + '/a.png');
        assert.equal(media.mimetype, 'image/png');
        assert.equal(media.data, Buffer.from([1, 2, 3]).toString('base64'));
        assert.equal(media.filename, 'a.png');
        await assert.rejects(
            MessageMedia.fromUrl(base + '/sin-extension'),
            /MIME/,
        );
        const cache = new RemoteWebCache({ remotePath: base + '/v/{version}' });
        assert.equal(await cache.resolve('2.1'), 'version-2.1');
        await cache.persist();
        const roto = new RemoteWebCache({ remotePath: base + '/no/{version}' });
        assert.equal(await roto.resolve('x'), null);
        const estricto = new RemoteWebCache({
            remotePath: base + '/no/{version}',
            strict: true,
        });
        await assert.rejects(estricto.resolve('x'), /Couldn't load/);
        assert.throws(() => new RemoteWebCache({}), /remotePath/);
    } finally {
        srv.close();
    }
    const dir = tmp('mm0916-');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'hola');
    assert.equal(
        MessageMedia.fromFilePath(path.join(dir, 'a.txt')).filename,
        'a.txt',
    );
});

test('puppeteer perezoso: API sin warnings y cargador real', async () => {
    const run = spawnSync(
        process.execPath,
        ['-e', "const l=require('./index'); console.log(typeof l.Client)"],
        { encoding: 'utf8' },
    );
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stderr, /Warning|DEP0040/);
    const puppeteer = await Puppeteer.loadPuppeteer();
    assert.equal(typeof puppeteer.launch, 'function');
    assert.equal(typeof puppeteer.connect, 'function');
    assert.equal(await Puppeteer.loadPuppeteer(), puppeteer);
    let expuestas = 0;
    const page = {
        evaluate: async () => false,
        exposeFunction: async () => expuestas++,
    };
    await Puppeteer.exposeFunctionIfAbsent(page, 'x', () => {});
    page.evaluate = async () => true;
    await Puppeteer.exposeFunctionIfAbsent(page, 'x', () => {});
    assert.equal(expuestas, 1);
});
