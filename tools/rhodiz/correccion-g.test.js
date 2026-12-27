'use strict';

// G1-G4 (2026-12-16): la guarda F1 solo cazaba el literal en columna
// 0 con su caja exacta; 14 de 21 sondas del automator distinto
// escaparon con otra redaccion, marcador, indentacion o seccion.
// De raiz y fail-closed, no literal: estructura exacta, historia
// fechada, vocabulario de estado cerrado fuera de What Changes
// sobre texto normalizado, casillas 3.x unicas con cualquier
// marcador y en orden fisico, descripciones exactas y sellos
// SHA-256 de los cuatro documentos salvo casillas y estado. Un
// texto nuevo, con la redaccion que sea, no entra sin actualizar
// el sello a proposito en el mismo cambio, y el sello no sustituye
// la revision de ese texto: el parser nombra la causa antes.
// H1/H2 (2026-12-16): esta guarda fijaba el dia de hoy y sus helpers
// asumian LF. Ahora el test real solo juzga coherencia, los casos
// parten de una base conocida derivada del estado real sea cual sea
// y los documentos se normalizan a LF al leerlos; correccion-h
// corre esta guarda real entera en cada punto legitimo y en CRLF/CR.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');

const PASOS = ['3.1', '3.2', '3.3'];
const DESCRIPCIONES = {
    3.1: 'automator distinto sobre todo af000e7..cabeza nueva',
    3.2: 'revision focalizada, panel 4 y Opi sobre cabeza exacta',
    3.3: 'push/PR, CI vigilada y puerta de produccion con sesion real',
};
const SECCIONES = [
    '# Cierre del panel 1/4 de whatsapp-web.js',
    '## Why',
    '## What Changes',
    '## Impact',
    '## Cambios de contrato aceptados',
];
// Sellos de proposal/tasks sin casillas ni estado, y de spec y
// ledger enteros. Actualizarlos es el gesto deliberado que exige
// cualquier historia nueva; no se regeneran para tapar un rojo.
const SELLOS = {
    proposal:
        '88b93b468d20bee31d9cab19a62f5b859a077a4a21b44ed34fe44e99e8088d55',
    tasks: '3253959c13b8cb0ab0dc61de8fa8209c636087af9ef5d8179d83edcc191746d3',
    spec: 'd0f25ae2d69279ab63c90e0f43bb012e85d0a4ae72e646c867a3d0c52febb7f1',
    ledger: 'd09c10d116ae0a33ce675f061ad6131bfe621fbf764508760e34676f42283a55',
};
const VOCABULARIO =
    /\bestado vigente\b|\bpendientes?\b|\bhech[oa]s?\b|\bpor hacer\b|\bsin hacer\b|\bfalta(?:n|ntes?)?\b|\bcompletad[oa]s?\b|\bterminad[oa]s?\b|\ben (?:marcha|curso|progreso|espera)\b|\baprobad[oa]s?\b|\bcertificad[oa]s?\b|\bmarcad[oa]s?\b|\bsin marcar\b|\bpending\b|\bdone\b|\bto[- ]do\b|\bcompleted?\b|\bfinished\b|\bin progress\b|\bapproved\b|\bcertified\b|\bunchecked\b|\bchecked\b|\bopen\b|\bclosed\b|\btodavia no\b|\baun no\b/;

const sinCrlf = (texto) => texto.replace(/\r\n?/g, '\n');
const sello = (texto) =>
    crypto.createHash('sha256').update(texto).digest('hex');

// Caja, acentos, ancho completo, caracteres de formato y entidades
// numericas no esconden una palabra de estado.
function normalizar(texto) {
    return texto
        .replace(/&#x([0-9a-f]+);|&#(\d+);/gi, (_todo, hex, dec) => {
            const n = parseInt(hex || dec, hex ? 16 : 10);
            return n <= 0x10ffff ? String.fromCodePoint(n) : '';
        })
        .normalize('NFKC')
        .normalize('NFD')
        .replace(/[\u0300-\u036f\p{Cf}]/gu, '')
        .toLowerCase();
}

