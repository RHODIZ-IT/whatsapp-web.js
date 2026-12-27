'use strict';

// W-A1 a W-A9 (2026-12-17): supervivientes de mutacion del automator
// distinto sobre 216db8dc. Ninguno era un defecto de producto
// demostrado; eran puertas que no cazaban su mutacion (o solo caian
// por el HTML de docs, que no es puerta de comportamiento). Cada
// test de aqui ejerce la frontera exacta o pinea el contrato que la
// mutacion cambiaba en silencio, sin sesion real de WhatsApp.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const zlib = require('node:zlib');
const guard = require('./ci-guard');
const docs = require('./docs');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');
const RemoteWebCache = require('../../src/webCache/RemoteWebCache');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const sha256 = (ruta) =>
    crypto.createHash('sha256').update(fs.readFileSync(ruta)).digest('hex');

test('W-A1: initialize carga puppeteer real, no un objeto vacio', async () => {
    const { Client } = require('../../index');
    const c = new Client({
        puppeteer: { executablePath: '/no/existe/chrome-rhodiz' },
        userAgent: false,
    });
    // Con `const puppeteer = {}` esto tambien rechazaba, pero con un
    // TypeError de launch ausente. El puppeteer de verdad nombra el
    // ejecutable que no pudo lanzar: esa es la puerta.
    const error = await c.initialize().then(
        () => null,
        (e) => e,
    );
    assert.ok(error, 'initialize sin Chrome tiene que rechazar');
    assert.doesNotMatch(String(error.message), /is not a function/);
    assert.match(
        String(error.message),
        /chrome-rhodiz|Failed to launch/i,
        String(error.message),
    );
});

test('W-A2: RemoteWebCache admite maxBytes exactos y no uno mas', async () => {
    const srv = http.createServer((q, r) => {
        r.end(q.url === '/exacta' ? '12345678' : '123456789');
    });
    await new Promise((res) => srv.listen(0, '127.0.0.1', res));
    const antes = console.error;
    console.error = () => {};
    try {
        const cache = new RemoteWebCache({
            remotePath: `http://127.0.0.1:${srv.address().port}/{version}`,
            maxBytes: 8,
            strict: true,
        });
        assert.equal(await cache.resolve('exacta'), '12345678');
        await assert.rejects(cache.resolve('larga'), /archive/);
    } finally {
        console.error = antes;
        srv.close();
    }
});

test('W-A3: abort antes de registrarse en la pagina cancela igual', async () => {
    // La carrera AUT-1 entera: el evaluate de la descarga llega a la
    // pagina pero aun no se registro cuando Node aborta; el puente
    // deja la marca 'aborted' y fetchData, al registrarse, nace ya
    // cancelado. Sin esa marca la descarga terminaba viva.
    let liberar;
    let avisarLlegada;
    let avisarAbort;
    const puerta = new Promise((r) => (liberar = r));
    const llegada = new Promise((r) => (avisarLlegada = r));
    const abortVista = new Promise((r) => (avisarAbort = r));
    let descargas = 0;
    const contexto = vm.createContext({
        AbortController,
        AbortSignal,
        DOMException,
        TextDecoder,
        atob,
        btoa,
        fetch: async (url, opciones) => {
            descargas++;
            if (opciones.signal.aborted) throw opciones.signal.reason;
            return new Response('hola', {
                headers: { 'Content-Type': 'image/png' },
            });
        },
    });
    const pagina = {
        evaluate: async (fn, ...args) => {
            const esDescarga = Boolean(args[1] && args[1].rhodizCancelId);
            if (esDescarga) {
                avisarLlegada();
                await puerta;
            }
            const revivida = vm.runInContext(`(${fn.toString()})`, contexto);
            const salida = await revivida(
                ...args.map((a) =>
                    a === undefined ? undefined : JSON.parse(JSON.stringify(a)),
                ),
            );
            if (!esDescarga) avisarAbort();
            return salida;
        },
    };
    const ac = new AbortController();
    const razon = new Error('cancelado antes del registro');
    const enVuelo = MessageMedia.fromUrl('https://e.test/a.png', {
        client: { pupPage: pagina },
        reqOptions: { signal: ac.signal },
    });
    await llegada;
    ac.abort(razon);
    await abortVista;
    liberar();
    await assert.rejects(enVuelo, (e) => e === razon);
    // El fetch de la pagina vio la senal ya abortada, no una viva.
    assert.equal(descargas, 1);
});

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
        const comp = e.deflate ? zlib.deflateRawSync(datos) : datos;
        const metodo = e.deflate ? 8 : 0;
        const l = Buffer.alloc(30);
        l.writeUInt32LE(0x04034b50, 0);
        l.writeUInt16LE(20, 4);
        l.writeUInt16LE(0x800, 6);
        l.writeUInt16LE(metodo, 8);
        l.writeUInt32LE(CRC(datos), 14);
        l.writeUInt32LE(comp.length, 18);
        l.writeUInt32LE(datos.length, 22);
        l.writeUInt16LE(nombre.length, 26);
        locales.push(l, nombre, comp);
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0);
        c.writeUInt16LE(0x031e, 4);
        c.writeUInt16LE(20, 6);
        c.writeUInt16LE(0x800, 8);
        c.writeUInt16LE(metodo, 10);
        c.writeUInt32LE(CRC(datos), 16);
        c.writeUInt32LE(comp.length, 20);
        c.writeUInt32LE(datos.length, 24);
        c.writeUInt16LE(nombre.length, 28);
        c.writeUInt32LE((0o100600 << 16) >>> 0, 38);
        c.writeUInt32LE(off, 42);
        centrales.push(c, nombre);
        off += 30 + nombre.length + comp.length;
    }
    const cen = Buffer.concat(centrales);
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(Math.min(entries.length, 0xffff), 8);
    fin.writeUInt16LE(Math.min(entries.length, 0xffff), 10);
    fin.writeUInt32LE(cen.length, 12);
    fin.writeUInt32LE(off, 16);
    return Buffer.concat([...locales, cen, fin]);
}
function ra() {
    const d = tmp('wa-ra-');
    const a = new RemoteAuth({
        store: {},
        backupSyncIntervalMs: 60000,
        dataPath: path.join(d, 'data'),
        clientId: 'x',
    });
    a.userDataDir = path.join(d, 'data', 'RemoteAuth-x');
    a.sessionName = 'RemoteAuth-x';
    fs.mkdirSync(path.join(d, 'data'), { recursive: true });
    return a;
}
async function extraer(a, buf) {
    const z = path.join(a.dataPath, 's.zip');
    fs.writeFileSync(z, buf);
    await a.unCompressSession(z);
}

