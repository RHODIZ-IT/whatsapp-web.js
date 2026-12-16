'use strict';

// Panel auditor 1/4 (2026-12-15), A1-3 y A1-5: fetchData serializada
// de verdad como la manda puppeteer, restore recuperable ante un
// corte en el flip y loadPuppeteer sin cachear un rechazo.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const MessageMedia = require('../../src/structures/MessageMedia');
const Puppeteer = require('../../src/util/Puppeteer');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');

const ZWJ = '\u200d';
const ZWNJ = '\u200c';
const VS16 = '\ufe0f';

test('A1-3: fetchData viaja serializada sin clausura, como puppeteer', async () => {
    // puppeteer manda fn.toString() a la pagina y la revive alli:
    // ninguna referencia al modulo de Node sobrevive. El contexto vm
    // nuevo es esa pagina (solo globales de navegador), asi que una
    // clausura futura que en Node pasaria aqui muere, igual que en
    // puppeteer.
    let cabecera = '';
    let cuerpo = 'x';
    const pagina = {
        evaluate: async (fn, ...args) => {
            const revivida = vm.runInNewContext(`(${fn.toString()})`, {
                AbortSignal,
                TextDecoder,
                btoa,
                fetch: async () =>
                    new Response(cuerpo, {
                        headers: {
                            'Content-Type': 'image/png',
                            ...(cabecera
                                ? { 'Content-Disposition': cabecera }
                                : {}),
                        },
                    }),
            });
            return revivida(...args);
        },
    };
    const baja = (cd, ruta = 'ruta.png', reqOptions) => {
        cabecera = cd;
        return MessageMedia.fromUrl(`https://e.test/${ruta}`, {
            client: { pupPage: pagina },
            reqOptions,
        });
    };
    const codificado = (n) =>
        baja(`attachment; filename*=UTF-8''${encodeURIComponent(n)}`);
    // G1-G2 por la ruta serializada: el prefijo sin base se pela
    // dentro de la pagina, antes de desarmar el dispositivo.
    assert.equal(
        (await codificado(ZWJ.repeat(84) + 'CON.png')).filename,
        '_CON.png',
    );
    assert.equal(
        (await codificado(`${ZWNJ}${VS16}  foto.png`)).filename,
        'foto.png',
    );
    assert.equal(
        (await codificado('..\\..\\CONOUT$.png')).filename,
        '_CONOUT$.png',
    );
    // El primer filename* valido manda y uno roto no lo bloquea.
    assert.equal(
        (
            await baja(
                "attachment; filename*=UTF-8''%zz; " +
                    "filename*=UTF-8''bueno.png; filename=plano.png",
            )
        ).filename,
        'bueno.png',
    );
    // Cuerpo real, tope y contrato de la pagina, no solo el nombre.
    cuerpo = 'hola';
    const media = await baja('', 'a.png');
    assert.equal(Buffer.from(media.data, 'base64').toString(), 'hola');
    assert.equal(media.filesize, 4);
    await assert.rejects(baja('', 'a.png', { size: 2 }), /size limit/);
    await assert.rejects(
        baja('', 'a.png', { timeoutMs: -1 }),
        /timeoutMs must be a positive number/,
    );
});

test('A1-5: loadPuppeteer no cachea un rechazo y si el exito', async () => {
    let llamadas = 0;
    const importador = async () => {
        llamadas++;
        if (llamadas === 1) throw new Error('fallo transitorio');
        return { default: { ok: llamadas } };
    };
    await assert.rejects(
        Puppeteer.loadPuppeteer(importador),
        /fallo transitorio/,
    );
    // El siguiente intento importa de verdad, no repite el rechazo.
    assert.deepEqual(await Puppeteer.loadPuppeteer(importador), { ok: 2 });
    // Y el exito si se comparte: nadie importa una tercera vez.
    assert.deepEqual(await Puppeteer.loadPuppeteer(importador), { ok: 2 });
    assert.equal(llamadas, 2);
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
function escribeSesion(dir, texto) {
    const idx = path.join(dir, 'Default', 'IndexedDB');
    fs.mkdirSync(idx, { recursive: true });
    fs.writeFileSync(path.join(idx, 'a.txt'), texto);
}
const leeSesion = (dir) =>
    fs.readFileSync(path.join(dir, 'Default', 'IndexedDB', 'a.txt'), 'utf8');
async function zipDe(texto) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'a1-origen-'));
    const a = authEn(d, 'origen');
    escribeSesion(a.userDataDir, texto);
    return a.compressSession();
}

