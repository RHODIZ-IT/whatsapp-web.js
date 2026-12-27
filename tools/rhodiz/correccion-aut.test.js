'use strict';

// Automator Paso 1 distinto (2026-12-15), AUT-1 y AUT-2: reqOptions
// que sobrevive a la serializacion real de puppeteer/CDP (la funcion
// Y los argumentos), restore con exclusion entre instancias y
// procesos y poda de huerfanos, y los huecos de test nombrados que
// caben (allowlist x-hls, guarda CI, zip symlink, intervalo).
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const MessageMedia = require('../../src/structures/MessageMedia');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const Util = require('../../src/util/Util');
const { checkWorkflow } = require('./ci-guard');

// Pagina fiel a CDP: contexto vm persistente con solo globales de
// navegador, la funcion revivida de su toString() y cada argumento
// pasado por JSON, que es lo que CDP hace con lo no serializable
// (una instancia Headers o un AbortSignal llegan como {}). El test
// A1-3 revivia la funcion pero pasaba los argumentos sin serializar,
// y por eso AUT-1 no se veia en el repo.
function paginaCdp() {
    const llamadas = [];
    let avisarLenta;
    const lentaVista = new Promise((r) => (avisarLenta = r));
    const contexto = vm.createContext({
        AbortController,
        AbortSignal,
        DOMException,
        TextDecoder,
        atob,
        btoa,
        fetch: async (url, opciones) => {
            llamadas.push({ url, opciones });
            if (String(url).includes('lenta')) {
                avisarLenta();
                await new Promise((resolve, reject) => {
                    if (opciones.signal.aborted)
                        return reject(opciones.signal.reason);
                    opciones.signal.addEventListener(
                        'abort',
                        () => reject(opciones.signal.reason),
                        { once: true },
                    );
                });
            }
            return new Response('hola', {
                headers: { 'Content-Type': 'image/png' },
            });
        },
    });
    const pagina = {
        evaluate: async (fn, ...args) => {
            const revivida = vm.runInContext(`(${fn.toString()})`, contexto);
            const serializados = args.map((a) =>
                a === undefined ? undefined : JSON.parse(JSON.stringify(a)),
            );
            return revivida(...serializados);
        },
    };
    return { pagina, llamadas, lentaVista };
}
const cabecerasDe = (llamada) => new Headers(llamada.opciones.headers);

test('AUT-1: Headers entera por CDP y el accept por defecto no se pisa', async () => {
    const { pagina, llamadas } = paginaCdp();
    const baja = (reqOptions) =>
        MessageMedia.fromUrl('https://e.test/a.png', {
            client: { pupPage: pagina },
            reqOptions,
        });
    // La instancia que antes se perdia en silencio, credencial incluida.
    const media = await baja({
        headers: new Headers({
            'x-sonda': 'instancia',
            authorization: 'Bearer sonda',
        }),
    });
    assert.equal(Buffer.from(media.data, 'base64').toString(), 'hola');
    let h = cabecerasDe(llamadas.at(-1));
    assert.equal(h.get('x-sonda'), 'instancia');
    assert.equal(h.get('authorization'), 'Bearer sonda');
    assert.equal(h.get('accept'), 'image/* video/* text/* audio/*');
    // Un accept propio manda: el defecto solo rellena el hueco.
    await baja({ headers: { accept: 'image/png', 'x-sonda': 'plana' } });
    h = cabecerasDe(llamadas.at(-1));
    assert.equal(h.get('accept'), 'image/png');
    assert.equal(h.get('x-sonda'), 'plana');
    // Array de pares y campos escalares del contrato, enteros.
    // AUT-7: keepalive verdadero salio del contrato (la cuota de la
    // pagina lo mata y Node no la tiene); el falso cruza entero y el
    // verdadero se rechaza con nombre en su test.
    await baja({
        headers: [['x-sonda', 'array']],
        credentials: 'include',
        redirect: 'error',
        keepalive: false,
    });
    assert.equal(cabecerasDe(llamadas.at(-1)).get('x-sonda'), 'array');
    assert.equal(llamadas.at(-1).opciones.credentials, 'include');
    assert.equal(llamadas.at(-1).opciones.redirect, 'error');
    assert.equal(llamadas.at(-1).opciones.keepalive, false);
    // Sin reqOptions, el accept por defecto de siempre.
    await baja(undefined);
    assert.equal(
        cabecerasDe(llamadas.at(-1)).get('accept'),
        'image/* video/* text/* audio/*',
    );
});

