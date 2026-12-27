'use strict';

// Guarda CI RHODIZ fail-closed: parsea YAML de verdad (paquete `yaml`
// fijado por el lock, claves duplicadas = error) y valida la ESTRUCTURA
// contra un esquema cerrado. Nada de substrings: comillas, flujo,
// espacios, comentarios, anclas o pasos extra no cambian el resultado.
// Los comandos `run` de los workflows controlados son una lista cerrada
// exacta; cualquier otra linea (echo, curl, || true, secretos, npx)
// falla. Ampliar la CI exige ampliar esta lista a proposito, con tests.
// Ronda 2 (re-automator 09:37): inventario CERRADO de workflows (ningun
// fichero nuevo pasa; los no controlados van fijados por SHA-256 exacto,
// asi que tocarlos exige actualizar la guarda a proposito), scripts de
// package.json exactos (un `npm run X` no se puede falsificar poniendo
// X a `true`; la guarda corre directa con node y antes de todo npm run),
// disparadores exactos push/pull_request a main, secretos y expresiones
// rechazados en todo campo, y anclas ciclicas como error controlado.
// Ronda 3 (re-automator 10:13): tambien se fija LO QUE EJECUTA las
// puertas. `.npmrc` (script-shell), shrinkwrap y toda config alterna o
// anidada de eslint/prettier/c8/tsc/jsdoc/babel/mocha son rojos; las
// configs reales, .gitignore/.gitattributes/.npmignore y el lock van por
// SHA-256 exacto, y package.json lleva claves, scripts, dependencias,
// overrides y engines exactos. Ese gobierno se comprueba ANTES de cargar
// el parser `yaml` instalado por npm ci: si el lock o la dependencia de
// la propia guarda cambian, el parser ni se requiere. Actualizar una
// dependencia o una config exige actualizar la guarda a proposito, con
// tests, en el mismo cambio. La concurrency admitida es solo la que
// incluye github.workflow: un grupo fijo compartido cancelaria puertas.
// Ronda 4 (re-automator 10:55): github.workflow es el NOMBRE, no el
// fichero, asi que el nombre de cada controlado tambien es exacto:
// renombrar los tres igual con la concurrency admitida dejaria una sola
// puerta viva por ref, el mismo grupo compartido por la puerta del nombre.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
let YAML = null;
function yamlParser() {
    if (!YAML) YAML = require('yaml');
    return YAML;
}

const CONTROLLED = [
    '.github/workflows/lint.yml',
    '.github/workflows/tests.yml',
    '.github/workflows/rhodiz-ci-e2e.yml',
];
// Nombre exacto por fichero: la concurrency admitida usa
// github.workflow, que es este nombre. Nombres colisionados (o el de
// otro controlado) cancelarian puertas entre si.
const WORKFLOW_NAMES = {
    'lint.yml': 'Lint',
    'tests.yml': 'Tests',
    'rhodiz-ci-e2e.yml': 'RHODIZ CI + E2E',
};

