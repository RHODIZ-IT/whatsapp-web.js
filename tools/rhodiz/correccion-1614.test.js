'use strict';
// Tests del autor, ronda 12 (2026-12-15): D1-D8 del re-automator
// distinto de las 16:14. Escritos antes del fix, sobre 2fc92e74.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const unzipper = require('unzipper');
const Util = require('../../src/util/Util');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');
const MessageMedia = require('../../src/structures/MessageMedia');

const ZWJ = '\u200d';
async function nombreRemoto(nombre) {
    const anterior = global.fetch;
    global.fetch = async () =>
        new Response('x', {
            headers: {
                'Content-Type': 'image/png',
                'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}`,
            },
        });
    try {
        return (await MessageMedia.fromUrl('https://e.test/a.png')).filename;
    } finally {
        global.fetch = anterior;
    }
}

test('D1: el corte a 255 bytes se re-juzga y conserva un nucleo', async () => {
    const casos = [
        `${ZWJ.repeat(100)}a`,
        `${'\ufe0f'.repeat(100)}a`,
        `${'\u{e0100}'.repeat(80)}a`,
        `.${ZWJ.repeat(100)}a`,
        `..${ZWJ.repeat(100)}a`,
        `${ZWJ.repeat(100)}a.png`,
        `\u{1f600}.${'b'.repeat(252)}`,
        `${'a'.repeat(254)} ${'b'.repeat(10)}`,
        `${'a'.repeat(254)}.${'b'.repeat(300)}`,
    ];
    for (const caso of casos) {
        const n = await nombreRemoto(caso);
        assert.ok(n && n !== '.' && n !== '..', JSON.stringify(n));
        assert.ok(Buffer.byteLength(n) <= 255, n);
        assert.equal(n, n.trim(), JSON.stringify(n));
        assert.ok(!/[.\u200c\u200d\p{Variation_Selector}]$/u.test(n), n);
        assert.ok(
            !n.startsWith('.') ||
                /[^\u200c\u200d\p{Variation_Selector}.]/u.test(
                    n.slice(0, n.lastIndexOf('.')),
                ) ||
                n.lastIndexOf('.') === 0,
            `solo extension: ${n}`,
        );
    }
    assert.equal(await nombreRemoto(`${ZWJ.repeat(100)}a.png`), 'a.png');
});

