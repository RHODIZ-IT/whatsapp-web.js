'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { CHROME, checkAllActions } = require('./ci-guard');

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lock = fs.readFileSync('package-lock.json', 'utf8');

test('sin taffydb ni jsdoc-baseline; JSDoc 4 exacto y sin plantilla', () => {
    assert.doesNotMatch(lock, /taffydb|jsdoc-baseline/);
    assert.equal(pkg.devDependencies.jsdoc, '4.0.5');
    assert.equal(
        JSON.parse(fs.readFileSync('.jsdoc.json', 'utf8')).opts.template,
        undefined,
    );
});
test('majors seguros y suelo Node de puppeteer 26', () => {
    assert.equal(pkg.dependencies.puppeteer, '26.2.0');
    assert.equal(pkg.optionalDependencies.yazl, '3.3.1');
    assert.equal(pkg.optionalDependencies.unzipper, '0.12.5');
    assert.match(pkg.devDependencies.mocha, /^\^12\./);
    assert.equal(pkg.engines.node, '>=22.12.0');
});
test('O4: unicos overrides, especificados en el ledger', () => {
    assert.deepEqual(pkg.overrides, {
        glob: '14.0.9',
        'minimatch@^10.2.2': '11.0.13',
    });
    const ledger = fs.readFileSync('tools/rhodiz/LEDGER.md', 'utf8');
    for (const s of [
        'glob',
        '14.0.9',
        'minimatch',
        '11.0.13',
        'S5',
        'O5',
        'O6',
    ]) {
        assert.match(ledger, new RegExp(s.replace('.', '\\.')));
    }
});
test('Chromium fijado es la revision de puppeteer-core del lock', () => {
    const rev = fs.readFileSync(
        'node_modules/puppeteer-core/lib/puppeteer/revisions.js',
        'utf8',
    );
    assert.match(rev, new RegExp(`chrome: '${CHROME.replaceAll('.', '\\.')}'`));
});
test('S4: todas las acciones de todos los workflows por SHA', () => {
    assert.deepEqual(checkAllActions(), []);
});
test('mocha 12 corre con glob/minimatch overridden', () => {
    const os = require('node:os');
    const path = require('node:path');
    const { spawnSync } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mocha-'));
    fs.writeFileSync(path.join(dir, 'x.test.js'), "it('ok', () => {});\n");
    const run = spawnSync(
        process.execPath,
        ['node_modules/mocha/bin/mocha.js', path.join(dir, '*.test.js')],
        { encoding: 'utf8' },
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /1 passing/);
});

test('fluent-ffmpeg deprecated fuera del arbol y del lock', () => {
    assert.equal(pkg.dependencies['fluent-ffmpeg'], undefined);
    assert.doesNotMatch(lock, /fluent-ffmpeg/);
});
