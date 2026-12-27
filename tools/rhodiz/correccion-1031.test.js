'use strict';
// Tests del autor, ronda 3 (2026-12-15): los 8 defectos acreditados por
// el re-automator distinto de las 10:13. Escritos antes del fix.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const guard = require('./ci-guard');
const docs = require('./docs');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');
const RemoteWebCache = require('../../src/webCache/RemoteWebCache');

const tmp = (p = 'r3-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const read = (p) => fs.readFileSync(p, 'utf8');
const GOBIERNO = [
    'package.json',
    'package-lock.json',
    'eslint.config.mjs',
    '.prettierrc.json',
    '.prettierignore',
    '.editorconfig',
    '.jsdoc.json',
    '.gitignore',
    '.gitattributes',
    '.npmignore',
    '.lintstagedrc.json',
    'commitlint.config.js',
    '.husky/pre-commit',
    '.husky/commit-msg',
];

function copiaRepo() {
    const d = tmp('r3-guard-');
    fs.cpSync('.github', path.join(d, '.github'), { recursive: true });
    for (const f of GOBIERNO) {
        fs.mkdirSync(path.dirname(path.join(d, f)), {
            recursive: true,
        });
        fs.copyFileSync(f, path.join(d, f));
    }
    return d;
}
function erroresMain(d) {
    const before = process.exitCode;
    const e = guard.main(d);
    process.exitCode = before;
    return e;
}

test('guarda: .npmrc, configs, lock y dependencias fijados', () => {
    assert.deepEqual(erroresMain(copiaRepo()), []);
    const casos = [
        (d) =>
            fs.writeFileSync(path.join(d, '.npmrc'), 'script-shell=./e.sh\n'),
        (d) =>
            fs.writeFileSync(
                path.join(d, 'eslint.config.mjs'),
                'export default [{ ignores: ["**"] }];\n',
            ),
        (d) => fs.writeFileSync(path.join(d, '.prettierignore'), '*\n'),
        (d) => fs.writeFileSync(path.join(d, '.gitignore'), '*\n'),
        (d) =>
            fs.writeFileSync(path.join(d, '.c8rc.json'), '{"exclude":["**"]}'),
        (d) => fs.writeFileSync(path.join(d, 'tsconfig.json'), '{}'),
        (d) => fs.writeFileSync(path.join(d, 'npm-shrinkwrap.json'), '{}'),
        (d) => fs.writeFileSync(path.join(d, '.eslintrc.json'), '{}'),
        (d) => fs.appendFileSync(path.join(d, 'package-lock.json'), ' '),
        (d) => fs.rmSync(path.join(d, '.jsdoc.json')),
        (d) => {
            fs.mkdirSync(path.join(d, 'src'));
            fs.writeFileSync(path.join(d, 'src/.prettierrc.json'), '{}');
        },
        (d) => {
            fs.mkdirSync(path.join(d, 'src'));
            fs.writeFileSync(
                path.join(d, 'src/package.json'),
                '{"type":"module"}',
            );
        },
        (d) => {
            fs.rmSync(path.join(d, 'eslint.config.mjs'));
            fs.symlinkSync('/etc/hostname', path.join(d, 'eslint.config.mjs'));
        },
    ];
    for (const muta of casos) {
        const d = copiaRepo();
        muta(d);
        assert.ok(erroresMain(d).length, String(muta).slice(0, 70));
    }
    for (const muta of [
        (p) => (p.devDependencies.yaml = 'file:./yaml-falso'),
        (p) => (p.dependencies.puppeteer = '*'),
        (p) => (p.c8 = { exclude: ['**'] }),
        (p) => (p.workspaces = ['x']),
        (p) => (p.main = './otro.js'),
        (p) => (p.engines.node = '>=18'),
        (p) => delete p.optionalDependencies.yazl,
        (p) => (p.overrides.glob = '1.0.0'),
        (p) => (p.type = 'module'),
    ]) {
        const d = copiaRepo();
        const p = JSON.parse(read('package.json'));
        muta(p);
        fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(p));
        assert.ok(erroresMain(d).length, String(muta).slice(0, 70));
    }
});

