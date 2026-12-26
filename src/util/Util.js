'use strict';

const path = require('path');
const { tmpdir } = require('os');
const { spawn } = require('child_process');
const webp = require('node-webpmux');
const fs = require('fs').promises;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// fluent-ffmpeg was deprecated upstream; ffmpeg is invoked directly
// with spawn (no shell) using the same argument contract it built.
let ffmpegPath = 'ffmpeg';

// Real video containers only, mapped to the ffmpeg demuxer name. The
// caller-controlled mimetype never reaches `-f` as-is: demuxers such as
// hls/concat/lavfi (which can read other inputs) are not video containers
// and are rejected.
const VIDEO_FORMATS = new Map([
    ['video/mp4', 'mp4'],
    ['video/webm', 'webm'],
    ['video/quicktime', 'mov'],
    ['video/x-matroska', 'matroska'],
    ['video/x-msvideo', 'avi'],
    ['video/avi', 'avi'],
    ['video/mpeg', 'mpeg'],
    ['video/mp2t', 'mpegts'],
    ['video/ogg', 'ogg'],
    ['video/3gpp', '3gp'],
    ['video/3gpp2', '3gp'],
    ['video/x-flv', 'flv'],
    ['video/x-ms-wmv', 'asf'],
    ['video/x-ms-asf', 'asf'],
]);
const FFMPEG_TIMEOUT_MS = 30000;
// Hard cap: a caller value past this (2^31 included) is clamped, never
// handed to setTimeout raw, where it overflows to 1 ms with a
// TimeoutOverflowWarning.
const MAX_TIMEOUT_MS = 300000;
const IMAGE_MIMETYPE = /^image\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

// Exact mimetype without parameters, or '' for anything else. No
// substring tests anywhere: text/image-webp is not an image.
// OWS de HTTP incluido: ' video/mp4 ; codecs="avc1"' es legal.
const mimetypeOf = (media) =>
    typeof media.mimetype === 'string'
        ? media.mimetype.split(';')[0].trim().toLowerCase()
        : '';

// Contenedor WebP de verdad, no solo el magic de 12 bytes: tamano RIFF
// exacto, chunks que caben y caminan hasta el final (con su padding) y
// al menos un chunk de imagen con datos (VP8 / VP8L, o ANMF animado).
// Es validacion de contenedor, no un decodificador.
const IMAGE_CHUNKS = { 'VP8 ': 10, VP8L: 5, ANMF: 16 };
const isWebp = (bytes) => {
    if (
        bytes.length < 20 ||
        bytes.toString('latin1', 0, 4) !== 'RIFF' ||
        bytes.toString('latin1', 8, 12) !== 'WEBP' ||
        bytes.readUInt32LE(4) !== bytes.length - 8
    ) {
        return false;
    }
    let offset = 12;
    let image = false;
    while (offset < bytes.length) {
        if (offset + 8 > bytes.length) return false;
        const type = bytes.toString('latin1', offset, offset + 4);
        const size = bytes.readUInt32LE(offset + 4);
        const end = offset + 8 + size;
        if (end > bytes.length) return false;
        if (size >= (IMAGE_CHUNKS[type] || Infinity)) image = true;
        offset = end + (size % 2);
    }
    // Exacto (ronda 5): un chunk impar final sin su byte de padding
    // dejaba offset en length + 1 y pasaba; la spec RIFF/WebP exige
    // el padding y los chunks caminan hasta el final, ni mas ni menos.
    return image && offset === bytes.length;
};

// Un solo sitio valida y normaliza un webp: mimetype exacto, data-URI
// pelado una vez y contenedor real, o null. Lo que sale lleva base64
// pelado y 'image/webp', sin mutar lo que entro; asi la salida de la
// pagina se juzga igual que la de ffmpeg y los metadatos de
// node-webpmux nunca reciben un prefijo data: (ronda 4).
const normalizedWebp = (media) => {
    if (
        !media ||
        typeof media !== 'object' ||
        mimetypeOf(media) !== 'image/webp'
    ) {
        return null;
    }
    const bytes = Buffer.from(
        String(media.data || '').replace(/^data:[^,]*,/i, ''),
        'base64',
    );
    return isWebp(bytes)
        ? { ...media, mimetype: 'image/webp', data: bytes.toString('base64') }
        : null;
};

/**
 * Utility methods
 */
class Util {
    constructor() {
        throw new Error(
            `The ${this.constructor.name} class may not be instantiated.`,
        );
    }

    static generateHash(length) {
        var result = '';
        var characters =
            'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        var charactersLength = characters.length;
        for (var i = 0; i < length; i++) {
            result += characters.charAt(
                Math.floor(Math.random() * charactersLength),
            );
        }
        return result;
    }

    /**
     * Sets default properties on an object that aren't already specified.
     * @param {Object} def Default properties
     * @param {Object} given Object to assign defaults to
     * @returns {Object}
     * @private
     */
    static mergeDefault(def, given) {
        if (!given) return def;
        for (const key in def) {
            if (!has(given, key) || given[key] === undefined) {
                given[key] = def[key];
            } else if (given[key] === Object(given[key])) {
                given[key] = Util.mergeDefault(def[key], given[key]);
            }
        }

        return given;
    }

    /**
     * Formats a image to webp
     * @param {MessageMedia} media
     *
     * @returns {Promise<MessageMedia>} media in webp format
     */
    static async formatImageToWebpSticker(media, pupPage) {
        const mimetype = mimetypeOf(media);
        if (!IMAGE_MIMETYPE.test(mimetype))
            throw new Error('media is not a image');

        if (mimetype === 'image/webp') {
            const normalized = normalizedWebp(media);
            if (!normalized) throw new Error('media is not valid webp');
            return normalized;
        }

        const converted = await pupPage.evaluate((media) => {
            return window.WWebJS.toStickerData(media);
        }, media);
        const normalized = normalizedWebp(converted);
        if (!normalized) throw new Error('page output is not valid webp');
        return normalized;
    }

