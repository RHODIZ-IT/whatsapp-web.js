'use strict';

const fs = require('fs');
const path = require('path');
const mime = require('mime');
// fetch global de Node >=22.12 (suelo del paquete); node-fetch fuera.
const { URL } = require('url');

// Nombre remoto saneado a un solo segmento: el consumidor puede
// escribir filename a disco, asi que ni traversal con '/' o '\\', ni
// controles, ni '.'/'..' salen de aqui. Controles incluye los bidi
// y de formato invisible (ronda 8: U+202E falsifica la extension a
// la vista), la categoria Cf entera y no una lista que envejece
// (ronda 9) y la propiedad Default_Ignorable_Code_Point
// entera (ronda 10: U+034F y los fillers no son Cf), mas el
// blanco braille; ZWNJ, ZWJ y los selectores de variante se
// quedan dentro de un nombre, son unicode de verdad, pero
// solos no son un nombre: la validez mira el nucleo sin joiners
// ni selectores de variante (ronda 11: un U+FE0F solo bloqueaba
// el valido posterior). Y el segmento cabe en disco: 255 bytes
// UTF-8 como mucho, sin partir un codepoint y conservando la
// extension cuando cabe (200 'a' con tilde salian 404 bytes). El
// filename explicito del llamador no pasa por esto, es suyo.
const nucleoVisible = (nombre) =>
    nombre.replace(/[\u200c\u200d\p{Variation_Selector}]/gu, '');
// Ronda 14: escribible tambien en Windows. Ni los ilegales a disco
// ni un reservado (CON/PRN/AUX/NUL/COM1-9/LPT1-9 y, ronda 15,
// COM/LPT con superindice 1-3; ronda 16, los dispositivos
// CONIN$/CONOUT$, con cualquier extension y mirado sobre el nucleo
// visible) salen tal cual.
const RESERVADO =
    /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)(?:[1-9]|[¹²³]))\s*(?:\..*)?$/i;
const desarmaReservado = (nombre) =>
    RESERVADO.test(nucleoVisible(nombre).trim()) ? `_${nombre}` : nombre;
// Ronda 12: lo que sale del corte se juzga otra vez. Un valido tras
// 100 joiners salia vacio, `.`, `..` o solo extension al pelar lo
// que colgaba; si el corte pierde el nucleo se reintenta sobre el
// nucleo visible (y sin puntos iniciales), nunca se inventa un
// traversal ni un segmento vacio.
const segmentoValido = (nombre) => {
    const nucleo = nucleoVisible(nombre).trim();
    if (!nucleo || nucleo === '.' || nucleo === '..') return false;
    const punto = nombre.lastIndexOf('.');
    return punto < 0 || /[^\s.]/u.test(nucleoVisible(nombre.slice(0, punto)));
};
const cortaBytes = (nombre, limite) => {
    let salida = '';
    for (const c of nombre) {
        if (Buffer.byteLength(salida + c) > limite) break;
        salida += c;
    }
    return salida;
};
const limpiaCorte = (nombre) =>
    nombre.replace(/[\s.\u200c\u200d\p{Variation_Selector}]+$/u, '');