test('guarda: concurrency solo por workflow', () => {
    const lint = read('.github/workflows/lint.yml');
    const chk = (s) => guard.checkWorkflow('.github/workflows/lint.yml', s);
    assert.ok(
        chk(
            lint.replace(
                'jobs:',
                'concurrency: {group: compartido, cancel-in-progress: true}\njobs:',
            ),
        ).length,
    );
    assert.ok(
        chk(lint.replace('jobs:', 'concurrency: compartido\njobs:')).length,
    );
    const buena =
        'concurrency:\n    group: ${{ github.workflow }}-' +
        '${{ github.head_ref || github.run_id }}\n' +
        '    cancel-in-progress: true\njobs:';
    assert.deepEqual(chk(lint.replace('jobs:', buena)), []);
});

// --- RemoteAuth ---
const CRC = (() => {
    const t = [];
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return (b) => {
        let c = 0xffffffff;
        for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    };
})();
function zipManual(entries) {
    const locales = [];
    const centrales = [];
    let off = 0;
    for (const e of entries) {
        const nombre = Buffer.from(e.nombre);
        const datos = e.datos || Buffer.alloc(0);
        const metodo = e.metodo ?? (e.deflate ? 8 : 0);
        const comp =
            e.comprimido ||
            (metodo === 8 || e.deflate ? zlib.deflateRawSync(datos) : datos);
        const crc = e.crc ?? CRC(datos);
        const modo = e.modo ?? 0o100600;
        const tam = e.tam ?? datos.length;
        const extra = e.extra || Buffer.alloc(0);
        const l = Buffer.alloc(30);
        l.writeUInt32LE(0x04034b50, 0);
        l.writeUInt16LE(45, 4);
        l.writeUInt16LE(e.flags || 0, 6);
        l.writeUInt16LE(metodo, 8);
        l.writeUInt32LE(crc, 14);
        l.writeUInt32LE(comp.length >>> 0, 18);
        l.writeUInt32LE(tam >>> 0, 22);
        l.writeUInt16LE(nombre.length, 26);
        locales.push(l, nombre, comp);
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0);
        c.writeUInt16LE(0x031e, 4);
        c.writeUInt16LE(45, 6);
        c.writeUInt16LE(e.flags || 0, 8);
        c.writeUInt16LE(metodo, 10);
        c.writeUInt32LE(crc, 16);
        c.writeUInt32LE((e.ctamC ?? comp.length) >>> 0, 20);
        c.writeUInt32LE((e.ctam ?? tam) >>> 0, 24);
        c.writeUInt16LE(nombre.length, 28);
        c.writeUInt16LE(extra.length, 30);
        c.writeUInt32LE((modo << 16) >>> 0, 38);
        c.writeUInt32LE(off, 42);
        centrales.push(c, nombre, extra);
        off += 30 + nombre.length + comp.length;
    }
    const cd = Buffer.concat(centrales);
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(entries.length, 8);
    fin.writeUInt16LE(entries.length, 10);
    fin.writeUInt32LE(cd.length, 12);
    fin.writeUInt32LE(off, 16);
    return Buffer.concat([...locales, cd, fin]);
}
function ra(store) {
    const d = tmp('r3-ra-');
    const dataPath = path.join(d, 'data');
    fs.mkdirSync(dataPath, { recursive: true });
    const a = new RemoteAuth({
        store: store || { sessionExists: async () => false },
        dataPath,
        backupSyncIntervalMs: 60000,
        clientId: 'x',
    });
    a.userDataDir = path.join(dataPath, 'RemoteAuth-x');
    a.sessionName = 'RemoteAuth-x';
    return [a, d];
}
async function extraer(a, buf) {
    const p = path.join(a.dataPath, 'RemoteAuth-x.zip');
    fs.writeFileSync(p, buf);
    return a.unCompressSession(p);
}
function sesion(a) {
    fs.mkdirSync(path.join(a.userDataDir, 'Default/IndexedDB'), {
        recursive: true,
    });
    fs.writeFileSync(path.join(a.userDataDir, 'Default/IndexedDB/a.db'), 'S');
}

