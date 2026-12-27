'use strict';

// Automator Paso 1 distinto (2026-12-16), AUT-6 y AUT-7: el candado
// con pid fuera del rango que la plataforma acepta o token solo
// espacios es ilegible nombrado, y los valores de reqOptions que las
// dos rutas no pueden cumplir igual se rechazan con nombre en Node
// antes de la red, en ambas rutas.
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
const muerto = spawnSync(process.execPath, ['-e', '']);

test('AUT-6: pid >= 2^31 o token solo espacios es ilegible, no eterno', async () => {
    // process.kill(2147483648, 0) lanza ERR_INVALID_ARG_TYPE, no
    // ESRCH: tratado como vivo, el restore quedaba bloqueado para
    // siempre y la recuperacion esperaba hacia sus 15 minutos. El
    // codigo nunca escribe ese pid (process.pid es un entero de la
    // plataforma) ni un token de espacios: ilegible en el acto.
    const casos = [
        { pid: 2147483648, host: os.hostname(), token: 't' },
        { pid: 9007199254740991, host: os.hostname(), token: 't' },
        { pid: 2147483648, host: 'otra-maquina', token: 't' },
        { pid: process.pid, host: os.hostname(), token: '   ' },
        { pid: process.pid, host: os.hostname(), token: '\t\n ' },
    ];
    for (const dueno of casos) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut67-pid-'));
        const a = authEn(d);
        escribeSesion(a.userDataDir, 'viva');
        fs.writeFileSync(candadoDe(a), JSON.stringify(dueno));
        await assert.rejects(
            a.unCompressSession(path.join(d, 'no.zip')),
            /refusing unreadable restore lock/,
            JSON.stringify(dueno),
        );
        // La recuperacion que espera turno tampoco se cuelga.
        await assert.rejects(
            a.recoverInterruptedRestore(),
            /refusing unreadable restore lock/,
            JSON.stringify(dueno),
        );
        assert.equal(leeSesion(a.userDataDir), 'viva');
        // Rechazado con nombre, no borrado a escondidas: el gesto de
        // retirar un candado ilegible es del operador.
        assert.equal(fs.existsSync(candadoDe(a)), true);
    }
    // El borde exacto en rango si se juzga: un muerto 2147483647 se
    // recupera, y el valido de otra maquina sigue sin juzgarse,
    // tambien con espacios alrededor de un token de verdad.
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut67-borde-'));
    const a = authEn(d);
    escribeSesion(a.userDataDir, 'viva');
    fs.writeFileSync(
        candadoDe(a),
        JSON.stringify({ pid: muerto.pid, host: 'otra-maquina', token: ' t ' }),
    );
    await assert.rejects(
        a.unCompressSession(path.join(d, 'no.zip')),
        /another restore is already in progress/,
    );
    fs.writeFileSync(
        candadoDe(a),
        JSON.stringify({ pid: 2147483647, host: os.hostname(), token: 't' }),
    );
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'viva');
    assert.equal(fs.existsSync(candadoDe(a)), false);
});

// Chromium real del automator: mode same-origin cruzado falla en la
// pagina y Node lo ignoraba con OK, no-cors sale opaco en la pagina y
// legible en Node, keepalive con 100 KB muere por cuota en la pagina
// y pasa en Node, y redirect manual es HTTP 0 en la pagina y 302 en
// Node. Dentro del tipo prometido, eso es la perdida silenciosa de
// AUT-1/AUT-3 otra vez: se rechaza con nombre antes de la red.
const RECHAZADOS = [
    [{ mode: 'same-origin' }, /reqOptions\.mode.*same-origin/],
    [{ mode: 'no-cors' }, /reqOptions\.mode.*no-cors/],
    [{ mode: 'navigate' }, /reqOptions\.mode.*navigate/],
    [{ mode: 'websocket' }, /reqOptions\.mode.*websocket/],
    [{ mode: 'inventado' }, /reqOptions\.mode.*inventado/],
    [{ redirect: 'manual' }, /reqOptions\.redirect.*manual/],
    [{ redirect: 'inventado' }, /reqOptions\.redirect.*inventado/],
    [{ keepalive: true }, /reqOptions\.keepalive.*true/],
    [
        { method: 'POST', keepalive: true, body: 'x'.repeat(100000) },
        /reqOptions\.keepalive.*true/,
    ],
    // La misma clase en los demas enumerados: only-if-cached exige el
    // same-origin ya rechazado, y un valor inventado lo tiraba la
    // pagina o lo ignoraba Node en silencio (priority).
    [{ cache: 'only-if-cached' }, /reqOptions\.cache.*only-if-cached/],
    [{ cache: 'inventado' }, /reqOptions\.cache.*inventado/],
    [{ credentials: 'inventado' }, /reqOptions\.credentials.*inventado/],
    [{ referrerPolicy: 'inventada' }, /reqOptions\.referrerPolicy.*inventada/],
    [{ priority: 'inventada' }, /reqOptions\.priority.*inventada/],
];

test('AUT-7: valor que las dos rutas no cumplen igual, nombre y sin red', async () => {
    const { pagina, llamadas } = paginaCdp();
    const baja = (reqOptions) =>
        MessageMedia.fromUrl('https://e.test/a.png', {
            client: { pupPage: pagina },
            reqOptions,
        });
    for (const [reqOptions, nombre] of RECHAZADOS) {
        await assert.rejects(
            baja(reqOptions),
            nombre,
            JSON.stringify(reqOptions).slice(0, 80),
        );
    }
    assert.equal(llamadas.length, 0, 'ninguno llego a la pagina');
    // Lo que si cruza entero sigue llegando a la pagina tal cual.
    await baja({
        mode: 'cors',
        redirect: 'error',
        keepalive: false,
        cache: 'no-store',
        credentials: 'include',
        referrerPolicy: '',
        priority: 'high',
    });
    const o = llamadas.at(-1).opciones;
    assert.equal(o.mode, 'cors');
    assert.equal(o.redirect, 'error');
    assert.equal(o.keepalive, false);
    assert.equal(o.cache, 'no-store');
    assert.equal(o.credentials, 'include');
    assert.equal(o.priority, 'high');
    // La ruta de Node cumple el mismo contrato y el servidor ni se
    // entera de lo rechazado; follow sigue la redireccion y error la
    // rechaza, como en la pagina.
    let visitas = 0;
    const servidor = http.createServer((req, res) => {
        visitas++;
        if (req.url === '/redir.png') {
            res.writeHead(302, { Location: '/a.png' });
            return res.end();
        }
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end('hola');
    });
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    try {
        const base = `http://127.0.0.1:${servidor.address().port}`;
        for (const [reqOptions, nombre] of RECHAZADOS) {
            await assert.rejects(
                MessageMedia.fromUrl(`${base}/a.png`, { reqOptions }),
                nombre,
            );
        }
        assert.equal(visitas, 0, 'ninguno toco la red en Node');
        assert.equal(
            (
                await MessageMedia.fromUrl(`${base}/a.png`, {
                    reqOptions: { mode: 'cors', keepalive: false },
                })
            ).filesize,
            4,
        );
        assert.equal(
            (
                await MessageMedia.fromUrl(`${base}/redir.png`, {
                    reqOptions: { redirect: 'follow' },
                })
            ).filesize,
            4,
        );
        await assert.rejects(
            MessageMedia.fromUrl(`${base}/redir.png`, {
                reqOptions: { redirect: 'error' },
            }),
        );
    } finally {
        servidor.close();
    }
});