const cortaSegmento = (nombre) => {
    if (Buffer.byteLength(nombre) <= 255) {
        return segmentoValido(nombre) ? nombre : null;
    }
    const punto = nombre.lastIndexOf('.');
    const extension = punto > 0 ? limpiaCorte(nombre.slice(punto)) : '';
    if (extension && Buffer.byteLength(extension) < 255) {
        const tronco = limpiaCorte(
            cortaBytes(
                nombre.slice(0, punto),
                255 - Buffer.byteLength(extension),
            ),
        );
        if (tronco && segmentoValido(tronco + extension)) {
            return tronco + extension;
        }
    }
    const entero = limpiaCorte(cortaBytes(nombre, 255));
    return segmentoValido(entero) ? entero : null;
};
const acotaSegmento = (nombre) => {
    // Ronda 13: lo corto se re-juzga igual que lo cortado, sin
    // punto, espacio o joiner colgando ni solo extension o puntos.
    if (Buffer.byteLength(nombre) <= 255) {
        const limpio = limpiaCorte(nombre);
        return segmentoValido(limpio) ? limpio : 'file';
    }
    const nucleo = nucleoVisible(nombre);
    return (
        cortaSegmento(nombre) ||
        cortaSegmento(nucleo) ||
        cortaSegmento(nucleo.replace(/^\.+/, '').trim()) ||
        'file'
    );
};
// Ronda 16: la invariante se juzga sobre la SALIDA final. Un
// dispositivo puede nacer al truncar (CON con 300 espacios y algo
// detras no era reservado a la entrada y el corte lo deja en
// CON.png), asi que lo ya acotado se desarma otra vez; si el
// prefijo pasara de 255 bytes se recorta el final sin partir un
// codepoint, nunca el tronco ya seguro.
const desarmaSalida = (nombre) => {
    const seguro = desarmaReservado(nombre);
    return Buffer.byteLength(seguro) <= 255
        ? seguro
        : limpiaCorte(cortaBytes(seguro, 255));
};
const safeFilename = (name) => {
    const base = desarmaReservado(
        String(name || '')
            .split(/[\\/]/)
            .pop()
            .replace(
                /(?!\u200c|\u200d|\p{Variation_Selector})[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800\ufffc]/gu,
                '',
            )
            .replace(/[<>:"|?*]/g, '')
            .trim()
            // Ronda 17: al principio, joiners y selectores no tienen
            // base y los espacios no son nombre. Sin pelarlos, el
            // prefijo consumia los 255 bytes (84 joiners y CON.png
            // salia _.png) o el reintento sobre el nucleo devolvia
            // espacios iniciales que Windows pela al crear.
            .replace(/^[\s\u200c\u200d\p{Variation_Selector}]+/u, ''),
    );
    const nucleo = nucleoVisible(base);
    return nucleo && nucleo !== '.' && nucleo !== '..'
        ? desarmaSalida(acotaSegmento(base))
        : 'file';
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
                // Ronda 15: RFC 6266 manda disposition-type (un
                // token tchar) antes de los parametros; una cabecera
                // que abre con filename= o con basura no trae nombre.
                if (
                    !/^[ \t]*[!#$%&'*+\-.^_`|~0-9A-Za-z]+[ \t]*$/.test(
                        partes[0],
                    )
                ) {
                    return null;
                }
                // Ronda 6: filename* RFC 5987 de verdad
                // (charset'idioma'percent), con la prioridad
                // escrita: el primer filename* valido manda sobre
                // filename venga en el orden que venga (RFC 6266);
                // uno invalido (charset desconocido, percent roto,
                // bytes que no son ese charset) no inventa nombre y
                // manda el primer filename, y sin el, la ruta.
                // TextDecoder existe en Node y en la pagina, que es
                // donde fetchData tambien corre serializada.
                // Ronda 15: el idioma es un Language-Tag RFC 5646
                // de verdad, no [A-Za-z0-9-]*: vacio (RFC 8187 lo
                // permite), langtag (lengua, extlang, script, region,
                // variantes sin repetir, extensiones con singleton
                // sin repetir y privateuse final), privateuse o
                // grandfathered de la lista cerrada de la RFC.
                const esIdioma = (tag) => {
                    if (!tag) return true;
                    const minuscula = tag.toLowerCase();
                    if (
                        [
                            'en-gb-oed',
                            'i-ami',
                            'i-bnn',
                            'i-default',
                            'i-enochian',
                            'i-hak',
                            'i-klingon',
                            'i-lux',
                            'i-mingo',
                            'i-navajo',
                            'i-pwn',
                            'i-tao',
                            'i-tay',
                            'i-tsu',
                            'sgn-be-fr',
                            'sgn-be-nl',
                            'sgn-ch-de',
                            'art-lojban',
                            'cel-gaulish',
                            'no-bok',
                            'no-nyn',
                            'zh-guoyu',
                            'zh-hakka',
                            'zh-min',
                            'zh-min-nan',
                            'zh-xiang',
                        ].includes(minuscula)
                    ) {
                        return true;
                    }
                    const subtags = minuscula.split('-');
                    if (subtags.some((t) => !/^[a-z0-9]{1,8}$/.test(t))) {
                        return false;
                    }
                    if (subtags[0] === 'x') return subtags.length > 1;
                    if (!/^[a-z]{2,8}$/.test(subtags[0])) return false;
                    let i = 1;
                    const es = (re) =>
                        i < subtags.length && re.test(subtags[i]);
                    if (subtags[0].length <= 3) {
                        let ext = 0;
                        while (ext < 3 && es(/^[a-z]{3}$/)) {
                            i++;
                            ext++;
                        }
                    }
                    if (es(/^[a-z]{4}$/)) i++;
                    if (es(/^(?:[a-z]{2}|[0-9]{3})$/)) i++;
                    const variantes = new Set();
                    while (es(/^(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3})$/)) {
                        if (variantes.has(subtags[i])) return false;
                        variantes.add(subtags[i++]);
                    }
                    const extensiones = new Set();
                    while (es(/^[a-wy-z0-9]$/)) {
                        if (extensiones.has(subtags[i])) return false;
                        extensiones.add(subtags[i++]);
                        let n = 0;
                        while (es(/^[a-z0-9]{2,8}$/)) {
                            i++;
                            n++;
                        }
                        if (!n) return false;
                    }
                    if (subtags[i] === 'x') {
                        if (++i >= subtags.length) return false;
                        i = subtags.length;
                    }
                    return i === subtags.length;
                };
                const decodifica5987 = (valor) => {
                    let v = valor;
                    // Ronda 13: entre comillas enteras o sin espacio
                    // ni comilla suelta; lo mal formado no es nombre.
                    if (v.startsWith('"')) {
                        if (v.length < 2 || !v.endsWith('"')) return null;
                        v = v.slice(1, -1);
                        if (v.includes('"')) return null;
                    } else if (/[\s"]/.test(v)) {
                        return null;
                    }
                    // Ronda 14: gramatica RFC 8187 entera, charset
                    // token, idioma y attr-char; lo demas va en
                    // percent o no es un nombre.
                    const m = v.match(/^([^']+)'([^']*)'([\s\S]*)$/);
                    if (
                        !m ||
                        !/^[!#$%&+\-.^_`|~0-9A-Za-z]+$/.test(m[1]) ||
                        !esIdioma(m[2])
                    ) {
                        return null;
                    }
                    const bytes = [];
                    for (let i = 0; i < m[3].length; i++) {
                        if (m[3][i] === '%') {
                            const hex = m[3].slice(i + 1, i + 3);
                            if (!/^[0-9a-fA-F]{2}$/.test(hex)) return null;
                            bytes.push(parseInt(hex, 16));
                            i += 2;
                        } else if (/^[!#$&+\-.^_`|~0-9A-Za-z]$/.test(m[3][i])) {
                            bytes.push(m[3].charCodeAt(i));
                        } else {
                            return null;
                        }
                    }
                    try {
                        return new TextDecoder(m[1], {
                            fatal: true,
                        }).decode(new Uint8Array(bytes));
                    } catch {
                        return null;
                    }
                };
                const valorPlano = (valor) => {
                    // Ronda 13: sin comillas no hay espacio ni
                    // comilla suelta, y tras la de cierre no hay
                    // basura; un parametro roto no ocupa el sitio.
                    if (!valor.startsWith('"')) {
                        // Ronda 14: tchar RFC 9110 de verdad; solo
                        // se suman los separadores de la ruta sin
                        // comillas, que el saneado acota a basename.
                        return /^[!#$%&'*+\-.^_`|~0-9A-Za-z/\\]+$/.test(valor)
                            ? valor
                            : null;
                    }
                    let salida = '';
                    for (let i = 1; i < valor.length; i++) {
                        const c = valor[i];
                        if (
                            c === '\\' &&
                            (valor[i + 1] === '"' || valor[i + 1] === '\\')
                        ) {
                            salida += valor[++i];
                            continue;
                        }
                        if (c === '"') {
                            return i === valor.length - 1 ? salida : null;
                        }
                        salida += c;
                    }
                    return null;
                };
                // Ronda 8: la validez se decide sobre el segmento
                // saneado, no antes, y en los dos parametros. Solo
                // controles, espacios, '.' o '..' tras la ultima
                // barra no es un nombre: no inventa `file` ni ocupa
                // el sitio del valido posterior, del plano ni de la
                // ruta. El saneado se repite aqui porque fetchData
                // viaja serializada a la pagina y no ve el de fuera,
                // que vuelve a sanear lo devuelto.
                const nombreValido = (valor) => {
                    if (valor === null) return null;
                    const base = valor
                        .split(/[\\/]/)
                        .pop()
                        .replace(
                            /(?!\u200c|\u200d|\p{Variation_Selector})[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800\ufffc]/gu,
                            '',
                        )
                        .replace(/[<>:"|?*]/g, '')
                        .trim()
                        // Ronda 17, igual que fuera: el prefijo sin
                        // base se pela antes de desarmar, o el _
                        // artificial lo esconde del saneado de fuera.
                        .replace(
                            /^[\s\u200c\u200d\p{Variation_Selector}]+/u,
                            '',
                        );
                    // Ronda 13: el mismo re-juicio que fuera, para
                    // que solo extension o solo puntos no bloqueen
                    // al valido y nada salga colgando.
                    const limpio = base.replace(
                        /[\s.\u200c\u200d\p{Variation_Selector}]+$/u,
                        '',
                    );
                    const sinJoiners = (n) =>
                        n.replace(/[\u200c\u200d\p{Variation_Selector}]/gu, '');
                    const nucleo = sinJoiners(limpio).trim();
                    const punto = limpio.lastIndexOf('.');
                    const seguro =
                        /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)(?:[1-9]|[¹²³]))\s*(?:\..*)?$/i.test(
                            nucleo,
                        )
                            ? `_${limpio}`
                            : limpio;
                    return nucleo &&
                        nucleo !== '.' &&
                        nucleo !== '..' &&
                        (punto < 0 ||
                            /[^\s.]/u.test(sinJoiners(limpio.slice(0, punto))))
                        ? seguro
                        : null;
                };
                let plano;
                let codificado;
                for (const parte of partes.slice(1)) {
                    const m = parte.match(
                        /^\s*([^=\s;]+)\s*=\s*([\s\S]*?)\s*$/,
                    );
                    if (!m) continue;
                    const nombre = m[1].toLowerCase();
                    if (nombre === 'filename' && plano === undefined) {
                        plano = nombreValido(valorPlano(m[2])) ?? undefined;
                    } else if (
                        nombre === 'filename*' &&
                        codificado === undefined
                    ) {
                        codificado =
                            nombreValido(decodifica5987(m[2])) ?? undefined;
                    }
                }
                return codificado || plano || null;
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
