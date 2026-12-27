'use strict';

// Automator Paso 1 distinto (2026-12-16), AUT-3/4/5 y hueco de token:
// cabeceras prohibidas de fetch rechazadas con nombre en las dos rutas,
// candado invalido por construccion rechazado como ilegible, borrado
// del logout bajo el candado y token reverificado por comportamiento.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const MessageMedia = require('../../src/structures/MessageMedia');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');

function paginaCdp() {
    const llamadas = [];
    const contexto = vm.createContext({
        AbortController,
        AbortSignal,
        DOMException,
        TextDecoder,
        atob,
        btoa,
        fetch: async (url, opciones) => {
            llamadas.push({ url, opciones });
            return new Response('hola', {
                headers: { 'Content-Type': 'image/png' },
            });
        },
    });
    return {
        llamadas,
        pagina: {
            evaluate: async (fn, ...args) => {
                const revivida = vm.runInContext(
                    `(${fn.toString()})`,
                    contexto,
                );
                return revivida(
                    ...args.map((a) =>
                        a === undefined
                            ? undefined
                            : JSON.parse(JSON.stringify(a)),
                    ),
                );
            },
        },
    };
}

// La lista entera del Fetch Standard, no solo la cookie que se vio:
// fetch de la pagina las tira en silencio, asi que el contrato comun
// a las dos rutas las rechaza con nombre antes de tocar la red.
const PROHIBIDAS = [
    'accept-charset',
    'accept-encoding',
    'access-control-request-headers',
    'access-control-request-method',
    'connection',
    'content-length',
    'cookie',
    'cookie2',
    'date',
    'dnt',
    'expect',
    'host',
    'keep-alive',
    'origin',
    'referer',
    'set-cookie',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
    'via',
    'proxy-',
    'proxy-authorization',
    'sec-',
    'sec-fetch-mode',
];

test('AUT-3: cabecera prohibida de fetch, nombre y sin red, las dos rutas', async () => {
    const { pagina, llamadas } = paginaCdp();
    const baja = (reqOptions) =>
        MessageMedia.fromUrl('https://e.test/a.png', {
            client: { pupPage: pagina },
            reqOptions,
        });
    for (const nombre of PROHIBIDAS) {
        // Tambien con otra caja y dentro de una instancia Headers.
        await assert.rejects(
            baja({
                headers: new Headers({ [nombre.toUpperCase()]: 'x' }),
            }),
            new RegExp(`forbidden.*${nombre.replace('-', '\\-')}`, 'i'),
            nombre,
        );
    }
    // Sobrescribir el metodo hacia uno prohibido tambien es prohibido.
    for (const [nombre, valor] of [
        ['x-http-method', 'TRACE'],
        ['x-http-method-override', 'GET, connect'],
        ['x-method-override', 'track'],
    ]) {
        await assert.rejects(
            baja({ headers: { [nombre]: valor } }),
            /forbidden/i,
            `${nombre}: ${valor}`,
        );
    }
    assert.equal(llamadas.length, 0, 'ninguna llego a la pagina');
    // Lo legitimo sigue entero, incluidos los casi-prefijos y un
    // override hacia un metodo legal.
    await baja({
        headers: {
            authorization: 'Bearer sonda',
            'x-method-override': 'PUT',
            proxy: 'sin guion',
            security: 'sin guion',
        },
    });
    const h = new Headers(llamadas.at(-1).opciones.headers);
    assert.equal(h.get('authorization'), 'Bearer sonda');
    assert.equal(h.get('x-method-override'), 'PUT');
    assert.equal(h.get('proxy'), 'sin guion');
    assert.equal(h.get('security'), 'sin guion');
    // La ruta de Node cumple el mismo contrato: cookie tampoco pasa
    // ahi en silencio parcial, y el servidor ni se entera.
    let visitas = 0;
    const servidor = http.createServer((req, res) => {
        visitas++;
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end('hola');
    });
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    try {
        const url = `http://127.0.0.1:${servidor.address().port}/a.png`;
        await assert.rejects(
            MessageMedia.fromUrl(url, {
                reqOptions: { headers: { cookie: 'sesion=sonda' } },
            }),
            /forbidden.*cookie/i,
        );
        assert.equal(visitas, 0);
        assert.equal((await MessageMedia.fromUrl(url, {})).filesize, 4);
    } finally {
        servidor.close();
    }
});