test('W-A4: 10000 entradas exactas pasan y 10001 no', async () => {
    // Las omitidas cuentan como entradas del directorio sin obligar
    // a extraer diez mil ficheros: la frontera juzgada es la misma.
    const con = (omitidas) =>
        zipManual([
            ...Array.from({ length: omitidas }, (x, i) => ({
                nombre: `../f${i}`,
                datos: Buffer.alloc(0),
            })),
            { nombre: 'Default/x', datos: Buffer.from('x') },
        ]);
    const a = ra();
    await extraer(a, con(9999));
    assert.equal(
        fs.readFileSync(path.join(a.userDataDir, 'Default/x'), 'utf8'),
        'x',
    );
    await assert.rejects(extraer(ra(), con(10000)), /entries/);
});

test('W-A4: el ratio se juzga desde 1 MiB exacto, no antes', async () => {
    const zip = (n) =>
        zipManual([
            { nombre: 'Default/big', datos: Buffer.alloc(n), deflate: true },
        ]);
    // 1 MiB de ceros deflata muy por encima de 100:1 y rechaza.
    await assert.rejects(extraer(ra(), zip(1024 * 1024)), /ratio/);
    // Un byte menos no se juzga por ratio y restaura entero.
    const a = ra();
    await extraer(a, zip(1024 * 1024 - 1));
    assert.equal(
        fs.statSync(path.join(a.userDataDir, 'Default/big')).size,
        1024 * 1024 - 1,
    );
});

