'use strict';

// Ronda 16 (re-automator distinto 19:01, F1-F2): ningun reservado
// ni dispositivo de Windows sale tal cual, juzgado sobre la salida
// final ya saneada y truncada a 255 bytes.
const assert = require('node:assert/strict');
const test = require('node:test');
const MessageMedia = require('../../src/structures/MessageMedia');

async function remoto(cd, ruta = 'ruta.png') {
    const anterior = global.fetch;
    global.fetch = async () =>
        new Response('x', {
            headers: {
                'Content-Type': 'image/png',
                ...(cd ? { 'Content-Disposition': cd } : {}),
            },
        });
    try {
        return (await MessageMedia.fromUrl(`https://e.test/${ruta}`)).filename;
    } finally {
        global.fetch = anterior;
    }
}
const codificado = (n) =>
    remoto(`attachment; filename*=UTF-8''${encodeURIComponent(n)}`);
const dePagina = async (name) =>
    (
        await MessageMedia.fromUrl('https://e.test/x.png', {
            client: {
                pupPage: {
                    evaluate: async () => ({
                        data: Buffer.from('x').toString('base64'),
                        mime: 'image/png',
                        name,
                        size: 1,
                    }),
                },
            },
        })
    ).filename;
const DISPOSITIVOS = [
    'CON',
    'PRN',
    'AUX',
    'NUL',
    'CONIN$',
    'CONOUT$',
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `COM${n}`),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `LPT${n}`),
    'COM¹',
    'COM²',
    'COM³',
    'LPT¹',
    'LPT²',
    'LPT³',
];

test('F1: un reservado que nace al truncar no sale tal cual', async () => {
    // Las sondas exactas del re-automator.
    assert.equal(
        await codificado('COM¹' + ' '.repeat(300) + 'X.png'),
        '_COM¹.png',
    );
    assert.equal(
        await codificado('CON' + ' '.repeat(300) + 'X.png'),
        '_CON.png',
    );
    assert.equal(await codificado('LPT2' + ' '.repeat(300) + 'X'), '_LPT2');
    // La invariante entera: cada dispositivo, con y sin extension,
    // aunque solo aparezca cuando el corte pela lo que sobraba.
    for (const d of DISPOSITIVOS) {
        assert.equal(
            await codificado(d + ' '.repeat(300) + 'X.png'),
            `_${d}.png`,
            d,
        );
        assert.equal(await codificado(d + ' '.repeat(300) + 'X'), `_${d}`, d);
        assert.equal(
            await codificado(d.toLowerCase() + ' '.repeat(300) + 'X.txt'),
            `_${d.toLowerCase()}.txt`,
            d,
        );
    }
    // Tambien si lo que el corte pela son joiners o selectores, si
    // se llega por el reintento sobre el nucleo visible, y en lo
    // que devuelve la pagina.
    assert.equal(
        await codificado('CON' + '‍'.repeat(300) + 'X.png'),
        '_CON.png',
    );
    assert.equal(
        await codificado('NUL' + '️'.repeat(300) + 'X.png'),
        '_NUL.png',
    );
    assert.equal(
        await codificado('‍'.repeat(100) + 'CON' + ' '.repeat(300) + 'X.png'),
        '_CON.png',
    );
    assert.equal(await dePagina('CON' + ' '.repeat(300) + 'X.png'), '_CON.png');
    // Desarmar a la salida nunca pasa de 255 bytes, ni con una
    // extension que ya llenaba el segmento ni partiendo unicode.
    const lleno = await codificado(
        'CONIN$' + ' '.repeat(300) + 'X.' + 'a'.repeat(248),
    );
    assert.equal(lleno, '_CONIN$.' + 'a'.repeat(247));
    assert.equal(Buffer.byteLength(lleno), 255);
    const unicode = await codificado(
        'CONIN$' + ' '.repeat(300) + 'X.' + 'á'.repeat(124),
    );
    assert.equal(unicode, '_CONIN$.' + 'á'.repeat(123));
    assert.ok(Buffer.byteLength(unicode) <= 255);
    assert.equal(
        await codificado(
            'CONIN$' +
                ' '.repeat(300) +
                'X.' +
                'a'.repeat(239) +
                ' '.repeat(8) +
                'b',
        ),
        '_CONIN$.' + 'a'.repeat(239),
    );
    // Cercanos que no son dispositivos siguen sin tocar al truncar.
    assert.equal(
        await codificado('COM10' + ' '.repeat(300) + 'X.png'),
        'COM10.png',
    );
    assert.equal(
        await codificado('CONX' + ' '.repeat(300) + 'X.png'),
        'CONX.png',
    );
    assert.equal(
        await codificado('CONIN' + ' '.repeat(300) + 'X.png'),
        'CONIN.png',
    );
});

test('F2: CONIN$/CONOUT$ son dispositivos de Windows', async () => {
    for (const n of [
        'CONIN$',
        'CONOUT$',
        'conin$.png',
        'CONOUT$.txt',
        'ConIn$.txt.png',
        'conout$',
    ]) {
        assert.equal(await codificado(n), `_${n}`, n);
    }
    assert.equal(await codificado('CONIN$   '), '_CONIN$');
    assert.equal(await codificado('CONOUT$...'), '_CONOUT$');
    assert.equal(await dePagina('CONOUT$...'), '_CONOUT$');
    // Ni el que nace al sanear, ni escondido tras joiners, ni el
    // que devuelve la pagina.
    assert.equal(await codificado('C:ONIN$.png'), '_CONIN$.png');
    assert.equal(await codificado('CO‍NOUT$.png'), '_CO‍NOUT$.png');
    assert.equal(await dePagina('CO‍NOUT$.png'), '_CO‍NOUT$.png');
    assert.equal(await dePagina('CONOUT$.png'), '_CONOUT$.png');
    // Cercanos de verdad, sin tocar.
    for (const n of [
        'CONIN.png',
        'CONINX$.png',
        'CONIN$$.png',
        'CONIN$X.png',
        'XCONIN$.png',
        'CONOUT.png',
    ]) {
        assert.equal(await codificado(n), n, n);
    }
});
