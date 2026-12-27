'use strict';
// Tests del autor, ronda 9 (2026-12-15): los 7 defectos y el hueco
// de test acreditados por el re-automator distinto de las 13:47.
// Escritos antes del fix, sobre el tree 7b4983ea.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const guard = require('./ci-guard');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');

async function conDisposiciones(disposiciones, cuerpo) {
    const s = http.createServer((q, r) => {
        r.writeHead(200, {
            'content-type': 'image/png',
            'content-disposition': disposiciones[q.url] || 'attachment',
        });
        r.end('hola');
    });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${s.address().port}`;
    try {
        await cuerpo(
            async (p) => (await MessageMedia.fromUrl(url + p)).filename,
        );
    } finally {
        s.closeAllConnections();
        s.close();
    }
}
const codificado = (nombre) => `filename*=UTF-8''${encodeURIComponent(nombre)}`;
// Cf que la lista de la ronda 8 omitia: arabes, shorthand y tags.
const CF = '\u0600\u0605\u06dd\u070f\u0890\u08e2\u{1bca0}\u{e0001}\u{e0061}';

test('fetch: todo Cf fuera del nombre, ZWNJ y ZWJ dentro', async () => {
    await conDisposiciones(
        {
            '/cf.png': `attachment; ${codificado(`a${CF}b.png`)}`,
            '/zw.png': `attachment; ${codificado('a\u200c\u200db.png')}`,
            '/unicode.png': `attachment; ${codificado('café 👨‍👩‍👧.png')}`,
        },
        async (nombre) => {
            // La clase es la categoria Unicode entera, no una lista
            // que envejece; los dos unicos Cf con significado en un
            // nombre de verdad se quedan.
            assert.equal(await nombre('/cf.png'), 'ab.png');
            assert.equal(await nombre('/zw.png'), 'a\u200c\u200db.png');
            assert.equal(await nombre('/unicode.png'), 'café 👨‍👩‍👧.png');
        },
    );
});

test('fetch: filename* de solo Cf no bloquea el valido', async () => {
    await conDisposiciones(
        {
            '/solo.png':
                `attachment; ${codificado(CF)}; ` +
                'filename*=UTF-8\'\'bueno.png; filename="plano.png"',
            '/plano.png': `attachment; ${codificado(CF)}; filename="plano.png"`,
        },
        async (nombre) => {
            assert.equal(await nombre('/solo.png'), 'bueno.png');
            assert.equal(await nombre('/plano.png'), 'plano.png');
        },
    );
});

function chunk(tipo, datos) {
    const cab = Buffer.alloc(8);
    cab.write(tipo, 0, 'latin1');
    cab.writeUInt32LE(datos.length, 4);
    return Buffer.concat([cab, datos, Buffer.alloc(datos.length % 2)]);
}
function riff(cuerpo) {
    const cab = Buffer.alloc(12);
    cab.write('RIFF', 0, 'latin1');
    cab.writeUInt32LE(cuerpo.length + 4, 4);
    cab.write('WEBP', 8, 'latin1');
    return Buffer.concat([cab, cuerpo]).toString('base64');
}
const webp = (cuerpo) =>
    Util.formatImageToWebpSticker(
        { mimetype: 'image/webp', data: riff(cuerpo) },
        null,
    );
const VP8L_OK = Buffer.from([0x2f, 0, 0, 0, 0, 0]);
const VP8_OK = Buffer.from([0x50, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0, 0, 0]);

test('Util: VP8L y VP8 exigen su firma de verdad', async () => {
    await assert.rejects(webp(chunk('VP8L', Buffer.alloc(5))), /webp/i);
    await assert.rejects(webp(chunk('VP8L', Buffer.alloc(5, 1))), /webp/i);
    await assert.rejects(webp(chunk('VP8 ', Buffer.alloc(10))), /webp/i);
    // Keyframe sin el start code, y start code en un interframe.
    const inter = Buffer.from(VP8_OK);
    inter[0] |= 1;
    await assert.rejects(webp(chunk('VP8 ', inter)), /webp/i);
    assert.equal((await webp(chunk('VP8L', VP8L_OK))).mimetype, 'image/webp');
    assert.equal((await webp(chunk('VP8 ', VP8_OK))).mimetype, 'image/webp');
});

test('Util: ANMF exige datos de frame de verdad', async () => {
    await assert.rejects(webp(chunk('ANMF', Buffer.alloc(16))), /webp/i);
    // Solo alfa no es una imagen, y un subchunk que no camina tampoco.
    await assert.rejects(
        webp(
            chunk(
                'ANMF',
                Buffer.concat([
                    Buffer.alloc(16),
                    chunk('ALPH', Buffer.alloc(4)),
                ]),
            ),
        ),
        /webp/i,
    );
    await assert.rejects(
        webp(
            chunk(
                'ANMF',
                Buffer.concat([
                    Buffer.alloc(16),
                    chunk('VP8L', VP8L_OK),
                    Buffer.from('xy'),
                ]),
            ),
        ),
        /webp/i,
    );
    // Ronda 11: con su gramatica extendida, VP8X + ANIM + frame.
    const bueno = await webp(
        Buffer.concat([
            chunk('VP8X', Buffer.from([0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
            chunk('ANIM', Buffer.alloc(6)),
            chunk(
                'ANMF',
                Buffer.concat([Buffer.alloc(16), chunk('VP8L', VP8L_OK)]),
            ),
        ]),
    );
    assert.equal(bueno.mimetype, 'image/webp');
});

function sesion(store) {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'r9-ra-'));
    const a = new RemoteAuth({
        clientId: 't9',
        dataPath,
        store,
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = 'RemoteAuth-t9';
    a.userDataDir = path.join(dataPath, 'RemoteAuth-t9');
    fs.mkdirSync(path.join(a.userDataDir, 'Default', 'IndexedDB'), {
        recursive: true,
    });
    return a;
}

test('RemoteAuth: el backup no guarda lo que restore rechaza', async () => {
    let guardados = 0;
    const a = sesion({ save: async () => guardados++ });
    const f = path.join(a.userDataDir, 'Default', 'IndexedDB', 'a.db');
    // 2 MiB a cero deflatan muy por encima de 100:1: restore lo
    // rechaza por ratio, asi que el backup no puede llamar a save
    // ni dejar el zip sobre el destino.
    fs.writeFileSync(f, Buffer.alloc(2 * 1024 * 1024));
    await assert.rejects(a.storeRemoteSession(), /restore limits|ratio/i);
    assert.equal(guardados, 0);
    assert.equal(
        fs.existsSync(path.join(a.dataPath, 'RemoteAuth-t9.zip')),
        false,
    );
    // Una sesion de verdad sigue respaldando.
    fs.writeFileSync(f, 'hola');
    await a.storeRemoteSession();
    assert.equal(guardados, 1);
});

test('RemoteAuth: rmMaxRetries se valida en el constructor', () => {
    for (const malo of [-1, 1.5, NaN, Infinity, '4', 1001]) {
        assert.throws(
            () =>
                new RemoteAuth({
                    clientId: 't9',
                    dataPath: os.tmpdir(),
                    store: {},
                    backupSyncIntervalMs: 60000,
                    rmMaxRetries: malo,
                }),
            /rmMaxRetries/,
            String(malo),
        );
    }
    for (const bueno of [undefined, null, 0, 4, 1000]) {
        const a = new RemoteAuth({
            clientId: 't9',
            dataPath: os.tmpdir(),
            store: {},
            backupSyncIntervalMs: 60000,
            rmMaxRetries: bueno,
        });
        assert.equal(a.rmMaxRetries, bueno ?? 4);
    }
});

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
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r9-guard-'));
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

test('guarda: las configs de los hooks estan gobernadas', () => {
    assert.deepEqual(erroresMain(copiaRepo()), []);
    for (const f of ['.lintstagedrc.json', 'commitlint.config.js']) {
        let d = copiaRepo();
        fs.writeFileSync(path.join(d, f), '');
        assert.match(
            erroresMain(d).join('\n'),
            new RegExp(f.replace('.', '\\.')),
        );
        d = copiaRepo();
        fs.rmSync(path.join(d, f));
        assert.match(
            erroresMain(d).join('\n'),
            new RegExp(f.replace('.', '\\.')),
        );
    }
    // Ni alternas ni anidadas que lint-staged o commitlint leerian.
    for (const rel of [
        'lint-staged.config.js',
        '.commitlintrc.json',
        'tools/.lintstagedrc.json',
        'tools/commitlint.config.js',
    ]) {
        const d = copiaRepo();
        fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true });
        fs.writeFileSync(path.join(d, rel), '{}');
        assert.match(erroresMain(d).join('\n'), /fuera del inventario/, rel);
    }
});

test('guarda: contents write es rojo nombrado', () => {
    // Hueco de la ronda 8: quitar contents !== 'read' no moria con
    // los tests del autor. El workflow real, solo ese byte cambiado.
    const real = fs.readFileSync('.github/workflows/lint.yml', 'utf8');
    assert.deepEqual(guard.checkWorkflow('lint.yml', real), []);
    const malo = real.replace('contents: read', 'contents: write');
    assert.notEqual(malo, real);
    assert.match(
        guard.checkWorkflow('lint.yml', malo).join('\n'),
        /permisos de .* no son exactamente contents: read/,
    );
});