test('A1-5: un corte en mitad del flip no deja sin sesion', async () => {
    // Proceso hijo que muere de verdad (sin catch ni finally) en el
    // rename que el guion le diga, como una caida de luz en ese paso.
    for (const corte of ['al-mover-la-vieja', 'al-poner-la-nueva']) {
        const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'a1-flip-'));
        const a = authEn(dataPath);
        escribeSesion(a.userDataDir, 'vieja');
        const zip = path.join(dataPath, 'nueva.zip');
        fs.copyFileSync(await zipDe('nueva'), zip);
        const guion = `
            const fs = require('node:fs');
            const path = require('node:path');
            const [dataPath, zip, corte] = process.argv.slice(1);
            const RemoteAuth = require(${JSON.stringify(
                path.join(__dirname, '../../src/authStrategies/RemoteAuth'),
            )});
            const a = new RemoteAuth({ clientId: 'x', dataPath, store: {},
                backupSyncIntervalMs: 60000 });
            a.sessionName = 'RemoteAuth-x';
            a.userDataDir = path.join(dataPath, 'RemoteAuth-x');
            const rename = fs.promises.rename;
            fs.promises.rename = (de, a2) => {
                if ((corte === 'al-mover-la-vieja' && de === a.userDataDir) ||
                    (corte === 'al-poner-la-nueva' && a2 === a.userDataDir)) {
                    process.exit(42);
                }
                return rename(de, a2);
            };
            a.unCompressSession(zip).then(() => process.exit(0));
        `;
        const hijo = spawnSync(
            process.execPath,
            ['-e', guion, dataPath, zip, corte],
            { encoding: 'utf8' },
        );
        assert.equal(hijo.status, 42, `${corte}: ${hijo.stderr}`);
        // Al arrancar otra vez, la recuperacion asienta el flip: la
        // sesion nueva ya validada entera, nunca un hueco ni media.
        await a.recoverInterruptedRestore();
        assert.equal(leeSesion(a.userDataDir), 'nueva', corte);
        assert.equal(fs.existsSync(`${a.userDataDir}.rhodiz-incoming`), false);
        assert.equal(fs.existsSync(`${a.userDataDir}.rhodiz-previous`), false);
        assert.equal(fs.statSync(a.userDataDir).mode & 0o777, 0o700);
    }
});

test('A1-5: cada estado de un flip interrumpido se asienta solo', async () => {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'a1-estados-'));
    const a = authEn(dataPath);
    const incoming = `${a.userDataDir}.rhodiz-incoming`;
    const previous = `${a.userDataDir}.rhodiz-previous`;
    // Nada que recuperar, y sin userDataDir todavia tampoco.
    await a.recoverInterruptedRestore();
    const sin = authEn(dataPath, 'sin');
    sin.userDataDir = undefined;
    await sin.recoverInterruptedRestore();
    // Corte limpiando la vieja: manda la nueva ya puesta.
    escribeSesion(a.userDataDir, 'nueva');
    escribeSesion(previous, 'vieja');
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'nueva');
    assert.equal(fs.existsSync(previous), false);
    // Solo la vieja apartada: vuelve, nunca se inventa un vacio.
    fs.renameSync(a.userDataDir, previous);
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'nueva');
    // Entrante sin sesion anterior: se pone.
    fs.rmSync(a.userDataDir, { recursive: true });
    escribeSesion(incoming, 'entrante');
    await a.recoverInterruptedRestore();
    assert.equal(leeSesion(a.userDataDir), 'entrante');
    // Lo que el flip nunca produce no se adivina: fail-closed y
    // nada se borra.
    escribeSesion(incoming, 'otra');
    escribeSesion(previous, 'vieja');
    await assert.rejects(a.recoverInterruptedRestore(), /ambiguous/);
    assert.equal(leeSesion(a.userDataDir), 'entrante');
    fs.rmSync(previous, { recursive: true });
    fs.rmSync(incoming, { recursive: true });
    fs.writeFileSync(incoming, 'no es un directorio');
    await assert.rejects(a.recoverInterruptedRestore(), /incoming/);
    fs.unlinkSync(incoming);
    // Un symlink en un hermano del flip se rechaza como los demas.
    fs.symlinkSync(a.userDataDir, incoming);
    await assert.rejects(a.recoverInterruptedRestore(), /symlink/);
    fs.unlinkSync(incoming);
});

test('A1-5: restore entero y logout no resucita un flip a medias', async () => {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'a1-entero-'));
    const a = authEn(dataPath);
    escribeSesion(a.userDataDir, 'vieja');
    const zip = path.join(dataPath, 'nueva.zip');
    fs.copyFileSync(await zipDe('nueva'), zip);
    await a.unCompressSession(zip);
    assert.equal(leeSesion(a.userDataDir), 'nueva');
    assert.equal(fs.existsSync(zip), false);
    assert.deepEqual(fs.readdirSync(dataPath), ['RemoteAuth-x']);
    // Un flip a medias y un logout: se asienta y se borra todo, la
    // sesion cerrada no vuelve en el siguiente arranque.
    escribeSesion(`${a.userDataDir}.rhodiz-incoming`, 'resucitada');
    a.store = {
        sessionExists: async () => true,
        delete: async () => {},
    };
    await a.disconnect();
    assert.deepEqual(fs.readdirSync(dataPath), []);
    await a.recoverInterruptedRestore();
    assert.deepEqual(fs.readdirSync(dataPath), []);
});