    /**
     * Formats a video to webp
     * @param {MessageMedia} media
     * @param {object} [options]
     * @param {number} [options.timeoutMs=30000] - Hard deadline for the ffmpeg process
     * @returns {Promise<MessageMedia>} media in webp format
     */
    static async formatVideoToWebpSticker(media, options = {}) {
        const mimetype = mimetypeOf(media);
        if (mimetype && !mimetype.startsWith('video/') && mimetype !== 'video')
            throw new Error('media is not a video');
        const videoType = VIDEO_FORMATS.get(mimetype);
        if (!videoType) throw new Error('Invalid video format');
        const requested = options.timeoutMs ?? FFMPEG_TIMEOUT_MS;
        if (!Number.isFinite(requested) || requested <= 0)
            throw new TypeError('timeoutMs must be a positive number');
        const timeoutMs = Math.min(requested, MAX_TIMEOUT_MS);

        const buffer = Buffer.from(
            media.data.replace(/^data:[^,]*,/i, ''),
            'base64',
        );
        const tempDir = await fs.mkdtemp(
            path.join(tmpdir(), 'wwebjs-sticker-'),
        );
        const tempFile = path.join(tempDir, 'sticker.webp');
        try {
            await new Promise((resolve, reject) => {
                const child = spawn(
                    ffmpegPath,
                    [
                        '-f',
                        videoType,
                        '-i',
                        'pipe:0',
                        '-y',
                        '-vcodec',
                        'libwebp',
                        '-vf',
                        // eslint-disable-next-line no-useless-escape
                        "scale='iw*min(300/iw\,300/ih)':'ih*min(300/iw\,300/ih)',format=rgba,pad=300:300:'(300-iw)/2':'(300-ih)/2':'#00000000',setsar=1,fps=10",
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
                        tempFile,
                    ],
                    { stdio: ['pipe', 'ignore', 'pipe'] },
                );
                let stderr = Buffer.alloc(0);
                let settled = false;
                const done = (fn, value) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    fn(value);
                };
                const timer = setTimeout(() => {
                    child.kill('SIGKILL');
                    done(
                        reject,
                        new Error(`ffmpeg timed out after ${timeoutMs}ms`),
                    );
                }, timeoutMs);
                child.stderr.on('data', (chunk) => {
                    // Last 8 KiB of BYTES, not characters.
                    stderr = Buffer.concat([stderr, chunk]).subarray(-8192);
                });
                child.on('error', (e) => done(reject, e));
                // A broken pipe is reported by the error/close handlers.
                child.stdin.on('error', () => undefined);
                child.on('close', (code, signal) => {
                    if (code === 0) done(resolve, true);
                    else
                        done(
                            reject,
                            new Error(
                                `ffmpeg exited with code ${code}` +
                                    (signal ? ` signal ${signal}` : '') +
                                    `: ${stderr.toString('utf8').trim()}`,
                            ),
                        );
                });
                child.stdin.end(buffer);
            });

            let data;
            try {
                data = await fs.readFile(tempFile);
            } catch {
                throw new Error('ffmpeg produced no output');
            }
            if (!data.length) throw new Error('ffmpeg produced empty output');
            if (!isWebp(data))
                throw new Error('ffmpeg output is not valid webp');
            return {
                mimetype: 'image/webp',
                data: data.toString('base64'),
                filename: media.filename,
            };
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true });
        }
    }

    /**
     * Sticker metadata.
     * @typedef {Object} StickerMetadata
     * @property {string} [name]
     * @property {string} [author]
     * @property {string[]} [categories]
     */

    /**
     * Formats a media to webp
     * @param {MessageMedia} media
     * @param {StickerMetadata} metadata
     *
     * @returns {Promise<MessageMedia>} media in webp format
     */
    static async formatToWebpSticker(media, metadata, pupPage, options) {
        let webpMedia;

        const mimetype = mimetypeOf(media);
        if (IMAGE_MIMETYPE.test(mimetype))
            webpMedia = await this.formatImageToWebpSticker(media, pupPage);
        else if (VIDEO_FORMATS.has(mimetype))
            webpMedia = await this.formatVideoToWebpSticker(media, options);
        else throw new Error('Invalid media format');

        if (metadata.name || metadata.author) {
            const img = new webp.Image();
            const hash = this.generateHash(32);
            const stickerPackId = hash;
            const packname = metadata.name;
            const author = metadata.author;
            const categories = metadata.categories || [''];
            const json = {
                'sticker-pack-id': stickerPackId,
                'sticker-pack-name': packname,
                'sticker-pack-publisher': author,
                emojis: categories,
            };
            let exifAttr = Buffer.from([
                0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00,
                0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00,
                0x00, 0x00,
            ]);
            let jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
            let exif = Buffer.concat([exifAttr, jsonBuffer]);
            exif.writeUIntLE(jsonBuffer.length, 14, 4);
            await img.load(Buffer.from(webpMedia.data, 'base64'));
            img.exif = exif;
            webpMedia.data = (await img.save(null)).toString('base64');
        }

        return webpMedia;
    }

    /**
     * Configure ffmpeg path
     * @param {string} path
     */
    static setFfmpegPath(path) {
        if (typeof path !== 'string' || !path)
            throw new TypeError('ffmpeg path must be a non-empty string');
        ffmpegPath = path;
    }
}

module.exports = Util;
