'use strict';

/* Require Optional Dependencies */
try {
    var fs = require('fs-extra');
    var unzipper = require('unzipper');
    var yazl = require('yazl');
} catch {
    fs = undefined;
    unzipper = undefined;
    yazl = undefined;
}

const path = require('path');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { Events } = require('./../util/Constants');
const BaseAuthStrategy = require('./BaseAuthStrategy');

// Session archive limits (round 2, re-automator 09:37). A real WhatsApp
// Chromium profile keeps IndexedDB/Local Storage in a few hundred files
// and well under these caps; they exist so a hostile or corrupted store
// archive cannot fill the disk (zip bomb), not to trim real sessions.
// Ratio is only judged on files of 1 MiB or more, where a real database
// file never deflates 100:1.
const LIMITS = {
    maxEntries: 10000,
    maxFileBytes: 256 * 1024 * 1024,
    maxTotalBytes: 512 * 1024 * 1024,
    maxRatio: 100,
};

// Node timers overflow past 2^31-1 ms to 1 ms with a
// TimeoutOverflowWarning: every interval or delay is clamped here, at
// the use site too, so a mutated property cannot reintroduce it.
const MAX_TIMER_MS = 2147483647;
const timerMs = (value, min) =>
    Math.min(Math.max(Number(value) || min, min), MAX_TIMER_MS);

