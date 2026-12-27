'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const RemoteAuth = require('../../src/authStrategies/RemoteAuth');

test('RemoteAuth comprime y restaura sesion sintetica con yazl', async () => {
    const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-auth-'));
    const auth = new RemoteAuth({
        clientId: 't1',
        dataPath,
        store: {},
        backupSyncIntervalMs: 60000,
    });
    auth.sessionName = 'RemoteAuth-t1';
    auth.userDataDir = path.join(dataPath, 'RemoteAuth-t1');
    const def = path.join(auth.userDataDir, 'Default');
    fs.mkdirSync(path.join(def, 'IndexedDB'), { recursive: true });
    fs.mkdirSync(path.join(def, 'Local Storage'), { recursive: true });
    fs.writeFileSync(path.join(def, 'IndexedDB', 'a.txt'), 'hola');
    fs.writeFileSync(path.join(def, 'Local Storage', 'b.txt'), 'mundo');
    fs.writeFileSync(path.join(def, 'ignorado.txt'), 'fuera');
    const zip = await auth.compressSession();
    assert.ok(fs.statSync(zip).size > 0);
    fs.rmSync(auth.userDataDir, { recursive: true });
    await auth.unCompressSession(zip);
    assert.equal(
        fs.readFileSync(path.join(def, 'IndexedDB', 'a.txt'), 'utf8'),
        'hola',
    );
    assert.equal(
        fs.readFileSync(path.join(def, 'Local Storage', 'b.txt'), 'utf8'),
        'mundo',
    );
    assert.equal(fs.existsSync(path.join(def, 'ignorado.txt')), false);
});
test('API publica carga con puppeteer 26 sin sesion', () => {
    const lib = require('../../index');
    assert.equal(typeof lib.Client, 'function');
    assert.ok(lib.version);
    const c = new lib.Client({
        authStrategy: new lib.LocalAuth({
            clientId: 't',
            dataPath: os.tmpdir(),
        }),
    });
    assert.equal(typeof c.initialize, 'function');
});
