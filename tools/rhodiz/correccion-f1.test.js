'use strict';

// F1 (2026-12-16): proposal seguia diciendo pendiente el automator
// distinto que tasks ya marcaba hecho, y la guarda de OpenSpec no leia
// proposal. De raiz: el cierre se dice una sola vez, como estado
// vigente al final de What Changes, y este test lo cruza casilla a
// casilla con 3.1/3.2/3.3. La historia fechada no se reescribe; lo que
// no puede contradecirse es el estado vigente. H2 (2026-12-16): los
// saltos de linea se normalizan a LF antes de juzgar, para que CRLF
// o CR no tumben la guarda por el arnes; correccion-h.test.js corre
// esta guarda real entera en cada punto del cierre y en CRLF y CR.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const PASOS = ['3.1', '3.2', '3.3'];
// Cada clausula nombra su paso: intercambiar descripciones es rojo.
const CLAVES = {
    3.1: /automator distinto/,
    3.2: /panel 4/,
    3.3: /\bCI\b/,
};

const sinCrlf = (texto) => texto.replace(/\r\n?/g, '\n');

function erroresEstado(tasksCrudos, proposalCruda) {
    const tasks = sinCrlf(tasksCrudos);
    const proposal = sinCrlf(proposalCruda);
    const errores = [];
    const casillas = {};
    for (const m of tasks.matchAll(/^- \[(.)\] (3\.\d+)\b/gm)) {
        const [, marca, id] = m;
        if (!PASOS.includes(id)) errores.push(`paso no esperado ${id}`);
        else if (id in casillas) errores.push(`casilla duplicada ${id}`);
        else if (marca !== 'x' && marca !== ' ')
            errores.push(`marca invalida ${id}`);
        else casillas[id] = marca === 'x' ? 'hecho' : 'pendiente';
    }
    for (const id of PASOS)
        if (!(id in casillas)) errores.push(`falta casilla ${id}`);
    let pendiente = false;
    for (const id of PASOS) {
        if (casillas[id] === 'pendiente') pendiente = true;
        else if (pendiente && casillas[id] === 'hecho')
            errores.push(`${id} hecho tras un paso pendiente`);
    }
    if (/^- Pendiente:/m.test(proposal))
        errores.push('bullet suelto de pendientes');
    const estados = proposal.match(/Estado vigente:/g) || [];
    if (estados.length !== 1) errores.push(`estado vigente x${estados.length}`);
    const partes = proposal.split(/^## What Changes$/m);
    const seccion = partes.length === 2 ? partes[1].split(/^## /m)[0] : '';
    if (!seccion) {
        errores.push('falta la seccion What Changes');
        return errores;
    }
    const bullets = seccion.split(/^(?=- )/m).filter((b) => b.startsWith('- '));
    const ultimo = bullets[bullets.length - 1] || '';
    if (!ultimo.startsWith('- Estado vigente: ')) {
        errores.push('el estado vigente no es el ultimo bullet');
        return errores;
    }
    const texto = ultimo.replace(/\s+/g, ' ').trim();
    const nada = texto.endsWith(' Nada certificado.');
    const cuerpo = texto.replace(/ Nada certificado\.$/, '').replace(/\.$/, '');
    const clausulas = cuerpo.slice('- Estado vigente: '.length).split('; ');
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
            if (!CLAVES[id].test(descripcion))
                errores.push(`descripcion ajena en ${id}`);
            if (casillas[id] && casillas[id] !== estado)
                errores.push(
                    `${id}: tasks dice ${casillas[id]} y proposal ${estado}`,
                );
        }
    });
    if (Object.values(casillas).includes('pendiente') && !nada)
        errores.push('paso pendiente sin «Nada certificado»');
    return errores;
}

const tasksDe = (marcas = [' ', ' ', ' ']) =>
    PASOS.map((id, i) => `- [${marcas[i]}] ${id} Paso ${id}.`).join('\n') +
    '\n';
const DESCRIPCIONES = [
    'automator distinto sobre la cabeza nueva',
    'revision focalizada, panel 4 y Opi',
    'push/PR y CI vigilada',
];
const proposalDe = (
    estados = ['pendiente', 'pendiente', 'pendiente'],
    cierre = ' Nada certificado.',
) =>
    '## What Changes\n\n- Historia fechada: antes todo pendiente.\n' +
    '- Estado vigente: ' +
    PASOS.map((id, i) => `${id} ${DESCRIPCIONES[i]}: ${estados[i]}`).join(
        '; ',
    ) +
    `.${cierre}\n\n## Impact\n\nTexto.\n`;