const CRC_TABLE = Array.from({ length: 256 }, (unused, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

// No symlink in any existing component of the path, the path itself
// included: a linked root or parent would silently move the session
// outside dataPath.
async function refuseSymlinks(target) {
    const parts = path.resolve(target).split(path.sep);
    let current = parts[0] + path.sep;
    for (const part of parts.slice(1)) {
        current = path.join(current, part);
        const st = await fs.promises.lstat(current).catch(() => null);
        if (!st) return;
        if (st.isSymbolicLink()) {
            throw new Error(`RemoteAuth: refusing symlink in ${current}`);
        }
    }
}

// Round 10: ONE admission predicate for the whole session zip,
// shared by backup and restore. Entry count, names (absolute,
// .. or backslash), types, duplicates, conflicts, real sizes,
// method, encryption, every cap and real content under Default
// are judged here and nowhere else. Restore tolerates omitted
// hostile entries in a foreign archive; a backup of our own
// must have none, or it would save a session restore restores
// without pieces (a backslash filename, legal on Linux, used
// to overwrite the good session with an unrestorable one).
function admitSessionZip(directory) {
    if (directory.files.length > LIMITS.maxEntries) {
        throw new Error(
            `RemoteAuth: zip exceeds limit of ${LIMITS.maxEntries} entries`,
        );
    }
    const plan = [];
    const omitted = [];
    const seen = new Set();
    const fileKeys = new Set();
    let total = 0;
    for (const entry of directory.files) {
        const name = entry.path;
        const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
        const type = mode & 0o170000;
        if (
            !name ||
            name.startsWith('/') ||
            name.includes('\\') ||
            name.split('/').includes('..')
        ) {
            omitted.push(name);
            continue;
        }
        const isDir = entry.type === 'Directory' || name.endsWith('/');
        if (type && type !== 0o100000 && type !== 0o040000) {
            omitted.push(name);
            continue;
        }
        const parts = name.split('/').filter((part) => part && part !== '.');
        if (!parts.length) {
            omitted.push(name);
            continue;
        }
        const key = parts.join('/');
        if (seen.has(key)) {
            throw new Error(`RemoteAuth: duplicate zip entry ${key}`);
        }
        // Round 3: sizes are always real numbers before any cap is
        // judged. A zip64 sentinel without its extra field leaves
        // unzipper with undefined, which used to skip the file,
        // total, ratio and streaming caps and write the bomb to
        // staging first. Only stored/deflate, never encrypted:
        // unzipper inflates every non-zero method, so method 12
        // with deflate data used to pass as deflate.
        const size = entry.uncompressedSize;
        const compressed = entry.compressedSize;
        if (
            !Number.isSafeInteger(size) ||
            size < 0 ||
            !Number.isSafeInteger(compressed) ||
            compressed < 0 ||
            ![0, 8].includes(entry.compressionMethod) ||
            entry.flags & 1 ||
            (isDir && size !== 0)
        ) {
            throw new Error(`RemoteAuth: zip entry not admitted: ${key}`);
        }
        if (
            parts.some((unused, i) =>
                fileKeys.has(parts.slice(0, i + 1).join('/')),
            ) ||
            (!isDir && [...seen].some((k) => k.startsWith(key + '/')))
        ) {
            throw new Error(`RemoteAuth: zip file/dir conflict: ${key}`);
        }
        seen.add(key);
        if (!isDir) {
            fileKeys.add(key);
            total += size;
            if (size > LIMITS.maxFileBytes) {
                throw new Error(
                    `RemoteAuth: zip file exceeds size limit: ${key}`,
                );
            }
            if (total > LIMITS.maxTotalBytes) {
                throw new Error('RemoteAuth: zip exceeds total size limit');
            }
            if (
                size >= 1024 * 1024 &&
                size > LIMITS.maxRatio * Math.max(compressed, 1)
            ) {
                throw new Error(
                    `RemoteAuth: zip compression ratio limit: ${key}`,
                );
            }
        }
        plan.push({ entry, isDir, parts });
    }
    // An empty archive, one with only traversal or one without a
    // real file under Default is not a session: it must never
    // replace the session that was there with an empty directory.
    if (
        !plan.some(
            ({ entry, isDir, parts }) =>
                !isDir &&
                parts[0] === 'Default' &&
                parts.length > 1 &&
                entry.uncompressedSize > 0,
        )
    ) {
        throw new Error('RemoteAuth: zip has no session content');
    }
    return { plan, omitted };
}

/**
 * Remote-based authentication
 * @param {object} options - options
 * @param {object} options.store - Remote database store instance
 * @param {string} options.clientId - Client id to distinguish instances if you are using multiple, otherwise keep null if you are using only one instance
 * @param {string} options.dataPath - Change the default path for saving session files, default is: "./.wwebjs_auth/"
 * @param {number} options.backupSyncIntervalMs - Sets the time interval for periodic session backups. Accepts values starting from 60000ms {1 minute}
 * @param {number} options.rmMaxRetries - Sets the maximum number of retries for removing the session directory
 */
class RemoteAuth extends BaseAuthStrategy {
    constructor({
        clientId,
        dataPath,
        store,
        backupSyncIntervalMs,
        rmMaxRetries,
    } = {}) {
        if (!fs || !unzipper || !yazl)
            throw new Error(
                'Optional Dependencies [fs-extra, unzipper, yazl] are required to use RemoteAuth. Make sure to run npm install correctly and remove the --no-optional flag',
            );
        super();

        const idRegex = /^[-_\w]+$/i;
        if (clientId && !idRegex.test(clientId)) {
            throw new Error(
                'Invalid clientId. Only alphanumeric characters, underscores and hyphens are allowed.',
            );
        }
        if (
            !Number.isFinite(backupSyncIntervalMs) ||
            backupSyncIntervalMs < 60000
        ) {
            throw new Error(
                'Invalid backupSyncIntervalMs. Accepts values starting from 60000ms {1 minute}.',
            );
        }
        // Round 9: validated here, not left to explode inside fs.rm
        // on a disconnect (-1, 1.5, NaN or a string all entered).
        if (
            rmMaxRetries != null &&
            (!Number.isSafeInteger(rmMaxRetries) ||
                rmMaxRetries < 0 ||
                rmMaxRetries > 1000)
        ) {
            throw new Error(
                'Invalid rmMaxRetries. Accepts an integer from 0 to 1000.',
            );
        }
        if (!store) throw new Error('Remote database store is required.');

        this.store = store;
        this.clientId = clientId;
        this.backupSyncIntervalMs = timerMs(backupSyncIntervalMs, 60000);
        this.dataPath = path.resolve(dataPath || './.wwebjs_auth/');
        this.tempDir = `${this.dataPath}/wwebjs_temp_session_${this.clientId}`;
        this.requiredDirs = [
            'Default',
            'IndexedDB',
            'Local Storage',
        ]; /* => Required Files & Dirs in WWebJS to restore session */
        this.rmMaxRetries = rmMaxRetries ?? 4;
        // Round 6: a session generation and a disconnect counter,
        // not a boolean. destroy/disconnect bump the generation
        // before their first await, so a ready still waiting
        // (60 s initial delay, store, backup) can tell the session
        // it was readying is gone; the counter keeps backups
        // blocked until the LAST overlapping disconnect is out.
        this.sessionGeneration = 0;
        this.disconnectsInFlight = 0;
    }

    async beforeBrowserInitialized() {
        const puppeteerOpts = this.client.options.puppeteer;
        const sessionDirName = this.clientId
            ? `RemoteAuth-${this.clientId}`
            : 'RemoteAuth';
        const dirPath = path.join(this.dataPath, sessionDirName);

        if (
            puppeteerOpts.userDataDir &&
            puppeteerOpts.userDataDir !== dirPath
        ) {
            throw new Error(
                'RemoteAuth is not compatible with a user-supplied userDataDir.',
            );
        }

        this.userDataDir = dirPath;
        this.sessionName = sessionDirName;

        await this.extractRemoteSession();

        this.client.options.puppeteer = {
            ...puppeteerOpts,
            userDataDir: dirPath,
        };
    }

    async logout() {
        await this.disconnect();
    }

    async destroy() {
        this.sessionGeneration++;
        clearInterval(this.backupSync);
    }

    async disconnect() {
        // Round 6: generation and counter first, before any await:
        // a ready in its 60 s wait is already stale, and no backup
        // opens from here until every overlapping disconnect ends
        // (a boolean let the first one out reopen the gate while
        // the second was still deleting in the store).
        this.sessionGeneration++;
        this.disconnectsInFlight++;
        clearInterval(this.backupSync);
        try {
            // Round 4: disconnect refuses the same symlinks everything
            // else refuses, before deleting anything, remote included. A
            // linked dataPath or userDataDir used to make the recursive
            // rm delete whatever the link pointed at.
            await refuseSymlinks(this.dataPath);
            if (this.userDataDir) await refuseSymlinks(this.userDataDir);
            // Round 5: a backup already in flight settles BEFORE anything
            // is deleted, and no new flight opens meanwhile. Deleting
            // first let a slow store.save finish afterwards and resurrect
            // the session a logout had just removed. A failed flight is
            // its caller's error; it never blocks the disconnect.
            if (this.backupInFlight) {
                await this.backupInFlight.promise.catch(() => {});
            }
            await refuseSymlinks(this.dataPath);
            if (this.userDataDir) await refuseSymlinks(this.userDataDir);
            // Panel A1-5: a flip interrupted halfway is settled
            // before deleting, so a logout removes the whole
            // session and no incoming sibling resurrects it on
            // the next start.
            await this.recoverInterruptedRestore();
            await this.deleteRemoteSession();

            let pathExists = await this.isValidPath(this.userDataDir);
            if (pathExists) {
                await fs.promises
                    .rm(this.userDataDir, {
                        recursive: true,
                        force: true,
                        maxRetries: this.rmMaxRetries,
                    })
                    .catch(() => {});
            }
        } finally {
            this.disconnectsInFlight--;
        }
    }

    async afterAuthReady() {
        // Round 6: ready belongs to the generation it started in,
        // reverified after EVERY wait. A disconnect during the
        // 60 s initial delay used to leave the backup and a live
        // periodic interval behind the logout, ready to resurrect
        // the deleted session if the profile reappeared. A ready
        // that arrives while a disconnect is running is stale too.
        if (this.disconnectsInFlight) return;
        const generation = this.sessionGeneration;
        const current = () =>
            generation === this.sessionGeneration && !this.disconnectsInFlight;
        const sessionExists = await this.store.sessionExists({
            session: this.sessionName,
        });
        if (!current()) return;
        if (!sessionExists) {
            await this.delay(
                60000,
            ); /* Initial delay sync required for session to be stable enough to recover */
            if (!current()) return;
            await this.storeRemoteSession({ emit: true });
            if (!current()) return;
        }
        var self = this;
        // Round 5: ready twice used to overwrite the handle and leave
        // the first interval alive and unreachable, still backing up
        // after destroy/disconnect. Only the last interval exists.
        clearInterval(this.backupSync);
        this.backupSync = setInterval(
            async function () {
                // An empty profile or a store down at backup time is
                // reported, never an unhandled rejection that takes
                // the client down with it.
                await self
                    .storeRemoteSession()
                    .catch((e) => console.error('RemoteAuth backup:', e));
            },
            timerMs(this.backupSyncIntervalMs, 60000),
        );
    }

    async storeRemoteSession(options) {
        // Round 4: one backup in flight, ever. The store contract
        // reads the fixed <session>.zip, so overlapping backups
        // (the 60 s interval with a slow store.save is enough) used
        // to rename over and delete each other's zip mid-save. A
        // caller that arrives during a backup joins that flight;
        // the next interval backs up fresh, and a failed flight
        // never blocks the following one.
        if (this.disconnectsInFlight) return;
        if (this.backupInFlight) {
            // Round 5: the flight remembers whether ANY participant
            // asked for the event; joining a silent flight used to
            // lose the emit entirely.
            if (options && options.emit) this.backupInFlight.emit = true;
            return this.backupInFlight.promise;
        }
        const flight = {
            emit: Boolean(options && options.emit),
            promise: null,
        };
        this.backupInFlight = flight;
        flight.promise = (async () => {
            try {
                const saved = await this.storeRemoteSessionOnce();
                if (saved && flight.emit)
                    this.client.emit(Events.REMOTE_SESSION_SAVED);
            } finally {
                if (this.backupInFlight === flight) this.backupInFlight = null;
            }
        })();
        return flight.promise;
    }

    async storeRemoteSessionOnce() {
        const pathExists = await this.isValidPath(this.userDataDir);
        if (!pathExists) return false;

        let compressedSessionPath;
        try {
            compressedSessionPath = await this.compressSession();
            await this.store.save({
                session: this.sessionName,
            });
            return true;
        } finally {
            const paths = compressedSessionPath ? [compressedSessionPath] : [];
            await Promise.allSettled(
                paths.map((p) =>
                    fs.promises.rm(p, {
                        recursive: true,
                        force: true,
                        maxRetries: this.rmMaxRetries,
                    }),
                ),
            );
        }
    }

    // Panel A1-5: settle a restore flip interrupted by a crash.
    // Siblings of userDataDir, on the same filesystem, so every
    // step is a rename: .rhodiz-incoming only ever holds a session
    // extracted and validated whole, .rhodiz-previous the one it
    // replaces. Incoming present means the flip was decided and is
    // finished here; previous alone goes back; previous beside a
    // session is the cleanup a crash skipped. A state the flip
    // never produces is not guessed at.
    async recoverInterruptedRestore() {
        if (!this.userDataDir) return;
        const incoming = `${this.userDataDir}.rhodiz-incoming`;
        const previous = `${this.userDataDir}.rhodiz-previous`;
        await refuseSymlinks(this.dataPath);
        await refuseSymlinks(this.userDataDir);
        await refuseSymlinks(incoming);
        await refuseSymlinks(previous);
        const stat = (p) => fs.promises.lstat(p).catch(() => null);
        const session = await stat(this.userDataDir);
        const inc = await stat(incoming);
        const prev = await stat(previous);
        if (inc && !inc.isDirectory()) {
            throw new Error(
                `RemoteAuth: refusing non-directory incoming ${incoming}`,
            );
        }
        if (inc) {
            if (session && prev) {
                throw new Error(
                    'RemoteAuth: ambiguous interrupted restore, ' +
                        'session, incoming and previous all present',
                );
            }
            if (session) {
                await fs.promises.rename(this.userDataDir, previous);
            }
            await fs.promises.rename(incoming, this.userDataDir);
            await fs.promises.chmod(this.userDataDir, 0o700);
            if (session || prev) {
                await fs.promises.rm(previous, {
                    recursive: true,
                    force: true,
                });
            }
        } else if (!session && prev) {
            await fs.promises.rename(previous, this.userDataDir);
        } else if (prev) {
            await fs.promises.rm(previous, {
                recursive: true,
                force: true,
            });
        }
    }

    async extractRemoteSession() {
        // Round 3: the previous session is never deleted before the
        // remote archive is downloaded and fully validated.
        // unCompressSession extracts to private staging and only a
        // complete, valid archive replaces userDataDir; a corrupt or
        // empty store archive leaves the session that was there.
        await this.recoverInterruptedRestore();
        await fs.promises.mkdir(this.dataPath, {
            recursive: true,
            mode: 0o700,
        });
        const compressedSessionPath = path.join(
            this.dataPath,
            `${this.sessionName}.zip`,
        );
        const sessionExists = await this.store.sessionExists({
            session: this.sessionName,
        });
        if (sessionExists) {
            const existing = await fs.promises
                .lstat(compressedSessionPath)
                .catch(() => null);
            if (existing && !existing.isFile()) {
                throw new Error(
                    `RemoteAuth: refusing symlink or special zip ${compressedSessionPath}`,
                );
            }
            if (existing) await fs.promises.unlink(compressedSessionPath);
            await this.store.extract({
                session: this.sessionName,
                path: compressedSessionPath,
            });
            await this.unCompressSession(compressedSessionPath);
        } else {
            await fs.promises.rm(this.userDataDir, {
                recursive: true,
                force: true,
                maxRetries: this.rmMaxRetries,
            });
            await fs.promises.mkdir(this.userDataDir, {
                recursive: true,
                mode: 0o700,
            });
            await fs.promises.chmod(this.userDataDir, 0o700);
        }
    }

    async deleteRemoteSession() {
        const sessionExists = await this.store.sessionExists({
            session: this.sessionName,
        });
        if (sessionExists)
            await this.store.delete({ session: this.sessionName });
    }

    async compressSession() {
        await refuseSymlinks(this.dataPath);
        await refuseSymlinks(this.userDataDir);
        await fs.promises.mkdir(this.dataPath, {
            recursive: true,
            mode: 0o700,
        });
        const outPath = path.join(this.dataPath, `${this.sessionName}.zip`);
        const existing = await fs.promises.lstat(outPath).catch(() => null);
        if (existing && !existing.isFile()) {
            throw new Error(
                `RemoteAuth: refusing symlink or special zip target ${outPath}`,
            );
        }
        // Round 3: a fresh private mkdtemp on every backup, never the
        // predictable tempDir. A planted tempDir/Default symlink is
        // never emptied or followed, and a planted hardlink or the
        // leftovers of a crashed run can never travel in the session.
        // tempDir stays as a property for compatibility, unused.
        const staging = await fs.promises.mkdtemp(
            path.join(this.dataPath, '.rhodiz-session-'),
        );
        try {
            const tree = path.join(staging, 'tree');
            const stageDefaultPath = path.join(tree, 'Default');
            await fs.promises.mkdir(stageDefaultPath, {
                recursive: true,
                mode: 0o700,
            });
            await this.copyByRequiredDirs(
                path.join(this.userDataDir, 'Default'),
                stageDefaultPath,
            );
            // yazl, no archiver: archiver 8 fija readdir-glob 3 ->
            // minimatch 10 vulnerable y los overrides del repo no viajan
            // al consumidor. La copia previa ya dejo fuera symlinks,
            // hardlinks y especiales; aqui solo entran directorios y
            // ficheros regulares (lstat, nunca seguir enlaces), con
            // modo privado en el propio zip.
            const zipfile = new yazl.ZipFile();
            let contentBytes = 0;
            const intended = [];
            const addTree = (dir) => {
                for (const entry of fs.readdirSync(dir, {
                    withFileTypes: true,
                })) {
                    const full = path.join(dir, entry.name);
                    const rel = path
                        .relative(tree, full)
                        .split(path.sep)
                        .join('/');
                    intended.push(rel);
                    if (entry.isDirectory()) {
                        zipfile.addEmptyDirectory(rel, { mode: 0o40700 });
                        addTree(full);
                    } else if (entry.isFile()) {
                        contentBytes += fs.statSync(full).size;
                        zipfile.addFile(full, rel, { mode: 0o100600 });
                    }
                }
            };
            addTree(tree);
            // Round 4: symmetric with restore. An emptied or
            // recreated profile (no Default, empty directories, only
            // zero-byte files) has no content, and backing it up used
            // to overwrite the good remote session with a zip restore
            // itself would reject, on the periodic interval, alone.
            // Nothing is renamed over the target and store.save is
            // never reached.
            if (!contentBytes) {
                throw new Error(
                    'RemoteAuth: session has no content to back up',
                );
            }
            // Written 0600 with O_EXCL in the private staging and
            // renamed over the target: a pre-existing 0644 zip never
            // holds the session, and no link is followed or truncated.
            const staged = path.join(staging, 'session.zip');
            const out = fs.createWriteStream(staged, {
                mode: 0o600,
                flags: 'wx',
            });
            await new Promise((resolve, reject) => {
                out.once('close', resolve);
                out.once('error', reject);
                zipfile.outputStream.once('error', reject);
                zipfile.outputStream.pipe(out);
                zipfile.end();
            });
            await fs.promises.chmod(staged, 0o600);
            // Round 10: the exact admission restore will judge,
            // on the zip just written and before it can replace
            // anything, with no omitted entry of our own.
            const { plan, omitted } = admitSessionZip(
                await unzipper.Open.file(staged),
            );
            // And the archive must hold exactly the entries that were
            // meant: yazl silently turns a backslash into a slash, so
            // judging the written zip alone would bless a session
            // whose file restore puts somewhere else.
            // Arrays, not a joined string: a filename may legally
            // carry a newline, and fidelity must not be ambiguous.
            const restored = plan.map(({ parts }) => parts.join('/')).sort();
            if (
                omitted.length ||
                JSON.stringify(restored) !==
                    JSON.stringify(intended.slice().sort())
            ) {
                throw new Error(
                    'RemoteAuth: session entry restore would not ' +
                        `preserve: ${omitted[0] || 'entry names differ'}`,
                );
            }
            await fs.promises.rename(staged, outPath);
        } finally {
            await fs.promises.rm(staging, { recursive: true, force: true });
        }
        return outPath;
    }

    async unCompressSession(compressedSessionPath) {
        // Extraccion propia contenida, no unzipper.Extract a ciegas:
        // entradas absolutas, con .. o backslash, symlinks y especiales
        // se omiten; duplicados, CRC incorrecto, tamano real distinto
        // del declarado y cualquier tope (entradas, fichero, total,
        // ratio) rechazan. Todo se extrae a un staging privado y solo
        // una extraccion completa sustituye la sesion: un zip corrupto
        // no deja sesion parcial ni toca la anterior. 0700/0600 siempre.
        await this.recoverInterruptedRestore();
        const zipStat = await fs.promises.lstat(compressedSessionPath);
        if (!zipStat.isFile()) {
            throw new Error(
                `RemoteAuth: refusing symlink or special zip ${compressedSessionPath}`,
            );
        }
        const { plan } = admitSessionZip(
            await unzipper.Open.file(compressedSessionPath),
        );
        await fs.promises.mkdir(this.dataPath, {
            recursive: true,
            mode: 0o700,
        });
        const staging = await fs.promises.mkdtemp(
            path.join(this.dataPath, '.rhodiz-extract-'),
        );
        try {
            for (const { entry, isDir, parts } of plan) {
                const dest = path.join(staging, ...parts);
                if (isDir) {
                    await fs.promises.mkdir(dest, {
                        recursive: true,
                        mode: 0o700,
                    });
                    continue;
                }
                await fs.promises.mkdir(path.dirname(dest), {
                    recursive: true,
                    mode: 0o700,
                });
                let bytes = 0;
                let crc = 0xffffffff;
                const meter = new Transform({
                    transform(chunk, encoding, callback) {
                        bytes += chunk.length;
                        // Tope DURANTE el streaming: un declarado pequeno
                        // que expande a bomba se corta al pasarlo, no al
                        // terminar de escribirla.
                        if (bytes > entry.uncompressedSize) {
                            return callback(
                                new Error(
                                    `RemoteAuth: zip entry size mismatch: ${entry.path}`,
                                ),
                            );
                        }
                        for (const byte of chunk) {
                            crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
                        }
                        callback(null, chunk);
                    },
                });
                await pipeline(
                    entry.stream(),
                    meter,
                    fs.createWriteStream(dest, { mode: 0o600, flags: 'wx' }),
                );
                if (bytes !== entry.uncompressedSize) {
                    throw new Error(
                        `RemoteAuth: zip entry size mismatch: ${entry.path}`,
                    );
                }
                if ((crc ^ 0xffffffff) >>> 0 !== entry.crc32 >>> 0) {
                    throw new Error(
                        `RemoteAuth: zip entry CRC mismatch: ${entry.path}`,
                    );
                }
                await fs.promises.chmod(dest, 0o600);
            }
        } catch (e) {
            await fs.promises.rm(staging, { recursive: true, force: true });
            throw e;
        }
        // Panel A1-5: the flip itself is crash-safe, not only the
        // extraction. The complete, validated staging is renamed to
        // the deterministic incoming sibling and the same recovery
        // that runs at every start settles it: old session aside,
        // incoming in place, old removed. A power cut between any
        // two steps leaves a state recoverInterruptedRestore()
        // finishes, never a missing or half session.
        await this.recoverInterruptedRestore();
        await fs.promises.rename(
            staging,
            `${this.userDataDir}.rhodiz-incoming`,
        );
        await this.recoverInterruptedRestore();
        await fs.promises.unlink(compressedSessionPath);
    }

    async copyByRequiredDirs(from, to) {
        // Copia solo directorios y ficheros regulares segun lstat:
        // symlinks (raiz Default incluida, a fuera, internos o rotos),
        // hardlinks, FIFOs y especiales se omiten sin tumbar la copia;
        // cada fichero se abre O_NOFOLLOW y se reverifica por fstat, y
        // la sesion viaja 0700/0600.
        const root = await fs.promises.lstat(from).catch(() => null);
        if (!root || !root.isDirectory()) return;
        const copyTree = async (src, dest) => {
            const st = await fs.promises.lstat(src).catch(() => null);
            if (!st || st.isSymbolicLink()) return;
            if (st.isDirectory()) {
                await fs.promises.mkdir(dest, { recursive: true, mode: 0o700 });
                // Round 11: names are read as BYTES. As text, a
                // non-UTF-8 filename (legal on Linux) came back with
                // a replacement character, did not exist and was
                // omitted without a word, so the interval overwrote
                // the good session with an incomplete one. What the
                // zip cannot represent is refused by name before the
                // store, never silently dropped; a real U+FFFD is
                // valid UTF-8 and travels.
                for (const name of await fs.promises.readdir(src, {
                    encoding: 'buffer',
                })) {
                    // Round 12: judge the raw entry before its name.
                    // Symlinks and specials are omitted by contract,
                    // so a non-UTF-8 symlink must not kill the whole
                    // backup; and ignoreBOM keeps a leading BOM as
                    // part of a valid name instead of silently
                    // looking for a different file.
                    const cruda = Buffer.concat([
                        Buffer.from(src + path.sep),
                        name,
                    ]);
                    const entrada = await fs.promises
                        .lstat(cruda)
                        .catch(() => null);
                    if (
                        !entrada ||
                        entrada.isSymbolicLink() ||
                        (!entrada.isDirectory() &&
                            !(entrada.isFile() && entrada.nlink === 1))
                    ) {
                        continue;
                    }
                    let texto;
                    try {
                        texto = new TextDecoder('utf-8', {
                            fatal: true,
                            ignoreBOM: true,
                        }).decode(name);
                    } catch {
                        throw new Error(
                            'RemoteAuth: session filename is not valid ' +
                                'UTF-8 and the zip would not preserve it',
                        );
                    }
                    await copyTree(
                        path.join(src, texto),
                        path.join(dest, texto),
                    );
                }
            } else if (st.isFile() && st.nlink === 1) {
                const handle = await fs.promises.open(
                    src,
                    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0),
                );
                const real = await handle.stat();
                if (!real.isFile() || real.nlink !== 1) {
                    await handle.close();
                    return;
                }
                await pipeline(
                    handle.createReadStream(),
                    fs.createWriteStream(dest, { mode: 0o600, flags: 'wx' }),
                );
                await fs.promises.chmod(dest, 0o600);
            }
        };
        for (const d of this.requiredDirs) {
            const src = path.join(from, d);
            if (await this.isValidPath(src)) {
                await copyTree(src, path.join(to, path.basename(src)));
            }
        }
    }

    async isValidPath(path) {
        try {
            await fs.promises.access(path);
            return true;
        } catch {
            return false;
        }
    }

    async delay(ms) {
        return new Promise((resolve) => setTimeout(resolve, timerMs(ms, 0)));
    }
}

RemoteAuth.LIMITS = LIMITS;

module.exports = RemoteAuth;
