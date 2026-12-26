# Ledger RHODIZ whatsapp-web.js (2026-12-15)

## O4 - overrides vivos, unicos y con causa

- `glob: 14.0.9`: mocha 12.0.3 pide glob ^13.0.0 (<=14.0.5 vulnerable,
  GHSA-qxr8-q827-836c y GHSA-c6wh-w8c3-cv3g). 14.0.9 es la primera linea
  segura compatible medida; solo desarrollo.
- `minimatch@^10.2.2: 11.0.13`: mocha 12.0.3 pide minimatch ^10.2.2
  (7.0.0-11.0.7 vulnerable). El minimatch 3.1.5 de eslint no esta en el
  rango y no se toca. Solo desarrollo.
- Sin override de js-yaml 3: ya no existe en el arbol (jsdoc-baseline fuera).
- Los overrides no viajan al consumidor: por eso RemoteAuth dejo archiver
  (archiver 8.0.0 fija readdir-glob ^3.0.0 -> minimatch 10.2.6 vulnerable,
  sin fix upstream en el consumidor) por yazl 3.3.1 exacto.

## S4 - acciones por SHA

Todas las acciones de todos los workflows fijadas por SHA completo de su
etiqueta resuelta el 2026-12-15; la guarda CI lo exige para cualquier
workflow, no solo los controlados.

## S5 / O5 - workflows con escritura

- Gateados al upstream y fuera de cualquier verde del fork: update
  (O5, `repository_owner == 'wwebjs'`, contents+PR write), release
  (`repository == 'wwebjs/whatsapp-web.js'`, contents write e id-token),
  labels-sync y stale (owner wwebjs). No corren en RHODIZ-IT; no se
  afirma su seguridad operativa, solo que estan gateados y por SHA.
- Vivos en el fork con escritura minima necesaria: format-issue-bug e
  issue-triage (issues write, sin codigo del solicitante) y pr-triage
  (pull_request_target solo etiquetado y titulo por variable de entorno,
  sin checkout del codigo del PR). Riesgo residual: acciones de terceros
  por SHA pero no auditadas linea a linea; el panel debe adjudicarlo.

## O6 - consumidor limpio

Paquete `npm pack` instalado en directorio limpio con --ignore-scripts y
auditado por separado del repo. Resultado y salidas integras en la
evidencia de la ventana; si el registro cambia, la puerta es la corrida,
no esta nota.

## Fuera de verde

Suite autenticada de WhatsApp (sesion y segundo telefono) no simulada.
URL externas de docs no descargadas. Produccion y sesion real, puerta
propia.

## fluent-ffmpeg deprecated, sustituido de raiz (2026-12-15)

fluent-ffmpeg 2.1.3 estaba deprecated (warning en npm ci y en el
consumidor, sin vulnerabilidad de audit). Su unico uso era video a webp
en src/util/Util.js: ahora ffmpeg se invoca con spawn sin shell, con el
mismo contrato de argumentos que construia la libreria (-f formato,
-i pipe:0, -y, opciones de salida identicas, -f webp), formato validado
antes del spawn, directorio temporal propio limpiado siempre y error
con codigo y stderr acotado. La opcion publica ffmpegPath no cambia.
Tests con ffmpeg sintetico en tools/rhodiz/ffmpeg.test.js y
correccion-0916-src.test.js (allowlist de contenedores, deadline,
salida vacia/ausente, stderr en bytes). La acreditacion con ffmpeg
real consta en la evidencia de la ventana si se hizo; este ledger no
la afirma por si solo.

## Warnings corregidos de raiz (2026-12-15, correccion 09:16)

Ningun warning queda en ledger: los tres que el automator distinto
acredito eran corregibles y se corrigieron, sin silenciadores.

- DEP0040 punycode (whatwg-url via node-fetch 2.7.0): node-fetch y
  @types/node-fetch fuera; fetch global de Node 22.12.0 en MessageMedia
  (streaming con tope y deadline desde la ronda 2) y RemoteWebCache;
  RequestInit es el global con @types/node declarado exacto.
- ExperimentalWarning por require() del ESM de puppeteer 26: import()
  perezoso compartido en src/util/Puppeteer.js, usado al inicializar el
  cliente y en el E2E del consumidor.
- "glob is an experimental feature" en coverage (los flags
  --test-coverage-include/exclude de Node 22.12.0): cobertura con c8
  12.0.0 exacto por el lock, incluyendo tools y el src cambiado con
  logica (Util, Puppeteer, RemoteAuth, MessageMedia, RemoteWebCache).
  Client.js (delegacion al cargador) y Payment.js (solo JSDoc) no entran
  en la puerta de lineas; el cargador real y la carga de la API si se
  prueban, y la sesion real sigue siendo puerta propia.

## Cobertura --per-file y lo declarado fuera (ronda 2, 2026-12-15)