test('AUT-1: signal con puente real, vivo, abortado y en vuelo', async () => {
    const { pagina, llamadas, lentaVista } = paginaCdp();
    const baja = (ruta, reqOptions) =>
        MessageMedia.fromUrl(`https://e.test/${ruta}`, {
            client: { pupPage: pagina },
            reqOptions,
        });
    // Vivo: antes cualquier signal moria en la pagina.
    const media = await baja('a.png', { signal: AbortSignal.timeout(60000) });
    assert.equal(media.filesize, 4);
    // Ya abortado: su razon exacta, sin llegar a la red.
    const antes = llamadas.length;
    const ac = new AbortController();
    const razon = new Error('cancelado por el llamador');
    ac.abort(razon);
    await assert.rejects(
        baja('a.png', { signal: ac.signal }),
        (e) => e === razon,
    );
    assert.equal(llamadas.length, antes);
    // En vuelo: el abort de Node cancela el fetch de la pagina de
    // verdad y la razon del llamador es la que sale.
    const ac2 = new AbortController();
    const razon2 = new Error('a mitad de la descarga');
    const enVuelo = baja('lenta.png', { signal: ac2.signal });
    await lentaVista;
    ac2.abort(razon2);
    await assert.rejects(enVuelo, (e) => e === razon2);
    // Un AbortSignal.timeout corto tambien cruza el puente. Su
    // temporizador no mantiene vivo el proceso y la pagina falsa no
    // tiene red real, asi que el test lo mantiene el.
    const vivo = setInterval(() => {}, 1000);
    try {
        await assert.rejects(
            baja('lenta.png', { signal: AbortSignal.timeout(30) }),
            (e) => e.name === 'TimeoutError',
        );
    } finally {
        clearInterval(vivo);
    }
    // Y tras cancelar, la pagina sigue usable (sin estado colgado).
    assert.equal((await baja('a.png', {})).filesize, 4);
});

test('AUT-1: cuerpo serializable entero y lo no soportado con nombre', async () => {
    const { pagina, llamadas } = paginaCdp();
    const baja = (reqOptions) =>
        MessageMedia.fromUrl('https://e.test/a.png', {
            client: { pupPage: pagina },
            reqOptions,
        });
    await baja({ method: 'POST', body: 'texto' });
    assert.equal(llamadas.at(-1).opciones.body, 'texto');
    await baja({
        method: 'POST',
        body: new URLSearchParams({ a: '1', b: '2' }),
    });
    assert.equal(llamadas.at(-1).opciones.body, 'a=1&b=2');
    assert.match(
        cabecerasDe(llamadas.at(-1)).get('content-type'),
        /application\/x-www-form-urlencoded/,
    );
    // Binario con bytes que JSON no puede llevar tal cual.
    await baja({ method: 'POST', body: new Uint8Array([0, 255, 128, 65]) });
    assert.deepEqual([...llamadas.at(-1).opciones.body], [0, 255, 128, 65]);
    await baja({
        method: 'POST',
        body: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    });
    assert.deepEqual([...llamadas.at(-1).opciones.body], [1, 2, 3]);
    assert.equal(cabecerasDe(llamadas.at(-1)).get('content-type'), 'image/png');
    // Lo que el contrato estrechado no promete se rechaza con nombre,
    // nunca se pierde en silencio dentro de la pagina.
    await assert.rejects(
        baja({ method: 'POST', body: new FormData() }),
        /body/,
    );
    await assert.rejects(
        baja({ method: 'POST', body: new ReadableStream() }),
        /body/,
    );
    await assert.rejects(baja({ duplex: 'half' }), /duplex/);
    await assert.rejects(baja({ signal: {} }), /signal/);
    await assert.rejects(baja({ keepalive: 'si' }), /keepalive/);
    await assert.rejects(baja({ method: 42 }), /method/);
});