test('W-A5: el tope de ffmpeg es 300000 ms exactos', async () => {
    const dir = tmp('wa-ffmpeg-');
    const bin = path.join(dir, 'ffmpeg');
    fs.writeFileSync(
        bin,
        `#!${process.execPath}\nsetInterval(() => {}, 1000);\n`,
    );
    fs.chmodSync(bin, 0o755);
    Util.setFfmpegPath(bin);
    const real = global.setTimeout;
    try {
        for (const pedido of [300000, 300001, 2 ** 31]) {
            const vistos = [];
            // Se observa el plazo que de verdad recibe el temporizador
            // y se dispara ya: esperar 300 s no prueba mas que esto.
            global.setTimeout = (fn, ms, ...resto) => {
                if (ms > 1000) {
                    vistos.push(ms);
                    return real(fn, 20, ...resto);
                }
                return real(fn, ms, ...resto);
            };
            try {
                await assert.rejects(
                    Util.formatVideoToWebpSticker(
                        {
                            mimetype: 'video/mp4',
                            data: Buffer.from('x').toString('base64'),
                            filename: 'a.mp4',
                        },
                        { timeoutMs: pedido },
                    ),
                    /ffmpeg timed out after 300000ms/,
                );
            } finally {
                global.setTimeout = real;
            }
            assert.deepEqual(vistos, [300000], `pedido ${pedido}`);
        }
    } finally {
        global.setTimeout = real;
        Util.setFfmpegPath('ffmpeg');
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('W-A6: workflows ilegible es error nombrado, no lista vacia', (t) => {
    if (process.getuid && process.getuid() === 0)
        return t.skip('root lee pese al 000');
    const d = tmp('wa-guard-');
    const dir = path.join(d, '.github', 'workflows');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'x.yml'), 'name: x\n');
    fs.chmodSync(dir, 0o000);
    try {
        const errores = guard.checkAllActions(d);
        assert.equal(errores.length, 1, errores.join('\n'));
        assert.match(errores[0], /directorio ausente o ilegible/);
    } finally {
        fs.chmodSync(dir, 0o700);
        fs.rmSync(d, { recursive: true, force: true });
    }
});

test('W-A7: checkRef nombra el symlink interno de docs', () => {
    const d = tmp('wa-docs-');
    try {
        fs.writeFileSync(path.join(d, 'real.html'), '<h1 id="x">x</h1>');
        fs.writeFileSync(path.join(d, 'index.html'), '<a href="link.html">');
        fs.symlinkSync('real.html', path.join(d, 'link.html'));
        assert.match(
            docs.checkRef(d, 'index.html', 'link.html', new Map()),
            /symlink en docs/,
        );
        // El destino real, sin enlace, sigue pasando.
        assert.equal(
            docs.checkRef(d, 'index.html', 'real.html', new Map()),
            null,
        );
    } finally {
        fs.rmSync(d, { recursive: true, force: true });
    }
});

test('W-A8: contrato de tipos AUT-7 pineado linea a linea', () => {
    const tipos = fs.readFileSync('index.d.ts', 'utf8');
    const inicio = tipos.indexOf('export interface MediaRequestOptions {');
    assert.ok(inicio >= 0);
    const fin = tipos.indexOf('\n    }\n', inicio);
    assert.ok(fin > inicio);
    const lineas = tipos
        .slice(inicio, fin + 7)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    // Un tsc a secas no distingue 'cors' de 'no-cors': el contrato
    // que Node impone en ambas rutas queda exacto aqui, y cambiarlo
    // exige cambiar este test a proposito en el mismo cambio.
    assert.deepEqual(lineas, [
        'export interface MediaRequestOptions {',
        'method?: string;',
        'headers?: HeadersInit;',
        'body?:',
        '| string',
        '| URLSearchParams',
        '| ArrayBuffer',
        '| ArrayBufferView',
        '| Blob',
        '| null;',
        'referrer?: string;',
        'referrerPolicy?: ReferrerPolicy;',
        "mode?: 'cors';",
        'credentials?: RequestCredentials;',
        "cache?: Exclude<RequestCache, 'only-if-cached'>;",
        "redirect?: 'follow' | 'error';",
        'integrity?: string;',
        'keepalive?: false;',
        'priority?: RequestPriority;',
        'signal?: AbortSignal | null;',
        '/** Maximum response size in bytes (0 = 256 MiB cap) */',
        'size?: number;',
        '/** Hard deadline for headers and body, in milliseconds */',
        'timeoutMs?: number;',
        '}',
    ]);
    // La declaracion nueva del diff, sellada igual que el gobierno.
    assert.equal(
        sha256('src/util/InterfaceController.d.ts'),
        '26865117a0554eac75ae807fb87cf99700f0871d6b40be5344890bf699d0e32b',
    );
});

test('W-A9: el E2E del consumidor esta sellado con sus aserciones', () => {
    const e2e = fs.readFileSync('tools/rhodiz/e2e-consumer.cjs', 'utf8');
    // Las aserciones que hacen del E2E una puerta, nombradas: borrar
    // la del titulo real de Chromium pasaba la suite entera.
    for (const aguja of [
        'assert.ok(version);',
        'assert.strictEqual(loc.latitude, 29.7);',
        "assert.ok(new Poll('q', ['a', 'b']));",
        "typeof client.initialize === 'function'",
        "puppeteer.launch({ args: ['--no-sandbox'] })",
        "assert.strictEqual(await page.title(), 'e2e');",
        "'hola',",
        'process.exit(1);',
    ])
        assert.ok(e2e.includes(aguja), aguja);
    // Y el fichero entero sellado: su ejercicio real es la CI 3.3 (y
    // la corrida local del autor), pero ningun cambio suyo entra sin
    // actualizar el sello a proposito en el mismo cambio.
    assert.equal(
        sha256('tools/rhodiz/e2e-consumer.cjs'),
        '6c537077098da50ccd49bf411f398cca4f6d41b067dbbf9f91663142afedcc43',
    );
});
