'use strict';

// Ronda 13 (re-automator distinto 16:31, D1-D8): los nombres cortos
// se re-juzgan igual que los cortados, los flags y dimensiones WebP
// se cruzan de verdad y un parametro mal formado no ocupa el sitio
// del valido.
const assert = require('node:assert/strict');
const test = require('node:test');
const Util = require('../../src/util/Util');
const MessageMedia = require('../../src/structures/MessageMedia');

const ZWJ = '\u200d';
async function remoto(cd) {
    const anterior = global.fetch;
    global.fetch = async () =>
        new Response('x', {
            headers: {
                'Content-Type': 'image/png',
                'Content-Disposition': cd,
            },
        });
    try {
        return (await MessageMedia.fromUrl('https://e.test/ruta.png')).filename;
    } finally {
        global.fetch = anterior;
    }
}
const nombre = (n) =>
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
function vp8l(ancho = 1, alto = 1, alfa = 0) {
    const d = Buffer.alloc(6);
    d[0] = 0x2f;
    d.writeUInt32LE(((ancho - 1) | ((alto - 1) << 14) | (alfa << 28)) >>> 0, 1);
    return chunk('VP8L', d);
}
function vp8(ancho = 1, alto = 1, muestra = 1) {
    const d = Buffer.alloc(13); // + tokens (ronda 15)
    d[0] = (2 << 5) | (muestra << 4);
    d.set([0x9d, 0x01, 0x2a], 3);
    d.writeUInt16LE(ancho, 6);
    d.writeUInt16LE(alto, 8);
    return chunk('VP8 ', d);
}
function vp8x(flags = 0, ancho = 1, alto = 1) {
    const p = Buffer.alloc(10);
    p[0] = flags;
    p.writeUIntLE(ancho - 1, 4, 3);
    p.writeUIntLE(alto - 1, 7, 3);
    return chunk('VP8X', p);
}
const anim = (n = 6) => chunk('ANIM', Buffer.alloc(n));
function anmf(subs, ancho = 1, alto = 1) {
    const cab = Buffer.alloc(16);
    cab.writeUIntLE(ancho - 1, 6, 3);
    cab.writeUIntLE(alto - 1, 9, 3);
    return chunk('ANMF', Buffer.concat([cab, ...subs]));
}
const alph = (cabecera = 0, n = 1) =>
    chunk(
        'ALPH',
        Buffer.concat([Buffer.from([cabecera]), Buffer.alloc(n, 255)]),
    );

test('D1: un nombre corto se re-juzga igual que uno cortado', async () => {
    for (const s of ['.png', '..png', '...', '. .png', '..a']) {
        assert.equal(await nombre(s), 'ruta.png', JSON.stringify(s));
    }
    assert.equal(await nombre('a.'), 'a');
    assert.equal(await nombre('a' + ZWJ), 'a');
    assert.equal(await nombre('a.png.'), 'a.png');
    assert.equal(await nombre('cafe.png'), 'cafe.png');
    assert.equal(
        await remoto("attachment; filename*=UTF-8''.png; filename=bueno.png"),
        'bueno.png',
    );
    assert.equal(
        await remoto('attachment; filename="..."; filename=bueno.png'),
        'bueno.png',
    );
    // Y la ruta sin cabecera se juzga igual fuera de fetchData.
    const anterior = global.fetch;
    global.fetch = async () =>
        new Response('x', { headers: { 'Content-Type': 'image/png' } });
    try {
        assert.equal(
            (
                await MessageMedia.fromUrl('https://e.test/.png', {
                    unsafeMime: true,
                })
            ).filename,
            'file',
        );
        assert.equal(
            (
                await MessageMedia.fromUrl('https://e.test/a.', {
                    unsafeMime: true,
                })
            ).filename,
            'a',
        );
    } finally {
        global.fetch = anterior;
    }
});

