'use strict';
// Tests del autor, ronda 11 (2026-12-15): los 6 defectos acreditados
// por el re-automator distinto de las 15:08. Escritos antes del fix,
// sobre el tree b088f09b.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');

async function conDisposiciones(disposiciones, cuerpo) {
    const s = http.createServer((q, r) => {
        r.writeHead(200, {
            'content-type': 'image/png',
            'content-disposition': disposiciones[q.url] || 'attachment',
        });
        r.end('hola');
    });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${s.address().port}`;
    try {
        await cuerpo(
            async (p) => (await MessageMedia.fromUrl(url + p)).filename,
        );
    } finally {
        s.closeAllConnections();
        s.close();
    }
}
const codificado = (nombre) => `filename*=UTF-8''${encodeURIComponent(nombre)}`;

test('fetch: solo selectores de variante no es un nombre', async () => {
    await conDisposiciones(
        {
            '/v.png':
                `attachment; ${codificado('\ufe0f')}; ` +
                'filename*=UTF-8\'\'bueno.png; filename="plano.png"',
            '/w.png': `attachment; ${codificado('\ufe0e\u{e0100}.')}; filename="plano.png"`,
            '/x.png': `attachment; ${codificado('\u200d\ufe0f..')}; filename="plano.png"`,
            '/u.png': `attachment; ${codificado('❤\ufe0f.png')}`,
        },
        async (nombre) => {
            // Los selectores se quedan dentro de un nombre de verdad,
            // pero solos (o con joiners y puntos) no son un nombre ni
            // bloquean el valido posterior, el plano ni la ruta.
            assert.equal(await nombre('/v.png'), 'bueno.png');
            assert.equal(await nombre('/w.png'), 'plano.png');
            assert.equal(await nombre('/x.png'), 'plano.png');
            assert.equal(await nombre('/u.png'), '❤\ufe0f.png');
        },
    );
});

test('fetch: el nombre saneado cabe en un segmento de disco', async () => {
    await conDisposiciones(
        {
            '/a.png': `attachment; ${codificado(`${'á'.repeat(200)}.png`)}`,
            '/b.png': `attachment; ${codificado('a'.repeat(300))}`,
            '/c.png': `attachment; ${codificado(`${'👨\u200d👩\u200d👧'.repeat(30)}.png`)}`,
            '/d.png': `attachment; ${codificado(`a.${'b'.repeat(300)}`)}`,
            '/e.png': `attachment; ${codificado('café.png')}`,
        },
        async (nombre) => {
            // 255 bytes UTF-8 como mucho, sin partir un codepoint y
            // conservando la extension cuando cabe: el saneado promete
            // un segmento escribible, no 404 bytes.
            assert.equal(await nombre('/a.png'), `${'á'.repeat(125)}.png`);
            assert.equal(await nombre('/b.png'), 'a'.repeat(255));
            const emoji = await nombre('/c.png');
            assert.ok(Buffer.byteLength(emoji) <= 255, emoji);
            assert.ok(emoji.endsWith('.png'), emoji);
            assert.doesNotThrow(() => encodeURIComponent(emoji));
            assert.ok(Buffer.byteLength(await nombre('/d.png')) <= 255);
            assert.equal(await nombre('/e.png'), 'café.png');
        },
    );
});

function chunk(tipo, datos) {
    const cab = Buffer.alloc(8);
    cab.write(tipo, 0, 'latin1');
    cab.writeUInt32LE(datos.length, 4);
    return Buffer.concat([cab, datos, Buffer.alloc(datos.length % 2)]);
}
function riff(cuerpo) {
    const cab = Buffer.alloc(12);
    cab.write('RIFF', 0, 'latin1');
    cab.writeUInt32LE(cuerpo.length + 4, 4);
    cab.write('WEBP', 8, 'latin1');
    return Buffer.concat([cab, cuerpo]).toString('base64');
}
const webp = (cuerpo) =>
    Util.formatImageToWebpSticker(
        { mimetype: 'image/webp', data: riff(cuerpo) },
        null,
    );
const VP8L_OK = Buffer.from([0x2f, 0, 0, 0, 0, 0]);
const VP8_OK = Buffer.from([0x50, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0, 0, 0]);
// VP8X de verdad: flags, 3 bytes reservados y lienzo 1x1 (menos uno
// por eje, 24 bits). 0x02 es el flag de animacion, 0x10 el de alfa.
const vp8x = (flags) =>
    chunk('VP8X', Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
const ANIM = chunk('ANIM', Buffer.alloc(6));
const anmf = (...sub) =>
    chunk('ANMF', Buffer.concat([Buffer.alloc(16), ...sub]));
const animado = (...frames) => Buffer.concat([vp8x(0x02), ANIM, ...frames]);

test('Util: la animacion WebP lleva su gramatica extendida', async () => {
    const frame = anmf(chunk('VP8L', VP8L_OK));
    // ANMF solo y VP8X con ANMF sin ANIM no son una animacion; ni
    // ANIM sin frames, ni frames sin el flag de animacion.
    await assert.rejects(webp(frame), /webp/i);
    await assert.rejects(webp(Buffer.concat([vp8x(0x02), frame])), /webp/i);
    await assert.rejects(webp(Buffer.concat([vp8x(0x02), ANIM])), /webp/i);
    await assert.rejects(webp(Buffer.concat([vp8x(0), ANIM, frame])), /webp/i);
    assert.equal((await webp(animado(frame))).mimetype, 'image/webp');
    assert.equal(
        (await webp(animado(frame, anmf(chunk('VP8 ', VP8_OK))))).mimetype,
        'image/webp',
    );
    // ANIM son 6 bytes y VP8X al menos 10; ronda 12: lo reservado
    // y lo futuro de VP8X se ignora, como manda el lector RFC 9649.
    await assert.rejects(
        webp(
            Buffer.concat([vp8x(0x02), chunk('ANIM', Buffer.alloc(4)), frame]),
        ),
        /webp/i,
    );
    await assert.rejects(
        webp(
            Buffer.concat([
                chunk('VP8X', Buffer.alloc(9)),
                chunk('VP8L', VP8L_OK),
            ]),
        ),
        /webp/i,
    );
    assert.equal(
        (await webp(Buffer.concat([vp8x(0x40), chunk('VP8L', VP8L_OK)])))
            .mimetype,
        'image/webp',
    );
});

test('Util: un frame lleva como mucho un alfa y solo con VP8', async () => {
    const alfa = chunk('ALPH', Buffer.from([0, 255]));
    await assert.rejects(
        webp(animado(anmf(alfa, alfa, chunk('VP8 ', VP8_OK)))),
        /webp/i,
    );
    await assert.rejects(
        webp(animado(anmf(alfa, chunk('VP8L', VP8L_OK)))),
        /webp/i,
    );
    await assert.rejects(
        webp(animado(anmf(chunk('VP8 ', VP8_OK), alfa))),
        /webp/i,
    );
    // Ronda 13: el alfa lleva su flag L y el crudo exacto.
    assert.equal(
        (
            await webp(
                Buffer.concat([
                    vp8x(0x12),
                    ANIM,
                    anmf(alfa, chunk('VP8 ', VP8_OK)),
                ]),
            )
        ).mimetype,
        'image/webp',
    );
});

test('Util: orden y flags del contenedor WebP se juzgan', async () => {
    const alfa = chunk('ALPH', Buffer.from([0, 255]));
    // VP8X va primero y una sola vez; su flag de animacion no
    // reconstruye una imagen fija; el alfa de arriba tambien es
    // uno y solo con el bitstream con perdida, antes de el.
    await assert.rejects(
        webp(Buffer.concat([chunk('VP8L', VP8L_OK), vp8x(0)])),
        /webp/i,
    );
    await assert.rejects(
        webp(Buffer.concat([vp8x(0x02), chunk('VP8L', VP8L_OK)])),
        /webp/i,
    );
    await assert.rejects(
        webp(Buffer.concat([vp8x(0), vp8x(0), chunk('VP8L', VP8L_OK)])),
        /webp/i,
    );
    await assert.rejects(
        webp(Buffer.concat([vp8x(0x10), alfa, chunk('VP8L', VP8L_OK)])),
        /webp/i,
    );
    // Ronda 12: los metadatos pueden venir fuera de orden.
    assert.equal(
        (
            await webp(
                Buffer.concat([
                    vp8x(0x08),
                    chunk('EXIF', Buffer.alloc(4)),
                    chunk('VP8L', VP8L_OK),
                ]),
            )
        ).mimetype,
        'image/webp',
    );
    assert.equal(
        (await webp(Buffer.concat([vp8x(0), chunk('VP8L', VP8L_OK)]))).mimetype,
        'image/webp',
    );
    assert.equal(
        (
            await webp(
                Buffer.concat([
                    vp8x(0x18),
                    alfa,
                    chunk('VP8 ', VP8_OK),
                    chunk('EXIF', Buffer.alloc(4)),
                ]),
            )
        ).mimetype,
        'image/webp',
    );
    // El orden de la spec entero y un desconocido al final; sin VP8X, una sola imagen y ningun conocido mas.
    assert.equal(
        (
            await webp(
                Buffer.concat([
                    vp8x(0x2c),
                    chunk('ICCP', Buffer.alloc(4)),
                    chunk('VP8L', VP8L_OK),
                    chunk('EXIF', Buffer.alloc(4)),
                    chunk('XMP ', Buffer.alloc(4)),
                    chunk('ZZZZ', Buffer.alloc(4)),
                ]),
            )
        ).mimetype,
        'image/webp',
    );
    await assert.rejects(
        webp(
            Buffer.concat([
                chunk('VP8L', VP8L_OK),
                chunk('EXIF', Buffer.alloc(4)),
            ]),
        ),
        /webp/i,
    );
});

function sesion(store) {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'r11-ra-'));
    const a = new RemoteAuth({
        clientId: 't11',
        dataPath,
        store,
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = 'RemoteAuth-t11';
    a.userDataDir = path.join(dataPath, 'RemoteAuth-t11');
    fs.mkdirSync(path.join(a.userDataDir, 'Default', 'IndexedDB'), {
        recursive: true,
    });
    return a;
}

test('RemoteAuth: un nombre no UTF-8 no se pierde en silencio', async () => {
    let guardados = 0;
    const a = sesion({ save: async () => guardados++ });
    const dir = path.join(a.userDataDir, 'Default', 'IndexedDB');
    fs.writeFileSync(path.join(dir, 'bueno.db'), 'hola');
    // Byte 0xFF legal en Linux y no representable en el zip: la copia
    // como texto lo omitia sin rojo y el intervalo sobrescribia la
    // sesion buena con una incompleta. Ni fichero ni directorio.
    const malo = Buffer.concat([
        Buffer.from(`${dir}/`),
        Buffer.from([0xff]),
        Buffer.from('.db'),
    ]);
    fs.writeFileSync(malo, 'secreto');
    await assert.rejects(a.storeRemoteSession(), /RemoteAuth/);
    fs.unlinkSync(malo);
    const dirMalo = Buffer.concat([
        Buffer.from(`${dir}/`),
        Buffer.from([0xfe]),
    ]);
    fs.mkdirSync(dirMalo);
    await assert.rejects(a.storeRemoteSession(), /RemoteAuth/);
    fs.rmdirSync(dirMalo);
    assert.equal(guardados, 0);
    assert.equal(
        fs.existsSync(path.join(a.dataPath, 'RemoteAuth-t11.zip')),
        false,
    );
    // U+FFFD de verdad si es UTF-8 y viaja: lo que se rechaza es lo
    // no representable, no un caracter que se le parece.
    fs.writeFileSync(path.join(dir, '\ufffd.db'), 'hola');
    await a.storeRemoteSession();
    assert.equal(guardados, 1);
});