// No controlados por esquema: fijados byte a byte. Su contenido ya fue
// adjudicado (LEDGER.md S5/O5); cualquier cambio es rojo hasta que la
// guarda se actualice a proposito, con tests.
const PINNED = {
    'format-issue-bug.yml':
        '49bc646e82bf552a50fb2c1809cdcad4beaa87d2848fa7b9b0211774cf0304e8',
    'issue-triage.yml':
        '4ed6af1a8d67bb52109c1000e35b3ebd0e7e830eda4fe5dd09862e7df25e9971',
    'labels-sync.yml':
        '65f054d07d29faa2743bc33372cf7d754181eb315e8b52f10a7d36f22c536c35',
    'pr-triage.yml':
        '57bcfceec72736df47f8ce4123c060d5f5a9e4e5bb4dffffaa876ea45442034c',
    'release.yml':
        '28c8b975dee24fb0af964c23655d6dc682cfe9ec9d93654fba6e78af881caca3',
    'stale.yml':
        '2e4f6cdd72bc8bf2045f1ce28eaba1b855159849c0ea983c2c818649013f3d49',
    'update.yml':
        '55b299cde44b306c29506f0e97e90ebfbb533111324837d4412f3cec65aebf37',
};
const INVENTORY = [
    ...CONTROLLED.map((n) => path.basename(n)),
    ...Object.keys(PINNED),
].sort();
// Scripts exactos: ni falsificados, ni extra, ni ausentes. `prepare`
// incluido (corre en instalaciones con scripts).
const SCRIPTS = {
    test: 'mocha tests --recursive --timeout 5000',
    'test-single': 'mocha',
    shell: 'node --experimental-repl-await ./shell.js',
    'generate-docs': 'node tools/rhodiz/docs.js generate',
    lint: 'eslint .',
    'lint:fix': 'eslint . --fix',
    format: 'prettier --write .',
    'format:check': 'prettier --check .',
    check: 'npm run lint && npm run format:check',
    prepare: 'is-ci || husky',
    'ci:guard': 'node tools/rhodiz/ci-guard.js',
    'test:ci-guard': 'node --test tools/rhodiz/ci-guard.test.js',
    'docs:check': 'node tools/rhodiz/docs.js check',
    'test:rhodiz': 'node --test tools/rhodiz/*.test.js',
    'types:check':
        'tsc --noEmit --strict --target es2022 --module commonjs --moduleResolution node --esModuleInterop index.d.ts',
    coverage:
        'c8 --reporter=text --per-file --include tools/rhodiz/ci-guard.js --include tools/rhodiz/docs.js --include src/util/Util.js --include src/util/Puppeteer.js --include src/authStrategies/RemoteAuth.js --include src/structures/MessageMedia.js --include src/webCache/RemoteWebCache.js --lines 95 --branches 90 --functions 95 --statements 95 node --test tools/rhodiz/*.test.js',
};

// Ficheros de gobierno fijados byte a byte: el lock que instala al parser
// y a cada herramienta, y toda config que podria vaciar una puerta
// (ignores de eslint/prettier, .gitignore que prettier respeta, jsdoc,
// empaquetado del E2E). package.json va por estructura exacta abajo.
const GOVERNANCE = {
    'package-lock.json':
        '10d477371f7a03206563b20f2c167d3292c04f8290057f7e8c6729def9781a4c',
    'eslint.config.mjs':
        'ea4dd6e0a2a7abd067a2d4e1e8c8ba7ca5574517e3607dfa3ad082c53fea0fdc',
    '.prettierrc.json':
        '3845d35b6356e507beead1f450b5456047796ecf7a3066e5c3f8afab41fad69c',
    '.prettierignore':
        '3e93230b98045b12cfb6ff94fece36f118cf920cdeac4ddd1c5f2fdb5292f917',
    '.editorconfig':
        '296d3627817dd013193a188ae80f8e0bb8d025bdd2d83d604f9328fb4c19bce2',
    '.jsdoc.json':
        '87457415057052fbdf37e98ce48a63a1df791941332514eaacda0128a0e5a183',
    '.gitignore':
        'e7b989c1dc7d26387fe9c3f010c37acc2c56808aecfe73328ca61e180d1db0d3',
    '.gitattributes':
        '7e26ab9657d224c779aa5f6db71628539599d1368b689ed656f53b210825448a',
    '.npmignore':
        'bcc84042682b0530faab859e9fcf025fe29475cd1f40bfaadd91e42323edb2ae',
    // Ronda 9: las configs que los hooks de husky ejecutan; vaciarlas
    // dejaba la guarda verde y los hooks sin puerta.
    '.lintstagedrc.json':
        'e1ebc31ea362db6faaaa482e9625acaf252520b5ce89052aecb280ccac7c4a79',
    'commitlint.config.js':
        '2843923205ffd65804175de4d922b52eeb8a487bb1fe747a4715253070108859',
    // Ronda 10: y los hooks mismos, no solo sus configs.
    '.husky/pre-commit':
        'e2b7c9733375d7182af2033bda9a7d2a05d0db5eef5be53d26eb7b5f3df8fbc3',
    '.husky/commit-msg':
        '3bd18800ba5476e66f9120d45b1e6175a41a96b01304069d8749601c69903617',
};
// Nombre que gobierna una herramienta, este donde este: solo pasan las
// rutas exactas de GOVERNANCE y el package.json de la raiz. Asi caen
// .npmrc, shrinkwrap, configs alternas y configs anidadas que prettier,
// eslint o Node leerian por directorio.
const CONFIG_NAME =
    /^(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|\.npmrc|\.yarnrc(?:\.yml)?|yarn\.lock|pnpm-(?:lock|workspace)\.yaml|bun\.lockb?|\.c8rc(?:\..+)?|c8\.config\..+|\.nycrc(?:\..+)?|nyc\.config\..+|(?:ts|js)config(?:\..+)?\.json|eslint\.config\..+|\.eslintrc(?:\..+)?|\.eslintignore|\.prettierrc(?:\..+)?|prettier\.config\..+|\.prettierignore|\.editorconfig|\.jsdoc(?:\..+)?|jsdoc\.config\..+|babel\.config\..+|\.babelrc(?:\..+)?|\.mocharc(?:\..+)?|\.gitignore|\.gitattributes|\.npmignore|\.lintstagedrc(?:\..+)?|lint-staged\.config\..+|commitlint\.config\..+|\.commitlintrc(?:\..+)?)$/i;