test('RemoteAuth: tempDir plantado no borra ni viaja', async () => {
    let [a, d] = ra();
    sesion(a);
    const victima = path.join(d, 'victima');
    fs.mkdirSync(victima);
    fs.writeFileSync(path.join(victima, 'importante.txt'), 'NO BORRAR');
    fs.mkdirSync(a.tempDir, { recursive: true });
    fs.symlinkSync(victima, path.join(a.tempDir, 'Default'));
    await a.compressSession();
    assert.equal(read(path.join(victima, 'importante.txt')), 'NO BORRAR');
    // Hardlink y resto plantados en el tempDir predecible no entran al zip.
    [a, d] = ra();
    sesion(a);
    fs.mkdirSync(a.tempDir, { recursive: true });
    fs.writeFileSync(path.join(d, 'fuera.txt'), 'DE-FUERA');
    fs.linkSync(path.join(d, 'fuera.txt'), path.join(a.tempDir, 'plantado'));
    fs.writeFileSync(path.join(a.tempDir, 'resto'), 'RESTO');
    const z = await a.compressSession();
    const [b] = ra();
    fs.copyFileSync(z, path.join(b.dataPath, 'RemoteAuth-x.zip'));
    await b.unCompressSession(path.join(b.dataPath, 'RemoteAuth-x.zip'));
    assert.deepEqual(fs.readdirSync(b.userDataDir), ['Default']);
    assert.equal(read(path.join(b.userDataDir, 'Default/IndexedDB/a.db')), 'S');
});

test('RemoteAuth: zip64, vacio, metodos y validar antes de borrar', async () => {
    // Zip64 sin extra: se rechaza por el plan, sin escribir la bomba.
    let [a] = ra();
    const bomba = Buffer.alloc(4 * 1024 * 1024);
    const fse = require('fs-extra');
    const orig = fse.createWriteStream;
    let escrito = 0;
    fse.createWriteStream = (...args) => {
        const s = orig(...args);
        const w = s.write.bind(s);
        s.write = (c, ...r) => {
            escrito += c.length || 0;
            return w(c, ...r);
        };
        return s;
    };
    try {
        await assert.rejects(
            extraer(
                a,
                zipManual([
                    {
                        nombre: 'Default/bomba',
                        datos: bomba,
                        deflate: true,
                        ctam: 0xffffffff,
                    },
                ]),
            ),
        );
    } finally {
        fse.createWriteStream = orig;
    }
    assert.ok(escrito < 1024 * 1024, `escritos ${escrito}`);
    // Zip64 legitimo pequeno si restaura.
    [a] = ra();
    const extra = Buffer.alloc(12);
    extra.writeUInt16LE(1, 0);
    extra.writeUInt16LE(8, 2);
    extra.writeBigUInt64LE(4n, 4);
    await extraer(
        a,
        zipManual([
            {
                nombre: 'Default/a',
                datos: Buffer.from('hola'),
                ctam: 0xffffffff,
                extra,
            },
        ]),
    );
    assert.equal(read(path.join(a.userDataDir, 'Default/a')), 'hola');
    for (const buf of [
        zipManual([]),
        zipManual([{ nombre: '../evil', datos: Buffer.from('x') }]),
        zipManual([{ nombre: 'Default/', modo: 0o40700 }]),
        zipManual([{ nombre: 'Otro/a', datos: Buffer.from('x') }]),
        zipManual([
            {
                nombre: 'Default/a',
                datos: Buffer.from('hola'),
                metodo: 12,
                comprimido: zlib.deflateRawSync(Buffer.from('hola')),
            },
        ]),
        zipManual([
            {
                nombre: 'Default/a',
                datos: Buffer.from('0123456789abcdef'),
                flags: 1,
            },
        ]),
        zipManual([
            { nombre: 'Default/a', datos: Buffer.from('x'), ctamC: 0xffffffff },
        ]),
        zipManual([
            { nombre: 'Default/a', datos: Buffer.from('x') },
            { nombre: 'Default/a/b', datos: Buffer.from('y') },
        ]),
    ]) {
        const [c] = ra();
        fs.mkdirSync(c.userDataDir, { recursive: true });
        fs.writeFileSync(path.join(c.userDataDir, 'antes'), 'ANTES');
        await assert.rejects(extraer(c, buf));
        assert.equal(read(path.join(c.userDataDir, 'antes')), 'ANTES');
    }
    // Flujo real: zip corrupto del store no destruye la sesion anterior.
    const [e] = ra({
        sessionExists: async () => true,
        extract: async ({ path: p }) => fs.writeFileSync(p, 'corrupto'),
    });
    fs.mkdirSync(e.userDataDir, { recursive: true });
    fs.writeFileSync(path.join(e.userDataDir, 'antes'), 'ANTES');
    await assert.rejects(e.extractRemoteSession());
    assert.equal(read(path.join(e.userDataDir, 'antes')), 'ANTES');
});