test('F1: el OpenSpec real dice un solo estado y coincide', () => {
    const base = 'openspec/changes/whatsapp-panel-1-4/';
    const tasks = fs.readFileSync(`${base}tasks.md`, 'utf8');
    const proposal = fs.readFileSync(`${base}proposal.md`, 'utf8');
    assert.deepEqual(erroresEstado(tasks, proposal), []);
    // La historia del PROCEDE y de F1 no se borra al ponerlo al dia.
    assert.match(proposal, /PROCEDE sobre\s+`da2522e9`/);
    assert.match(proposal, /NO PROCEDE a panel por F1/);
    const ledger = fs.readFileSync('tools/rhodiz/LEDGER.md', 'utf8');
    assert.match(ledger, /## F1 \(2026-12-16/);
});

test('F1: estados coherentes pasan en cualquier punto del cierre', () => {
    assert.deepEqual(erroresEstado(tasksDe(), proposalDe()), []);
    assert.deepEqual(
        erroresEstado(
            tasksDe(['x', ' ', ' ']),
            proposalDe(['hecho', 'pendiente', 'pendiente']),
        ),
        [],
    );
    assert.deepEqual(
        erroresEstado(
            tasksDe(['x', 'x', 'x']),
            proposalDe(['hecho', 'hecho', 'hecho'], ''),
        ),
        [],
    );
});

test('F1: toda desactualizacion equivalente es roja y nombrada', () => {
    const casos = [
        // El F1 exacto: tasks marca 3.1 y proposal lo dice pendiente.
        [
            tasksDe(['x', ' ', ' ']),
            proposalDe(),
            /3\.1: tasks dice hecho y proposal pendiente/,
        ],
        // Y al reves, en cada paso.
        [
            tasksDe(),
            proposalDe(['hecho', 'pendiente', 'pendiente']),
            /3\.1: tasks dice pendiente y proposal hecho/,
        ],
        [
            tasksDe(['x', 'x', ' ']),
            proposalDe(['hecho', 'pendiente', 'pendiente']),
            /3\.2: tasks dice hecho/,
        ],
        [
            tasksDe(['x', 'x', 'x']),
            proposalDe(['hecho', 'hecho', 'pendiente']),
            /3\.3: tasks dice hecho/,
        ],
        // Bullet suelto de pendientes junto a un estado correcto.
        [
            tasksDe(),
            proposalDe().replace(
                '- Historia',
                '- Pendiente: automator distinto.\n- Historia',
            ),
            /bullet suelto/,
        ],
        // Estado vigente ausente, duplicado o no el ultimo.
        [
            tasksDe(),
            proposalDe().replace('Estado vigente:', 'Estado:'),
            /estado vigente x0/,
        ],
        [
            tasksDe(),
            proposalDe().replace(
                '- Historia fechada: antes todo pendiente.',
                '- Estado vigente: copia vieja.',
            ),
            /estado vigente x2/,
        ],
        [
            tasksDe(),
            proposalDe().replace(
                '\n\n## Impact',
                '\n- Bullet posterior sin juzgar.\n\n## Impact',
            ),
            /no es el ultimo bullet/,
        ],
        // Casillas: extra, duplicada, marca rara, ausente, desorden.
        [tasksDe() + '- [ ] 3.4 Inventado.\n', proposalDe(), /no esperado/],
        [tasksDe() + '- [x] 3.1 Otra vez.\n', proposalDe(), /duplicada/],
        [tasksDe(['X', ' ', ' ']), proposalDe(), /marca invalida/],
        [
            tasksDe().replace('- [ ] 3.2 Paso 3.2.\n', ''),
            proposalDe(),
            /falta casilla 3\.2/,
        ],
        [
            tasksDe([' ', 'x', ' ']),
            proposalDe(['pendiente', 'hecho', 'pendiente']),
            /3\.2 hecho tras un paso pendiente/,
        ],
        // Clausulas: de menos, invalida, desordenada, descripcion ajena.
        [
            tasksDe(),
            proposalDe().replace('; 3.3 push/PR y CI vigilada: pendiente', ''),
            /clausulas x2/,
        ],
        [
            tasksDe(),
            proposalDe(['casi', 'pendiente', 'pendiente']),
            /clausula invalida/,
        ],
        [
            tasksDe(),
            proposalDe().replace('3.1 automator', '3.2 automator'),
            /clausula 0 es 3\.2/,
        ],
        [
            tasksDe(),
            proposalDe().replace('panel 4', 'panel'),
            /descripcion ajena en 3\.2/,
        ],
        // Pendiente sin decir que nada esta certificado, y sin seccion.
        [tasksDe(), proposalDe(undefined, ''), /sin «Nada certificado»/],
        [tasksDe(), '## Otra\n\n- Estado vigente: nada.\n', /What Changes/],
        [
            tasksDe(),
            '## What Changes\n\nEstado vigente: sin bullets.\n\n## Impact\n',
            /no es el ultimo bullet/,
        ],
    ];
    for (const [tasks, proposal, patron] of casos)
        assert.match(erroresEstado(tasks, proposal).join('\n'), patron);
});
