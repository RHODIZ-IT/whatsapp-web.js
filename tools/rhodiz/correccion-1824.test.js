'use strict';

// Ronda 15 (re-automator distinto 18:24, E1-E4): reservados de
// Windows con superindice, idioma de filename* como Language-Tag
// RFC 5646, disposition-type token RFC 6266 y VP8 con particion
// de tokens tras la primera.
const assert = require('node:assert/strict');
const test = require('node:test');
const Util = require('../../src/util/Util');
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

function chunk(tipo, datos) {
    const cab = Buffer.alloc(8);
    cab.write(tipo, 0, 'latin1');
    cab.writeUInt32LE(datos.length, 4);
    return Buffer.concat([
        cab,
        datos,
        datos.length % 2 ? Buffer.from([0]) : Buffer.alloc(0),
    ]);
}
function riff(...chunks) {
    const cuerpo = Buffer.concat(chunks);
    const cab = Buffer.alloc(12);
    cab.write('RIFF', 0, 'latin1');
    cab.writeUInt32LE(cuerpo.length + 4, 4);
    cab.write('WEBP', 8, 'latin1');
    return Buffer.concat([cab, cuerpo]).toString('base64');
}
const webp = (...chunks) =>
    Util.formatImageToWebpSticker(
        { mimetype: 'image/webp', data: riff(...chunks) },
        null,
    );
const ok = async (...chunks) =>
    assert.equal((await webp(...chunks)).mimetype, 'image/webp');
const mal = async (...chunks) => assert.rejects(webp(...chunks), /webp/i);
const vp8x = (flags = 0) => {
    const p = Buffer.alloc(10);
    p[0] = flags;
    return chunk('VP8X', p);
};
const anim = () => chunk('ANIM', Buffer.alloc(6));
const anmf = (subs) =>
    chunk('ANMF', Buffer.concat([Buffer.alloc(16), ...subs]));
function vp8(size, particion) {
    const d = Buffer.alloc(size);
    const tag = 0x10 | (particion << 5);
    d[0] = tag & 255;
    d[1] = (tag >> 8) & 255;
    d[2] = (tag >> 16) & 255;
    d[3] = 0x9d;
    d[4] = 1;
    d[5] = 0x2a;
    d.writeUInt16LE(1, 6);
    d.writeUInt16LE(1, 8);
    return chunk('VP8 ', d);
}

test('E1: los reservados Windows con superindice no salen tal cual', async () => {
    for (const n of [
        'COM¹.png',
        'COM²',
        'COM³.txt',
        'LPT¹.png',
        'lpt²',
        'LPT³.png',
        'com¹.txt.png',
    ]) {
        assert.equal(await codificado(n), `_${n}`, n);
    }
    // Ni el que nace al sanear, ni escondido tras joiners.
    assert.equal(await codificado('C:OM¹.png'), '_COM¹.png');
    assert.ok((await codificado('‍'.repeat(10) + 'LPT².png')).startsWith('_'));
    // Fuera de fetchData tambien: lo que devuelve la pagina se re-sanea.
    const cliente = {
        pupPage: {
            evaluate: async () => ({
                data: Buffer.from('x').toString('base64'),
                mime: 'image/png',
                name: 'COM³.png',
                size: 1,
            }),
        },
    };
    assert.equal(
        (
            await MessageMedia.fromUrl('https://e.test/x.png', {
                client: cliente,
            })
        ).filename,
        '_COM³.png',
    );
    // No reservados: superindice 0/4, COM0 y con sufijo siguen.
    assert.equal(await codificado('COM⁴.png'), 'COM⁴.png');
    assert.equal(await codificado('COM⁰.png'), 'COM⁰.png');
    assert.equal(await codificado('COM0.png'), 'COM0.png');
    assert.equal(await codificado('COM¹X.png'), 'COM¹X.png');
});

test('E2: el idioma de filename* es un Language-Tag RFC 5646', async () => {
    for (const lang of [
        '---',
        '123',
        'e',
        'es--MX',
        'es-',
        '-es',
        'abcdefghi',
        'es-MX-',
        'x',
        'i-',
        'en-a',
        'en-a-a',
        'en-x',
        'i-notexist',
        'en-GB-GB',
        'de-1901-1901',
        'en-a-aaa-a-bbb',
        'es-MX-u',
        'en-abc-def-ghi-jkl',
        'en-12',
        'x-abcdefghi',
        'en-a-abcdefghi',
        'es-1',
        'zh-Hant-Hans',
    ]) {
        assert.equal(
            await remoto(
                `attachment; filename*=UTF-8'${lang}'mal.png; filename=bueno.png`,
            ),
            'bueno.png',
            lang,
        );
    }
    for (const lang of [
        '',
        'es',
        'es-MX',
        'zh-Hant',
        'x-privado',
        'x-a',
        'de-CH-1901',
        'zh-cmn-Hans-CN',
        'es-419',
        'de-DE-u-co-phonebk',
        'az-Arab-x-aze-derbend',
        'en-GB-oed',
        'i-klingon',
        'i-default',
        'sgn-BE-FR',
        'art-lojban',
        'zh-min-nan',
        'cel-gaulish',
        'no-bok',
        'abcd',
        'abcdefgh',
        'und',
        'sl-rozaj-biske-1994',
        'zh-Hant-CN-x-whatever',
        'en-1abc',
        'ES-mx',
    ]) {
        assert.equal(
            await remoto(`attachment; filename*=UTF-8'${lang}'bien.png`),
            'bien.png',
            lang || '(vacio)',
        );
    }
});

test('E3: Content-Disposition exige disposition-type token', async () => {
    for (const cd of [
        'filename=mal.png',
        '; filename=mal.png',
        'foo bar; filename=mal.png',
        '@@@; filename=mal.png',
        'attachment() ; filename=mal.png',
        '"attachment"; filename=mal.png',
        'attachment=1; filename=mal.png',
        'attachment,inline; filename=mal.png',
        'attachment?; filename=mal.png',
        '=attachment; filename=mal.png',
    ]) {
        assert.equal(await remoto(cd), 'ruta.png', cd);
    }
    // El filename* tampoco entra sin tipo.
    assert.equal(await remoto("filename*=UTF-8''mal.png"), 'ruta.png');
    for (const cd of [
        'inline; filename=bien.png',
        'ATTACHMENT; filename=bien.png',
        'attachment ; filename=bien.png',
        'custom-token; filename=bien.png',
        'a+b; filename=bien.png',
        'attachment; foo="; filename=inyectado.png"; filename=bien.png',
    ]) {
        assert.equal(await remoto(cd), 'bien.png', cd);
    }
    assert.equal(await remoto('attachment'), 'ruta.png');
});

test('E4: VP8 lleva particion de tokens tras la primera', async () => {
    await mal(vp8(11, 1));
    await mal(vp8(15, 5));
    await mal(vp8x(0), vp8(15, 5));
    await mal(vp8x(2), anim(), anmf([vp8(11, 1)]));
    // Primera que se sale sigue mal; con tokens, aunque sea un byte, pasa.
    await mal(vp8(12, 3));
    await ok(vp8(12, 1));
    await ok(vp8(16, 5));
    await ok(vp8x(0), vp8(16, 5));
    await ok(vp8x(2), anim(), anmf([vp8(12, 1)]));
});
