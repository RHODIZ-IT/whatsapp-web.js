'use strict';
// Tests del autor, ronda 5 (2026-12-15): los 8 grupos de defectos
// acreditados por el re-automator distinto de las 11:40 (9 rojos).
// Escritos antes del fix, sobre el tree e6e57800.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const guard = require('./ci-guard');
const docs = require('./docs');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');
const RemoteWebCache = require('../../src/webCache/RemoteWebCache');

const tmp = (p = 'r5-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const WEBP = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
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
    const d = tmp('r5-guard-');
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

test('guarda: node_modules/coverage/.git anidados son rojos', () => {
    // Los generados de la RAIZ siguen admitidos: npm ci y c8 los crean.
    const raiz = copiaRepo();
    fs.mkdirSync(path.join(raiz, 'node_modules/yaml'), { recursive: true });
    fs.writeFileSync(path.join(raiz, 'node_modules/yaml/index.js'), '');
    fs.mkdirSync(path.join(raiz, 'coverage'), { recursive: true });
    fs.writeFileSync(path.join(raiz, 'coverage/x.json'), '{}');
    fs.mkdirSync(path.join(raiz, '.git'), { recursive: true });
    assert.deepEqual(erroresMain(raiz), []);
    // El defecto G5: un tools/node_modules/yaml commiteado (sin ni
    // package.json) resuelve antes que el yaml del lock para la propia
    // guarda. Todo generado anidado, directorio o symlink, es rojo.
    const casos = [
        (d) => {
            fs.mkdirSync(path.join(d, 'tools/node_modules/yaml'), {
                recursive: true,
            });
            fs.writeFileSync(
                path.join(d, 'tools/node_modules/yaml/index.js'),
                'module.exports = {};',
            );
        },
        (d) => {
            fs.mkdirSync(path.join(d, 'tools/rhodiz/node_modules/yaml'), {
                recursive: true,
            });
            fs.writeFileSync(
                path.join(d, 'tools/rhodiz/node_modules/yaml/index.js'),
                '',
            );
        },
        (d) => {
            fs.mkdirSync(path.join(d, 'src/coverage'), { recursive: true });
            fs.writeFileSync(path.join(d, 'src/coverage/x'), '');
        },
        (d) => {
            fs.mkdirSync(path.join(d, 'src/.git'), { recursive: true });
            fs.writeFileSync(path.join(d, 'src/.git/config'), '');
        },
        (d) => {
            fs.mkdirSync(path.join(d, 'fuera/yaml'), { recursive: true });
            fs.writeFileSync(path.join(d, 'fuera/yaml/index.js'), '');
            fs.mkdirSync(path.join(d, 'tools'), { recursive: true });
            fs.symlinkSync(
                path.join(d, 'fuera'),
                path.join(d, 'tools/node_modules'),
            );
        },
        (d) => {
            fs.mkdirSync(path.join(d, 'src/NODE_MODULES'), {
                recursive: true,
            });
            fs.writeFileSync(path.join(d, 'src/NODE_MODULES/x'), '');
        },
    ];
    for (const muta of casos) {
        const d = copiaRepo();
        muta(d);
        assert.match(
            erroresMain(d).join('\n'),
            /anidad/i,
            String(muta).slice(0, 80),
        );
    }
});

function ra(store = {}) {
    const d = tmp('r5-ra-');
    const dataPath = path.join(d, 'data');
    fs.mkdirSync(dataPath, { recursive: true });
    const a = new RemoteAuth({
        store,
        backupSyncIntervalMs: 60000,
        dataPath,
        clientId: 'x',
    });
    a.userDataDir = path.join(dataPath, 'RemoteAuth-x');
    a.sessionName = 'RemoteAuth-x';
    return [a, d];
}
function sesionReal(a) {
    fs.mkdirSync(path.join(a.userDataDir, 'Default/IndexedDB'), {
        recursive: true,
    });
    fs.writeFileSync(path.join(a.userDataDir, 'Default/IndexedDB/a.db'), 'S');
}
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('RemoteAuth: disconnect durante un vuelo no resucita la sesion', async () => {
    let remota = true;
    let saves = 0;
    let soltar;
    const puerta = new Promise((r) => (soltar = r));
    const [a] = ra({
        sessionExists: async () => remota,
        save: async () => {
            saves++;
            await puerta;
            remota = true;
        },
        delete: async () => {
            remota = false;
        },
    });
    sesionReal(a);
    const vuelo = a.storeRemoteSession();
    while (!saves) await tick();
    const salida = a.disconnect();
    // Quien llega con el disconnect en curso tampoco abre otro vuelo
    // que borre despues de tiempo.
    const tardio = a.storeRemoteSession();
    await tick(60);
    soltar();
    await Promise.all([vuelo, salida, tardio]);
    assert.equal(saves, 1);
    assert.equal(remota, false, 'el logout deja el store sin sesion');
    assert.equal(fs.existsSync(a.userDataDir), false);
    // Un vuelo que falla tampoco bloquea el disconnect.
    let remota2 = true;
    let soltar2;
    const puerta2 = new Promise((r) => (soltar2 = r));
    let entro = 0;
    const [b] = ra({
        sessionExists: async () => remota2,
        save: async () => {
            entro++;
            await puerta2;
            throw new Error('store caido');
        },
        delete: async () => {
            remota2 = false;
        },
    });
    sesionReal(b);
    const vuelo2 = b.storeRemoteSession();
    vuelo2.catch(() => {});
    while (!entro) await tick();
    const salida2 = b.disconnect();
    await tick(30);
    soltar2();
    await assert.rejects(vuelo2, /store caido/);
    await salida2;
    assert.equal(remota2, false);
    assert.equal(fs.existsSync(b.userDataDir), false);
});

test('RemoteAuth: afterAuthReady dos veces, un solo intervalo', async () => {
    const [a] = ra({ sessionExists: async () => true });
    sesionReal(a);
    await a.afterAuthReady();
    const primero = a.backupSync;
    await a.afterAuthReady();
    const destruido = primero._destroyed;
    const vivo = a.backupSync._destroyed;
    const distinto = a.backupSync !== primero;
    // Limpieza del fixture pase lo que pase: un intervalo huerfano
    // (el defecto) no deja la suite colgada.
    clearInterval(primero);
    await a.destroy();
    assert.equal(distinto, true);
    assert.equal(destruido, true, 'el viejo queda limpio');
    assert.equal(vivo, false);
    assert.equal(a.backupSync._destroyed, true);
    // Tambien solapadas: al final solo vive el ultimo intervalo.
    const [b] = ra({ sessionExists: async () => true });
    sesionReal(b);
    await Promise.all([b.afterAuthReady(), b.afterAuthReady()]);
    assert.equal(b.backupSync._destroyed, false);
    await b.destroy();
});

test('RemoteAuth: el emit de quien se suma al vuelo no se pierde', async () => {
    let saves = 0;
    let soltar;
    const puerta = new Promise((r) => (soltar = r));
    const [a] = ra({
        save: async () => {
            saves++;
            await puerta;
        },
    });
    sesionReal(a);
    const emits = [];
    a.client = { emit: (e) => emits.push(e) };
    const p1 = a.storeRemoteSession();
    while (!saves) await tick();
    const p2 = a.storeRemoteSession({ emit: true });
    const p3 = a.storeRemoteSession({ emit: true });
    soltar();
    await Promise.all([p1, p2, p3]);
    assert.equal(saves, 1);
    assert.equal(emits.length, 1, 'un emit por vuelo, no cero ni dos');
    // Sin nadie pidiendo emit, no se emite; y sin sesion, tampoco.
    await a.storeRemoteSession();
    assert.equal(emits.length, 1);
    const [b] = ra({ save: async () => {} });
    b.client = { emit: (e) => emits.push(e) };
    await b.storeRemoteSession({ emit: true });
    assert.equal(emits.length, 1);
});

test('docs: image-set con parentesis en comillas no esconde el externo', () => {
    const css =
        'a{background:image-set("a)b.png" 1x, "https://e.invalid/evil.png" 2x)}';
    assert.deepEqual(docs.refsOf('x.css', css), [
        'a)b.png',
        'https://e.invalid/evil.png',
    ]);
    assert.ok(docs.htmlErrorsOf('index.html', `<style>${css}</style>`).length);
    // Anidados y comillas simples: url() dentro, ) y ( en cadenas.
    assert.ok(
        docs
            .refsOf(
                'x.css',
                "a{background:-webkit-image-set(url('a(b.png') 1x, 'https://e.invalid/x.png' 2x)}",
            )
            .includes('https://e.invalid/x.png'),
    );
    assert.deepEqual(docs.refsOf('x.css', 'a{background:image("local.png")}'), [
        'local.png',
    ]);
    // Sin cerrar: lo que haya en cadenas se ve igual, no invisible.
    assert.ok(
        docs
            .refsOf(
                'x.css',
                'a{background:image-set("https://e.invalid/y.png" 1x',
            )
            .includes('https://e.invalid/y.png'),
    );
    assert.deepEqual(docs.refsOf('x.css', 'a{color:red}'), []);
});

async function serve(fn) {
    const s = http.createServer(fn);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    return { s, url: `http://127.0.0.1:${s.address().port}` };
}
async function sinRuido(fn) {
    const original = console.error;
    console.error = () => {};
    try {
        return await fn();
    } finally {
        console.error = original;
    }
}

test('fetch: parametro entrecomillado anterior no inyecta el filename', async () => {
    const disposiciones = {
        '/inyecta.png':
            'attachment; foo="; filename=inyectado.png"; filename="real.png"',
        '/inyecta2.png':
            'attachment; foo="x; filename=\\"malo.png\\""; filename=real2.png',
        '/escapada.png': 'attachment; filename="a\\"b.png"; foo=bar',
        '/barra.png': 'attachment; filename="..\\\\..\\\\evil.png"',
        '/sola.png': 'attachment; foo="; filename=inyectado.png"',
        '/duplicada.png':
            'attachment; filename="primera.png"; filename="segunda.png"',
        '/mayusculas.png': 'attachment; FILENAME = "Foto.PNG"',
        '/sinvalor.png': 'attachment; filename',
    };
    const { s, url } = await serve((q, r) => {
        r.writeHead(200, {
            'content-type': 'image/png',
            'content-disposition': disposiciones[q.url] || 'attachment',
        });
        r.end('hola');
    });
    try {
        const nombre = async (p) =>
            (await MessageMedia.fromUrl(url + p)).filename;
        assert.equal(await nombre('/inyecta.png'), 'real.png');
        assert.equal(await nombre('/inyecta2.png'), 'real2.png');
        // La comilla escapada se parsea (no corta en 'a'), pero
        // desde la ronda 14 no sale en el nombre: ilegal en disco.
        assert.equal(await nombre('/escapada.png'), 'ab.png');
        assert.equal(await nombre('/barra.png'), 'evil.png');
        // Sin filename de verdad, el de la ruta; nunca el inyectado.
        assert.equal(await nombre('/sola.png'), 'sola.png');
        assert.equal(await nombre('/duplicada.png'), 'primera.png');
        assert.equal(await nombre('/mayusculas.png'), 'Foto.PNG');
        assert.equal(await nombre('/sinvalor.png'), 'sinvalor.png');
    } finally {
        s.closeAllConnections();
        s.close();
    }
});

test('RemoteWebCache: surrogate suelto dentro del contrato strict', async () => {
    await sinRuido(async () => {
        const floja = new RemoteWebCache({
            remotePath: 'http://127.0.0.1:1/v/{version}',
        });
        assert.equal(await floja.resolve('\ud800'), null);
        const estricta = new RemoteWebCache({
            remotePath: 'http://127.0.0.1:1/v/{version}',
            strict: true,
        });
        await assert.rejects(estricta.resolve('\udfff'), /Couldn't load/);
    });
});

test('Util: DATA: en mayusculas y padding RIFF exigible', async () => {
    for (const esquema of ['DATA:', 'Data:', 'dAtA:']) {
        const salida = await Util.formatImageToWebpSticker(
            {
                mimetype: 'image/webp',
                data: `${esquema}image/webp;base64,${WEBP}`,
            },
            null,
        );
        assert.equal(salida.data, WEBP, esquema);
    }
    // Chunk de imagen impar: con su byte de padding es RIFF valido;
    // sin el, el contenedor no lo admite la spec y rechaza.
    const chunk = (datos, padding) => {
        const cab = Buffer.alloc(8);
        cab.write('VP8L', 0, 'latin1');
        cab.writeUInt32LE(datos.length, 4);
        return Buffer.concat([
            cab,
            datos,
            padding ? Buffer.alloc(datos.length % 2) : Buffer.alloc(0),
        ]);
    };
    const riff = (cuerpo) => {
        const cab = Buffer.alloc(12);
        cab.write('RIFF', 0, 'latin1');
        cab.writeUInt32LE(cuerpo.length + 4, 4);
        cab.write('WEBP', 8, 'latin1');
        return Buffer.concat([cab, cuerpo]).toString('base64');
    };
    const impar = Buffer.from([0x2f, 1, 1, 1, 1, 0, 0]);
    const bueno = await Util.formatImageToWebpSticker(
        { mimetype: 'image/webp', data: riff(chunk(impar, true)) },
        null,
    );
    assert.equal(bueno.mimetype, 'image/webp');
    await assert.rejects(
        Util.formatImageToWebpSticker(
            { mimetype: 'image/webp', data: riff(chunk(impar, false)) },
            null,
        ),
        /webp/i,
    );
    // Impar en medio sin padding tampoco camina hasta el final.
    await assert.rejects(
        Util.formatImageToWebpSticker(
            {
                mimetype: 'image/webp',
                data: riff(
                    Buffer.concat([
                        chunk(impar, false),
                        chunk(Buffer.alloc(6, 2), true),
                    ]),
                ),
            },
            null,
        ),
        /webp/i,
    );
});