function authEn(dataPath, id = 'x') {
    const a = new RemoteAuth({
        clientId: id,
        dataPath,
        store: {},
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = `RemoteAuth-${id}`;
    a.userDataDir = path.join(dataPath, `RemoteAuth-${id}`);
    return a;
}
function escribeSesion(dir, texto, n = 0) {
    const idx = path.join(dir, 'Default', 'IndexedDB');
    fs.mkdirSync(idx, { recursive: true });
    fs.writeFileSync(path.join(idx, 'a.txt'), texto);
    for (let k = 0; k < n; k++)
        fs.writeFileSync(
            path.join(idx, `f${k}.txt`),
            `${texto}-${k}-${'x'.repeat(2000)}`,
        );
}
const leeSesion = (dir) =>
    fs.readFileSync(path.join(dir, 'Default', 'IndexedDB', 'a.txt'), 'utf8');
async function zipDe(texto, n = 0) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut-origen-'));
    const a = authEn(d, 'origen');
    escribeSesion(a.userDataDir, texto, n);
    return a.compressSession();
}
const rhodizEn = (d) => fs.readdirSync(d).filter((x) => x.includes('rhodiz'));

test('AUT-2: dos restores a la vez, uno entra y el otro error nombrado', async () => {
    const zips = [await zipDe('ALFA', 60), await zipDe('BETA', 60)];
    for (let it = 0; it < 20; it++) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut-conc-'));
        const a1 = authEn(d);
        const a2 = authEn(d);
        escribeSesion(a1.userDataDir, 'VIEJA', 3);
        const z1 = path.join(d, 'z1.zip');
        const z2 = path.join(d, 'z2.zip');
        fs.copyFileSync(zips[0], z1);
        fs.copyFileSync(zips[1], z2);
        const r = await Promise.allSettled([
            a1.unCompressSession(z1),
            a2.unCompressSession(z2),
        ]);
        const ok = r.filter((x) => x.status === 'fulfilled');
        const mal = r.filter((x) => x.status === 'rejected');
        assert.ok(ok.length >= 1, `iteracion ${it}: nadie restauro`);
        for (const m of mal)
            assert.match(
                String(m.reason.message),
                /another restore is already in progress/,
                `iteracion ${it}`,
            );
        // Sesion entera y coherente de un solo zip, sin huerfanos ni
        // candado ni hermanos, pase lo que pase con la carrera.
        const estado = leeSesion(a1.userDataDir);
        assert.ok(['ALFA', 'BETA'].includes(estado), estado);
        const idx = path.join(a1.userDataDir, 'Default', 'IndexedDB');
        const ficheros = fs.readdirSync(idx).filter((f) => f.startsWith('f'));
        assert.equal(ficheros.length, 60);
        for (const f of ficheros)
            assert.ok(
                fs.readFileSync(path.join(idx, f), 'utf8').startsWith(estado),
                f,
            );
        assert.deepEqual(rhodizEn(d), [], `iteracion ${it}`);
    }
});

