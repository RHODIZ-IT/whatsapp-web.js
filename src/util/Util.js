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
// Ronda 9: tipo y tamano no son una imagen. VP8L lleva su firma
// 0x2F y VP8 un keyframe con el start code 9D 01 2A; ANMF, tras su
// cabecera de 16 bytes, subchunks que caminan exactos y al menos
// uno de imagen de verdad (solo alfa no es un frame).
const esImagen = (bytes, type, start, size) => {
    if (type === 'VP8L') {
        // Ronda 10: firma y version cero (bits 29-31 de la cabecera
        // sin perdida; la spec no define otra). Ronda 14: tras los
        // 5 bytes de cabecera van datos de imagen, sola no es imagen.
        return (
            size >= 6 &&
            bytes[start] === 0x2f &&
            !(bytes.readUInt32LE(start + 1) >>> 29)
        );
    }
    if (type !== 'VP8 ' || size < 10) return false;
    // RFC 6386 9.1: tag de 3 bytes (tipo, version de 3 bits,
    // show_frame y primera particion de 19 bits), start code y
    // tamano de 14 bits por eje. La particion declarada cabe tras
    // la cabecera de 10 bytes, y ni el ancho ni el alto son cero.
    const tag =
        bytes[start] | (bytes[start + 1] << 8) | (bytes[start + 2] << 16);
    const particion = tag >>> 5;
    return (
        !(tag & 1) &&
        // Ronda 13: un keyframe con show_frame a cero no se
        // muestra, no es el sticker.
        Boolean(tag & 0x10) &&
        ((tag >> 1) & 7) <= 3 &&
        particion > 0 &&
        // Ronda 15: tras la primera particion va al menos
        // una de coeficientes; cero tokens no es una imagen.
        10 + particion < size &&
        bytes[start + 3] === 0x9d &&
        bytes[start + 4] === 0x01 &&
        bytes[start + 5] === 0x2a &&
        (bytes.readUInt16LE(start + 6) & 0x3fff) > 0 &&
        (bytes.readUInt16LE(start + 8) & 0x3fff) > 0
    );
};
// Dimensiones y alfa que la propia cabecera del bitstream ya
// declara (ronda 13): se cruzan con lienzo y frame sin decodificar.
const cabeceraImagen = (bytes, chunk) => {
    if (chunk.type === 'VP8L') {
        const h = bytes.readUInt32LE(chunk.start + 1);
        return {
            ancho: (h & 0x3fff) + 1,
            alto: ((h >>> 14) & 0x3fff) + 1,
            alfa: Boolean((h >>> 28) & 1),
        };
    }
    return {
        ancho: bytes.readUInt16LE(chunk.start + 6) & 0x3fff,
        alto: bytes.readUInt16LE(chunk.start + 8) & 0x3fff,
        alfa: false,
    };
};
const CONOCIDOS = new Set([
    'VP8X',
    'ICCP',
    'ANIM',
    'ANMF',
    'ALPH',
    'VP8 ',
    'VP8L',
    'EXIF',
    'XMP ',
]);
// Ronda 12, lector RFC 9649: chunks exactos con el padding RIFF a
// cero (2.3), desconocidos solo al final del fichero o del ANMF
// (2.7.1.6), metadatos que pueden venir fuera de orden (2.7), ANIM
// sin flag ignorado (2.7.1.1) y campos futuros o reservados de VP8X
// ignorados. Ni mas estricto que la spec ni menos.
const leeChunks = (bytes, start, end) => {
    const chunks = [];
    let offset = start;
    while (offset < end) {
        if (offset + 8 > end) return null;
        const type = bytes.toString('latin1', offset, offset + 4);
        // Ronda 14: el FourCC son cuatro ASCII imprimibles (2.3).
        if (!/^[\x20-\x7e]{4}$/.test(type)) return null;
        const size = bytes.readUInt32LE(offset + 4);
        const fin = offset + 8 + size;
        if (fin + (size % 2) > end || (size % 2 && bytes[fin])) return null;
        chunks.push({ type, start: offset + 8, size });
        offset = fin + (size % 2);
    }
    return chunks;
};
// ALPH: cabecera y bitstream, solo la compresion 0 o 1 y el
// preprocesado 0 o 1 definidos, y el crudo (C=0) son exactamente
// ancho por alto bytes del lienzo o del frame que cubre (ronda 13).
const esAlfa = (bytes, chunk, ancho, alto) => {
    if (chunk.size < 2) return false;
    const cabecera = bytes[chunk.start];
    return (
        (cabecera & 3) <= 1 &&
        ((cabecera >> 4) & 3) <= 1 &&
        ((cabecera & 3) === 1 || chunk.size - 1 === ancho * alto)
    );
};
// Devuelve el alfa del frame, o null si no es un ANMF de verdad.
const esAnmf = (bytes, start, size, lienzo) => {
    if (size < 16) return null;
    // El rectangulo del frame cabe en el lienzo: X e Y van por dos y
    // ancho y alto son menos uno por eje.
    const frame = {
        ancho: bytes.readUIntLE(start + 6, 3) + 1,
        alto: bytes.readUIntLE(start + 9, 3) + 1,
    };
    if (
        bytes.readUIntLE(start, 3) * 2 + frame.ancho > lienzo.ancho ||
        bytes.readUIntLE(start + 3, 3) * 2 + frame.alto > lienzo.alto
    ) {
        return null;
    }
    const chunks = leeChunks(bytes, start + 16, start + size);
    if (!chunks) return null;
    let pos = 0;
    let alfa = false;
    if (chunks[pos] && chunks[pos].type === 'ALPH') {
        if (!esAlfa(bytes, chunks[pos], frame.ancho, frame.alto)) return null;
        alfa = true;
        pos++;
    }
    const imagen = chunks[pos++];
    if (
        !imagen ||
        !esImagen(bytes, imagen.type, imagen.start, imagen.size) ||
        (alfa && imagen.type !== 'VP8 ') ||
        !chunks.slice(pos).every((c) => !CONOCIDOS.has(c.type))
    ) {
        return null;
    }
    const cabecera = cabeceraImagen(bytes, imagen);
    return cabecera.ancho === frame.ancho && cabecera.alto === frame.alto
        ? { alfa: alfa || cabecera.alfa }
        : null;
};
const isWebp = (bytes) => {
    if (
        bytes.length < 20 ||
        bytes.toString('latin1', 0, 4) !== 'RIFF' ||
        bytes.toString('latin1', 8, 12) !== 'WEBP' ||
        bytes.readUInt32LE(4) !== bytes.length - 8
    ) {
        return false;
    }
    const chunks = leeChunks(bytes, 12, bytes.length);
    if (!chunks || !chunks.length) return false;
    const cabeceras = chunks.filter((c) => c.type === 'VP8X');
    if (cabeceras.length > 1) return false;
    const x = cabeceras[0];
    const animacion = Boolean(x && x.size && bytes[x.start] & 0x02);
    // Ronda 14: los metadatos pueden venir fuera de orden de verdad
    // (2.7, tambien antes de VP8X o tras un desconocido) y ANIM sin
    // el flag se ignora este donde este (2.7.1.1); lo que se juzga
    // en orden es solo la reconstruccion, y un desconocido sigue
    // abriendo la cola para ella.
    const utiles = chunks.filter(
        (c) =>
            c.type !== 'EXIF' &&
            c.type !== 'XMP ' &&
            (animacion || !x || c.type !== 'ANIM'),
    );
    const cola = utiles.findIndex((c) => !CONOCIDOS.has(c.type));
    if (cola >= 0 && utiles.slice(cola).some((c) => CONOCIDOS.has(c.type))) {
        return false;
    }
    const conocidos = utiles.filter((c) => CONOCIDOS.has(c.type));
    if (!x) {
        return (
            chunks.length === utiles.length &&
            conocidos.length === 1 &&
            esImagen(
                bytes,
                conocidos[0].type,
                conocidos[0].start,
                conocidos[0].size,
            )
        );
    }
    if (conocidos[0] !== x) return false;
    // Metadatos fuera de orden si, repetidos o vacios no.
    const metadatos = {};
    for (const tipo of ['EXIF', 'XMP ']) {
        const vistos = chunks.filter((c) => c.type === tipo);
        if (vistos.length > 1 || (vistos.length && !vistos[0].size)) {
            return false;
        }
        metadatos[tipo] = Boolean(vistos.length);
    }
    // Al menos los 10 bytes de hoy: lo futuro y lo reservado se
    // ignora. El producto del lienzo no pasa de 2^32 - 1.
    if (x.size < 10) return false;
    const flags = bytes[x.start];
    const orden = conocidos;
    let pos = 1;
    const mira = () => orden[pos];
    const lienzo = {
        ancho: bytes.readUIntLE(x.start + 4, 3) + 1,
        alto: bytes.readUIntLE(x.start + 7, 3) + 1,
    };
    if (lienzo.ancho * lienzo.alto > 0xffffffff) return false;
    let iccp = false;
    if (mira() && mira().type === 'ICCP') {
        if (!mira().size) return false;
        iccp = true;
        pos++;
    }
    let alfa = false;
    if (animacion) {
        if (!mira() || mira().type !== 'ANIM' || mira().size !== 6)
            return false;
        pos++;
        let frames = 0;
        while (mira() && mira().type === 'ANMF') {
            const frame = esAnmf(bytes, mira().start, mira().size, lienzo);
            if (!frame) return false;
            alfa = alfa || frame.alfa;
            frames++;
            pos++;
        }
        if (!frames) return false;
    } else {
        if (mira() && mira().type === 'ALPH') {
            if (!esAlfa(bytes, mira(), lienzo.ancho, lienzo.alto)) return false;
            alfa = true;
            pos++;
        }
        const imagen = mira();
        if (
            !imagen ||
            !esImagen(bytes, imagen.type, imagen.start, imagen.size) ||
            (alfa && imagen.type !== 'VP8 ')
        ) {
            return false;
        }
        const cabecera = cabeceraImagen(bytes, imagen);
        if (cabecera.ancho !== lienzo.ancho || cabecera.alto !== lienzo.alto) {
            return false;
        }
        alfa = alfa || cabecera.alfa;
        pos++;
    }
    // Ronda 13: cada flag de VP8X dice la verdad sobre los chunks
    // (I/L/E/X), ni puesto sin su pieza ni la pieza sin el.
    return (
        pos === orden.length &&
        Boolean(flags & 0x20) === iccp &&
        Boolean(flags & 0x10) === alfa &&
        Boolean(flags & 0x08) === metadatos.EXIF &&
        Boolean(flags & 0x04) === metadatos['XMP ']
    );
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
