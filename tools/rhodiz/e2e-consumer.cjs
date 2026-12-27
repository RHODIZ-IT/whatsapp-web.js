'use strict';
// E2E del consumidor instalado: API publica y Chromium real de puppeteer
// contra HTTP local. La sesion autenticada de WhatsApp no se simula.
// puppeteer es ESM: import() dinamico, sin ExperimentalWarning de require.
const assert = require('assert');
const http = require('http');
const {
    Client,
    LocalAuth,
    Location,
    Poll,
    version,
} = require('whatsapp-web.js');

(async () => {
    assert.ok(version);
    const loc = new Location(29.7, -95.2, { name: 'E2E', address: 'local' });
    assert.strictEqual(loc.latitude, 29.7);
    assert.ok(new Poll('q', ['a', 'b']));
    const client = new Client({
        authStrategy: new LocalAuth({ clientId: 'e2e', dataPath: './auth' }),
    });
    assert.ok(client && typeof client.initialize === 'function');
    const srv = http.createServer((q, r) => {
        r.end('<title>e2e</title><h1>hola</h1>');
    });
    await new Promise((res) => srv.listen(0, '127.0.0.1', res));
    const puppeteer = (await import('puppeteer')).default;
    const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${srv.address().port}/`);
        assert.strictEqual(await page.title(), 'e2e');
        assert.strictEqual(
            await page.$eval('h1', (e) => e.textContent),
            'hola',
        );
    } finally {
        await browser.close();
        srv.close();
    }
    console.log(
        'E2E whatsapp-web.js OK: paquete consumidor, API y Chromium real; sesion WhatsApp no simulada',
    );
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
