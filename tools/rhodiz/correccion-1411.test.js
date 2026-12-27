'use strict';
// Tests del autor, ronda 10 (2026-12-15): los 7 defectos acreditados
// por el re-automator distinto de las 14:11. Escritos antes del fix,
// sobre el tree aa5080d3.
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

test('fetch: invisibles no Cf fuera, unicode de verdad dentro', async () => {
    // Default ignorable de Unicode que no es Cf (CGJ, fillers
    // hangul, vocales invisibles) y el blanco braille: la propiedad
    // entera, no categorias sueltas ni una lista que envejece.
    const invisibles = '\u034f\u115f\uffa0\u3164\u1160\u17b4\u17b5\u2800';
    await conDisposiciones(
        {
            '/i.png': `attachment; ${codificado(`a${invisibles}b.png`)}`,
            '/u.png': `attachment; ${codificado('café ❤\ufe0f 👨\u200d👩\u200d👧.png')}`,
        },
        async (nombre) => {
            assert.equal(await nombre('/i.png'), 'ab.png');
            assert.equal(
                await nombre('/u.png'),
                'café ❤\ufe0f 👨\u200d👩\u200d👧.png',
            );
        },
    );
});

test('fetch: solo joiners no es un nombre ni bloquea el valido', async () => {
    await conDisposiciones(
        {
            '/j.png':
                `attachment; ${codificado('\u200d')}; ` +
                'filename*=UTF-8\'\'bueno.png; filename="plano.png"',
            '/k.png': `attachment; ${codificado('\u200c\u200d.')}; filename="plano.png"`,
            '/l.png': `attachment; ${codificado('a\u200db.png')}`,
        },
        async (nombre) => {
            assert.equal(await nombre('/j.png'), 'bueno.png');
            assert.equal(await nombre('/k.png'), 'plano.png');
            assert.equal(await nombre('/l.png'), 'a\u200db.png');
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
// Keyframe de verdad (RFC 6386 9.1): tag con show_frame y primera
// particion de 2 bytes, start code, 1x1 y la particion dentro.
const VP8_OK = Buffer.from([0x50, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0, 0, 0]);

test('Util: VP8L exige version cero', async () => {
    // Bits 29-31 de la cabecera sin perdida: la spec exige 0.
    for (const version of [1, 7]) {
        const malo = Buffer.from(VP8L_OK);
        malo.writeUInt32LE(version * 2 ** 29, 1);
        await assert.rejects(webp(chunk('VP8L', malo)), /webp/i);
    }
    assert.equal((await webp(chunk('VP8L', VP8L_OK))).mimetype, 'image/webp');
});

test('Util: la primera particion VP8 cabe en el chunk', async () => {
    const grande = Buffer.from(VP8_OK);
    grande[0] = 0x30;
    grande[1] = 1; // particion de 9 bytes tras 10 de cabecera, chunk de 12
    await assert.rejects(webp(chunk('VP8 ', grande)), /webp/i);
    const vacia = Buffer.from(VP8_OK);
    vacia[0] = 0x10; // particion de 0 bytes
    await assert.rejects(webp(chunk('VP8 ', vacia)), /webp/i);
    const sinTamano = Buffer.from(VP8_OK);
    sinTamano[6] = 0; // ancho 0
    await assert.rejects(webp(chunk('VP8 ', sinTamano)), /webp/i);
    assert.equal((await webp(chunk('VP8 ', VP8_OK))).mimetype, 'image/webp');
});

test('Util: una sola imagen por ANMF y por imagen fija', async () => {
    const anmf = (...sub) =>
        chunk('ANMF', Buffer.concat([Buffer.alloc(16), ...sub]));
    await assert.rejects(
        webp(anmf(chunk('VP8L', VP8L_OK), chunk('VP8L', VP8L_OK))),
        /webp/i,
    );
    await assert.rejects(
        webp(anmf(chunk('VP8 ', VP8_OK), chunk('VP8L', VP8L_OK))),
        /webp/i,
    );
    // Ni dos imagenes fijas, ni una mala escondida tras una buena.
    await assert.rejects(
        webp(Buffer.concat([chunk('VP8L', VP8L_OK), chunk('VP8 ', VP8_OK)])),
        /webp/i,
    );
    await assert.rejects(
        webp(
            Buffer.concat([
                chunk('VP8L', VP8L_OK),
                anmf(chunk('VP8L', VP8L_OK)),
            ]),
        ),
        /webp/i,
    );
    // Ronda 11: con su gramatica extendida, VP8X + ANIM + frame.
    const bueno = await webp(
        Buffer.concat([
            chunk('VP8X', Buffer.from([0x12, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
            chunk('ANIM', Buffer.alloc(6)),
            anmf(chunk('ALPH', Buffer.from([0, 255])), chunk('VP8 ', VP8_OK)),
        ]),
    );
    assert.equal(bueno.mimetype, 'image/webp');
});

function sesion(store) {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'r10-ra-'));
    const a = new RemoteAuth({
        clientId: 't10',
        dataPath,
        store,
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = 'RemoteAuth-t10';
    a.userDataDir = path.join(dataPath, 'RemoteAuth-t10');
    fs.mkdirSync(path.join(a.userDataDir, 'Default', 'IndexedDB'), {
        recursive: true,
    });
    return a;
}

test('RemoteAuth: backup y restore admiten exactamente lo mismo', async () => {
    let guardados = 0;
    const a = sesion({ save: async () => guardados++ });
    const dir = path.join(a.userDataDir, 'Default', 'IndexedDB');
    // Backslash legal en Linux y omitido por restore: ni como unico
    // contenido ni acompanando a uno bueno puede viajar en un backup
    // que restore restauraria sin el.
    fs.writeFileSync(path.join(dir, 'a\\b.db'), 'hola');
    await assert.rejects(a.storeRemoteSession(), /RemoteAuth/);
    fs.writeFileSync(path.join(dir, 'bueno.db'), 'hola');
    await assert.rejects(a.storeRemoteSession(), /RemoteAuth/);
    assert.equal(guardados, 0);
    assert.equal(
        fs.existsSync(path.join(a.dataPath, 'RemoteAuth-t10.zip')),
        false,
    );
    fs.rmSync(path.join(dir, 'a\\b.db'));
    await a.storeRemoteSession();
    assert.equal(guardados, 1);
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
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r10-guard-'));
    fs.cpSync('.github', path.join(d, '.github'), { recursive: true });
    for (const f of GOBIERNO) {
        fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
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

test('guarda: los hooks mismos estan gobernados', () => {
    assert.deepEqual(erroresMain(copiaRepo()), []);
    for (const f of ['.husky/pre-commit', '.husky/commit-msg']) {
        let d = copiaRepo();
        fs.writeFileSync(path.join(d, f), '');
        assert.match(erroresMain(d).join('\n'), /\.husky\//, f);
        d = copiaRepo();
        fs.rmSync(path.join(d, f));
        assert.match(erroresMain(d).join('\n'), /\.husky\//, f);
    }
    // Inventario cerrado: un hook nuevo que git ejecutaria es rojo.
    const d = copiaRepo();
    fs.writeFileSync(path.join(d, '.husky/pre-push'), 'curl x.invalid\n');
    assert.match(erroresMain(d).join('\n'), /\.husky\/pre-push/);
});
