'use strict';
// Tests del autor, ronda 8 (2026-12-15): los 4 defectos y el hueco
// de test acreditados por el re-automator distinto de las 13:25.
// Escritos antes del fix, sobre el tree 2df1312c.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const guard = require('./ci-guard');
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

test('fetch: filename* de solo controles no bloquea el valido', async () => {
    await conDisposiciones(
        {
            '/controles.png':
                "attachment; filename*=UTF-8''%00%01%7F; " +
                'filename*=UTF-8\'\'bueno.png; filename="plano.png"',
            '/espacios.png':
                "attachment; filename*=UTF-8''%20%20; " +
                "filename*=UTF-8''bueno2.png",
            '/punto.png':
                "attachment; filename*=UTF-8''.; " +
                "filename*=UTF-8''bueno3.png",
            '/barra.png':
                "attachment; filename*=UTF-8''carpeta%2F; " +
                "filename*=UTF-8''bueno4.png",
            '/solomal.png':
                "attachment; filename*=UTF-8''%00%01%7F; " +
                'filename="plano.png"',
        },
        async (nombre) => {
            // Decodificar no vacio no es ser valido: si el segmento
            // saneado no es un nombre, no inventa `file` ni ocupa
            // el sitio del valido posterior ni el del plano.
            assert.equal(await nombre('/controles.png'), 'bueno.png');
            assert.equal(await nombre('/espacios.png'), 'bueno2.png');
            assert.equal(await nombre('/punto.png'), 'bueno3.png');
            assert.equal(await nombre('/barra.png'), 'bueno4.png');
            assert.equal(await nombre('/solomal.png'), 'plano.png');
        },
    );
});

test('fetch: filename* que sanea a .. manda el plano', async () => {
    await conDisposiciones(
        {
            '/puntos.png':
                "attachment; filename*=UTF-8''%2F..; " + 'filename="plano.png"',
            '/puntos2.png':
                "attachment; filename*=UTF-8''foo%2F..; " +
                "filename*=UTF-8''bueno.png",
            '/puntos3.png':
                "attachment; filename*=UTF-8''..%5C..; " +
                'filename="plano2.png"',
            '/bueno.png':
                "attachment; filename*=UTF-8''..%2Fevil.png; " +
                'filename="plano.png"',
        },
        async (nombre) => {
            // La validez se decide sobre el segmento saneado, no
            // antes: `..` no es un nombre venga como venga. Un
            // traversal con nombre de verdad sigue saneando a el.
            assert.equal(await nombre('/puntos.png'), 'plano.png');
            assert.equal(await nombre('/puntos2.png'), 'bueno.png');
            assert.equal(await nombre('/puntos3.png'), 'plano2.png');
            assert.equal(await nombre('/bueno.png'), 'evil.png');
        },
    );
});

test('fetch: filename vacio o invalido no bloquea el valido', async () => {
    await conDisposiciones(
        {
            '/vacio.png': 'attachment; filename=""; filename="bueno.png"',
            '/espacios.png':
                'attachment; filename="   "; filename="bueno2.png"',
            '/puntos.png': 'attachment; filename=".."; filename="bueno3.png"',
            '/barra.png': 'attachment; filename="/.."; filename="bueno4.png"',
            '/punto.png': 'attachment; filename="."; filename="bueno5.png"',
            '/dos.png':
                'attachment; filename="primero.png"; ' +
                'filename="segundo.png"',
            '/solomal.png': 'attachment; filename=""',
        },
        async (nombre) => {
            // El mismo defecto de la ronda 7 en el plano: solo un
            // nombre de verdad ocupa el sitio, y sin ninguno manda
            // la ruta, no un inventado.
            assert.equal(await nombre('/vacio.png'), 'bueno.png');
            assert.equal(await nombre('/espacios.png'), 'bueno2.png');
            assert.equal(await nombre('/puntos.png'), 'bueno3.png');
            assert.equal(await nombre('/barra.png'), 'bueno4.png');
            assert.equal(await nombre('/punto.png'), 'bueno5.png');
            assert.equal(await nombre('/dos.png'), 'primero.png');
            assert.equal(await nombre('/solomal.png'), 'solomal.png');
        },
    );
});

test('fetch: controles bidi y de formato fuera del nombre', async () => {
    const bidi =
        '\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e' +
        '\u2066\u2067\u2068\u2069';
    await conDisposiciones(
        {
            '/rlo.png': `attachment; ${codificado('foto\u202egnp.exe')}`,
            '/bidi.png': `attachment; ${codificado(`a${bidi}b.png`)}`,
            '/c1.png': `attachment; ${codificado('a\u0085\u009f\u2028\u2029b.png')}`,
            '/solobidi.png': `attachment; ${codificado(bidi)}; filename="plano.png"`,
            '/unicode.png': `attachment; ${codificado('café 👨‍👩‍👧.png')}`,
        },
        async (nombre) => {
            // U+202E falsifica la extension a la vista: el «ni
            // controles» del saneado incluye bidi, C1 y separadores
            // de linea, sin comerse el unicode de verdad (ZWJ de un
            // emoji incluido). Solo bidi tampoco es un nombre.
            assert.equal(await nombre('/rlo.png'), 'fotognp.exe');
            assert.equal(await nombre('/bidi.png'), 'ab.png');
            assert.equal(await nombre('/c1.png'), 'ab.png');
            assert.equal(await nombre('/solobidi.png'), 'plano.png');
            assert.equal(await nombre('/unicode.png'), 'café 👨‍👩‍👧.png');
        },
    );
});

test('guarda: h symlink a contenido correcto sigue rojo', () => {
    // Hueco de la ronda 7: el symlink del autor apuntaba a contenido
    // erroneo y lo cazaba el hash, asi que quitar isFile() no moria.
    // Este apunta a los bytes exactos que husky genera: solo lo caza
    // exigir fichero regular.
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r8-guard-'));
    fs.cpSync('.github', path.join(d, '.github'), { recursive: true });
    for (const f of [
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
    ]) {
        fs.mkdirSync(path.dirname(path.join(d, f)), {
            recursive: true,
        });
        fs.copyFileSync(f, path.join(d, f));
    }
    fs.mkdirSync(path.join(d, '.husky/_'), { recursive: true });
    fs.symlinkSync(
        path.resolve('node_modules/husky/husky'),
        path.join(d, '.husky/_/h'),
    );
    const before = process.exitCode;
    const errores = guard.main(d);
    process.exitCode = before;
    assert.match(
        errores.join('\n'),
        /\.husky\/_\/h: no es lo que husky genera/,
    );
});