const PACKAGE_KEYS = [
    'name',
    'version',
    'description',
    'main',
    'typings',
    'scripts',
    'repository',
    'keywords',
    'author',
    'license',
    'bugs',
    'homepage',
    'dependencies',
    'devDependencies',
    'engines',
    'optionalDependencies',
    'overrides',
];
const PACKAGE_MAPS = {
    dependencies: {
        '@types/node': '22.20.8',
        mime: '3.0.0',
        'node-webpmux': '3.2.1',
        puppeteer: '26.2.0',
    },
    devDependencies: {
        '@commitlint/cli': '^20.4.3',
        '@commitlint/config-conventional': '^20.4.3',
        '@eslint/js': '^9.39.4',
        c8: '12.0.0',
        chai: '^4.5.0',
        'chai-as-promised': '^7.1.2',
        dotenv: '^16.6.1',
        eslint: '^9.39.4',
        'eslint-config-prettier': '^10.1.8',
        'eslint-plugin-mocha': '^11.2.0',
        'eslint-plugin-prettier': '^5.5.5',
        globals: '^17.4.0',
        husky: '^9.1.7',
        'is-ci': '^4.1.0',
        jsdoc: '4.0.5',
        'lint-staged': '^16.3.2',
        mocha: '^12.0.3',
        parse5: '7.3.0',
        prettier: '^3.8.1',
        sinon: '^21.0.2',
        typescript: '5.9.3',
        yaml: '2.8.3',
    },
    optionalDependencies: {
        'fs-extra': '11.3.4',
        unzipper: '0.12.5',
        yazl: '3.3.1',
    },
    overrides: { glob: '14.0.9', 'minimatch@^10.2.2': '11.0.13' },
    engines: { node: '>=22.12.0' },
};

// Unica expresion admitida en los controlados (concurrency de tests.yml).
const ALLOWED_EXPRESSION =
    '${{ github.workflow }}-${{ github.head_ref || github.run_id }}';

const NODE_FLOOR = '22.12.0';
const CHROME = '160.0.8195.19';
const CHECKOUT = 'actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803';
const SETUP_NODE =
    'actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38';
const SHA =
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*@[0-9a-f]{40}$/;

const ALLOWED_RUN = new Set([
    'npm ci --ignore-scripts',
    'node tools/rhodiz/ci-guard.js',
    'npm run test:ci-guard',
    'npm run lint',
    'npm run format:check',
    'npm run test:rhodiz',
    'npm run coverage',
    'npm run docs:check',
    'npm run types:check',
    'npm audit',
    'set -euo pipefail',
    'TARBALL=$(npm pack --silent)',
    'mkdir -p "$RUNNER_TEMP/consumer"',
    'cd "$RUNNER_TEMP/consumer"',
    'npm init -y >/dev/null',
    'npm install --ignore-scripts "$GITHUB_WORKSPACE/$TARBALL"',
    `"$GITHUB_WORKSPACE/node_modules/.bin/puppeteer" browsers install chrome@${CHROME}`,
    'cp "$GITHUB_WORKSPACE/tools/rhodiz/e2e-consumer.cjs" .',
    'node e2e-consumer.cjs',
]);