function erroresCierre(documentos) {
    const docs = Object.fromEntries(
        Object.entries(documentos).map(([k, v]) => [k, sinCrlf(v)]),
    );
    const errores = [];
    const casillas = {};
    const orden = [];
    for (const linea of docs.tasks.split('\n')) {
        if (/[☐☑☒✓✔]/.test(linea))
            errores.push(`casilla unicode: ${linea.trim()}`);
        const m = linea.match(
            /^\s*(?:>\s*)?(?:[-*+]|\d+[.)])\s+\[(.)\]\s+(3\.\S+?)(?=\s|$)/,
        );
        if (!m) continue;
        const [, marca, id] = m;
        orden.push(id);
        if (!PASOS.includes(id)) errores.push(`paso no esperado ${id}`);
        else if (id in casillas) errores.push(`casilla duplicada ${id}`);
        else if (marca !== 'x' && marca !== ' ')
            errores.push(`marca invalida ${id}`);
        else {
            casillas[id] = marca === 'x' ? 'hecho' : 'pendiente';
            if (!linea.startsWith(`- [${marca}] ${id} `))
                errores.push(`casilla no canonica ${id}`);
        }
    }
    for (const id of PASOS)
        if (!(id in casillas)) errores.push(`falta casilla ${id}`);
    if (orden.join(' ') !== PASOS.join(' '))
        errores.push(`orden fisico de tasks: ${orden.join(' ')}`);
    let pendiente = false;
    for (const id of PASOS) {
        if (casillas[id] === 'pendiente') pendiente = true;
        else if (pendiente && casillas[id] === 'hecho')
            errores.push(`${id} hecho tras un paso pendiente`);
    }

    const titulos = docs.proposal.match(/^#{1,6} .+$/gm) || [];
    if (titulos.join('\n') !== SECCIONES.join('\n'))
        errores.push(`secciones de proposal: ${titulos.join(' | ')}`);
    const estados = normalizar(docs.proposal).match(/estado vigente:/g) || [];
    if (estados.length !== 1) errores.push(`estado vigente x${estados.length}`);
    const inicio = docs.proposal.indexOf('## What Changes\n');
    const fin = docs.proposal.indexOf('\n## Impact\n');
    if (inicio < 0 || fin < inicio) {
        errores.push('falta la seccion What Changes');
    } else {
        const seccion = docs.proposal.slice(inicio, fin);
        const fuera = docs.proposal.slice(0, inicio) + docs.proposal.slice(fin);
        const palabra = normalizar(fuera).match(VOCABULARIO);
        if (palabra)
            errores.push(
                `vocabulario de estado fuera de What Changes: ${palabra[0]}`,
            );
        for (const linea of seccion.split('\n').slice(1)) {
            const continuacion =
                /^ {2}\S/.test(linea) &&
                !/^\s*(?:(?:[-*+]|\d+[.)])\s|>\s?|\|)/.test(linea);
            if (linea !== '' && !linea.startsWith('- ') && !continuacion)
                errores.push(`linea no canonica en What Changes: ${linea}`);
        }
        const bullets = seccion
            .split(/^(?=- )/m)
            .filter((b) => b.startsWith('- '));
        for (const bullet of bullets.slice(0, -1))
            if (!/\(20\d\d-\d\d-\d\d/.test(bullet.slice(0, 90)))
                errores.push(`historia sin fecha: ${bullet.split('\n')[0]}`);
        const ultimo = bullets[bullets.length - 1] || '';
        if (!ultimo.startsWith('- Estado vigente: ')) {
            errores.push('el estado vigente no es el ultimo bullet');
        } else {
            const texto = ultimo.replace(/\s+/g, ' ').trim();
            const nada = texto.endsWith(' Nada certificado.');
            const cuerpo = texto
                .replace(/ Nada certificado\.$/, '')
                .replace(/\.$/, '');
            const clausulas = cuerpo
                .slice('- Estado vigente: '.length)
                .split('; ');
            if (clausulas.length !== PASOS.length)
                errores.push(`clausulas x${clausulas.length}`);
            clausulas.forEach((clausula, i) => {
                const m = clausula.match(/^(3\.\d+) (.+): (pendiente|hecho)$/);
                if (!m) {
                    errores.push(`clausula invalida: ${clausula}`);
                    return;
                }
                const [, id, descripcion, estado] = m;
                if (id !== PASOS[i]) errores.push(`clausula ${i} es ${id}`);
                else {
                    if (descripcion !== DESCRIPCIONES[id])
                        errores.push(`descripcion no exacta en ${id}`);
                    if (casillas[id] && casillas[id] !== estado)
                        errores.push(
                            `${id}: tasks dice ${casillas[id]} y proposal ${estado}`,
                        );
                }
            });
            if (Object.values(casillas).includes('pendiente') !== nada)
                errores.push('«Nada certificado» no coincide con tasks');
        }
    }

    const sellados = {
        proposal: docs.proposal.replace(
            /^- Estado vigente: [\s\S]*?(?=\n## Impact\n)/m,
            '- <ESTADO>\n',
        ),
        tasks: docs.tasks.replace(/^- \[.\] (3\.[123]) /gm, '- [?] $1 '),
        spec: docs.spec,
        ledger: docs.ledger,
    };
    for (const [nombre, texto] of Object.entries(sellados))
        if (sello(texto) !== SELLOS[nombre])
            errores.push(`sello de ${nombre} no coincide`);
    return errores;
}

const BASE = 'openspec/changes/whatsapp-panel-1-4/';
// H2: a LF al leer, para que helpers y literales de linea juzguen
// igual un arbol en CRLF o CR que uno en LF.
const REALES = Object.fromEntries(
    Object.entries({
        proposal: `${BASE}proposal.md`,
        tasks: `${BASE}tasks.md`,
        spec: `${BASE}specs/ci-dependencias-docs/spec.md`,
        ledger: 'tools/rhodiz/LEDGER.md',
    }).map(([k, f]) => [k, sinCrlf(fs.readFileSync(f, 'utf8'))]),
);

// El unico movimiento libre: casillas y estado, a la vez.
function progresion(
    marcas = [' ', ' ', ' '],
    estados = ['pendiente', 'pendiente', 'pendiente'],
    nada = true,
) {
    let tasks = REALES.tasks;
    PASOS.forEach((id, i) => {
        tasks = tasks.replace(
            new RegExp(`^- \\[.\\] ${id.replace('.', '\\.')} `, 'm'),
            `- [${marcas[i]}] ${id} `,
        );
    });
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
        proposal: REALES.proposal.replace(
            /^- Estado vigente: [\s\S]*?(?=\n## Impact\n)/m,
            bullet,
        ),
    };
}
// H1: base conocida (todo pendiente) construida desde el estado
// real sea cual sea. Los casos mutan esta base, nunca el dia de hoy,
// asi que marcar 3.1, 3.2 o 3.3 no convierte ningun reemplazo en
// no-op ni exige tocar este test en el cambio que los marca.
const CONOCIDOS = progresion();
const antesDelEstado = (texto, docs = CONOCIDOS) => ({
    ...docs,
    proposal: docs.proposal.replace(
        '- Estado vigente:',
        `${texto}- Estado vigente:`,
    ),
});
const enImpact = (texto) => ({
    ...CONOCIDOS,
    proposal: CONOCIDOS.proposal.replace(
        '\n## Impact\n\n',
        `\n## Impact\n\n${texto}\n\n`,
    ),
});
const conTasks = (tasks) => ({ ...CONOCIDOS, tasks });

test('G: el OpenSpec real es coherente en cualquier punto', () => {
    // H1: solo coherencia; ningun punto del cierre se fija aqui.
    assert.deepEqual(erroresCierre(REALES), []);
    assert.match(REALES.ledger, /## G1-G4 \(2026-12-16/);
    assert.match(REALES.ledger, /## H1-H2 \(2026-12-16/);
});

test('G: casillas y estado se mueven juntos en cualquier punto', () => {
    assert.deepEqual(erroresCierre(progresion()), []);
    assert.deepEqual(
        erroresCierre(
            progresion(['x', ' ', ' '], ['hecho', 'pendiente', 'pendiente']),
        ),
        [],
    );
    assert.deepEqual(
        erroresCierre(
            progresion(['x', 'x', 'x'], ['hecho', 'hecho', 'hecho'], false),
        ),
        [],
    );
    const crlf = Object.fromEntries(
        Object.entries(REALES).map(([k, v]) => [k, v.replace(/\n/g, '\r\n')]),
    );
    assert.deepEqual(erroresCierre(crlf), []);
});

test('G1: los escapes del automator y sus variantes son rojos', () => {
    const hecho = progresion(
        ['x', ' ', ' '],
        ['hecho', 'pendiente', 'pendiente'],
    );
    const casos = [
        // Los 8 escapes G1 de las sondas, con su forma.
        [antesDelEstado('- Pendientes: automator distinto.\n'), /sin fecha/],
        [
            antesDelEstado('  - Pendiente: automator distinto.\n'),
            /linea no canonica/,
        ],
        [antesDelEstado('* Pendiente: automator distinto.\n'), /no canonica/],
        [antesDelEstado('- Pendiente el automator distinto.\n'), /sin fecha/],
        [antesDelEstado('- pendiente: automator distinto.\n'), /sin fecha/],
        [enImpact('Pendiente: automator distinto.'), /vocabulario/],
        [
            enImpact('- estado vigente: 3.1 automator: hecho.'),
            /estado vigente x2/,
        ],
        [
            antesDelEstado(
                '- Automator distinto sobre todo af000e7..cabeza: ' +
                    'pendiente de hacer.\n',
                hecho,
            ),
            /sin fecha/,
        ],
        // Redaccion sin vocabulario conocido: lo para el sello.
        [
            antesDelEstado('- Nota (2026-12-16): el automator espera turno.\n'),
            /sello de proposal/,
        ],
        [enImpact('El automator espera su turno.'), /sello de proposal/],
        [enImpact('The automator is still to-do.'), /vocabulario/],
        // Caja, acentos, ancho completo, formato y entidades.
        [enImpact('PÉNDIENTE.'), /vocabulario/],
        [enImpact('Ｐｅｎｄｉｅｎｔｅ.'), /vocabulario/],
        [enImpact('pendie\u200bnte.'), /vocabulario/],
        [enImpact('&#112;endiente.'), /vocabulario/],
        [enImpact('&#x70;endiente.'), /vocabulario/],
        [enImpact('&#999999999;'), /sello de proposal/],
        // Otros marcadores y estructuras dentro de What Changes.
        [antesDelEstado('> Pendiente.\n'), /linea no canonica/],
        [antesDelEstado('1. Pendiente.\n'), /linea no canonica/],
        [antesDelEstado('Pendiente suelto.\n'), /linea no canonica/],
        [
            { ...CONOCIDOS, proposal: `${CONOCIDOS.proposal}\n## Extra\n` },
            /secciones de proposal/,
        ],
        [
            {
                ...CONOCIDOS,
                proposal: CONOCIDOS.proposal.replace(
                    '## What Changes',
                    '## Cambios',
                ),
            },
            /falta la seccion/,
        ],
        [
            {
                ...CONOCIDOS,
                proposal: CONOCIDOS.proposal.replace(
                    '\n\n## Impact',
                    '\n- Nota (2026-12-16): historia.\n\n## Impact',
                ),
            },
            /no es el ultimo bullet/,
        ],
        [antesDelEstado('- Estado vigente: copia vieja.\n'), /x2/],
        [{ ...CONOCIDOS, proposal: 'texto sin titulos\n' }, /secciones/],
        [
            {
                ...CONOCIDOS,
                proposal: CONOCIDOS.proposal.replace(
                    /## What Changes\n[\s\S]*?(?=\n## Impact\n)/,
                    '## What Changes\n',
                ),
            },
            /no es el ultimo bullet/,
        ],
    ];
    for (const [docs, patron] of casos)
        assert.match(erroresCierre(docs).join('\n'), patron);
});

test('G2-G4: casillas, orden fisico y textos pineados', () => {
    // Lineas derivadas de la base conocida, no literales del dia.
    const linea = (id) =>
        CONOCIDOS.tasks.match(
            new RegExp(`^- \\[ \\] ${id.replace('.', '\\.')} .*\\n`, 'm'),
        )[0];
    const linea31 = linea('3.1');
    const linea32 = linea('3.2');
    const casos = [
        // G2: duplicada con cualquier marcador, sufijo o extra.
        [conTasks(`${CONOCIDOS.tasks}  - [x] 3.1 hecho\n`), /duplicada 3\.1/],
        [conTasks(`${CONOCIDOS.tasks}* [x] 3.1 hecho\n`), /duplicada 3\.1/],
        [conTasks(`${CONOCIDOS.tasks}> - [x] 3.1 hecho\n`), /duplicada 3\.1/],
        [conTasks(`${CONOCIDOS.tasks}1. [x] 3.1 hecho\n`), /duplicada 3\.1/],
        [conTasks(`${CONOCIDOS.tasks}- [x] 3.1a extra\n`), /no esperado 3\.1a/],
        [conTasks(`${CONOCIDOS.tasks}- [ ] 3.4 inventado\n`), /no esperado/],
        [conTasks(`${CONOCIDOS.tasks}☑ 3.1 hecho\n`), /casilla unicode/],
        [
            conTasks(CONOCIDOS.tasks.replace('- [ ] 3.1', '- [X] 3.1')),
            /marca invalida/,
        ],
        [
            conTasks(CONOCIDOS.tasks.replace('- [ ] 3.1', '  - [ ] 3.1')),
            /no canonica 3\.1/,
        ],
        [conTasks(CONOCIDOS.tasks.replace(linea32, '')), /falta casilla 3\.2/],
        // G3: orden fisico, y paso hecho tras uno pendiente.
        [
            conTasks(
                CONOCIDOS.tasks.replace(linea31 + linea32, linea32 + linea31),
            ),
            /orden fisico de tasks: 3\.2 3\.1 3\.3/,
        ],
        [
            progresion([' ', 'x', ' '], ['pendiente', 'hecho', 'pendiente']),
            /3\.2 hecho tras un paso pendiente/,
        ],
        [
            progresion(
                ['x', ' ', ' '],
                ['pendiente', 'pendiente', 'pendiente'],
            ),
            /3\.1: tasks dice hecho y proposal pendiente/,
        ],
        [conTasks(`${CONOCIDOS.tasks}\n3.1 ya esta.\n`), /sello de tasks/],
        // G4: descripcion que contradice su estado, clausulas y
        // ledger/spec sin pinear.
        [
            {
                ...progresion(),
                proposal: progresion().proposal.replace(
                    'cabeza nueva: pendiente',
                    'cabeza nueva, ya hecho y cerrado: pendiente',
                ),
            },
            /descripcion no exacta en 3\.1/,
        ],
        [
            {
                ...progresion(),
                proposal: progresion().proposal.replace(
                    `; 3.3 ${DESCRIPCIONES[3.3]}: pendiente`,
                    '',
                ),
            },
            /clausulas x2/,
        ],
        [
            progresion([' ', ' ', ' '], ['casi', 'pendiente', 'pendiente']),
            /clausula invalida/,
        ],
        [
            {
                ...progresion(),
                proposal: progresion().proposal.replace(
                    '3.1 automator',
                    '3.2 automator',
                ),
            },
            /clausula 0 es 3\.2/,
        ],
        [
            progresion(
                [' ', ' ', ' '],
                ['pendiente', 'pendiente', 'pendiente'],
                false,
            ),
            /Nada certificado/,
        ],
        [
            progresion(['x', 'x', 'x'], ['hecho', 'hecho', 'hecho'], true),
            /Nada certificado/,
        ],
        [
            {
                ...CONOCIDOS,
                ledger: CONOCIDOS.ledger.replace(
                    '## F1 (2026-12-16, focalizada NO PROCEDE a panel)',
                    '## F1 (2026-12-16, focalizada NO PROCEDE a panel)\n\n' +
                        '3.1 marcado y panel en marcha.',
                ),
            },
            /sello de ledger/,
        ],
        [
            { ...CONOCIDOS, spec: `${CONOCIDOS.spec}\n3.1 puede saltarse.\n` },
            /sello de spec/,
        ],
    ];
    for (const [docs, patron] of casos)
        assert.match(erroresCierre(docs).join('\n'), patron);
});