test('AUT-2: exclusion entre procesos y candado de un muerto recuperable', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut-proc-'));
    const a = authEn(d);
    escribeSesion(a.userDataDir, 'vieja');
    const zip = path.join(d, 'nueva.zip');
    fs.copyFileSync(await zipDe('nueva', 10), zip);
    const modulo = JSON.stringify(
        path.join(__dirname, '../../src/authStrategies/RemoteAuth'),
    );
    // Hijo que se para dentro del flip, con el restore en curso de
    // verdad en otro proceso, hasta que el padre le deja seguir.
    const guion = `
        const fs = require('node:fs');
        const path = require('node:path');
        const [dataPath, zip] = process.argv.slice(1);
        const RemoteAuth = require(${modulo});
        const a = new RemoteAuth({ clientId: 'x', dataPath, store: {},
            backupSyncIntervalMs: 60000 });
        a.sessionName = 'RemoteAuth-x';
        a.userDataDir = path.join(dataPath, 'RemoteAuth-x');
        const rename = fs.promises.rename;
        let parado = false;
        fs.promises.rename = async (de, a2) => {
            if (!parado && String(a2).endsWith('.rhodiz-incoming')) {
                parado = true;
                fs.writeFileSync(path.join(dataPath, 'listo'), '1');
                while (!fs.existsSync(path.join(dataPath, 'sigue')))
                    await new Promise((r) => setTimeout(r, 10));
            }
            return rename(de, a2);
        };
        a.unCompressSession(zip).then(
            () => process.exit(0),
            (e) => { console.error(e); process.exit(1); },
        );
    `;
    const hijo = spawn(process.execPath, ['-e', guion, d, zip], {
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let salidaHijo = '';
    hijo.stderr.on('data', (c) => (salidaHijo += c));
    const finHijo = new Promise((r) => hijo.on('exit', r));
    while (!fs.existsSync(path.join(d, 'listo')))
        await new Promise((r) => setTimeout(r, 10));
    const otro = path.join(d, 'otro.zip');
    fs.copyFileSync(await zipDe('otra'), otro);
    try {
        await assert.rejects(
            a.unCompressSession(otro),
            /another restore is already in progress/,
        );
    } finally {
        // El hijo se libera pase lo que pase: un rojo no cuelga la suite.
        fs.writeFileSync(path.join(d, 'sigue'), '1');
    }
    assert.equal(await finHijo, 0, salidaHijo);
    assert.equal(leeSesion(a.userDataDir), 'nueva');
    // Un hijo que muere en mitad del flip deja candado y staging: el
    // siguiente arranque recupera el candado del muerto, poda el
    // huerfano y la sesion que habia sigue entera.
    const zip2 = path.join(d, 'tercera.zip');
    fs.copyFileSync(await zipDe('tercera', 10), zip2);
    const guionCorte = guion.replace(
        "fs.writeFileSync(path.join(dataPath, 'listo'), '1');",
        'process.exit(42);',
    );
    const corte = spawnSync(process.execPath, ['-e', guionCorte, d, zip2], {
        encoding: 'utf8',
    });
    assert.equal(corte.status, 42, corte.stderr);
    assert.ok(rhodizEn(d).length >= 1, 'el corte dejo estado que recuperar');
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'nueva');
    assert.deepEqual(rhodizEn(d), []);
});

test('AUT-2: poda segura de huerfanos y flip que falla sin staging', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut-poda-'));
    const a = authEn(d);
    escribeSesion(a.userDataDir, 'viva');
    const fuera = fs.mkdtempSync(path.join(os.tmpdir(), 'aut-fuera-'));
    fs.writeFileSync(path.join(fuera, 'queda.txt'), 'intacto');
    // Huerfanos propios (nombre nuevo y legado), un symlink con pinta
    // de huerfano y el staging de OTRA sesion, que no es nuestro.
    escribeSesion(path.join(d, '.rhodiz-extract-RemoteAuth-x.ABC123'), 'h1');
    escribeSesion(path.join(d, '.rhodiz-extract-AbC123'), 'h2');
    fs.symlinkSync(fuera, path.join(d, '.rhodiz-extract-RemoteAuth-x.LINK12'));
    escribeSesion(path.join(d, '.rhodiz-extract-RemoteAuth-y.ABC123'), 'ajena');
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'viva');
    assert.deepEqual(rhodizEn(d), ['.rhodiz-extract-RemoteAuth-y.ABC123']);
    assert.equal(
        fs.readFileSync(path.join(fuera, 'queda.txt'), 'utf8'),
        'intacto',
    );
    // Un candado symlink se rechaza y su destino no se toca.
    const candado = `${a.userDataDir}.rhodiz-restore.lock`;
    fs.symlinkSync(path.join(fuera, 'queda.txt'), candado);
    await assert.rejects(a.recoverInterruptedRestore(), /lock|symlink/);
    assert.equal(
        fs.readFileSync(path.join(fuera, 'queda.txt'), 'utf8'),
        'intacto',
    );
    fs.unlinkSync(candado);
    // Candado ilegible con nombre; ante el vivo y el de otra maquina
    // un restore rechaza en curso (la recuperacion sola espera turno).
    fs.writeFileSync(candado, 'basura');
    await assert.rejects(
        a.recoverInterruptedRestore(),
        /unreadable restore lock/,
    );
    for (const dueno of [
        { pid: 1, host: os.hostname(), token: 'vivo' },
        { pid: 999999, host: 'otra-maquina', token: 'ajeno' },
    ]) {
        fs.writeFileSync(candado, JSON.stringify(dueno));
        await assert.rejects(
            a.unCompressSession(path.join(d, 'da-igual.zip')),
            /another restore is already in progress/,
        );
    }
    fs.unlinkSync(candado);
    // El flip falla tras extraer entero: ni staging con la sesion ni
    // candado quedan, y la sesion viva no se mueve.
    const zip = path.join(d, 'nueva.zip');
    fs.copyFileSync(await zipDe('nueva', 5), zip);
    const rename = fs.promises.rename;
    fs.promises.rename = (de, a2) =>
        String(a2).endsWith('.rhodiz-incoming')
            ? Promise.reject(new Error('flip roto a proposito'))
            : rename(de, a2);
    try {
        await assert.rejects(a.unCompressSession(zip), /flip roto/);
    } finally {
        fs.promises.rename = rename;
    }
    assert.equal(leeSesion(a.userDataDir), 'viva');
    assert.deepEqual(rhodizEn(d), ['.rhodiz-extract-RemoteAuth-y.ABC123']);
    assert.equal(fs.existsSync(zip), true);
});