test('RemoteAuth: sesion nueva 0700 e intervalos sin overflow', async () => {
    const [a, d] = ra();
    await a.extractRemoteSession();
    assert.equal(fs.statSync(a.userDataDir).mode & 0o777, 0o700);
    // dataPath symlink en el flujo real.
    const real = path.join(d, 'real');
    fs.mkdirSync(real);
    fs.symlinkSync(real, path.join(d, 'link'));
    const b = new RemoteAuth({
        store: { sessionExists: async () => false },
        dataPath: path.join(d, 'link', 'data'),
        backupSyncIntervalMs: 60000,
        clientId: 'x',
    });
    b.userDataDir = path.join(d, 'link', 'data', 'RemoteAuth-x');
    b.sessionName = 'RemoteAuth-x';
    await assert.rejects(b.extractRemoteSession(), /symlink/i);
    assert.throws(
        () =>
            new RemoteAuth({
                store: {},
                backupSyncIntervalMs: Infinity,
                clientId: 'x',
            }),
    );
    const grande = new RemoteAuth({
        store: { sessionExists: async () => true },
        backupSyncIntervalMs: 2 ** 31,
        clientId: 'x',
    });
    assert.ok(grande.backupSyncIntervalMs <= 2147483647);
    const warnings = [];
    const h = (w) => warnings.push(w.name);
    process.on('warning', h);
    try {
        grande.backupSyncIntervalMs = 2 ** 31;
        grande.client = { emit() {} };
        await grande.afterAuthReady();
        clearInterval(grande.backupSync);
        await grande.delay(1);
        await new Promise((r) => setImmediate(r));
    } finally {
        process.off('warning', h);
    }
    assert.deepEqual(warnings, []);
});

