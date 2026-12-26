'use strict';

const fs = require('fs');
const path = require('path');
const mime = require('mime');
// fetch global de Node >=22.12 (suelo del paquete); node-fetch fuera.
const { URL } = require('url');

// Nombre remoto saneado a un solo segmento: el consumidor puede
// escribir filename a disco, asi que ni traversal con '/' o '\', ni
// controles, ni '.'/'..' salen de aqui. El filename explicito del
// llamador no pasa por esto, es suyo.
const safeFilename = (name) => {
    const segment = String(name || '')
        .split(/[\\/]/)
        .pop();
    const base = [...segment]
        .filter((c) => c.codePointAt(0) >= 32 && c.codePointAt(0) !== 127)
        .join('')
        .trim();
    return base && base !== '.' && base !== '..' ? base : 'file';
};

/**
 * Media attached to a message
 * @param {string} mimetype MIME type of the attachment
 * @param {string} data Base64-encoded data of the file
 * @param {?string} filename Document file name. Value can be null
 * @param {?number} filesize Document file size in bytes. Value can be null
 */
class MessageMedia {
    constructor(mimetype, data, filename, filesize) {
        /**
         * MIME type of the attachment
         * @type {string}
         */
        this.mimetype = mimetype;

        /**
         * Base64 encoded data that represents the file
         * @type {string}
         */
        this.data = data;

        /**
         * Document file name. Value can be null
         * @type {?string}
         */
        this.filename = filename;

        /**
         * Document file size in bytes. Value can be null
         * @type {?number}
         */
        this.filesize = filesize;
    }

    /**
     * Creates a MessageMedia instance from a local file path
     * @param {string} filePath
     * @returns {MessageMedia}
     */
    static fromFilePath(filePath) {
        const b64data = fs.readFileSync(filePath, { encoding: 'base64' });
        const mimetype = mime.getType(filePath);
        const filename = path.basename(filePath);

        return new MessageMedia(mimetype, b64data, filename);
    }

    /**
     * Creates a MessageMedia instance from a URL
     * @param {string} url
     * @param {Object} [options]
     * @param {boolean} [options.unsafeMime=false]
     * @param {string} [options.filename]
     * @param {object} [options.client]
     * @param {object} [options.reqOptions]
     * @param {number} [options.reqOptions.size=0] - Maximum bytes, 0 = 256 MiB cap
     * @param {number} [options.reqOptions.timeoutMs=30000] - Hard deadline
     * @returns {Promise<MessageMedia>}
     */
    static async fromUrl(url, options = {}) {
        const pUrl = new URL(url);
        let mimetype = mime.getType(pUrl.pathname);

        if (!mimetype && !options.unsafeMime)
            throw new Error(
                'Unable to determine MIME type using URL. Set unsafeMime to true to download it anyway.',
            );

        // Serializada tal cual a la pagina cuando hay cliente: todo lo
        // que usa (fetch, AbortSignal, btoa) existe en Node >=22.12 y
        // en el navegador. Contrato acotado (ronda 2): solo 2xx es
        // media, el cuerpo se lee en streaming con tope de tamano
        // (reqOptions.size de node-fetch, 0 = 256 MiB, nunca ilimitado
        // en memoria) y deadline duro de cabeceras y cuerpo, acotado
        // para que 2^31 no desborde.
        async function fetchData(url, options) {
            const { size, timeoutMs, signal, ...rest } = options || {};
            if (size !== undefined && (!Number.isFinite(size) || size < 0))
                throw new TypeError('size must be a non-negative number');
            if (
                timeoutMs !== undefined &&
                (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
            )
                throw new TypeError('timeoutMs must be a positive number');
            const limit = size || 256 * 1024 * 1024;
            const deadline = AbortSignal.timeout(
                Math.min(timeoutMs || 30000, 300000),
            );
            const reqOptions = Object.assign(
                { headers: { accept: 'image/* video/* text/* audio/*' } },
                rest,
                {
                    signal: signal
                        ? AbortSignal.any([signal, deadline])
                        : deadline,
                },
            );
            const response = await fetch(url, reqOptions);
            if (!response.ok) {
                if (response.body) await response.body.cancel();
                throw new Error(
                    `Unable to download media: HTTP ${response.status}`,
                );
            }
            const mime = response.headers.get('Content-Type');
            const contentDisposition = response.headers.get(
                'Content-Disposition',
            );
            // Parametros de verdad, respetando comillas (ronda 5): se
            // parte por ; solo fuera de comillas, asi un parametro
            // anterior como foo="; filename=inyectado.png" no inyecta
            // el nombre y filename="a;b.png" sigue entero. La barra
            // solo escapa comilla o barra: una ruta ..\..\evil.png
            // llega como ruta y el saneado a basename ocurre fuera,
            // tambien para lo que devuelva la pagina. El primer
            // filename de verdad manda.
            const nombreDisposicion = (cabecera) => {
                if (!cabecera) return null;
                const partes = [];
                let actual = '';
                let comillas = false;
                for (let i = 0; i < cabecera.length; i++) {
                    const c = cabecera[i];
                    if (
                        comillas &&
                        c === '\\' &&
                        (cabecera[i + 1] === '"' || cabecera[i + 1] === '\\')
                    ) {
                        actual += c + cabecera[++i];
                        continue;
                    }
                    if (c === '"') comillas = !comillas;
                    if (c === ';' && !comillas) {
                        partes.push(actual);
                        actual = '';
                    } else {
                        actual += c;
                    }
                }
                partes.push(actual);
                for (const parte of partes) {
                    const m = parte.match(
                        /^\s*([^=\s;]+)\s*=\s*([\s\S]*?)\s*$/,
                    );
                    if (!m || m[1].toLowerCase() !== 'filename') continue;
                    if (!m[2].startsWith('"')) return m[2];
                    let salida = '';
                    for (let i = 1; i < m[2].length; i++) {
                        const c = m[2][i];
                        if (
                            c === '\\' &&
                            (m[2][i + 1] === '"' || m[2][i + 1] === '\\')
                        ) {
                            salida += m[2][++i];
                            continue;
                        }
                        if (c === '"') return salida;
                        salida += c;
                    }
                    return null;
                }
                return null;
            };
            const name = nombreDisposicion(contentDisposition);
            const chunks = [];
            let total = 0;
            if (response.body) {
                const reader = response.body.getReader();
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    total += value.length;
                    if (total > limit) {
                        await reader.cancel();
                        throw new Error(
                            `Media exceeds size limit of ${limit} bytes`,
                        );
                    }
                    chunks.push(value);
                }
            }
            const bytes = new Uint8Array(total);
            let offset = 0;
            for (const chunk of chunks) {
                bytes.set(chunk, offset);
                offset += chunk.length;
            }
            let binary = '';
            for (let i = 0; i < bytes.length; i += 32768) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
            }
            // 204 o un 200 vacio no son media, y filesize son los bytes
            // leidos de verdad, no el texto de Content-Length.
            if (!total) {
                throw new Error('Unable to download media: empty response');
            }
            return { data: btoa(binary), mime, name, size: total };
        }

        const res = options.client
            ? await options.client.pupPage.evaluate(
                  fetchData,
                  url,
                  options.reqOptions,
              )
            : await fetchData(url, options.reqOptions);

        const filename =
            options.filename ||
            safeFilename(res.name || pUrl.pathname.split('/').pop());

        if (!mimetype) mimetype = res.mime;

        return new MessageMedia(mimetype, res.data, filename, res.size);
    }
}

module.exports = MessageMedia;
