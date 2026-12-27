'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const os = require('node:os');
const path = require('node:path');
const {
    CONTROLLED,
    checkAllActions,
    checkWorkflow,
    main,
} = require('./ci-guard');

const valid = `
name: Lint
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
permissions:
  contents: read
jobs:
  x:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803
        with:
          persist-credentials: false
      - uses: actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38
        with:
          node-version: '22.12.0'
      - run: npm ci --ignore-scripts
      - run: node tools/rhodiz/ci-guard.js
      - run: npm run types:check
      - run: npm run test:ci-guard
      - run: npm run lint
      - run: npm run format:check
`;

test('los workflows controlados reales pasan', () => {
    for (const name of CONTROLLED) {
        assert.deepEqual(
            checkWorkflow(name, fs.readFileSync(name, 'utf8')),
            [],
        );
    }
});
test('muestra valida pasa y un comentario no satisface presencia', () => {
    assert.deepEqual(checkWorkflow('lint.yml', valid), []);
    const mutated = valid.replace(
        'persist-credentials: false',
        '# persist-credentials: false',
    );
    assert.match(checkWorkflow('lint.yml', mutated).join('\n'), /credenciales/);
});
test('etiqueta movil, lts, matriz y fichero de version fallan', () => {
    for (const mutated of [
        valid.replace('@d23441a48e516b6c34aea4fa41551a30e30af803', '@v4'),
        valid.replace("'22.12.0'", "'lts/*'"),
        valid.replace("'22.12.0'", "'latest'"),
        `${valid}\n    matrix:\n      node: [22]\n`,
        valid.replace("node-version: '22.12.0'", 'node-version-file: .nvmrc'),
        valid.replace("'22.12.0'", '${{ env.NODE }}'),
    ]) {
        assert.notDeepEqual(checkWorkflow('lint.yml', mutated), []);
    }
});
test('npm install, escritura y fallos silenciados fallan', () => {
    for (const extra of [
        '      - run: npm install',
        '  issues: write',
        '      - run: npm run lint || true',
        '    continue-on-error: true',
    ]) {
        assert.notDeepEqual(
            checkWorkflow('lint.yml', `${valid}\n${extra}`),
            [],
        );
    }
});
test('segundo setup de Node y accion compuesta fallan', () => {
    assert.notDeepEqual(
        checkWorkflow('lint.yml', `${valid}\n          node-version: '24.0.0'`),
        [],
    );
    assert.notDeepEqual(
        checkWorkflow(
            'lint.yml',
            `${valid}\n      - uses: ./.github/actions/x`,
        ),
        [],
    );
});
test('E2E exige Chromium fijado', () => {
    assert.match(
        checkWorkflow('rhodiz-ci-e2e.yml', valid).join('\n'),
        /Chromium/,
    );
});

test('vacio caza permisos, acciones, node, instalacion y formato', () => {
    const errors = checkWorkflow('lint.yml', '').join('\n');
    for (const s of [
        /permisos/,
        /sin acciones/,
        /sin checkout/,
        /setup-node/,
        /exactamente un/,
        /instalacion/,
        /formato/,
    ]) {
        assert.match(errors, s);
    }
    assert.match(
        checkWorkflow('rhodiz-ci-e2e.yml', '').join('\n'),
        /falta puerta/,
    );
});
test('main real pasa y raiz rota caza SHA y ausentes', () => {
    assert.deepEqual(main(), []);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'x.yml'),
        'steps:\n  - uses: a/b@v1\n',
    );
    fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'notas.txt'),
        'uses: a/b@v1',
    );
    const before = process.exitCode;
    const errors = main(dir).join('\n');
    process.exitCode = before;
    // Ronda 3: sin gobierno, main para antes de cargar el parser yaml;
    // el SHA lo sigue cazando checkAllActions directo.
    assert.match(errors, /gobierno|ausente/);
    assert.match(checkAllActions(dir).join('\n'), /no fijada por SHA/);
    assert.match(checkAllActions(dir).join('\n'), /ausente/);
});
