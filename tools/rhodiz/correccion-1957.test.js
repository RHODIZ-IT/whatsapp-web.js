'use strict';

// Ronda 17 (re-automator distinto 19:57, G1-G2): un prefijo sin
// base de joiners, selectores o espacios no consume el segmento:
// el nucleo visible se conserva, un dispositivo sale desarmado con
// su nombre y ningun nombre sale con espacios iniciales.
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
const ZWJ = '‍';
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

test('G1: el prefijo invisible no se come un dispositivo', async () => {
    // Las sondas exactas del re-automator.
    assert.equal(await codificado(ZWJ.repeat(84) + 'CON.png'), '_CON.png');
    assert.equal(await codificado(ZWJ.repeat(200) + 'CON'), '_CON');
    // Cada dispositivo, con y sin extension, en el borde del corte
    // y muy pasado de el.
    for (const d of DISPOSITIVOS) {
        assert.equal(
            await codificado(ZWJ.repeat(84) + `${d}.png`),
            `_${d}.png`,
            d,
        );
        assert.equal(await codificado(ZWJ.repeat(200) + d), `_${d}`, d);
        assert.equal(
            await codificado(ZWJ.repeat(84) + d.toLowerCase() + '.txt'),
            `_${d.toLowerCase()}.txt`,
            d,
        );
    }
    // ZWNJ, selectores y prefijos mezclados tampoco tienen base, ni
    // en lo que devuelve la pagina.
    assert.equal(await codificado('‌'.repeat(84) + 'NUL.png'), '_NUL.png');
    assert.equal(await codificado('️'.repeat(84) + 'AUX.png'), '_AUX.png');
    assert.equal(await codificado('‍‌️ '.repeat(60) + 'COM1.png'), '_COM1.png');
    assert.equal(await dePagina(ZWJ.repeat(84) + 'CON.png'), '_CON.png');
    // Un nombre corriente tras el prefijo se conserva entero, y los
    // joiners dentro de un nombre de verdad siguen.
    assert.equal(await codificado(ZWJ.repeat(200) + 'foto.png'), 'foto.png');
    assert.equal(await codificado('a‍b.png'), 'a‍b.png');
    assert.equal(await codificado('❤️.png'), '❤️.png');
});

test('G2: ningun nombre sale con espacios iniciales', async () => {
    // La sonda exacta del re-automator, por cabecera y por pagina.
    assert.equal(
        await codificado(ZWJ.repeat(84) + ' '.repeat(10) + 'foto.png'),
        'foto.png',
    );
    assert.equal(
        await dePagina(ZWJ.repeat(84) + ' '.repeat(10) + 'foto.png'),
        'foto.png',
    );
    // Corto y largo, espacios e invisibles en cualquier orden: lo
    // devuelto es lo que Windows escribiria, sin pelar nada.
    for (const n of [
        ZWJ + '   foto.png',
        '   ' + ZWJ.repeat(84) + '   foto.png',
        ZWJ.repeat(84) + ' '.repeat(10) + ZWJ.repeat(84) + '  foto.png',
        '️'.repeat(84) + '  '.repeat(10) + 'foto.png',
        ZWJ.repeat(84) + ' '.repeat(300) + 'foto.png',
    ]) {
        const salida = await codificado(n);
        assert.equal(salida, 'foto.png', JSON.stringify(n));
        assert.equal(salida, salida.trim());
    }
    // Los espacios dentro del nombre son del nombre.
    assert.equal(
        await codificado(ZWJ.repeat(84) + '  mi foto.png'),
        'mi foto.png',
    );
});