function authEn(dataPath, id = 'x', store = {}) {
    const a = new RemoteAuth({
        clientId: id,
        dataPath,
        store,
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = `RemoteAuth-${id}`;
    a.userDataDir = path.join(dataPath, `RemoteAuth-${id}`);
    return a;
}
function escribeSesion(dir, texto) {
    const idx = path.join(dir, 'Default', 'IndexedDB');
    fs.mkdirSync(idx, { recursive: true });
    fs.writeFileSync(path.join(idx, 'a.txt'), texto);
}
const leeSesion = (dir) =>
    fs.readFileSync(path.join(dir, 'Default', 'IndexedDB', 'a.txt'), 'utf8');
const candadoDe = (a) => `${a.userDataDir}.rhodiz-restore.lock`;
async function zipDe(texto) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut345-origen-'));
    const a = authEn(d, 'origen');
    escribeSesion(a.userDataDir, texto);
    return a.compressSession();
}
const muerto = spawnSync(process.execPath, ['-e', '']);

test('AUT-4: candado invalido por construccion es ilegible, no eterno', async () => {
    // pid 0 acierta contra el grupo propio y un negativo senala un
    // grupo: ninguno es un proceso. Host o token vacios tampoco son
    // un dueno que el codigo escriba jamas.
    const casos = [
        { pid: 0, host: os.hostname(), token: 't' },
        { pid: -5, host: os.hostname(), token: 't' },
        { pid: 1.5, host: os.hostname(), token: 't' },
        { pid: process.pid, host: '', token: 't' },
        { pid: process.pid, host: '   ', token: 't' },
        { pid: process.pid, host: os.hostname(), token: '' },
    ];
    for (const dueno of casos) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut345-pid-'));
        const a = authEn(d);
        escribeSesion(a.userDataDir, 'viva');
        fs.writeFileSync(candadoDe(a), JSON.stringify(dueno));
        await assert.rejects(
            a.unCompressSession(path.join(d, 'no.zip')),
            /refusing unreadable restore lock/,
            JSON.stringify(dueno),
        );
        // Y la recuperacion que espera turno tampoco se cuelga hacia
        // su tope de 15 minutos: el ilegible se nombra en el acto.
        await assert.rejects(
            a.recoverInterruptedRestore(),
            /refusing unreadable restore lock/,
            JSON.stringify(dueno),
        );
        assert.equal(leeSesion(a.userDataDir), 'viva');
    }
    // El de otra maquina con dueno valido sigue sin juzgarse, y el de
    // un muerto de esta se sigue recuperando.
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut345-otra-'));
    const a = authEn(d);
    escribeSesion(a.userDataDir, 'viva');
    fs.writeFileSync(
        candadoDe(a),
        JSON.stringify({ pid: muerto.pid, host: 'otra-maquina', token: 't' }),
    );
    await assert.rejects(
        a.unCompressSession(path.join(d, 'no.zip')),
        /another restore is already in progress/,
    );
    fs.writeFileSync(
        candadoDe(a),
        JSON.stringify({ pid: muerto.pid, host: os.hostname(), token: 't' }),
    );
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'viva');
    assert.equal(fs.existsSync(candadoDe(a)), false);
});

