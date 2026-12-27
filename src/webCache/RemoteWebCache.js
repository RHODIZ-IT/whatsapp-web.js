// fetch global de Node >=22.12 (suelo del paquete); node-fetch fuera.
const { WebCache, VersionResolveError } = require('./WebCache');

/**
 * RemoteWebCache - Fetches a WhatsApp Web version index from a remote server
 * @param {object} options - options
 * @param {string} options.remotePath - Endpoint that should be used to fetch the version index. Use {version} as a placeholder for the version number.
 * @param {number} options.timeoutMs - Hard deadline for the fetch, in milliseconds.
 * @param {number} options.maxBytes - Maximum response size in bytes, default 64 MiB.
 * @param {boolean} options.strict - If true, will throw an error if the requested version can't be fetched. If false, will resolve to the latest version. Defaults to false.
 */
class RemoteWebCache extends WebCache {
    constructor(options = {}) {
        super();

        if (!options.remotePath)
            throw new Error(
                'webVersionCache.remotePath is required when using the remote cache',
            );
        this.remotePath = options.remotePath;
        this.strict = options.strict || false;
        if (
            options.timeoutMs !== undefined &&
            (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0)
        )
            throw new TypeError('timeoutMs must be a positive number');
        // Acotado: 2^31 nunca llega crudo al timer.
        this.timeoutMs = Math.min(options.timeoutMs || 30000, 300000);
        if (
            options.maxBytes !== undefined &&
            (!Number.isFinite(options.maxBytes) || options.maxBytes <= 0)
        )
            throw new TypeError('maxBytes must be a positive number');
        // El indice de una version son pocos MiB; 64 MiB es tope real,
        // no ausencia de limite en memoria.
        this.maxBytes = options.maxBytes || 64 * 1024 * 1024;
    }

    async resolve(version) {
        try {
            // Con funcion y escapada: una version '$&' no reinserta el
            // placeholder y '/', '?' o '#' no reescriben la ruta. Dentro
            // del try (ronda 5): un surrogate suelto es URIError, y eso
            // tambien es el contrato strict (null o VersionResolveError),
            // no una excepcion cruda.
            const remotePath = this.remotePath.replaceAll('{version}', () =>
                encodeURIComponent(version),
            );
            const cachedRes = await fetch(remotePath, {
                signal: AbortSignal.timeout(this.timeoutMs),
            });
            if (cachedRes.ok) {
                // Con await y en streaming dentro del try: un cuerpo
                // colgado u oversize con strict=false resuelve null, no
                // un AbortError crudo, y el tope se juzga al leer.
                const chunks = [];
                let total = 0;
                if (cachedRes.body) {
                    const reader = cachedRes.body.getReader();
                    for (;;) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        total += value.length;
                        if (total > this.maxBytes) {
                            await reader.cancel();
                            throw new Error(
                                `Remote version exceeds ${this.maxBytes} bytes`,
                            );
                        }
                        chunks.push(value);
                    }
                }
                // Una respuesta vacia (200 sin cuerpo o 204) no es una
                // version: mismo contrato que MessageMedia, null o
                // error segun strict, nunca '' inyectado como indice.
                if (!total) throw new Error('Remote version response is empty');
                return new TextDecoder().decode(
                    Buffer.concat(chunks.map((c) => Buffer.from(c))),
                );
            }
        } catch (err) {
            console.error(`Error fetching version ${version} from remote`, err);
        }

        if (this.strict)
            throw new VersionResolveError(
                `Couldn't load version ${version} from the archive`,
            );
        return null;
    }

    async persist() {
        // Nothing to do here
    }
}

module.exports = RemoteWebCache;