const GATES = {
    'lint.yml': [
        'npm ci --ignore-scripts',
        'node tools/rhodiz/ci-guard.js',
        'npm run test:ci-guard',
        'npm run types:check',
        'npm run lint',
        'npm run format:check',
    ],
    'tests.yml': [
        'npm ci --ignore-scripts',
        'node tools/rhodiz/ci-guard.js',
        'npm run test:ci-guard',
        'npm run lint',
        'npm run test:rhodiz',
    ],
    'rhodiz-ci-e2e.yml': [
        'npm ci --ignore-scripts',
        'node tools/rhodiz/ci-guard.js',
        'npm run lint',
        'npm run format:check',
        'npm run types:check',
        'npm run test:rhodiz',
        'npm run coverage',
        'npm run docs:check',
        'npm audit',
        'node e2e-consumer.cjs',
    ],
};

// Lo que husky 9 genera en .husky/_ y nada mas (su index.js del
// lock): el .gitignore con `*`, h, husky.sh y los 14 stubs.
// Ronda 7: fijado por CONTENIDO, no solo por nombre; un h con el
// nombre bueno y un curl dentro es el hook que git ejecuta. Los
// hashes son los de husky 9.1.7, la version del lock: genera
// siempre los mismos bytes (LF literales y la copia de su propio
// fichero), asi que una instalacion sana no da falso rojo, y
// actualizar husky exige actualizarlos a proposito, como el lock.
const HUSKY_STUB_SHA256 =
    '34fe496008be71d8fdd446b2cce81e4bb0406109c130eafc583fbd9fe33244e2';
const HUSKY_GENERATED = new Map([
    [
        '.gitignore',
        '684888c0ebb17f374298b65ee2807526c066094c701bcc7ebbe1c1095f494fc1',
    ],
    ['h', '70200b200ca709b0622784f93839a5b2872333a917a09afddefd7dc2d8cdc680'],
    [
        'husky.sh',
        '21122903fca7209a13c991e5be68780636e28f1b8f0ae7ea07ed0065dfe37268',
    ],
    ...[
        'pre-commit',
        'pre-merge-commit',
        'prepare-commit-msg',
        'commit-msg',
        'post-commit',
        'applypatch-msg',
        'pre-applypatch',
        'post-applypatch',
        'pre-rebase',
        'post-rewrite',
        'post-checkout',
        'post-merge',
        'pre-push',
        'pre-auto-gc',
    ].map((s) => [s, HUSKY_STUB_SHA256]),
]);

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function parseYaml(name, text, errors) {
    const doc = yamlParser().parseDocument(text, { uniqueKeys: true });
    for (const e of [...doc.errors, ...doc.warnings]) {
        errors.push(`${name}: YAML invalido: ${e.message.split('\n')[0]}`);
    }
    if (doc.errors.length) return null;
    const value = doc.toJS();
    if (hasCycle(value, new Set())) {
        errors.push(`${name}: ancla ciclica no admitida`);
        return null;
    }
    return isMap(value) ? value : {};
}

// Ciclo real (un ancestro se repite), no alias compartido legitimo.
function hasCycle(value, ancestors) {
    if (!Array.isArray(value) && !isMap(value)) return false;
    if (ancestors.has(value)) return true;
    ancestors.add(value);
    const cyclic = Object.values(value).some((v) => hasCycle(v, ancestors));
    ancestors.delete(value);
    return cyclic;
}

// Secretos y expresiones en TODO campo (claves y valores), no solo run:
// `toJSON(secrets)`, `secrets.X` o `github.token` en un nombre o en
// concurrency son rojos; la unica expresion viva es la admitida exacta.
function checkExpressions(errors, name, value) {
    if (typeof value === 'string') {
        if (/\bsecrets\b|github\.token/i.test(value)) {
            errors.push(`${name}: secreto en workflow controlado: ${value}`);
        } else if (value.includes('${{') && value !== ALLOWED_EXPRESSION) {
            errors.push(`${name}: expresion no admitida: ${value}`);
        }
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((v) => checkExpressions(errors, name, v));
    } else if (isMap(value)) {
        for (const [key, v] of Object.entries(value)) {
            checkExpressions(errors, name, key);
            checkExpressions(errors, name, v);
        }
    }
}

function checkKeys(errors, name, where, map, allowed) {
    for (const key of Object.keys(map)) {
        if (!allowed.includes(key)) {
            errors.push(`${name}: clave no admitida en ${where}: ${key}`);
        }
    }
}

function checkPermissions(errors, name, where, value) {
    if (
        !isMap(value) ||
        Object.keys(value).length !== 1 ||
        value.contents !== 'read'
    ) {
        errors.push(
            `${name}: permisos de ${where} no son exactamente contents: read`,
        );
    }
}