function chunk(tipo, datos, padding = 0) {
    const cab = Buffer.alloc(8);
    cab.write(tipo, 0, 'latin1');
    cab.writeUInt32LE(datos.length, 4);
    return Buffer.concat([
        cab,
        datos,
        datos.length % 2 ? Buffer.from([padding]) : Buffer.alloc(0),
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
const vp8l = () => chunk('VP8L', Buffer.from([0x2f, 0, 0, 0, 0, 0]));
const vp8 = () =>
    chunk(
        'VP8 ',
        Buffer.from([0x50, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0, 0, 0]),
    );
const vp8x = (flags = 0, ancho = 0, alto = 0, extra = 0, reservado = 0) => {
    const p = Buffer.alloc(10 + extra);
    p[0] = flags;
    p[1] = reservado;
    p.writeUIntLE(ancho, 4, 3);
    p.writeUIntLE(alto, 7, 3);
    return chunk('VP8X', p);
};
const anim = () => chunk('ANIM', Buffer.alloc(6));
const anmf = (subs, cabecera = Buffer.alloc(16)) =>
    chunk('ANMF', Buffer.concat([cabecera, ...subs]));
const alph = (cabecera = 0, datos = [255]) =>
    chunk('ALPH', Buffer.from([cabecera, ...datos]));
const junk = () => chunk('JUNK', Buffer.from('xy'));

test('D2: desconocidos solo al final y ningun conocido ajeno en ANMF', async () => {
    await ok(vp8x(), vp8l(), junk());
    await ok(vp8x(2), anim(), anmf([vp8l(), junk()]));
    for (const caso of [
        [junk(), vp8x(), vp8l()],
        [vp8x(), junk(), vp8l()],
        [junk(), vp8l()],
        [vp8x(2), anim(), anmf([junk(), vp8l()])],
        [vp8x(2), anim(), anmf([chunk('EXIF', Buffer.alloc(2)), vp8l()])],
        [vp8x(2), anim(), anmf([vp8x(), vp8l()])],
        [vp8x(2), anim(), anmf([vp8l(), chunk('ICCP', Buffer.alloc(2))])],
        [vp8x(2), anim(), anmf([anmf([vp8l()]), vp8l()])],
        [
            vp8x(2),
            anim(),
            anmf([vp8l(), junk(), chunk('EXIF', Buffer.alloc(2))]),
        ],
    ]) {
        await mal(...caso);
    }
});

test('D3: el padding RIFF es cero arriba y dentro de ANMF', async () => {
    const malo = chunk('VP8L', Buffer.from([0x2f, 0, 0, 0, 0]), 0xff);
    await mal(malo);
    await mal(vp8x(2), anim(), anmf([malo]));
    await mal(vp8x(), vp8l(), chunk('JUNK', Buffer.from('x'), 1));
});

test('D4: lienzo y rectangulo del frame caben segun RFC 9649', async () => {
    // Ronda 13: lienzo enorme con frame chico; la fija cruza
    // dimensiones con su bitstream.
    await ok(vp8x(2, 0xffffff, 254), anim(), anmf([vp8l()]));
    await mal(vp8x(0, 0xffffff, 255), vp8l());
    await mal(vp8x(0, 0xffffff, 0xffffff), vp8l());
    const justo = Buffer.alloc(16);
    justo.writeUIntLE(1, 0, 3);
    justo.writeUIntLE(1, 3, 3);
    await ok(vp8x(2, 2, 2), anim(), anmf([vp8l()], justo));
    for (const [campo, valor] of [
        [0, 100],
        [3, 100],
        [6, 500],
        [9, 500],
    ]) {
        const cab = Buffer.alloc(16);
        cab.writeUIntLE(valor, campo, 3);
        await mal(vp8x(2), anim(), anmf([vp8l()], cab));
    }
});

test('D5: ALPH lleva compresion definida y bitstream', async () => {
    await ok(vp8x(0x10), alph(1), vp8());
    await mal(vp8x(0x10), alph(2), vp8());
    await mal(vp8x(0x10), alph(3), vp8());
    await mal(vp8x(0x10), alph(0, []), vp8());
    await mal(vp8x(2), anim(), anmf([alph(2), vp8()]));
});

test('D6: lector RFC 9649 sin falsos rechazos', async () => {
    await ok(vp8x(0x08), chunk('EXIF', Buffer.alloc(2)), vp8l());
    await ok(
        vp8x(0x0c),
        vp8l(),
        chunk('XMP ', Buffer.alloc(2)),
        chunk('EXIF', Buffer.alloc(2)),
    );
    await ok(vp8x(0), anim(), vp8l());
    await ok(vp8x(0, 0, 0, 2), vp8l());
    await ok(vp8x(0xc1, 0, 0, 0, 1), vp8l());
});

function sesion() {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'r12-ra-'));
    const a = new RemoteAuth({
        clientId: 't12',
        dataPath,
        store: { save: async () => {} },
        backupSyncIntervalMs: 60000,
    });
    a.sessionName = 'RemoteAuth-t12';
    a.userDataDir = path.join(dataPath, 'RemoteAuth-t12');
    const dir = path.join(a.userDataDir, 'Default', 'IndexedDB');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'bueno.db'), 'datos');
    return { a, dir };
}
const bytesEn = (dir, bytes) =>
    Buffer.concat([Buffer.from(`${dir}/`), Buffer.from(bytes)]);
async function entradas(a) {
    const zip = await a.compressSession();
    return (await unzipper.Open.file(zip)).files.map((f) => f.path);
}

test('D7: un BOM inicial es parte del nombre y viaja', async () => {
    let s = sesion();
    fs.writeFileSync(
        bytesEn(s.dir, [0xef, 0xbb, 0xbf, 0x78, 0x2e, 0x64, 0x62]),
        'secreto',
    );
    assert.ok((await entradas(s.a)).some((n) => n.includes('\ufeffx.db')));
    s = sesion();
    fs.writeFileSync(bytesEn(s.dir, [0xef, 0xbb, 0xbf]), 'solo');
    assert.ok((await entradas(s.a)).some((n) => n.endsWith('/\ufeff')));
});

test('D8: un symlink no UTF-8 se omite sin tumbar el backup', async () => {
    const s = sesion();
    fs.symlinkSync('/etc/hostname', bytesEn(s.dir, [0xff, 0x6c]));
    const nombres = await entradas(s.a);
    assert.ok(nombres.some((n) => n.includes('bueno.db')));
});