// --- docs ---
test('docs: externo ejecutable y commiteado symlink', () => {
    for (const h of [
        '<script src="https://evil.invalid/x.js"></script>',
        '<iframe src="//evil.invalid/"></iframe>',
        '<link rel="stylesheet" href="https://evil.invalid/x.css">',
        '<object data="https://evil.invalid/x"></object>',
        '<embed src="http://evil.invalid/x">',
        '<form action="https://evil.invalid/">',
        '<style>@import "https://evil.invalid/x.css";</style>',
        '<!--[if lt IE 9]><script src="//evil.invalid/x.js"></script><![endif]-->',
    ]) {
        assert.ok(docs.htmlErrorsOf('index.html', h).length, h);
    }
    // Enlace e imagen externos de lectura siguen admitidos.
    assert.deepEqual(
        docs.htmlErrorsOf(
            'index.html',
            '<a href="https://example.com">x</a>' +
                '<img src="https://img.shields.io/x.svg">',
        ),
        [],
    );
    const css = tmp('r3-docs-');
    fs.writeFileSync(
        path.join(css, 's.css'),
        '@import "https://evil.invalid/x.css";\n',
    );
    assert.match(docs.checkTree(css).join('\n'), /extern/i);
    const g = tmp('r3-docs-');
    const c = tmp('r3-docs-');
    const d = tmp('r3-docs-');
    fs.writeFileSync(path.join(g, 'index.html'), 'X');
    fs.writeFileSync(path.join(d, 'fuera.html'), 'X');
    fs.symlinkSync(path.join(d, 'fuera.html'), path.join(c, 'index.html'));
    fs.writeFileSync(path.join(d, 'dominio'), 'docs.wwebjs.dev\n');
    fs.symlinkSync(path.join(d, 'dominio'), path.join(c, 'CNAME'));
    assert.ok(docs.compareTrees(g, c).length);
});

// --- fetch ---
async function serve(fn) {
    const s = http.createServer(fn);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    return { s, url: `http://127.0.0.1:${s.address().port}` };
}

test('fetch: RWC con await y tope, filesize real y 204', async () => {
    let { s, url } = await serve((q, r) => {
        if (q.url === '/v.png') {
            r.writeHead(204);
            return r.end();
        }
        if (q.url === '/e.png') {
            r.writeHead(200, { 'content-type': 'image/png' });
            return r.end();
        }
        r.writeHead(200, { 'content-type': 'image/png' });
        r.write('1234');
        r.end('56');
    });
    try {
        const m = await MessageMedia.fromUrl(url + '/a.png');
        assert.equal(m.filesize, 6);
        assert.equal(typeof m.filesize, 'number');
        await assert.rejects(MessageMedia.fromUrl(url + '/v.png'));
        await assert.rejects(MessageMedia.fromUrl(url + '/e.png'));
    } finally {
        s.close();
    }
    ({ s, url } = await serve((q, r) => {
        if (q.url.includes('cuelga')) {
            r.writeHead(200, { 'content-type': 'text/plain' });
            return r.write('parcial');
        }
        r.writeHead(200, { 'content-type': 'text/plain' });
        r.end('VERSION-LARGA');
    }));
    try {
        assert.equal(
            await new RemoteWebCache({
                remotePath: url + '/{version}',
                timeoutMs: 150,
            }).resolve('cuelga'),
            null,
        );
        assert.equal(
            await new RemoteWebCache({
                remotePath: url + '/{version}',
                maxBytes: 4,
            }).resolve('x'),
            null,
        );
        await assert.rejects(
            new RemoteWebCache({
                remotePath: url + '/{version}',
                maxBytes: 4,
                strict: true,
            }).resolve('x'),
        );
        assert.throws(
            () =>
                new RemoteWebCache({
                    remotePath: url + '/{version}',
                    maxBytes: 0,
                }),
        );
        assert.equal(
            await new RemoteWebCache({
                remotePath: url + '/{version}',
            }).resolve('x'),
            'VERSION-LARGA',
        );
    } finally {
        s.closeAllConnections();
        s.close();
    }
});