function checkWorkflow(name, text) {
    const errors = [];
    const fail = (m) => errors.push(`${name}: ${m}`);
    const wf = parseYaml(name, text, errors);
    if (!wf) return errors;
    checkExpressions(errors, name, wf);
    checkKeys(errors, name, 'workflow', wf, [
        'name',
        'on',
        'permissions',
        'concurrency',
        'jobs',
    ]);
    if (typeof wf.name !== 'string' || !wf.name) fail('sin nombre');
    const esperado = WORKFLOW_NAMES[path.basename(name)];
    if (esperado && wf.name !== esperado) {
        fail(`nombre no es el exacto de este fichero: ${esperado}`);
    }

    // Disparadores exactos: push y pull_request a main, nada mas. Una
    // puerta a una rama inexistente o solo en PR no es una puerta.
    const triggersOk =
        isMap(wf.on) &&
        Object.keys(wf.on).sort().join(',') === 'pull_request,push' &&
        ['push', 'pull_request'].every(
            (event) =>
                isMap(wf.on[event]) &&
                Object.keys(wf.on[event]).length === 1 &&
                Array.isArray(wf.on[event].branches) &&
                wf.on[event].branches.length === 1 &&
                wf.on[event].branches[0] === 'main',
        );
    if (!triggersOk) {
        fail('disparadores no son exactamente push/pull_request a main');
    }
    checkPermissions(errors, name, 'workflow', wf.permissions);
    if (wf.concurrency !== undefined) {
        const c = wf.concurrency;
        // Solo por workflow: un grupo fijo compartido entre los
        // controlados dejaria sobrevivir una sola puerta.
        const ok =
            isMap(c) &&
            c.group === ALLOWED_EXPRESSION &&
            (c['cancel-in-progress'] === undefined ||
                typeof c['cancel-in-progress'] === 'boolean');
        if (!ok) fail('concurrency no es la exacta por workflow');
        else
            checkKeys(errors, name, 'concurrency', c, [
                'group',
                'cancel-in-progress',
            ]);
    }

    const jobs = isMap(wf.jobs) ? Object.entries(wf.jobs) : [];
    if (jobs.length !== 1)
        fail(`se exige exactamente un job, hay ${jobs.length}`);
    const runLines = [];
    let checkouts = 0;
    let setups = 0;
    let actions = 0;
    const secuencia = [];
    for (const [jobName, job] of jobs) {
        if (!isMap(job)) {
            fail(`job ${jobName} no estructurado`);
            continue;
        }
        checkKeys(errors, name, `job ${jobName}`, job, [
            'name',
            'runs-on',
            'timeout-minutes',
            'permissions',
            'steps',
        ]);
        if (job['runs-on'] !== 'ubuntu-latest') {
            fail(`runner no admitido: ${JSON.stringify(job['runs-on'])}`);
        }
        const t = job['timeout-minutes'];
        if (!Number.isInteger(t) || t < 1 || t > 30) {
            fail(`timeout-minutes ausente o fuera de 1..30: ${t}`);
        }
        if (job.permissions !== undefined) {
            checkPermissions(errors, name, `job ${jobName}`, job.permissions);
        }
        if (!Array.isArray(job.steps) || !job.steps.length) {
            fail(`job ${jobName} sin pasos`);
            continue;
        }
        for (const step of job.steps) {
            if (!isMap(step)) {
                fail('paso no estructurado');
                continue;
            }
            checkKeys(errors, name, 'paso', step, [
                'name',
                'uses',
                'with',
                'run',
            ]);
            const hasUses = step.uses !== undefined;
            const hasRun = step.run !== undefined;
            if (hasUses === hasRun) {
                fail('paso sin exactamente un uses o un run');
                continue;
            }
            if (hasRun) {
                if (step.with !== undefined) fail('with en paso run');
                if (typeof step.run !== 'string') {
                    fail('run no es texto');
                    continue;
                }
                secuencia.push('run');
                for (const line of step.run.split('\n')) {
                    const cmd = line.trim();
                    if (!cmd) continue;
                    runLines.push(cmd);
                    if (!ALLOWED_RUN.has(cmd)) {
                        fail(`comando no admitido: ${cmd}`);
                    }
                }
                continue;
            }
            actions++;
            if (typeof step.uses !== 'string' || !SHA.test(step.uses)) {
                fail(`accion no fijada por SHA completo: ${step.uses}`);
                continue;
            }
            if (step.uses === CHECKOUT) {
                checkouts++;
                secuencia.push('checkout');
                const w = step.with;
                if (
                    !isMap(w) ||
                    Object.keys(w).length !== 1 ||
                    w['persist-credentials'] !== false
                ) {
                    fail('checkout persiste credenciales o lleva extras');
                }
            } else if (step.uses === SETUP_NODE) {
                setups++;
                secuencia.push('setup-node');
                const w = step.with;
                if (
                    !isMap(w) ||
                    Object.keys(w).length !== 1 ||
                    w['node-version'] !== NODE_FLOOR
                ) {
                    fail(`setup-node no es exactamente el suelo ${NODE_FLOOR}`);
                }
            } else {
                fail(`accion no permitida o SHA no aprobado: ${step.uses}`);
            }
        }
    }
    if (!actions) fail('sin acciones');
    if (checkouts !== 1) {
        fail(`sin checkout unico: exactamente un checkout, hay ${checkouts}`);
    }
    if (setups !== 1) {
        fail(
            `sin setup-node unico: exactamente un node-version ${NODE_FLOOR}, hay ${setups}`,
        );
    }
    // Ronda 6: las acciones tambien tienen posicion. Checkout y
    // setup-node antes del primer run: con el suelo de Node al
    // final las puertas correrian con el Node preinstalado del
    // runner, no con el 22.12.0 que esta guarda afirma fijar.
    const primerRun = secuencia.indexOf('run');
    if (
        primerRun >= 0 &&
        (secuencia.indexOf('checkout') > primerRun ||
            secuencia.indexOf('setup-node') > primerRun)
    ) {
        fail('checkout y setup-node no van antes del primer run');
    }
    if (!runLines.includes('npm ci --ignore-scripts')) {
        fail('instalacion no exacta sin scripts (npm ci --ignore-scripts)');
    }
    // Orden: instalar sin scripts, guarda directa con node (valida los
    // scripts antes de que corra ningun npm run), despues el resto.
    if (
        runLines[0] !== 'npm ci --ignore-scripts' ||
        runLines[1] !== 'node tools/rhodiz/ci-guard.js'
    ) {
        fail('la guarda directa no corre justo tras npm ci --ignore-scripts');
    }
    const base = path.basename(name);
    for (const gate of GATES[base] || []) {
        if (!runLines.includes(gate)) {
            fail(
                gate === 'npm run format:check'
                    ? 'falta comprobacion de formato'
                    : `falta puerta ${gate}`,
            );
        }
    }
    if (base === 'rhodiz-ci-e2e.yml') {
        if (
            !runLines.some((l) =>
                l.includes(`browsers install chrome@${CHROME}`),
            )
        ) {
            fail('Chromium E2E no fijado a la revision de puppeteer');
        }
        if (runLines.filter((l) => l === 'npm audit').length < 2) {
            fail('falta puerta npm audit del consumidor en E2E');
        }
        const i = runLines.findIndex((l) =>
            l.startsWith('npm install --ignore-scripts'),
        );
        if (i < 0 || !runLines.slice(i + 1).includes('npm audit')) {
            fail('consumidor E2E sin audit tras instalar');
        }
    }
    return errors;
}

