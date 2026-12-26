'use strict';
// Tests del autor, ronda 4 (2026-12-15): los 8 defectos nuevos
// acreditados por el re-automator distinto de las 10:55. Escritos antes
// del fix, sobre el tree 51b251f4.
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

const tmp = (p = 'r4-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const read = (p) => fs.readFileSync(p, 'utf8');
// WebP real de 1x1, el mismo fixture de las rondas anteriores.
const WEBP = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

test('guarda: nombre exacto por fichero, colision no cancela puertas', () => {
    const concurrency =
        'concurrency:\n    group: ${{ github.workflow }}-' +
        '${{ github.head_ref || github.run_id }}\n' +
        '    cancel-in-progress: true\njobs:';
    for (const name of guard.CONTROLLED) {
        const real = read(name);
        assert.deepEqual(guard.checkWorkflow(name, real), [], name);
        // El defecto: los tres renombrados igual, con la concurrency
        // exacta, dejaban una sola puerta viva por ref en GitHub,
        // porque github.workflow es el NOMBRE, no el fichero.
        let colision = real.replace(/^name:.*$/m, 'name: MismaPuerta');
        if (!colision.includes('concurrency:')) {
            colision = colision.replace('jobs:', concurrency);
        }
        assert.match(
            guard.checkWorkflow(name, colision).join('\n'),
            /nombre/i,
            name,
        );
        // Ni otro nombre cualquiera, ni el de otro controlado.
        for (const otro of ['Lint', 'Tests', 'RHODIZ CI + E2E', 'X']) {
            if (real.startsWith(`name: ${otro}\n`)) continue;
            assert.ok(
                guard.checkWorkflow(
                    name,
                    real.replace(/^name:.*$/m, `name: ${otro}`),
                ).length,
                `${name} como ${otro}`,
            );
        }
    }
});

function ra(store = {}) {
    const d = tmp('r4-ra-');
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

test('RemoteAuth: sesion vacia nunca sobrescribe el store', async () => {
    const vacias = [
        // Perfil recreado, sin Default.
        (a) => fs.mkdirSync(a.userDataDir, { recursive: true }),
        // Directorios sin un fichero.
        (a) =>
            fs.mkdirSync(path.join(a.userDataDir, 'Default/IndexedDB'), {
                recursive: true,
            }),
        // Un fichero de cero bytes no es contenido.
        (a) => {
            sesionReal(a);
            fs.writeFileSync(
                path.join(a.userDataDir, 'Default/IndexedDB/a.db'),
                '',
            );
        },
        // Default symlink a fuera: nada entra, y eso tambien es vacio.
        (a, d) => {
            fs.mkdirSync(path.join(d, 'fuera/IndexedDB'), { recursive: true });
            fs.writeFileSync(path.join(d, 'fuera/IndexedDB/x'), 'FUERA');
            fs.mkdirSync(a.userDataDir, { recursive: true });
            fs.symlinkSync(
                path.join(d, 'fuera'),
                path.join(a.userDataDir, 'Default'),
            );
        },
    ];
    for (const prepara of vacias) {
        let saves = 0;
        const [a, d] = ra({ save: async () => saves++ });
        prepara(a, d);
        // Un zip bueno anterior en dataPath tampoco se pisa.
        const zip = path.join(a.dataPath, 'RemoteAuth-x.zip');
        fs.writeFileSync(zip, 'BUENO');
        await assert.rejects(
            a.storeRemoteSession(),
            /no content|sin contenido/i,
        );
        assert.equal(saves, 0, 'store.save no se llama');
        assert.equal(read(zip), 'BUENO');
    }
    // Simetrico en restauracion: un zip con un solo fichero de cero
    // bytes bajo Default tampoco es una sesion.
    const [b] = ra();
    sesionReal(b);
    const yazl = require('yazl');
    const zipfile = new yazl.ZipFile();
    zipfile.addBuffer(Buffer.alloc(0), 'Default/IndexedDB/a.db');
    const vacio = path.join(b.dataPath, 'vacio.zip');
    await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(vacio);
        out.once('close', resolve);
        out.once('error', reject);
        zipfile.outputStream.pipe(out);
        zipfile.end();
    });
    await assert.rejects(b.unCompressSession(vacio), /no session content/i);
    assert.equal(
        read(path.join(b.userDataDir, 'Default/IndexedDB/a.db')),
        'S',
        'la sesion anterior queda',
    );
    // Y la sesion real sigue guardando.
    let saves = 0;
    const [c] = ra({ save: async () => saves++ });
    sesionReal(c);
    await c.storeRemoteSession();
    assert.equal(saves, 1);
});

