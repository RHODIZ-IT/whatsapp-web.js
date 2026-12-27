'use strict';

// Ronda 14 (re-automator distinto 16:57, D1-D8): el nombre remoto
// sale escribible en disco tambien en Windows, token y attr-char se
// juzgan por su gramatica y el lector WebP no es mas estricto que
// RFC 9649 con metadatos y ANIM ignorado, ni menos con FourCC y VP8L.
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
const citado = (n) => remoto(`attachment; filename="${n}"`);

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
// Cabecera VP8L de 5 bytes y datos de imagen tras ella (ronda 14).
const vp8l = (n = 6) => {
    const d = Buffer.alloc(n);
    d[0] = 0x2f;
    return chunk('VP8L', d);
};
const vp8x = (flags = 0) => {
    const p = Buffer.alloc(10);
    p[0] = flags;
    return chunk('VP8X', p);
};
const anim = () => chunk('ANIM', Buffer.alloc(6));
const anmf = (subs) =>
    chunk('ANMF', Buffer.concat([Buffer.alloc(16), ...subs]));
const junk = () => chunk('XYZW', Buffer.alloc(2));

test('D1: ningun caracter ilegal en disco sale en el nombre', async () => {
    for (const n of ['a:b.png', 'a?.png', 'a*.png', 'a|b.png', 'a<b>.png']) {
        assert.doesNotMatch(await citado(n), /[<>:"|?*]/, n);
    }
    assert.equal(await citado('a:b.png'), 'ab.png');
    // Solo ilegales y extension no es un nombre ni bloquea al valido.
    assert.equal(
        await remoto('attachment; filename="???.png"; filename=bueno.png'),
        'bueno.png',
    );
    // La ruta sin cabecera se sanea igual fuera de fetchData.
    assert.equal(await remoto(null, 'a:b.png'), 'ab.png');
});

test('D2: los reservados de Windows no salen tal cual', async () => {
    for (const n of ['CON.png', 'nul', 'COM1.txt', 'lpt9.png', 'AUX', 'PRN']) {
        assert.doesNotMatch(
            await citado(n),
            /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i,
            n,
        );
    }
    assert.equal(await citado('CON.png'), '_CON.png');
    assert.equal(await citado('CON.txt.png'), '_CON.txt.png');
    // Ni el que nace al sanear ilegales, ni escondido tras joiners.
    assert.equal(await citado('C:ON.png'), '_CON.png');
    const conJoiners = await remoto(
        `attachment; filename*=UTF-8''${encodeURIComponent(
            '\u200d'.repeat(20) + 'CON.png',
        )}`,
    );
    assert.ok(conJoiners.startsWith('_'), conJoiners);
    assert.equal(await citado('CONX.png'), 'CONX.png');
    assert.equal(await citado('COM0.png'), 'COM0.png');
    assert.equal(await remoto(null, 'NUL.png'), '_NUL.png');
});

test('D3: un token plano que no es tchar no ocupa el sitio', async () => {
    for (const malo of [
        'mal(nombre.png',
        'mal@nombre.png',
        'mal)nombre.png',
        'mal<nombre.png',
        'mal,nombre.png',
        'mal?nombre.png',
        'mal[nombre.png',
    ]) {
        assert.equal(
            await remoto(`attachment; filename=${malo}; filename=bueno.png`),
            'bueno.png',
            malo,
        );
    }
    // El tchar de verdad y la ruta sin comillas de siempre siguen.
    assert.equal(await remoto('attachment; filename=a+b.png'), 'a+b.png');
    assert.equal(
        await remoto('attachment; filename=../../evil.png; foo=bar'),
        'evil.png',
    );
});

test('D4: un filename* con attr-char invalido no ocupa el sitio', async () => {
    for (const malo of [
        "UTF-8''mal(nombre.png",
        "UTF-8''mal*nombre.png",
        "UTF-8''mal?nombre.png",
        "UTF-8''mal@nombre.png",
        "UTF-8'e(s'mal.png",
    ]) {
        assert.equal(
            await remoto(`attachment; filename*=${malo}; filename=bueno.png`),
            'bueno.png',
            malo,
        );
    }
    assert.equal(
        await remoto("attachment; filename*=UTF-8'es'caf%C3%A9.png"),
        'café.png',
    );
});

test('D5: los metadatos pueden venir fuera de orden de verdad', async () => {
    await ok(chunk('EXIF', Buffer.alloc(2)), vp8x(8), vp8l());
    await ok(chunk('XMP ', Buffer.alloc(2)), vp8x(4), vp8l());
    await ok(vp8x(8), vp8l(), junk(), chunk('EXIF', Buffer.alloc(2)));
    // Fuera de orden no es sin flag, repetido ni sin VP8X.
    await mal(chunk('EXIF', Buffer.alloc(2)), vp8x(0), vp8l());
    await mal(
        chunk('EXIF', Buffer.alloc(2)),
        vp8x(8),
        vp8l(),
        chunk('EXIF', Buffer.alloc(2)),
    );
    await mal(chunk('EXIF', Buffer.alloc(2)), vp8l());
    // Un desconocido sigue sin abrir el fichero ni partir la imagen.
    await mal(junk(), vp8x(), vp8l());
    await mal(vp8x(), junk(), vp8l());
});

test('D6: el FourCC es ASCII imprimible, arriba y en ANMF', async () => {
    await mal(vp8x(), vp8l(), chunk('\x00\xffAB', Buffer.alloc(2)));
    await mal(vp8x(), vp8l(), chunk('AB\x7fC', Buffer.alloc(2)));
    await mal(vp8x(), vp8l(), chunk('AB\x1fC', Buffer.alloc(2)));
    await mal(
        vp8x(2),
        anim(),
        anmf([vp8l(), chunk('\xffABC', Buffer.alloc(2))]),
    );
    await ok(vp8x(), vp8l(), chunk('ab z', Buffer.alloc(2)));
});

test('D7: ANIM sin flag se ignora este donde este', async () => {
    await ok(anim(), vp8x(), vp8l());
    await ok(vp8x(), vp8l(), junk(), anim());
    await ok(anim(), vp8x(), anim(), vp8l(), junk(), anim());
    // Con el flag sigue siendo uno y en su sitio.
    await mal(anim(), vp8x(2), anmf([vp8l()]));
    await mal(vp8x(2), anmf([vp8l()]), anim());
});

test('D8: VP8L lleva datos de imagen tras su cabecera', async () => {
    await mal(vp8l(5));
    await mal(vp8x(), vp8l(5));
    await mal(vp8x(2), anim(), anmf([vp8l(5)]));
    await ok(vp8l(6));
    await ok(vp8x(), vp8l(6));
});
