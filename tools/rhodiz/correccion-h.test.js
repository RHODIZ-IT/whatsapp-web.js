'use strict';

// H1/H2 (2026-12-16): la guarda G fijaba el dia de hoy (3.1 sin
// marcar en el test real y literales sin marcar en los casos), asi
// que el cierre legitimo era rojo en la suite y asentar un PROCEDE
// exigia tocar el test en el mismo cambio, en circulo; y los cuatro
// documentos reales en CRLF tumbaban helpers que asumian LF. Este
// test no juzga una copia de la logica: corre las guardas G y F1
// reales enteras, tal cual estan en el arbol, sobre mini-arboles con
// los documentos reales en cada punto legitimo de la progresion y
// en CRLF y CR, con la contradiccion como control rojo para que un
// verde no pueda ser vacio.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const PASOS = ['3.1', '3.2', '3.3'];
const DESCRIPCIONES = {
    3.1: 'automator distinto sobre todo af000e7..cabeza nueva',
    3.2: 'revision focalizada, panel 4 y Opi sobre cabeza exacta',
    3.3: 'push/PR, CI vigilada y puerta de produccion con sesion real',
};
const BASE = 'openspec/changes/whatsapp-panel-1-4/';
const FICHEROS = {
    proposal: `${BASE}proposal.md`,
    tasks: `${BASE}tasks.md`,
    spec: `${BASE}specs/ci-dependencias-docs/spec.md`,
    ledger: 'tools/rhodiz/LEDGER.md',
};
const GUARDAS = [
    'tools/rhodiz/correccion-g.test.js',
    'tools/rhodiz/correccion-f1.test.js',
];
const sinCrlf = (texto) => texto.replace(/\r\n?/g, '\n');
const REALES = Object.fromEntries(
    Object.entries(FICHEROS).map(([k, f]) => [
        k,
        sinCrlf(fs.readFileSync(f, 'utf8')),
    ]),
);

// Casillas y estado a un punto dado, parta el arbol del punto que
// parta: si un reemplazo no encuentra su ancla, el test lo dice en
// vez de juzgar unos documentos sin mover.
function documentos(marcas, estados, nada) {
    let tasks = REALES.tasks;
    PASOS.forEach((id, i) => {
        const ancla = new RegExp(`^- \\[.] ${id.replace('.', '\\.')} `, 'm');
        assert.match(tasks, ancla, `sin casilla ${id} que mover`);
        tasks = tasks.replace(ancla, `- [${marcas[i]}] ${id} `);
    });
    const estado = /^- Estado vigente: [\s\S]*?(?=\n## Impact\n)/m;
    assert.match(REALES.proposal, estado, 'sin estado vigente que mover');
    const bullet =
        '- Estado vigente: ' +
        PASOS.map((id, i) => `${id} ${DESCRIPCIONES[id]}: ${estados[i]}`).join(
            '; ',
        ) +
        '.' +
        (nada ? ' Nada certificado.' : '') +
        '\n';
    return {
        ...REALES,
        tasks,
        proposal: REALES.proposal.replace(estado, bullet),
    };
}

function correGuardas(docs, salto = '\n') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rhodiz-h-'));
    try {
        for (const [k, f] of Object.entries(FICHEROS)) {
            fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
            const contenido = docs[k].replace(/\n/g, salto);
            assert.ok(contenido.includes(salto), `salto no aplicado en ${f}`);
            fs.writeFileSync(path.join(dir, f), contenido);
        }
        for (const f of GUARDAS) fs.copyFileSync(f, path.join(dir, f));
        const env = { ...process.env };
        delete env.NODE_TEST_CONTEXT;
        return spawnSync(process.execPath, ['--test', ...GUARDAS], {
            cwd: dir,
            encoding: 'utf8',
            env,
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

const PUNTOS = [
    [
        'todo pendiente',
        [' ', ' ', ' '],
        ['pendiente', 'pendiente', 'pendiente'],
        true,
    ],
    ['3.1 hecho', ['x', ' ', ' '], ['hecho', 'pendiente', 'pendiente'], true],
    [
        '3.1 y 3.2 hechos',
        ['x', 'x', ' '],
        ['hecho', 'hecho', 'pendiente'],
        true,
    ],
    ['todo hecho', ['x', 'x', 'x'], ['hecho', 'hecho', 'hecho'], false],
];

test('H1: cada punto legitimo pasa las guardas reales enteras', () => {
    for (const [nombre, marcas, estados, nada] of PUNTOS) {
        const r = correGuardas(documentos(marcas, estados, nada));
        assert.equal(r.status, 0, `${nombre}:\n${r.stdout}${r.stderr}`);
    }
});

test('H2: CRLF y CR se juzgan igual que LF, helpers incluidos', () => {
    const [, marcas, estados, nada] = PUNTOS[0];
    const [, marcas31, estados31, nada31] = PUNTOS[1];
    const casos = [
        ['CRLF todo pendiente', documentos(marcas, estados, nada), '\r\n'],
        ['CR todo pendiente', documentos(marcas, estados, nada), '\r'],
        ['CRLF 3.1 hecho', documentos(marcas31, estados31, nada31), '\r\n'],
    ];
    for (const [nombre, docs, salto] of casos) {
        const r = correGuardas(docs, salto);
        assert.equal(r.status, 0, `${nombre}:\n${r.stdout}${r.stderr}`);
    }
});

test('H1/H2 control rojo: la contradiccion sigue roja en LF y CRLF', () => {
    const docs = documentos(
        ['x', ' ', ' '],
        ['pendiente', 'pendiente', 'pendiente'],
        true,
    );
    for (const salto of ['\n', '\r\n']) {
        const r = correGuardas(docs, salto);
        assert.notEqual(r.status, 0, `contradiccion verde:\n${r.stdout}`);
        assert.match(
            r.stdout + r.stderr,
            /3\.1: tasks dice hecho y proposal pendiente/,
        );
    }
});
