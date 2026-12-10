'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

const Util = require('../src/util/Util');

function hasBinary(name) {
    try {
        const res = childProcess.spawnSync(name, ['-version'], {
            stdio: 'ignore',
        });
        return !res.error && res.status === 0;
    } catch {
        return false;
    }
}

function rmrf(p) {
    fs.rmSync(p, { recursive: true, force: true });
}

describe('Util.formatVideoToWebpSticker (ffmpeg)', function () {
    afterEach(function () {
        Util.setFfmpegPath('ffmpeg');
    });

    it('does not depend on fluent-ffmpeg', function () {
        const pkgPath = path.join(__dirname, '..', 'package.json');
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        for (const field of [
            'dependencies',
            'optionalDependencies',
            'devDependencies',
        ]) {
            if (pkg[field]) {
                assert.strictEqual(pkg[field]['fluent-ffmpeg'], undefined);
            }
        }
        const utilPath = path.join(__dirname, '..', 'src', 'util', 'Util.js');
        const src = fs.readFileSync(utilPath, 'utf8');
        assert.ok(!src.includes("require('fluent-ffmpeg')"));
        assert.ok(!src.includes('require("fluent-ffmpeg")'));
    });

    it('converts a synthetic webm video to 512x512 webp', async function () {
        this.timeout(30000);
        if (!hasBinary('ffmpeg')) {
            this.skip();
        }
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ffmpeg-e2e-'));
        try {
            const srcWebm = path.join(dir, 'src.webm');
            const gen = childProcess.spawnSync(
                'ffmpeg',
                [
                    '-y',
                    '-f',
                    'lavfi',
                    '-i',
                    'testsrc=size=320x240:rate=10:duration=1',
                    '-c:v',
                    'libvpx',
                    '-pix_fmt',
                    'yuv420p',
                    srcWebm,
                ],
                { stdio: 'ignore' },
            );
            assert.strictEqual(gen.status, 0);
            const data = fs.readFileSync(srcWebm).toString('base64');
            const res = await Util.formatVideoToWebpSticker({
                mimetype: 'video/webm',
                data: data,
                filename: 'input.webm',
            });
            assert.strictEqual(res.mimetype, 'image/webp');
            assert.strictEqual(res.filename, 'input.webm');
            const buf = Buffer.from(res.data, 'base64');
            assert.strictEqual(buf.subarray(0, 4).toString('ascii'), 'RIFF');
            assert.strictEqual(buf.subarray(8, 12).toString('ascii'), 'WEBP');
            // Animated WebP: ffprobe reports 0x0, so read the VP8X
            // canvas (24-bit little-endian, stored minus one).
            assert.strictEqual(buf.subarray(12, 16).toString('ascii'), 'VP8X');
            assert.strictEqual(1 + buf.readUIntLE(24, 3), 512);
            assert.strictEqual(1 + buf.readUIntLE(27, 3), 512);
        } finally {
            rmrf(dir);
        }
    });

    it('rejects invalid video format without spawning', async function () {
        const fake = path.join(path.sep, 'nonexistent-ffmpeg-no-spawn');
        Util.setFfmpegPath(fake);
        try {
            await assert.rejects(
                Util.formatVideoToWebpSticker({
                    mimetype: 'video/-i',
                    data: Buffer.from('hi').toString('base64'),
                    filename: 'x.mp4',
                }),
                /invalid video format/,
            );
        } finally {
            Util.setFfmpegPath('ffmpeg');
        }
    });

    it('respects setFfmpegPath and leaks no temp file', async function () {
        const outer = os.tmpdir();
        const isolated = fs.mkdtempSync(path.join(outer, 'ffmpeg-tmpdir-'));
        const orig = process.env.TMPDIR;
        const fake = path.join(path.sep, 'nonexistent-ffmpeg-util-bin');
        Util.setFfmpegPath(fake);
        process.env.TMPDIR = isolated;
        try {
            await assert.rejects(
                Util.formatVideoToWebpSticker({
                    mimetype: 'video/webm',
                    data: Buffer.from([0, 1, 2, 3]).toString('base64'),
                    filename: 'a.webm',
                }),
            );
            assert.deepStrictEqual(fs.readdirSync(isolated), []);
        } finally {
            if (orig === undefined) {
                delete process.env.TMPDIR;
            } else {
                process.env.TMPDIR = orig;
            }
            Util.setFfmpegPath('ffmpeg');
            rmrf(isolated);
        }
    });

    it('rejects garbage video data with ffmpeg error', async function () {
        this.timeout(30000);
        if (!hasBinary('ffmpeg')) {
            this.skip();
        }
        await assert.rejects(
            Util.formatVideoToWebpSticker({
                mimetype: 'video/webm',
                data: Buffer.from('this is not a video').toString('base64'),
                filename: 'garbage.webm',
            }),
            /ffmpeg exited/,
        );
    });
});