test('RemoteAuth: backups solapados, un solo vuelo', async () => {
    let saves = 0;
    const vistos = [];
    let soltar;
    const espera = new Promise((r) => (soltar = r));
    const [a] = ra({
        save: async () => {
            saves++;
            vistos.push(
                fs.existsSync(path.join(a.dataPath, 'RemoteAuth-x.zip')),
            );
            await espera;
            vistos.push(
                fs.existsSync(path.join(a.dataPath, 'RemoteAuth-x.zip')),
            );
        },
    });
    sesionReal(a);
    const p1 = a.storeRemoteSession();
    const p2 = a.storeRemoteSession();
    while (!saves) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => setTimeout(r, 60));
    soltar();
    await Promise.all([p1, p2]);
    // El segundo se suma al vuelo en curso: un save, y el zip existio
    // durante todo el save (nadie se lo borro por debajo).
    assert.equal(saves, 1);
    assert.deepEqual(vistos, [true, true]);
    // Terminado el vuelo, el siguiente backup es uno nuevo de verdad.
    await a.storeRemoteSession();
    assert.equal(saves, 2);
    // Un vuelo que falla no deja el backup bloqueado para siempre.
    let fallos = 0;
    const [b] = ra({
        save: async () => {
            if (!fallos++) throw new Error('store caido');
        },
    });
    sesionReal(b);
    await assert.rejects(b.storeRemoteSession(), /store caido/);
    await b.storeRemoteSession();
    assert.equal(fallos, 2);
});

test('RemoteAuth: disconnect no sigue symlinks', async () => {
    // dataPath symlink a fuera.
    const d = tmp('r4-disc-');
    const victima = path.join(d, 'victima');
    fs.mkdirSync(path.join(victima, 'RemoteAuth'), { recursive: true });
    fs.writeFileSync(path.join(victima, 'RemoteAuth/importante'), 'NO BORRAR');
    fs.symlinkSync(victima, path.join(d, 'data'));
    let borrados = 0;
    const store = {
        sessionExists: async () => true,
        delete: async () => borrados++,
    };
    const a = new RemoteAuth({
        store,
        backupSyncIntervalMs: 60000,
        dataPath: path.join(d, 'data'),
    });
    a.userDataDir = path.join(d, 'data/RemoteAuth');
    a.sessionName = 'RemoteAuth';
    await assert.rejects(a.disconnect(), /symlink/i);
    assert.equal(
        read(path.join(victima, 'RemoteAuth/importante')),
        'NO BORRAR',
    );
    assert.equal(borrados, 0, 'ni la remota se borra a ciegas');
    // userDataDir symlink, dataPath real.
    const [b, d2] = ra(store);
    const fuera = path.join(d2, 'fuera');
    fs.mkdirSync(fuera);
    fs.writeFileSync(path.join(fuera, 'importante'), 'NO BORRAR');
    fs.symlinkSync(fuera, b.userDataDir);
    await assert.rejects(b.disconnect(), /symlink/i);
    assert.equal(read(path.join(fuera, 'importante')), 'NO BORRAR');
    // Disconnect normal y sin inicializar siguen funcionando.
    const [c] = ra(store);
    sesionReal(c);
    await c.disconnect();
    assert.equal(fs.existsSync(c.userDataDir), false);
    const [e] = ra({ sessionExists: async () => false });
    delete e.userDataDir;
    await e.disconnect();
});