La puerta es c8 --per-file 95 lineas / 90 ramas / 95 funciones / 95
sentencias sobre cada fichero cambiado con logica medible (ci-guard,
docs, Util, Puppeteer, RemoteAuth, MessageMedia, RemoteWebCache): un
global verde ya no esconde un fichero rojo. Fuera de la puerta de
lineas, declarado y con su prueba propia: `tools/rhodiz/e2e-consumer.cjs`
(se ejecuta entero como consumidor instalado en el E2E con Chromium
real, no en la suite unitaria), `src/Client.js` (una linea de delegacion
cambiada; `Client.initialize()` la ejecuta un test sin sesion real, con
un ejecutable inexistente que rechaza tras cargar puppeteer) y
`src/structures/Payment.js` (solo JSDoc). `index.d.ts` lo cubre la
puerta tsc del lock. La sesion autenticada sigue siendo puerta propia.

Topes de RemoteAuth documentados en el codigo (10000 entradas, 256 MiB
por fichero, 512 MiB total, ratio 100:1 desde 1 MiB) y de fetch (256 MiB
por defecto, deadline 30 s acotado a 300 s): decisiones de producto
escritas, no ausencia de limite. parse5 7.3.0 exacto es la ultima linea
con CJS; la 8 es solo ESM y require() daria ExperimentalWarning en el
suelo Node 22.12.0.

La puerta es la corrida: salidas integras sin Warning en la evidencia de
la ventana. Si una corrida futura trae un warning nuevo, es rojo, no
ledger automatico.

## Ronda 3 (2026-12-15, re-automator 10:13)

- Gobierno cerrado: actualizar una dependencia, el lock o una config de
  puerta exige actualizar los hashes y mapas exactos de ci-guard a
  proposito, con tests, en el mismo cambio. Es el precio escrito de que
  `.npmrc`/script-shell, un ignores o la dependencia `yaml` de la propia
  guarda no puedan falsificar una puerta; el gobierno se comprueba antes
  de requerir el parser.
- Docs: externo de lectura (enlaces e imagenes del README, badges
  incluidos) sigue admitido y no se descarga; externo ejecutable,
  embebido o de CSS es rojo. El comentario condicional html5shiv de
  JSDoc se retira al generar.
- RemoteWebCache: tope por defecto 64 MiB (`maxBytes`), el indice de una
  version son pocos MiB. WebP: validacion de contenedor, no
  decodificador; un chunk de imagen con datos y tamanos exactos.
- `tempDir` de RemoteAuth queda como propiedad de compatibilidad, sin
  uso: cada backup nace en un mkdtemp privado. La sesion autenticada y
  la CI exacta siguen sin acreditar y sin fingir.

## Ronda 4 (2026-12-15, re-automator 10:55)

- Nombre de workflow exacto por fichero controlado: renombrar una
  puerta exige actualizar WORKFLOW_NAMES a proposito, con tests. Es el
  mismo precio escrito del gobierno de la ronda 3, porque la
  concurrency admitida usa github.workflow y eso es el nombre.
- RemoteAuth: un solo backup en vuelo y quien llega durante uno se suma
  a ese vuelo (el contrato del store lee el <sesion>.zip fijo, asi que
  un zip por backup lo romperia); el siguiente intervalo respalda de
  nuevo y un vuelo fallido no bloquea el siguiente. Sesion sin
  contenido real (sin Default, directorios o cero bytes) rechaza antes
  de renombrar nada ni llamar a store.save, y el intervalo periodico lo
  reporta por consola en vez de tumbar el cliente con un rechazo sin
  manejar. Disconnect con symlink en dataPath o userDataDir rechaza sin
  borrar ni la remota: desenlazar es gesto del operador.
- filename explicito del llamador en MessageMedia.fromUrl es suyo y no
  se sanea; el remoto (cabecera, pagina o ruta) sale siempre como un
  solo segmento. La sesion autenticada y la CI exacta siguen sin
  acreditar y sin fingir.

## Ronda 5 (2026-12-15, re-automator 11:40)

- Generados solo en la raiz: un node_modules/coverage/.git anidado en
  el repo es rojo aunque .gitignore lo ignore, porque un fichero
  forzado en git viaja y Node resuelve el anidado antes que el del
  lock. Quien necesite uno de verdad actualiza la guarda a proposito.
- RemoteAuth: disconnect espera a que el vuelo en curso asiente (un
  store.save lento retrasa el logout, nunca lo deshace) y quien llega
  durante el disconnect no abre otro vuelo; el error de ese vuelo es
  de su llamador y no bloquea la salida. Ready dos veces deja un solo
  intervalo, el ultimo.
- Content-Disposition: el primer filename de verdad manda y la barra
  solo escapa comilla o barra, para que una ruta de Windows llegue
  como ruta al saneado. La sesion autenticada y la CI exacta siguen
  sin acreditar y sin fingir.
