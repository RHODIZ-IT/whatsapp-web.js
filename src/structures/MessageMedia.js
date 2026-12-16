'use strict';

const { randomUUID } = require('crypto');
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

// AUT-1 (automator Paso 1, 2026-12-15): reqOptions se normaliza en
// Node a una forma que sobrevive entera a la serializacion de
// puppeteer/CDP, porque la ruta con cliente manda fetchData y sus
// argumentos a la pagina y CDP convierte lo no serializable en {}
// (una instancia Headers se perdia en silencio, credencial incluida,
// y cualquier AbortSignal moria al llegar). El contrato es el
// subconjunto honesto de RequestInit que cruza entero a las dos rutas
// (AUT-7 abajo: lo que una ruta no puede cumplir igual se rechaza con
// nombre; el entorno de la ruta elegida, origen, CORS, cookies y
// cache de la pagina o su ausencia en Node, es de esa ruta y se dice
// en el tipo, no se promete identico):
// campos escalares, HeadersInit entero salvo las cabeceras que el
// Fetch Standard prohibe (AUT-3, abajo), cuerpo string /
// URLSearchParams / binario / Blob y signal con puente real (abajo).
// Lo demas (FormData, streams, duplex, dispatcher...) se rechaza con
// nombre aqui, nunca se pierde dentro de la pagina.
const REQ_TEXTO = [
    'method',
    'referrer',
    'referrerPolicy',
    'mode',
    'credentials',
    'cache',
    'redirect',
    'integrity',
    'priority',
];
const REQ_CLAVES = new Set([
    ...REQ_TEXTO,
    'headers',
    'body',
    'keepalive',
    'signal',
    'size',
    'timeoutMs',
]);
// AUT-3 (automator Paso 1, 2026-12-16): fetch de la pagina tira en
// silencio las cabeceras prohibidas del Fetch Standard (una cookie
// se perdia via cliente y llegaba por Node, la clase de fallo que
// AUT-1 cerro para authorization). El contrato comun las rechaza con
// nombre en Node, en las dos rutas y antes de tocar la red: la lista
// entera de la spec, los prefijos proxy-/sec- y sobrescribir el
// metodo hacia uno prohibido (CONNECT/TRACE/TRACK).
const CABECERAS_PROHIBIDAS = new Set([
    'accept-charset',
    'accept-encoding',
    'access-control-request-headers',
    'access-control-request-method',
    'connection',
    'content-length',
    'cookie',
    'cookie2',
    'date',
    'dnt',
    'expect',
    'host',
    'keep-alive',
    'origin',
    'referer',
    'set-cookie',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
    'via',
]);
// AUT-7 (automator Paso 1, 2026-12-16, Chromium real): dentro del
// tipo prometido, mode same-origin cruzado fallaba en la pagina y
// Node lo ignoraba con OK, no-cors salia opaco en la pagina y legible
// en Node, keepalive con 100 KB moria por la cuota del navegador y
// pasaba en Node, y redirect manual era HTTP 0 en la pagina y 302 en
// Node. Los valores que una ruta no puede cumplir igual se rechazan
// con nombre en Node, en las dos rutas y antes de la red: mode solo
// cors o ausente, redirect solo follow o error (las dos siguen o
// rechazan la redireccion), keepalive verdadero fuera (su cuota es
// del navegador, compartida entre peticiones, y Node no la tiene),
// cache only-if-cached fuera (exige el same-origin rechazado) y
// ningun valor enumerado inventado, que la pagina tiraba o Node
// ignoraba en silencio (priority). Lo demas enumerado cruza entero
// y lo aplica el fetch de la ruta elegida en su entorno.
const REQ_VALORES = {
    mode: ['cors'],
    redirect: ['follow', 'error'],
    credentials: ['omit', 'same-origin', 'include'],
    cache: ['default', 'no-store', 'reload', 'no-cache', 'force-cache'],
    referrerPolicy: [
        '',
        'no-referrer',
        'no-referrer-when-downgrade',
        'same-origin',
        'origin',
        'strict-origin',
        'origin-when-cross-origin',
        'strict-origin-when-cross-origin',
        'unsafe-url',
    ],
    priority: ['high', 'low', 'auto'],
};
const SOBRESCRIBEN_METODO = new Set([
    'x-http-method',
    'x-http-method-override',
    'x-method-override',
]);
const METODOS_PROHIBIDOS = new Set(['CONNECT', 'TRACE', 'TRACK']);
function cabeceraProhibida(nombre, valor) {
    if (
        CABECERAS_PROHIBIDAS.has(nombre) ||
        nombre.startsWith('proxy-') ||
        nombre.startsWith('sec-')
    ) {
        return true;
    }
    return (
        SOBRESCRIBEN_METODO.has(nombre) &&
        valor
            .split(',')
            .some((m) => METODOS_PROHIBIDOS.has(m.trim().toUpperCase()))
    );
}
async function normalizaReqOptions(reqOptions) {
    const original = reqOptions ?? {};
    if (typeof original !== 'object' || Array.isArray(original)) {
        throw new TypeError('reqOptions must be an object');
    }
    for (const clave of Object.keys(original)) {
        if (!REQ_CLAVES.has(clave)) {
            throw new TypeError(
                `reqOptions.${clave} is not supported: fromUrl takes ` +
                    'the serializable subset of RequestInit in ' +
                    'MediaRequestOptions',
            );
        }
    }
    const opciones = {};
    for (const clave of REQ_TEXTO) {
        if (original[clave] === undefined) continue;
        if (typeof original[clave] !== 'string') {
            throw new TypeError(`reqOptions.${clave} must be a string`);
        }
        opciones[clave] = original[clave];
    }
    for (const [clave, valores] of Object.entries(REQ_VALORES)) {
        if (
            opciones[clave] !== undefined &&
            !valores.includes(opciones[clave])
        ) {
            throw new TypeError(
                `reqOptions.${clave} is not supported: ` +
                    `${opciones[clave]} (the Node and page routes ` +
                    'cannot honour it identically; supported: ' +
                    `${valores.map((v) => `'${v}'`).join(', ')})`,
            );
        }
    }
    if (original.keepalive !== undefined) {
        if (typeof original.keepalive !== 'boolean') {
            throw new TypeError('reqOptions.keepalive must be a boolean');
        }
        if (original.keepalive) {
            throw new TypeError(
                'reqOptions.keepalive is not supported: true (the ' +
                    'page quota kills it and Node has none, so neither ' +
                    'route accepts it; supported: false)',
            );
        }
        opciones.keepalive = original.keepalive;
    }
    const signal = original.signal ?? undefined;
    if (signal !== undefined && !(signal instanceof AbortSignal)) {
        throw new TypeError('reqOptions.signal must be an AbortSignal');
    }
    // Headers de verdad (instancia, plano o pares) a pares que CDP
    // lleva enteros; el accept por defecto solo rellena el hueco, ni
    // pisa el del llamador ni desaparece por traer otras cabeceras.
    const cabeceras = new Headers(original.headers);
    for (const [nombre, valor] of cabeceras) {
        if (cabeceraProhibida(nombre, valor)) {
            throw new TypeError(
                'reqOptions.headers has a forbidden fetch header: ' +
                    `${nombre} (the page fetch would drop it silently, ` +
                    'so neither route accepts it)',
            );
        }
    }
    if (!cabeceras.has('accept')) {
        cabeceras.set('accept', 'image/* video/* text/* audio/*');
    }
    const cuerpo = original.body;
    if (cuerpo !== undefined && cuerpo !== null) {
        if (typeof cuerpo === 'string') {
            opciones.body = cuerpo;
        } else if (cuerpo instanceof URLSearchParams) {
            opciones.body = cuerpo.toString();
            if (!cabeceras.has('content-type')) {
                cabeceras.set(
                    'content-type',
                    'application/x-www-form-urlencoded;charset=UTF-8',
                );
            }
        } else if (
            cuerpo instanceof Blob ||
            cuerpo instanceof ArrayBuffer ||
            ArrayBuffer.isView(cuerpo)
        ) {
            const bytes =
                cuerpo instanceof Blob
                    ? Buffer.from(await cuerpo.arrayBuffer())
                    : ArrayBuffer.isView(cuerpo)
                      ? Buffer.from(
                            cuerpo.buffer,
                            cuerpo.byteOffset,
                            cuerpo.byteLength,
                        )
                      : Buffer.from(cuerpo);
            if (cuerpo instanceof Blob && cuerpo.type) {
                if (!cabeceras.has('content-type')) {
                    cabeceras.set('content-type', cuerpo.type);
                }
            }
            opciones.rhodizBodyBase64 = bytes.toString('base64');
        } else {
            throw new TypeError(
                'reqOptions.body must be a string, URLSearchParams, ' +
                    'ArrayBuffer, a typed array or a Blob; FormData ' +
                    'and streams are not supported',
            );
        }
    }
    opciones.headers = [...cabeceras];
    if (original.size !== undefined) opciones.size = original.size;
    if (original.timeoutMs !== undefined) {
        opciones.timeoutMs = original.timeoutMs;
    }
    return { opciones, signal };
}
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
            const {
                size,
                timeoutMs,
                signal,
                rhodizCancelId,
                rhodizBodyBase64,
                ...rest
            } = options || {};
            // AUT-1: el extremo de la pagina del puente de
            // cancelacion. Se registra antes del primer await, y si
            // el abort de Node llego antes que esta llamada ya hay
            // una marca 'aborted' esperandolo: ninguna carrera deja
            // la descarga viva tras cancelar.
            let cancelSignal;
            if (rhodizCancelId) {
                const registros = (globalThis.__rhodizMediaDownloads ??=
                    new Map());
                const controller = new AbortController();
                if (registros.get(rhodizCancelId) === 'aborted') {
                    controller.abort();
                }
                registros.set(rhodizCancelId, controller);
                cancelSignal = controller.signal;
            }
            if (rhodizBodyBase64 !== undefined) {
                rest.body = Uint8Array.from(atob(rhodizBodyBase64), (c) =>
                    c.charCodeAt(0),
                );
            }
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
            // Las cabeceras ya vienen normalizadas de Node (accept
            // por defecto incluido); aqui solo se juntan las senales.
            const reqOptions = {
                ...rest,
                signal: AbortSignal.any(
                    [signal, cancelSignal, deadline].filter(Boolean),
                ),
            };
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

        const { opciones, signal } = await normalizaReqOptions(
            options.reqOptions,
        );
        if (signal && signal.aborted) throw signal.reason;
        let res;
        if (!options.client) {
            res = await fetchData(url, { ...opciones, signal });
        } else if (!signal) {
            res = await options.client.pupPage.evaluate(
                fetchData,
                url,
                opciones,
            );
        } else {
            // AUT-1: puente de cancelacion real. Un AbortSignal no
            // cruza CDP, asi que la pagina registra su propio
            // AbortController bajo un id unico y el abort de Node lo
            // dispara con otro evaluate (o deja la marca 'aborted'
            // si la descarga aun no se registro). Lo que sale es la
            // razon exacta del llamador, y el registro se limpia
            // siempre, tambien si la pagina ya no esta.
            const id = randomUUID();
            const abortar = () => {
                options.client.pupPage
                    .evaluate((id) => {
                        const registros = (globalThis.__rhodizMediaDownloads ??=
                            new Map());
                        const controller = registros.get(id);
                        if (controller && controller !== 'aborted') {
                            controller.abort();
                        } else {
                            registros.set(id, 'aborted');
                        }
                    }, id)
                    .catch(() => {});
            };
            signal.addEventListener('abort', abortar, { once: true });
            try {
                res = await options.client.pupPage.evaluate(fetchData, url, {
                    ...opciones,
                    rhodizCancelId: id,
                });
            } catch (e) {
                if (signal.aborted) throw signal.reason;
                throw e;
            } finally {
                signal.removeEventListener('abort', abortar);
                await options.client.pupPage
                    .evaluate(
                        (id) => globalThis.__rhodizMediaDownloads?.delete(id),
                        id,
                    )
                    .catch(() => {});
            }
        }

        const filename =
            options.filename ||
            safeFilename(res.name || pUrl.pathname.split('/').pop());

        if (!mimetype) mimetype = res.mime;

        return new MessageMedia(mimetype, res.data, filename, res.size);
    }
}

module.exports = MessageMedia;