test('docs: @import sin espacio y script SVG/codebase externos', () => {
    for (const css of [
        '@import"https://e.invalid/x.css";',
        "@import'https://e.invalid/x.css';",
        '@import/**/"https://e.invalid/x.css";',
        '@import "https://e.invalid/x.css";',
    ]) {
        assert.deepEqual(
            docs.refsOf('x.css', css),
            ['https://e.invalid/x.css'],
            css,
        );
        assert.ok(
            docs.htmlErrorsOf('index.html', `<style>${css}</style>`).length,
            css,
        );
    }
    // El interno sin espacio tambien es una referencia, no invisible.
    assert.deepEqual(docs.refsOf('x.css', '@import"local.css";'), [
        'local.css',
    ]);
    const malos = [
        '<svg><script href="https://e.invalid/x.js"></script></svg>',
        '<svg><script xlink:href="https://e.invalid/x.js"></script></svg>',
        '<svg><filter><feImage href="https://e.invalid/x.png"/></filter></svg>',
        '<svg><filter><feImage xlink:href="//e.invalid/x.png"/></filter></svg>',
        '<applet codebase="https://e.invalid/" code="A.class"></applet>',
        '<applet code="https://e.invalid/A.class"></applet>',
        '<applet archive="https://e.invalid/a.jar"></applet>',
        '<object codebase="https://e.invalid/" classid="x"></object>',
        '<object archive="https://e.invalid/a.jar"></object>',
    ];
    for (const m of malos) {
        assert.ok(docs.htmlErrorsOf('index.html', m).length, m);
    }
    // Lectura externa y referencias internas siguen admitidas.
    for (const bueno of [
        '<a href="https://e.invalid/">x</a><img src="https://e.invalid/b.svg">',
        '<svg><script href="local.js"></script></svg>',
        '<object codebase="./" data="local.pdf"></object>',
    ]) {
        assert.deepEqual(docs.htmlErrorsOf('index.html', bueno), [], bueno);
    }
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

test('RemoteWebCache: respuesta vacia no es una version', async () => {
    const { s, url } = await serve((q, r) => {
        if (q.url === '/204') {
            r.writeHead(204);
            return r.end();
        }
        if (q.url === '/vacio') {
            r.writeHead(200, { 'content-type': 'text/plain' });
            return r.end();
        }
        r.end('VERSION');
    });
    try {
        await sinRuido(async () => {
            for (const ruta of ['/vacio', '/204']) {
                assert.equal(
                    await new RemoteWebCache({
                        remotePath: url + ruta,
                    }).resolve('x'),
                    null,
                    ruta,
                );
                await assert.rejects(
                    new RemoteWebCache({
                        remotePath: url + ruta,
                        strict: true,
                    }).resolve('x'),
                    /Couldn't load/,
                    ruta,
                );
            }
        });
        assert.equal(
            await new RemoteWebCache({ remotePath: url + '/ok' }).resolve('x'),
            'VERSION',
        );
    } finally {
        s.closeAllConnections();
        s.close();
    }
});

test('fetch: filename no voraz ni traversal, version escapada', async () => {
    const disposiciones = {
        '/voraz.png': 'attachment; filename="../../evil.png"; foo="bar"',
        '/backslash.png': 'attachment; filename="..\\..\\evil.png"',
        '/sincomillas.png': 'attachment; filename=../../evil.png; foo=bar',
        '/puntoycoma.png': 'attachment; filename="a;b.png"',
        '/normal.png': 'attachment; filename="foto.png"',
    };
    const vistas = [];
    const { s, url } = await serve((q, r) => {
        vistas.push(q.url);
        if (disposiciones[q.url]) {
            r.writeHead(200, {
                'content-type': 'image/png',
                'content-disposition': disposiciones[q.url],
            });
            return r.end('hola');
        }
        r.end('VER');
    });
    try {
        assert.equal(
            (await MessageMedia.fromUrl(url + '/voraz.png')).filename,
            'evil.png',
        );
        assert.equal(
            (await MessageMedia.fromUrl(url + '/backslash.png')).filename,
            'evil.png',
        );
        assert.equal(
            (await MessageMedia.fromUrl(url + '/sincomillas.png')).filename,
            'evil.png',
        );
        assert.equal(
            (await MessageMedia.fromUrl(url + '/puntoycoma.png')).filename,
            'a;b.png',
        );
        assert.equal(
            (await MessageMedia.fromUrl(url + '/normal.png')).filename,
            'foto.png',
        );
        // Lo que devuelve la pagina tambien se sanea fuera: '..' no es
        // un nombre, y un control no viaja.
        const cliente = (name) => ({
            pupPage: {
                evaluate: async () => ({
                    data: Buffer.from('x').toString('base64'),
                    mime: 'image/png',
                    name,
                    size: 1,
                }),
            },
        });
        assert.equal(
            (
                await MessageMedia.fromUrl(url + '/x.png', {
                    client: cliente('../..'),
                })
            ).filename,
            'file',
        );
        assert.equal(
            (
                await MessageMedia.fromUrl(url + '/x.png', {
                    client: cliente('a/ma\u0000\u007flo.png'),
                })
            ).filename,
            'malo.png',
        );
        // $& no reinserta el placeholder y la version va escapada,
        // en todos los placeholders.
        const cache = new RemoteWebCache({
            remotePath: url + '/v/{version}/{version}/index',
        });
        assert.equal(await cache.resolve('$&'), 'VER');
        assert.equal(vistas.at(-1), '/v/%24%26/%24%26/index');
        assert.equal(await cache.resolve('a/b?c#d e'), 'VER');
        assert.equal(
            vistas.at(-1),
            '/v/a%2Fb%3Fc%23d%20e/a%2Fb%3Fc%23d%20e/index',
        );
        assert.equal(await cache.resolve('2.3000.0'), 'VER');
        assert.equal(vistas.at(-1), '/v/2.3000.0/2.3000.0/index');
    } finally {
        s.closeAllConnections();
        s.close();
    }
});

test('Util: salida de la pagina validada y data-URI normalizado', async () => {
    const pagina = (salida) => ({ evaluate: async () => salida });
    for (const basura of [
        {
            mimetype: 'image/webp',
            data: Buffer.from('basura').toString('base64'),
        },
        { mimetype: 'image/png', data: WEBP },
        { mimetype: 'image/webp' },
        null,
        'basura',
    ]) {
        await assert.rejects(
            Util.formatImageToWebpSticker(
                { mimetype: 'image/png', data: 'eA==' },
                pagina(basura),
            ),
            /webp/i,
            JSON.stringify(basura),
        );
    }
    // Salida buena de la pagina, con data-URI: sale base64 pelado.
    const convertida = await Util.formatImageToWebpSticker(
        { mimetype: 'image/png', data: 'eA==' },
        pagina({
            mimetype: 'image/webp',
            data: `data:image/webp;base64,${WEBP}`,
            filename: 'x.webp',
        }),
    );
    assert.equal(convertida.data, WEBP);
    assert.equal(convertida.mimetype, 'image/webp');
    assert.equal(convertida.filename, 'x.webp');
    // Entrada webp con data-URI y parametros: normalizada una vez, sin
    // mutar lo que entro, y los metadatos ya no mueren en node-webpmux.
    const entrada = {
        mimetype: 'image/webp ; x=1',
        data: `data:image/webp;base64,${WEBP}`,
        filename: 'a.webp',
    };
    const normalizada = await Util.formatImageToWebpSticker(entrada, null);
    assert.equal(normalizada.data, WEBP);
    assert.equal(normalizada.mimetype, 'image/webp');
    assert.ok(entrada.data.startsWith('data:'), 'la entrada no se muta');
    const conMeta = await Util.formatToWebpSticker(
        { ...entrada },
        { name: 'pack', author: 'rhodiz', categories: ['a'] },
        null,
    );
    assert.ok(
        Buffer.from(conMeta.data, 'base64').length >
            Buffer.from(WEBP, 'base64').length,
    );
    assert.equal(conMeta.mimetype, 'image/webp');
});