function usesOf(wf) {
    // Cualquier clave `uses` en cualquier punto de la estructura
    // (pasos, jobs reutilizables o sitios inesperados): fail-closed.
    const out = [];
    const walk = (value) => {
        if (Array.isArray(value)) value.forEach(walk);
        else if (isMap(value)) {
            for (const [key, v] of Object.entries(value)) {
                if (key === 'uses') out.push(v);
                else walk(v);
            }
        }
    };
    walk(wf);
    return out;
}

// Ronda 6: los ficheros se miraban con lstat, el directorio no.
// .github/workflows symlink a workflows reales en otra parte
// daba guarda verde en local sobre un blob symlink en git, no
// el directorio de workflows que GitHub descubre.
function workflowDirErrors(root) {
    const errors = [];
    for (const rel of ['.github', path.join('.github', 'workflows')]) {
        let st = null;
        try {
            st = fs.lstatSync(path.join(root, rel));
        } catch {
            st = null;
        }
        if (!st || !st.isDirectory()) {
            errors.push(
                `${rel}: no es un directorio regular ` +
                    '(symlink, especial o ausente)',
            );
        }
    }
    return errors;
}

function checkAllActions(root = process.cwd()) {
    const dirErrors = workflowDirErrors(root);
    if (dirErrors.length) return dirErrors;
    const dir = path.join(root, '.github', 'workflows');
    let names;
    try {
        names = fs.readdirSync(dir).sort();
    } catch (e) {
        return [
            `workflows: directorio ausente o ilegible (${e.code || e.message})`,
        ];
    }
    const errors = [];
    // Inventario cerrado: ningun fichero nuevo, ninguno ausente.
    for (const name of names) {
        if (!INVENTORY.includes(name)) {
            errors.push(`${name}: workflow fuera del inventario cerrado`);
        }
    }
    for (const name of INVENTORY) {
        if (!names.includes(name)) errors.push(`${name}: workflow ausente`);
    }
    for (const name of names) {
        const full = path.join(dir, name);
        if (!fs.lstatSync(full).isFile()) {
            errors.push(
                `${name}: no es un fichero regular (symlink o especial)`,
            );
            continue;
        }
        const text = fs.readFileSync(full, 'utf8');
        if (PINNED[name]) {
            const hash = crypto.createHash('sha256').update(text).digest('hex');
            if (hash !== PINNED[name]) {
                errors.push(
                    `${name}: no controlado modificado sin actualizar la guarda`,
                );
            }
        }
        if (!/\.ya?ml$/.test(name)) continue;
        const wf = parseYaml(name, text, errors);
        if (!wf) continue;
        for (const uses of usesOf(wf)) {
            if (typeof uses !== 'string' || !SHA.test(uses)) {
                errors.push(`${name}: accion no fijada por SHA: ${uses}`);
            }
        }
    }
    return errors;
}

