'use strict';
// Tests del autor, ronda 6 (2026-12-15): los 7 defectos acreditados
// por el re-automator distinto de las 12:18. Escritos antes del fix,
// sobre el tree f4a83e10.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const YAML = require('yaml');
const guard = require('./ci-guard');
const docs = require('./docs');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');

const tmp = (p = 'r6-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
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
    const d = tmp('r6-guard-');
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
function ra(store = {}) {
    const d = tmp('r6-ra-');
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
    a.client = { emit: () => {} };
    return a;
}
function sesionReal(a) {
    fs.mkdirSync(path.join(a.userDataDir, 'Default/IndexedDB'), {
        recursive: true,
    });
    fs.writeFileSync(path.join(a.userDataDir, 'Default/IndexedDB/a.db'), 'S');
}
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
// El intervalo huerfano del defecto no deja la suite colgada: se mide
// si vive y se limpia pase lo que pase.
const intervaloVivo = (a) => {
    const vivo = Boolean(a.backupSync) && !a.backupSync._destroyed;
    clearInterval(a.backupSync);
    return vivo;
};

test('RemoteAuth: disconnect en la espera inicial no deja backup ni intervalo', async () => {
    // Sin sesion remota, ready espera 60 s; el logout en esa ventana
    // borra remota y perfil y al vencer la espera nada resucita.
    let saves = 0;
    let soltar;
    const puerta = new Promise((r) => (soltar = r));
    const a = ra({
        sessionExists: async () => false,
        save: async () => {
            saves++;
        },
        delete: async () => {},
    });
    sesionReal(a);
    a.delay = () => puerta;
    const ready = a.afterAuthReady();
    await tick(30);
    await a.disconnect();
    // Aunque el perfil reaparezca antes de vencer la espera, el
    // huerfano no respalda la sesion que el logout borro.
    sesionReal(a);
    soltar();
    await ready;
    assert.equal(intervaloVivo(a), false, 'sin intervalo tras el logout');
    assert.equal(saves, 0, 'sin backup tras el logout');
    // Destroy en la misma espera cierra igual.
    let soltar2;
    const puerta2 = new Promise((r) => (soltar2 = r));
    const b = ra({
        sessionExists: async () => false,
        save: async () => {
            saves++;
        },
    });
    sesionReal(b);
    b.delay = () => puerta2;
    const ready2 = b.afterAuthReady();
    await tick(30);
    await b.destroy();
    soltar2();
    await ready2;
    assert.equal(intervaloVivo(b), false);
    assert.equal(saves, 0);
    // Disconnect durante el backup inicial: el vuelo asienta, se
    // borra, y ready no crea el intervalo al volver.
    let entro = 0;
    let soltar3;
    const puerta3 = new Promise((r) => (soltar3 = r));
    let remota = false;
    const c = ra({
        sessionExists: async () => remota,
        save: async () => {
            entro++;
            await puerta3;
            remota = true;
        },
        delete: async () => {
            remota = false;
        },
    });
    sesionReal(c);
    c.delay = async () => {};
    const ready3 = c.afterAuthReady();
    while (!entro) await tick();
    const salida = c.disconnect();
    await tick(30);
    soltar3();
    await Promise.all([ready3, salida]);
    assert.equal(intervaloVivo(c), false);
    assert.equal(remota, false);
    // Y ready de verdad despues del logout si trabaja: la generacion
    // nueva no queda vetada para siempre.
    sesionReal(c);
    remota = true;
    await c.afterAuthReady();
    assert.equal(intervaloVivo(c), true);
});

test('RemoteAuth: dos disconnect solapados no abren la puerta antes', async () => {
    let saves = 0;
    let borrados = 0;
    const soltares = [];
    const puertas = [0, 1].map(() => new Promise((r) => soltares.push(r)));
    const a = ra({
        sessionExists: async () => true,
        save: async () => {
            saves++;
        },
        delete: async () => puertas[borrados++],
    });
    sesionReal(a);
    let asentados = 0;
    const salidas = [a.disconnect(), a.disconnect()].map((p) =>
        p.then(() => asentados++),
    );
    // AUT-5: el borrado corre bajo el candado, asi que el segundo
    // disconnect ya no borra a la vez: espera su turno. La invariante
    // de esta ronda sigue entera en los dos tramos.
    while (borrados < 1) await tick();
    await tick(50);
    assert.equal(borrados, 1, 'un solo borrado dentro del candado');
    await a.storeRemoteSession();
    assert.equal(saves, 0, 'sin save con el primer disconnect dentro');
    soltares[0]();
    while (borrados < 2) await tick();
    // Termina uno; el otro sigue borrando en el store. Un backup que
    // llega ahi no abre vuelo, aunque el perfil este de vuelta.
    sesionReal(a);
    await a.storeRemoteSession();
    assert.equal(saves, 0, 'sin save mientras un disconnect sigue');
    soltares[1]();
    await Promise.all(salidas);
    assert.equal(asentados, 2);
    assert.equal(saves, 0);
    // Con los dos fuera, el backup vuelve a trabajar.
    sesionReal(a);
    await a.storeRemoteSession();
    assert.equal(saves, 1);
});

test('guarda: checkout y setup-node antes del primer run', () => {
    const real = fs.readFileSync('.github/workflows/lint.yml', 'utf8');
    assert.deepEqual(guard.checkWorkflow('lint.yml', real), []);
    const reordenado = (orden) => {
        const wf = YAML.parse(real);
        const job = Object.values(wf.jobs)[0];
        job.steps = orden.map((i) => job.steps[i]);
        return YAML.stringify(wf);
    };
    // Pasos reales: 0 checkout, 1 setup-node, 2.. run. El suelo de
    // Node al final (o el checkout tras instalar) es rojo: las
    // puertas correrian con el Node del runner o sin repo.
    for (const orden of [
        [0, 2, 3, 4, 1],
        [0, 2, 1, 3, 4],
        [1, 2, 3, 4, 0],
        [2, 3, 4, 0, 1],
    ]) {
        assert.match(
            guard.checkWorkflow('lint.yml', reordenado(orden)).join('\n'),
            /antes del primer run/,
            orden.join(','),
        );
    }
    // El orden real re-serializado sigue verde.
    assert.deepEqual(
        guard.checkWorkflow('lint.yml', reordenado([0, 1, 2, 3, 4])),
        [],
    );
});

test('guarda: .github y workflows directorios regulares, no symlinks', () => {
    assert.deepEqual(erroresMain(copiaRepo()), []);
    // Workflows reales en otra parte y .github/workflows symlink: en
    // git eso es un blob symlink, no el directorio que GitHub mira.
    const a = copiaRepo();
    fs.renameSync(path.join(a, '.github/workflows'), path.join(a, 'wf'));
    fs.symlinkSync(path.join(a, 'wf'), path.join(a, '.github/workflows'));
    assert.match(erroresMain(a).join('\n'), /directorio regular/);
    assert.match(guard.checkAllActions(a).join('\n'), /directorio regular/);
    // .github entero symlink, igual.
    const b = copiaRepo();
    fs.renameSync(path.join(b, '.github'), path.join(b, 'gh'));
    fs.symlinkSync(path.join(b, 'gh'), path.join(b, '.github'));
    assert.match(erroresMain(b).join('\n'), /directorio regular/);
    // Workflows como fichero o ausente: errores, no excepcion.
    const c = copiaRepo();
    fs.rmSync(path.join(c, '.github/workflows'), { recursive: true });
    fs.writeFileSync(path.join(c, '.github/workflows'), 'x');
    assert.match(erroresMain(c).join('\n'), /directorio regular/);
    const d = copiaRepo();
    fs.rmSync(path.join(d, '.github'), { recursive: true });
    assert.notDeepEqual(erroresMain(d), []);
    assert.notDeepEqual(guard.checkAllActions(d), []);
});

test('docs: un /* dentro de una cadena CSS no esconde el externo', () => {
    const css =
        'a{content:"/*";background:url(https://e.invalid/evil.png)}' +
        ' b{content:"*/"}';
    assert.deepEqual(docs.refsOf('x.css', css), ['https://e.invalid/evil.png']);
    assert.ok(docs.htmlErrorsOf('index.html', `<style>${css}</style>`).length);
    // Comillas simples, comilla escapada dentro de la cadena y cadena
    // con el cierre del comentario: la cadena manda, no la regex.
    assert.ok(
        docs
            .refsOf(
                'x.css',
                "a{content:'/*';background:url(https://e.invalid/a.png)}",
            )
            .includes('https://e.invalid/a.png'),
    );
    assert.ok(
        docs
            .refsOf(
                'x.css',
                'a{content:"x\\"/*";background:url(https://e.invalid/b.png)}',
            )
            .includes('https://e.invalid/b.png'),
    );
    // El comentario de verdad si se retira, tambien entre @import y su
    // cadena, y un url() comentado no es referencia.
    assert.deepEqual(
        docs.refsOf(
            'x.css',
            '/* url(https://e.invalid/no.png) */ a{color:red}',
        ),
        [],
    );
    assert.deepEqual(
        docs.refsOf('x.css', '@import/*x*/"https://e.invalid/c.css";'),
        ['https://e.invalid/c.css'],
    );
    // Comentario sin cerrar no esconde lo que sigue (fail-closed) y
    // una cadena local sigue siendo local.
    assert.ok(
        docs
            .refsOf(
                'x.css',
                '/* abierto a{background:url(https://e.invalid/d.png)}',
            )
            .includes('https://e.invalid/d.png'),
    );
    assert.deepEqual(docs.refsOf('x.css', 'a{content:"/*";color:red}'), []);
});

test('guarda: .husky/_ solo admite lo que husky genera', () => {
    const GENERADO = [
        '.gitignore',
        'h',
        'husky.sh',
        'pre-commit',
        'pre-merge-commit',
        'prepare-commit-msg',
        'commit-msg',
        'post-commit',
        'applypatch-msg',
        'pre-applypatch',
        'post-applypatch',
        'pre-rebase',
        'post-rewrite',
        'post-checkout',
        'post-merge',
        'pre-push',
        'pre-auto-gc',
    ];
    const conHusky = () => {
        const d = copiaRepo();
        fs.mkdirSync(path.join(d, '.husky/_'), { recursive: true });
        // Ronda 7: el contenido real de husky 9.1.7, no un `*` en
        // todo; la guarda fija los generados por SHA-256.
        for (const f of GENERADO) {
            const destino = path.join(d, '.husky/_', f);
            if (f === 'h') {
                fs.copyFileSync('node_modules/husky/husky', destino);
            } else if (f === '.gitignore') {
                fs.writeFileSync(destino, '*');
            } else if (f === 'husky.sh') {
                fs.writeFileSync(
                    destino,
                    'echo "husky - DEPRECATED\n\nPlease remove the ' +
                        'following two lines from $0:\n\n' +
                        '#!/usr/bin/env sh\n. ' +
                        '\\"\\$(dirname -- \\"\\$0\\")/_/husky.sh\\"\n\n' +
                        'They WILL FAIL in v10.0.0\n"',
                );
            } else {
                fs.writeFileSync(
                    destino,
                    '#!/usr/bin/env sh\n. "$(dirname "$0")/h"',
                );
            }
        }
        return d;
    };
    assert.deepEqual(erroresMain(conHusky()), []);
    // El agujero: generado anidado, config o un extra forzados en git
    // bajo .husky/_ no son invisibles.
    const casos = [
        (d) => {
            fs.mkdirSync(path.join(d, '.husky/_/node_modules/yaml'), {
                recursive: true,
            });
            fs.writeFileSync(
                path.join(d, '.husky/_/node_modules/yaml/i.js'),
                '',
            );
        },
        (d) => fs.writeFileSync(path.join(d, '.husky/_/.npmrc'), 'x'),
        (d) => fs.writeFileSync(path.join(d, '.husky/_/extra.js'), 'x'),
        (d) => {
            fs.rmSync(path.join(d, '.husky/_/pre-commit'));
            fs.symlinkSync(
                path.join(d, 'package.json'),
                path.join(d, '.husky/_/pre-commit'),
            );
        },
    ];
    for (const muta of casos) {
        const d = conHusky();
        muta(d);
        assert.match(erroresMain(d).join('\n'), /husky|anidad/i);
    }
    // El propio _ como symlink tampoco.
    const d = copiaRepo();
    fs.mkdirSync(path.join(d, 'fuera'), { recursive: true });
    fs.mkdirSync(path.join(d, '.husky'), { recursive: true });
    fs.symlinkSync(path.join(d, 'fuera'), path.join(d, '.husky/_'));
    assert.match(erroresMain(d).join('\n'), /husky/i);
});

test('fetch: filename* RFC 5987 con prioridad escrita', async () => {
    const disposiciones = {
        '/ruta.png': "attachment; filename*=UTF-8''informe%20final.png",
        '/cafe.png': "attachment; filename*=utf-8'es'caf%C3%A9.png",
        '/latin.png': "attachment; filename*=ISO-8859-1''caf%E9.png",
        '/ambos.png':
            'attachment; filename="viejo.png"; ' + "filename*=UTF-8''nuevo.png",
        '/ambos2.png':
            "attachment; filename*=UTF-8''nuevo2.png; " +
            'filename="viejo2.png"',
        '/malpercent.png':
            "attachment; filename*=UTF-8''mal%ZZ.png; " +
            'filename="respaldo.png"',
        '/malcharset.png':
            "attachment; filename*=X-INVENTADO''x.png; " +
            'filename="respaldo2.png"',
        '/malutf8.png':
            "attachment; filename*=UTF-8''%FF.png; " +
            'filename="respaldo3.png"',
        '/traversal.png': "attachment; filename*=UTF-8''..%2F..%2Fevil.png",
        '/barras.png': "attachment; filename*=UTF-8''..%5C..%5Cevil2.png",
        '/inyecta.png':
            'attachment; foo="; filename*=UTF-8\'\'mal.png"; ' +
            'filename="real.png"',
        '/comillas.png': 'attachment; filename*="UTF-8\'\'comillas.png"',
        '/sinforma.png': 'attachment; filename*=sinsentido',
    };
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
        const nombre = async (p) =>
            (await MessageMedia.fromUrl(url + p)).filename;
        assert.equal(await nombre('/ruta.png'), 'informe final.png');
        assert.equal(await nombre('/cafe.png'), 'café.png');
        assert.equal(await nombre('/latin.png'), 'café.png');
        // Prioridad escrita: filename* valido manda sobre filename,
        // venga en el orden que venga (RFC 6266).
        assert.equal(await nombre('/ambos.png'), 'nuevo.png');
        assert.equal(await nombre('/ambos2.png'), 'nuevo2.png');
        // Codificado invalido no inventa nombre: manda filename, y sin
        // filename, la ruta.
        assert.equal(await nombre('/malpercent.png'), 'respaldo.png');
        assert.equal(await nombre('/malcharset.png'), 'respaldo2.png');
        assert.equal(await nombre('/malutf8.png'), 'respaldo3.png');
        assert.equal(await nombre('/sinforma.png'), 'sinforma.png');
        // El saneado a un segmento tambien para el codificado.
        assert.equal(await nombre('/traversal.png'), 'evil.png');
        assert.equal(await nombre('/barras.png'), 'evil2.png');
        assert.equal(await nombre('/inyecta.png'), 'real.png');
        assert.equal(await nombre('/comillas.png'), 'comillas.png');
    } finally {
        s.closeAllConnections();
        s.close();
    }
});