test('huecos: x-hls por comportamiento, guarda CI, zip symlink, intervalo', async (t) => {
    // La mutacion allowlist video/x-hls solo la cazaban las docs.
    for (const m of [
        'video/x-hls',
        'video/vnd.apple.mpegurl',
        'video/x-mpegurl',
    ])
        await assert.rejects(
            Util.formatVideoToWebpSticker({
                mimetype: m,
                data: Buffer.from('#EXTM3U').toString('base64'),
            }),
            /Invalid video format/,
            m,
        );
    // Guarda CI 453-522: las sondas del automator, en el repo.
    const valid = fs.readFileSync(
        path.join(__dirname, '../../.github/workflows/lint.yml'),
        'utf8',
    );
    const mut = (s) => {
        assert.notEqual(s, valid, 'mutacion sin cambio');
        return checkWorkflow('lint.yml', s).join('\n');
    };
    assert.match(
        mut(
            valid.replace(
                '        runs-on:',
                '        permissions:\n            contents: write\n        runs-on:',
            ),
        ),
        /permisos/,
    );
    assert.match(
        mut(
            valid.replace(
                '            - uses:',
                '            - texto-suelto\n            - uses:',
            ),
        ),
        /no estructurado/,
    );
    assert.match(
        mut(
            valid.replace(
                '                  persist-credentials: false',
                '                  persist-credentials: false\n              run: npm run lint',
            ),
        ),
        /exactamente un/,
    );
    assert.match(
        mut(valid.replace('run: npm run lint', 'run: 42')),
        /run no es texto/,
    );
    assert.match(
        mut(
            valid.replace(
                /actions\/checkout@[0-9a-f]{40}/,
                `evil/accion@${'a'.repeat(40)}`,
            ),
        ),
        /no permitida o SHA no aprobado/,
    );
    // Zip symlink en extract: la store ni se llega a llamar.
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aut-zip-'));
    const a = authEn(d);
    escribeSesion(a.userDataDir, 'viva');
    const real = path.join(d, 'real.zip');
    fs.copyFileSync(await zipDe('nueva'), real);
    fs.symlinkSync(real, path.join(d, 'RemoteAuth-x.zip'));
    let extraido = false;
    a.store = {
        sessionExists: async () => true,
        extract: async () => (extraido = true),
    };
    await assert.rejects(a.extractRemoteSession(), /symlink or special zip/);
    assert.equal(extraido, false);
    assert.equal(leeSesion(a.userDataDir), 'viva');
    // El catch del intervalo de backup: reporta, no tumba el cliente.
    t.mock.timers.enable({ apis: ['setInterval'] });
    const b = authEn(fs.mkdtempSync(path.join(os.tmpdir(), 'aut-int-')));
    b.store = { sessionExists: async () => true };
    b.storeRemoteSession = async () => {
        throw new Error('store caida');
    };
    const errores = [];
    const errorReal = console.error;
    console.error = (...args) => errores.push(args.join(' '));
    try {
        await b.afterAuthReady();
        t.mock.timers.tick(60000);
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setImmediate(r));
    } finally {
        console.error = errorReal;
        clearInterval(b.backupSync);
    }
    assert.match(errores.join('\n'), /RemoteAuth backup:.*store caida/);
});