function checkScripts(root = process.cwd()) {
    let pkg;
    try {
        pkg = JSON.parse(
            fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
        );
    } catch (e) {
        return [`package.json: ausente o invalido (${e.code || 'JSON'})`];
    }
    const errors = [];
    const scripts = isMap(pkg.scripts) ? pkg.scripts : {};
    for (const [name, exact] of Object.entries(SCRIPTS)) {
        if (scripts[name] !== exact) {
            errors.push(`package.json: script ${name} no es el exacto fijado`);
        }
    }
    for (const name of Object.keys(scripts)) {
        if (!(name in SCRIPTS)) {
            errors.push(`package.json: script extra no admitido: ${name}`);
        }
    }
    return errors;
}

function walkRepo(dir, root, out, errors) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        // Ronda 5: los generados solo se saltan en la RAIZ, con su
        // nombre exacto. Un node_modules anidado commiteado (directorio
        // o symlink, con o sin package.json) resuelve antes que el del
        // lock para lo que vive bajo el: tools/node_modules/yaml era la
        // misma falsificacion del parser de la ronda 3 por otra puerta.
        // Todo .git/node_modules/coverage anidado es rojo, no invisible.
        if (
            ['.git', 'node_modules', 'coverage'].includes(
                entry.name.toLowerCase(),
            )
        ) {
            if (
                dir === root &&
                ['.git', 'node_modules', 'coverage'].includes(entry.name)
            ) {
                continue;
            }
            if (dir !== root) {
                const rel = path
                    .relative(root, path.join(dir, entry.name))
                    .split(path.sep)
                    .join('/');
                errors.push(`${rel}: directorio generado anidado no admitido`);
                continue;
            }
        }
        // Ronda 6: .husky/_ se saltaba entero y era un agujero en
        // el gobierno (un node_modules anidado o un .npmrc forzados
        // en git no eran rojos). La excepcion es solo lo que husky
        // genera, fichero regular a fichero regular; cualquier
        // extra, symlink o el propio _ enlazado es rojo nombrado.
        const relDir = path.relative(root, dir).split(path.sep).join('/');
        // Ronda 7: el propio .husky tambien. Enlazado a un directorio
        // ajeno, git sigue el hooksPath hasta un _/h que la guarda ni
        // miraba; regular, tampoco es el directorio de hooks.
        if (entry.name === '.husky' && dir === root && !entry.isDirectory()) {
            errors.push('.husky: no es el directorio de hooks del repo');
            continue;
        }
        if (entry.name === '_' && relDir === '.husky' && !entry.isDirectory()) {
            errors.push('.husky/_: no es el directorio que husky genera');
            continue;
        }
        // Ronda 10: inventario cerrado de hooks; uno nuevo que
        // git ejecutaria es rojo nombrado.
        if (
            relDir === '.husky' &&
            !['_', 'pre-commit', 'commit-msg'].includes(entry.name)
        ) {
            errors.push(
                `.husky/${entry.name}: hook fuera del inventario cerrado`,
            );
            continue;
        }
        if (relDir === '.husky/_') {
            const hash = HUSKY_GENERATED.get(entry.name);
            if (!hash || !entry.isFile()) {
                errors.push(
                    `.husky/_/${entry.name}: no es lo que husky genera`,
                );
            } else if (
                crypto
                    .createHash('sha256')
                    .update(fs.readFileSync(path.join(dir, entry.name)))
                    .digest('hex') !== hash
            ) {
                errors.push(
                    `.husky/_/${entry.name}: contenido no es el que husky genera`,
                );
            }
            continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkRepo(full, root, out, errors);
        else out.push(path.relative(root, full).split(path.sep).join('/'));
    }
    return out;
}