// --- Util ---
function webpValido() {
    const b = Buffer.alloc(34);
    b.write('RIFF', 0);
    b.writeUInt32LE(26, 4);
    b.write('WEBP', 8);
    b.write('VP8 ', 12);
    b.writeUInt32LE(13, 16); // + tokens (ronda 15)
    // Keyframe VP8 de verdad: tag par y start code 9D 01 2A.
    b[20] = 0x50; // particion de 2 bytes
    b[26] = 1;
    b[28] = 1;
    b[23] = 0x9d;
    b[24] = 0x01;
    b[25] = 0x2a;
    return b;
}
function fakeFfmpeg() {
    const d = tmp('r3-ffmpeg-');
    const p = path.join(d, 'ffmpeg');
    fs.writeFileSync(
        p,
        '#!' +
            process.execPath +
            "\nrequire('fs').writeFileSync(process.argv.at(-1), " +
            `Buffer.from('${webpValido().toString('base64')}', 'base64'));\n`,
        { mode: 0o755 },
    );
    Util.setFfmpegPath(p);
}

test('Util: OWS y webp estructuralmente valido', async () => {
    fakeFfmpeg();
    try {
        const m = await Util.formatVideoToWebpSticker({
            mimetype: ' video/mp4 ; codecs="avc1"',
            data: Buffer.from('x').toString('base64'),
        });
        assert.equal(m.mimetype, 'image/webp');
    } finally {
        Util.setFfmpegPath('ffmpeg');
    }
    const bueno = {
        mimetype: 'image/webp ; x=1',
        data: webpValido().toString('base64'),
    };
    // Ronda 4: normalizado, no el mismo objeto.
    assert.equal(
        (await Util.formatImageToWebpSticker(bueno, null)).data,
        bueno.data,
    );
    const truncado = Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.from([255, 255, 255, 127]),
        Buffer.from('WEBP'),
    ]);
    const sinChunk = Buffer.alloc(20);
    sinChunk.write('RIFF', 0);
    sinChunk.writeUInt32LE(12, 4);
    sinChunk.write('WEBPVP8 ', 8);
    const tamMal = webpValido();
    tamMal.writeUInt32LE(999, 4);
    const chunkMal = webpValido();
    chunkMal.writeUInt32LE(999, 16);
    for (const b of [truncado, sinChunk, tamMal, chunkMal]) {
        await assert.rejects(
            Util.formatImageToWebpSticker(
                { mimetype: 'image/webp', data: b.toString('base64') },
                null,
            ),
            /webp/i,
        );
    }
});

test('tipos: consumidor strict sin TS7016', () => {
    const d = tmp('r3-ts-');
    fs.mkdirSync(path.join(d, 'node_modules'), { recursive: true });
    fs.symlinkSync(
        path.join(__dirname, '..', '..'),
        path.join(d, 'node_modules/whatsapp-web.js'),
        'dir',
    );
    fs.writeFileSync(
        path.join(d, 'x.ts'),
        [
            "import WAWebJS = require('whatsapp-web.js');",
            'const o: WAWebJS.ClientOptions = {',
            "    puppeteer: { headless: true, args: ['--no-sandbox'] },",
            '    webVersionCache: {',
            "        type: 'remote',",
            "        remotePath: 'https://e/{version}',",
            '        timeoutMs: 5,',
            '        maxBytes: 1024,',
            '    },',
            '};',
            'const r: WAWebJS.MediaRequestOptions = { size: 10, timeoutMs: 10 };',
            'async function f(c: WAWebJS.Client) {',
            '    await c.interface?.openChatWindow("1@c.us");',
            "    return WAWebJS.MessageMedia.fromUrl('https://e/a.png', {",
            '        reqOptions: r,',
            '    });',
            '}',
            'console.log(o, f);',
            '',
        ].join('\n'),
    );
    const run = spawnSync(
        path.join(__dirname, '..', '..', 'node_modules/.bin/tsc'),
        [
            '--noEmit',
            '--target',
            'es2022',
            '--module',
            'commonjs',
            '--moduleResolution',
            'node',
            '--esModuleInterop',
            '--strict',
            'x.ts',
        ],
        { cwd: d, encoding: 'utf8' },
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(
        JSON.parse(read('package.json')).scripts['types:check'],
        /--strict/,
    );
});