test('AUT-5: el borrado del logout corre bajo el candado', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut345-logout-'));
    let soltar;
    const puerta = new Promise((r) => (soltar = r));
    let dentro;
    const visto = new Promise((r) => (dentro = r));
    const b = authEn(d, 'x', {
        sessionExists: async () => true,
        delete: async () => {
            dentro();
            await puerta;
        },
    });
    escribeSesion(b.userDataDir, 'vieja');
    const pd = b.disconnect();
    await visto;
    // En mitad del borrado remoto, un restore de otra instancia ya no
    // arranca ni termina para que el logout le borre la sesion nueva:
    // recibe el mismo error nombrado que con otro restore en curso.
    const a = authEn(d);
    const z = path.join(d, 'z.zip');
    fs.copyFileSync(await zipDe('nueva'), z);
    await assert.rejects(
        a.unCompressSession(z),
        /another restore is already in progress/,
    );
    // Y una recuperacion sola espera su turno, no entra a medias.
    let recuperada = false;
    const pr = authEn(d)
        .recoverInterruptedRestore()
        .then(() => (recuperada = true));
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(recuperada, false);
    soltar();
    await pd;
    await pr;
    assert.equal(recuperada, true);
    assert.equal(fs.existsSync(b.userDataDir), false);
    assert.deepEqual(
        fs.readdirSync(d).filter((x) => x.includes('rhodiz')),
        [],
    );
    // Tras el logout, el restore que quiso entrar trabaja de verdad.
    await a.unCompressSession(z);
    assert.equal(leeSesion(a.userDataDir), 'nueva');
    // El sentido que ya andaba: un logout durante un restore espera
    // y borra todo al final, y dos disconnect solapados se asientan.
    let soltar2;
    const puerta2 = new Promise((r) => (soltar2 = r));
    let dentro2;
    const visto2 = new Promise((r) => (dentro2 = r));
    const c = authEn(d, 'x', {
        sessionExists: async () => {
            dentro2();
            await puerta2;
            return false;
        },
    });
    const p = c.extractRemoteSession();
    await visto2;
    const store = { sessionExists: async () => false, delete: async () => {} };
    let hechos = 0;
    const pds = [authEn(d, 'x', store), authEn(d, 'x', store)].map((x) =>
        x.disconnect().then(() => hechos++),
    );
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(hechos, 0, 'los logout esperan al restore');
    soltar2();
    await p;
    await Promise.all(pds);
    assert.equal(hechos, 2);
    assert.equal(fs.existsSync(c.userDataDir), false);
    assert.deepEqual(
        fs.readdirSync(d).filter((x) => x.includes('rhodiz')),
        [],
    );
});

test('token del candado reverificado al retirar y al soltar', async () => {
    // Entre la lectura del muerto y el rename nace el candado vivo de
    // otro restore: no se roba, se restaura en su sitio.
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut345-token-'));
    const a = authEn(d);
    escribeSesion(a.userDataDir, 'viva');
    const lock = candadoDe(a);
    fs.writeFileSync(
        lock,
        JSON.stringify({
            pid: muerto.pid,
            host: os.hostname(),
            token: 'muerto',
        }),
    );
    const rename = fs.promises.rename;
    let hecho = false;
    fs.promises.rename = async (de, hasta) => {
        if (!hecho && de === lock) {
            hecho = true;
            fs.writeFileSync(
                lock,
                JSON.stringify({
                    pid: process.pid,
                    host: os.hostname(),
                    token: 'vivo-nuevo',
                }),
            );
        }
        return rename(de, hasta);
    };
    try {
        await assert.rejects(
            a.unCompressSession(path.join(d, 'no.zip')),
            /another restore is already in progress/,
        );
    } finally {
        fs.promises.rename = rename;
    }
    assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).token, 'vivo-nuevo');
    // Al soltar solo se borra el propio: si en curso el candado ya es
    // de otro, queda intacto.
    const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'aut345-suelta-'));
    let soltar;
    const puerta = new Promise((r) => (soltar = r));
    let dentro;
    const visto = new Promise((r) => (dentro = r));
    const b = authEn(d2, 'x', {
        sessionExists: async () => {
            dentro();
            await puerta;
            return false;
        },
    });
    escribeSesion(b.userDataDir, 'vieja');
    const p = b.extractRemoteSession();
    await visto;
    fs.writeFileSync(
        candadoDe(b),
        JSON.stringify({
            pid: process.pid,
            host: os.hostname(),
            token: 'ajeno',
        }),
    );
    soltar();
    await p;
    assert.equal(
        JSON.parse(fs.readFileSync(candadoDe(b), 'utf8')).token,
        'ajeno',
    );
});