function checkGovernance(root = process.cwd()) {
    const errors = [...checkScripts(root), ...workflowDirErrors(root)];
    for (const [file, hash] of Object.entries(GOVERNANCE)) {
        const full = path.join(root, file);
        const st = fs.existsSync(full) ? fs.lstatSync(full) : null;
        if (!st || !st.isFile()) {
            errors.push(`${file}: gobierno ausente o no regular`);
        } else if (
            crypto
                .createHash('sha256')
                .update(fs.readFileSync(full))
                .digest('hex') !== hash
        ) {
            errors.push(
                `${file}: gobierno modificado sin actualizar la guarda`,
            );
        }
    }
    for (const rel of walkRepo(root, root, [], errors)) {
        if (
            CONFIG_NAME.test(path.basename(rel)) &&
            rel !== 'package.json' &&
            !(rel in GOVERNANCE)
        ) {
            errors.push(`${rel}: config fuera del inventario de gobierno`);
        }
    }
    let pkg;
    try {
        pkg = JSON.parse(
            fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
        );
    } catch {
        return errors;
    }
    for (const key of Object.keys(pkg)) {
        if (!PACKAGE_KEYS.includes(key)) {
            errors.push(`package.json: clave no admitida: ${key}`);
        }
    }
    if (
        pkg.name !== 'whatsapp-web.js' ||
        pkg.main !== './index.js' ||
        pkg.typings !== './index.d.ts'
    ) {
        errors.push('package.json: nombre, main o typings no exactos');
    }
    for (const [name, want] of Object.entries(PACKAGE_MAPS)) {
        const got = pkg[name];
        const exact =
            isMap(got) &&
            Object.keys(got).length === Object.keys(want).length &&
            Object.entries(want).every(([k, v]) => got[k] === v);
        if (!exact) errors.push(`package.json: ${name} no es el exacto fijado`);
    }
    return errors;
}

function main(root = process.cwd()) {
    // Gobierno primero y fail-closed: con el lock o una config tocados
    // no se carga ni el parser yaml que npm ci acaba de instalar.
    const errors = checkGovernance(root);
    if (!errors.length) errors.push(...checkAllActions(root));
    if (errors.length) {
        console.error(errors.join('\n'));
        process.exitCode = 1;
        return errors;
    }
    for (const name of CONTROLLED) {
        const file = path.join(root, name);
        if (!fs.existsSync(file)) {
            errors.push(`${name}: ausente`);
            continue;
        }
        errors.push(...checkWorkflow(name, fs.readFileSync(file, 'utf8')));
    }
    if (errors.length) {
        console.error(errors.join('\n'));
        process.exitCode = 1;
        return errors;
    }
    console.log(
        `ci-guard OK: ${CONTROLLED.length} workflows, Node ${NODE_FLOOR}`,
    );
    return errors;
}

if (require.main === module) main();
module.exports = {
    CHROME,
    CONTROLLED,
    NODE_FLOOR,
    checkAllActions,
    checkGovernance,
    checkScripts,
    checkWorkflow,
    main,
};