test('D2: los flags de VP8X se cruzan con los chunks', async () => {
    await ok(vp8x(0x20), chunk('ICCP', Buffer.alloc(2)), vp8l());
    await ok(vp8x(0x10), alph(), vp8());
    await ok(vp8x(0x10), vp8l(1, 1, 1));
    await ok(
        vp8x(0x0c),
        vp8l(),
        chunk('EXIF', Buffer.alloc(2)),
        chunk('XMP ', Buffer.alloc(2)),
    );
    await ok(vp8x(0x12), anim(), anmf([alph(), vp8()]));
    await mal(vp8x(0), chunk('ICCP', Buffer.alloc(2)), vp8l());
    await mal(vp8x(0x20), vp8l());
    await mal(vp8x(0), vp8l(), chunk('EXIF', Buffer.alloc(2)));
    await mal(vp8x(8), vp8l());
    await mal(vp8x(0), vp8l(), chunk('XMP ', Buffer.alloc(2)));
    await mal(vp8x(4), vp8l());
    await mal(vp8x(0), alph(), vp8());
    await mal(vp8x(0x10), vp8());
    await mal(vp8x(0), vp8l(1, 1, 1));
    await mal(vp8x(0x10), vp8l());
    await mal(vp8x(2), anim(), anmf([alph(), vp8()]));
    await mal(vp8x(0x12), anim(), anmf([vp8l()]));
    await mal(vp8x(2), anim(), anmf([vp8l(1, 1, 1)]));
});

test('D3: ALPH crudo exacto y P definido', async () => {
    await ok(vp8x(0x10, 10, 10), alph(0, 100), vp8(10, 10));
    await ok(vp8x(0x10), alph(0x10, 1), vp8());
    await mal(vp8x(0x10, 10, 10), alph(0, 1), vp8(10, 10));
    await mal(vp8x(0x10, 10, 10), alph(0, 101), vp8(10, 10));
    await mal(vp8x(0x10, 10, 10), alph(0, 99), vp8(10, 10));
    await mal(
        vp8x(0x12, 10, 10),
        anim(),
        anmf([alph(0, 1), vp8(10, 10)], 10, 10),
    );
    await mal(vp8x(0x10), alph(0x20, 1), vp8());
    await mal(vp8x(0x10), alph(0x30, 1), vp8());
});

test('D4: dimensiones del bitstream contra lienzo y frame', async () => {
    await ok(vp8x(0, 10, 7), vp8l(10, 7));
    await ok(vp8x(0, 10, 7), vp8(10, 7));
    await ok(vp8x(2, 10, 10), anim(), anmf([vp8l(3, 2)], 3, 2));
    await mal(vp8x(0, 100, 100), vp8l(1, 1));
    await mal(vp8x(0, 1, 1), vp8(10, 10));
    await mal(vp8x(0, 10, 7), vp8l(10, 8));
    await mal(vp8x(0, 10, 7), vp8(9, 7));
    await mal(vp8x(2, 10, 10), anim(), anmf([vp8l(10, 10)], 1, 1));
    await mal(vp8x(2, 10, 10), anim(), anmf([vp8(1, 1)], 10, 10));
});

test('D5: ANIM sin flag se ignora este donde este', async () => {
    await ok(vp8x(), anim(), vp8l());
    await ok(vp8x(), vp8l(), anim());
    await ok(vp8x(), anim(), anim(), vp8l());
    await ok(vp8x(), vp8l(), anim(4), anim());
    await mal(vp8x(2), anim(), anim(), anmf([vp8l()]));
});

test('D6: VP8 sin show_frame no es imagen', async () => {
    await ok(vp8(1, 1, 1));
    await mal(vp8(1, 1, 0));
    await mal(vp8x(), vp8(1, 1, 0));
    await mal(vp8x(2), anim(), anmf([vp8(1, 1, 0)]));
});

test('D7: ICCP, EXIF y XMP llevan bytes', async () => {
    await mal(vp8x(0x20), chunk('ICCP', Buffer.alloc(0)), vp8l());
    await mal(vp8x(8), vp8l(), chunk('EXIF', Buffer.alloc(0)));
    await mal(vp8x(4), vp8l(), chunk('XMP ', Buffer.alloc(0)));
});

test('D8: un filename mal formado no ocupa el sitio del valido', async () => {
    assert.equal(
        await remoto('attachment; filename="mal nombre.png"'),
        'mal nombre.png',
    );
    assert.equal(
        await remoto('attachment; filename=../../evil.png; foo=bar'),
        'evil.png',
    );
    assert.equal(
        await remoto(
            'attachment; filename="mal.png"basura; filename=bueno.png',
        ),
        'bueno.png',
    );
    assert.equal(
        await remoto('attachment; filename=mal nombre.png; filename=bueno.png'),
        'bueno.png',
    );
    assert.equal(
        await remoto(
            "attachment; filename*=UTF-8''mal nombre.png; filename=bueno.png",
        ),
        'bueno.png',
    );
    assert.equal(
        await remoto(
            'attachment; filename*="UTF-8\'\'mal.png"basura; filename=bueno.png',
        ),
        'bueno.png',
    );
});
