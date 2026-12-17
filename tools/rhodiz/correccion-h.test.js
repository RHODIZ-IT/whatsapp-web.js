'use strict';

// H1/H2 (2026-12-17): la guarda G fijaba el estado del dia en que se
// escribio. Su primer test exigia 3.1 sin marcar y los helpers de
// G2-G4 buscaban las lineas «- [ ]» literales, asi que el cierre
// legitimo de 3.1 (casilla y estado a la vez, el unico movimiento
// libre de los sellos) tumbaba la suite, y arreglar el test cambiaba
// la cabeza y devolvia el frente al Paso 1: un circulo sin salida.
// Ademas los helpers leian los documentos reales en crudo y solo
// sabian LF: los cuatro documentos en CRLF tumbaban tres tests
// aunque la guarda normaliza los saltos. Este test ejerce las
// guardas F1 y G de verdad, en un arbol temporal, en cada punto
// legitimo del cierre y con CRLF real, y exige que una
// contradiccion siga siendo roja en los dos saltos de linea.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { after } = require('node:test');

const BASE = 'openspec/changes/whatsapp-panel-1-4/';
const FICHEROS = [
    `${BASE}proposal.md`,
    `${BASE}tasks.md`,
    `${BASE}specs/ci-dependencias-docs/spec.md`,
    'tools/rhodiz/LEDGER.md',
    'tools/rhodiz/correccion-f1.test.js',
    'tools/rhodiz/correccion-g.test.js',
];
const DOCUMENTOS = FICHEROS.slice(0, 4);
const PASOS = ['3.1', '3.2', '3.3'];
const temporales = [];
after(() => {
    for (const dir of temporales)
        fs.rmSync(dir, { recursive: true, force: true });
});

const sinCrlf = (texto) => texto.replace(/\r\n?/g, '\n');

// El unico movimiento libre de los sellos: las casillas 3.x y el
// bullet de estado, a la vez, hasta el punto pedido. Las
// descripciones salen del bullet real, no de una copia que pueda
// quedarse vieja.
function moverCierre(dir, hechos) {
    const rutaTasks = path.join(dir, `${BASE}tasks.md`);
    let tasks = sinCrlf(fs.readFileSync(rutaTasks, 'utf8'));
    PASOS.forEach((id, i) => {
        const marca = i < hechos ? 'x' : ' ';
        tasks = tasks.replace(
            new RegExp(`^- \\[.\\] ${id.replace('.', '\\.')} `, 'm'),
            `- [${marca}] ${id} `,
        );
    });
    fs.writeFileSync(rutaTasks, tasks);
    const rutaProposal = path.join(dir, `${BASE}proposal.md`);
    const proposal = sinCrlf(fs.readFileSync(rutaProposal, 'utf8'));
    const bullet = proposal.match(
        /^- Estado vigente: [\s\S]*?(?=\n## Impact\n)/m,
    )[0];
    const clausulas = bullet
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/ Nada certificado\.$/, '')
        .replace(/\.$/, '')
        .slice('- Estado vigente: '.length)
        .split('; ')
        .map((clausula, i) =>
            clausula.replace(
                /: (pendiente|hecho)$/,
                `: ${i < hechos ? 'hecho' : 'pendiente'}`,
            ),
        );
    const nuevo =
        '- Estado vigente: ' +
        clausulas.join('; ') +
        '.' +
        (hechos < PASOS.length ? ' Nada certificado.' : '') +
        '\n';
    fs.writeFileSync(rutaProposal, proposal.replace(bullet, nuevo));
}

function guardasEn(transformar) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rhodiz-h-'));
    temporales.push(dir);
    for (const fichero of FICHEROS) {
        const destino = path.join(dir, fichero);
        fs.mkdirSync(path.dirname(destino), { recursive: true });
        fs.copyFileSync(fichero, destino);
    }
    transformar(dir);
    // Sin el contexto del runner padre: si viaja, node --test se
    // cree recursivo, no corre nada y sale 0 (verde falso).
    const entorno = { ...process.env };
    delete entorno.NODE_TEST_CONTEXT;
    const corrida = spawnSync(
        process.execPath,
        [
            '--test',
            'tools/rhodiz/correccion-f1.test.js',
            'tools/rhodiz/correccion-g.test.js',
        ],
        { cwd: dir, encoding: 'utf8', env: entorno },
    );
    const salida = corrida.stdout + corrida.stderr;
    assert.match(salida, /# tests [1-9]/, salida);
    return { codigo: corrida.status, salida };
}

const aCrlf = (dir) => {
    for (const fichero of DOCUMENTOS) {
        const ruta = path.join(dir, fichero);
        fs.writeFileSync(
            ruta,
            sinCrlf(fs.readFileSync(ruta, 'utf8')).replace(/\n/g, '\r\n'),
        );
    }
};

test('H1: cada punto legitimo del cierre pasa las guardas', () => {
    for (const hechos of [0, 1, 2, 3]) {
        const { codigo, salida } = guardasEn((dir) => moverCierre(dir, hechos));
        assert.equal(codigo, 0, `hechos=${hechos}\n${salida}`);
    }
});

test('H2: CRLF real en los cuatro documentos pasa las guardas', () => {
    for (const hechos of [0, 1, 3]) {
        const { codigo, salida } = guardasEn((dir) => {
            moverCierre(dir, hechos);
            aCrlf(dir);
        });
        assert.equal(codigo, 0, `CRLF hechos=${hechos}\n${salida}`);
    }
});

test('H: una contradiccion sigue roja en LF y en CRLF', () => {
    for (const crlf of [false, true]) {
        const { codigo, salida } = guardasEn((dir) => {
            moverCierre(dir, 0);
            const ruta = path.join(dir, `${BASE}tasks.md`);
            fs.writeFileSync(
                ruta,
                fs
                    .readFileSync(ruta, 'utf8')
                    .replace(/^- \[ \] 3\.1 /m, '- [x] 3.1 '),
            );
            if (crlf) aCrlf(dir);
        });
        assert.notEqual(codigo, 0, `crlf=${crlf}\n${salida}`);
        assert.match(salida, /3\.1: tasks dice hecho y proposal pendiente/);
    }
});
