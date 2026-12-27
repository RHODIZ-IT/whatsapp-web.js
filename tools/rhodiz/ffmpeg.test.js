'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Util = require('../../src/util/Util');

// Synthetic ffmpeg: records argv and stdin, then runs `body`. No real
// ffmpeg, no shell and no network are needed to prove the contract that
// fluent-ffmpeg used to build.
function fakeFfmpeg(body) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-ffmpeg-'));
    const record = path.join(dir, 'record.json');
    const bin = path.join(dir, 'ffmpeg');
    const code =
        '#!' +
        process.execPath +
        '\n' +
        "const fs = require('fs'); const chunks = [];\n" +
        "process.stdin.on('data', (c) => chunks.push(c));\n" +
        "process.stdin.on('end', () => {\n" +
        '    fs.writeFileSync(' +
        JSON.stringify(record) +
        ', JSON.stringify({ args: process.argv.slice(2), ' +
        "stdin: Buffer.concat(chunks).toString('base64') }));\n" +
        '    ' +
        body +
        '\n});\n';
    fs.writeFileSync(bin, code);
    fs.chmodSync(bin, 0o755);
    return { bin, record, dir };
}

const OK =
    "fs.writeFileSync(process.argv[process.argv.length - 1], Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'));";
const FILTER =
    "scale='iw*min(300/iw,300/ih)':'ih*min(300/iw,300/ih)',format=rgba," +
    "pad=300:300:'(300-iw)/2':'(300-ih)/2':'#00000000',setsar=1,fps=10";

test('video a webp: mismo contrato de argumentos, sin shell', async () => {
    const fake = fakeFfmpeg(OK);
    Util.setFfmpegPath(fake.bin);
    try {
        const raw = Buffer.from('fake-video-bytes');
        const out = await Util.formatVideoToWebpSticker({
            mimetype: 'video/mp4',
            data: 'data:video/mp4;base64,' + raw.toString('base64'),
            filename: 'clip.mp4',
        });
        assert.deepEqual(out, {
            mimetype: 'image/webp',
            data: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
            filename: 'clip.mp4',
        });
        const rec = JSON.parse(fs.readFileSync(fake.record, 'utf8'));
        assert.equal(rec.stdin, raw.toString('base64'));
        assert.deepEqual(rec.args.slice(0, -1), [
            '-f',
            'mp4',
            '-i',
            'pipe:0',
            '-y',
            '-vcodec',
            'libwebp',
            '-vf',
            FILTER,
            '-loop',
            '0',
            '-ss',
            '00:00:00.0',
            '-t',
            '00:00:05.0',
            '-preset',
            'default',
            '-an',
            '-vsync',
            '0',
            '-s',
            '512:512',
            '-f',
            'webp',
        ]);
        const tempFile = rec.args[rec.args.length - 1];
        assert.equal(path.basename(tempFile), 'sticker.webp');
        assert.equal(fs.existsSync(path.dirname(tempFile)), false);
    } finally {
        Util.setFfmpegPath('ffmpeg');
        fs.rmSync(fake.dir, { recursive: true, force: true });
    }
});

test('mimetype con parametros usa solo el formato', async () => {
    const fake = fakeFfmpeg(OK);
    Util.setFfmpegPath(fake.bin);
    try {
        await Util.formatVideoToWebpSticker({
            mimetype: 'video/webm; codecs=vp9',
            data: Buffer.from('x').toString('base64'),
            filename: 'a.webm',
        });
        const rec = JSON.parse(fs.readFileSync(fake.record, 'utf8'));
        assert.deepEqual(rec.args.slice(0, 4), ['-f', 'webm', '-i', 'pipe:0']);
    } finally {
        Util.setFfmpegPath('ffmpeg');
        fs.rmSync(fake.dir, { recursive: true, force: true });
    }
});

test('ffmpeg que falla rechaza con codigo y stderr, y limpia', async () => {
    const fake = fakeFfmpeg(
        "console.error('fake ffmpeg boom'); process.exit(3);",
    );
    Util.setFfmpegPath(fake.bin);
    try {
        await assert.rejects(
            Util.formatVideoToWebpSticker({
                mimetype: 'video/mp4',
                data: Buffer.from('x').toString('base64'),
                filename: 'a.mp4',
            }),
            /ffmpeg exited with code 3: fake ffmpeg boom/,
        );
        const rec = JSON.parse(fs.readFileSync(fake.record, 'utf8'));
        assert.equal(
            fs.existsSync(path.dirname(rec.args[rec.args.length - 1])),
            false,
        );
    } finally {
        Util.setFfmpegPath('ffmpeg');
        fs.rmSync(fake.dir, { recursive: true, force: true });
    }
});

test('formatos inyectables y no-video se rechazan antes de spawn', async () => {
    for (const mimetype of [
        'video/-i',
        'video/mp4$(id)',
        'video/..%2fetc',
        'video/',
        'video',
    ]) {
        await assert.rejects(
            Util.formatVideoToWebpSticker({
                mimetype,
                data: '',
                filename: 'a',
            }),
            /Invalid video format/,
            mimetype,
        );
    }
    await assert.rejects(
        Util.formatVideoToWebpSticker({
            mimetype: 'image/png',
            data: '',
            filename: 'a.png',
        }),
        /media is not a video/,
    );
});

test('binario ausente y ruta invalida fallan cerrado', async () => {
    assert.throws(() => Util.setFfmpegPath(''), TypeError);
    assert.throws(() => Util.setFfmpegPath(undefined), TypeError);
    Util.setFfmpegPath('/no/existe/ffmpeg-rhodiz');
    try {
        await assert.rejects(
            Util.formatVideoToWebpSticker({
                mimetype: 'video/mp4',
                data: Buffer.from('x').toString('base64'),
                filename: 'a.mp4',
            }),
            /ENOENT/,
        );
    } finally {
        Util.setFfmpegPath('ffmpeg');
    }
});
