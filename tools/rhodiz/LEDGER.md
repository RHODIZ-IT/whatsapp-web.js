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

## Ronda 6 (2026-12-15, re-automator 12:18)

- RemoteAuth: ready pertenece a la generacion en la que empezo y un
  disconnect o destroy la invalida antes de su primer await; ready
  despues del logout, ya con la generacion nueva, trabaja de verdad.
  Los disconnect solapados se cuentan: el backup no abre hasta que
  el ultimo salga, y un disconnect que rechaza por symlink tambien
  descuenta el suyo en el finally.
- Guarda: `.husky/_` admite solo los 17 ficheros regulares que husky
  9 genera (su index.js del lock); actualizar husky a una version
  que genere otra cosa exige actualizar esa lista a proposito, el
  mismo precio escrito del gobierno. Un comentario CSS sin cerrar
  no esconde lo que sigue: fail-closed, aunque el navegador lo
  ignore hasta el final del fichero.
- Content-Disposition: el primer `filename*` RFC 5987 valido manda
  sobre `filename` en cualquier orden (RFC 6266); charset
  desconocido, percent roto o bytes invalidos para ese charset no
  inventan nombre y manda `filename`, y sin el, la ruta. La sesion
  autenticada y la CI exacta siguen sin acreditar y sin fingir.

## Ronda 7 (2026-12-15, re-automator 13:07)

- Content-Disposition: solo un `filename*` valido ocupa el sitio;
  percent roto, charset desconocido, bytes invalidos, sin forma o
  vacio no bloquean el valido posterior, que es lo que el contrato
  de la ronda 6 ya decia y el codigo no hacia.
- Guarda: `.husky` tiene que ser el directorio regular del repo, y
  los 17 generados de `.husky/_` van por SHA-256 de husky 9.1.7, la
  version del lock. Husky genera siempre los mismos bytes (LF
  literales y la copia de su propio fichero), asi que una
  instalacion sana no da falso rojo; actualizar husky exige
  actualizar los hashes a proposito, el mismo precio escrito del
  gobierno. Los hooks propios del repo (`.husky/pre-commit` y
  `commit-msg`) son codigo revisado en el diff, no generados. La
  sesion autenticada y la CI exacta siguen sin acreditar y sin
  fingir.

## Ronda 8 (2026-12-15, re-automator 13:25)

- Content-Disposition: la validez se decide sobre el segmento
  saneado, no antes, y en `filename*` y `filename` por igual. Solo
  controles, espacios, `.` o `..` tras la ultima barra no es un
  nombre: no inventa `file` ni ocupa el sitio del valido posterior,
  del plano ni de la ruta. `file` queda solo como ultimo recurso
  cuando ni la disposicion ni la ruta dan un nombre.
- El saneado quita tambien los controles bidi y de formato
  invisible (U+202E falsificaba la extension a la vista), no solo
  C0 y DEL; ZWNJ y ZWJ se quedan porque son unicode de verdad.
  El saneado vive dos veces a proposito: `fetchData` viaja
  serializada a la pagina y no ve el de fuera, que vuelve a sanear
  lo devuelto.
- Hueco de test cerrado: `h` como symlink a los bytes exactos que
  husky genera, que solo caza exigir fichero regular. La sesion
  autenticada y la CI exacta siguen sin acreditar y sin fingir.

## Ronda 9 (2026-12-15, re-automator 13:47)

- El saneado del nombre quita la categoria Cf entera salvo ZWNJ y
  ZWJ, no una lista que envejece: arabes, shorthand y tags tambien
  salen, y uno de solo Cf no es un nombre.
- WebP: tipo y tamano no son una imagen. VP8L lleva su firma 0x2F,
  VP8 un keyframe con start code, y ANMF subchunks que caminan
  exactos con al menos uno de imagen; solo alfa no es un frame.
  Sigue siendo validacion de contenedor y firma, no decodificador.
- RemoteAuth: el backup juzga sobre el zip recien escrito los
  mismos topes que restore (entradas, fichero, total y ratio) antes
  de renombrar o llamar al store, y `rmMaxRetries` se valida en el
  constructor como entero de 0 a 1000.
- Guarda: `.lintstagedrc.json` y `commitlint.config.js` gobernadas
  por hash, con sus alternas y anidadas fuera del inventario; y
  test de `contents: write` rojo nombrado. La sesion autenticada y
  la CI exacta siguen sin acreditar y sin fingir.

## Ronda 10 (2026-12-15, re-automator 14:11)

- Nombre remoto: la propiedad Unicode Default_Ignorable_Code_Point
  entera (U+034F y los fillers no son Cf), mas Cc, Cf, separadores y
  el blanco braille; ZWNJ, ZWJ y selectores de variante dentro de un
  nombre, y la validez mira el nucleo sin joiners.
- WebP segun especificacion: VP8L con version cero, VP8 con tag
  completo (keyframe, version, primera particion dentro del chunk,
  tamano no cero), todo chunk de imagen juzgado y conteos exactos:
  una imagen por ANMF y o una fija o frames. Sigue sin ser un
  decodificador.
- RemoteAuth: un solo predicado de admision completa del zip
  (`admitSessionZip`) compartido por backup y restore; restore
  tolera omitidas hostiles en un archivo ajeno y un backup propio
  no admite ninguna, asi que nunca guarda lo que restore restauraria
  sin piezas.
- Guarda: `.husky/pre-commit` y `.husky/commit-msg` por hash e
  inventario cerrado de hooks. La sesion autenticada y la CI exacta
  siguen sin acreditar y sin fingir.

## Ronda 11 (2026-12-15, re-automator 15:08)

- Nombre remoto: el nucleo visible tambien quita los selectores
  de variante (un U+FE0F solo no es un nombre ni bloquea el valido)
  y el segmento saneado cabe en disco, 255 bytes UTF-8 como mucho
  sin partir un codepoint y conservando la extension cuando cabe.
- WebP con la gramatica del contenedor de la spec: simple es una
  imagen y ningun conocido mas; extendido es VP8X primero y una
  sola vez, ICCP opcional, o la animacion (flag, ANIM y frames) o
  la fija (un ALPH como mucho, solo con VP8 y antes), con EXIF y
  XMP al final y lo desconocido saltado. Un frame, igual. Sigue sin
  ser un decodificador.
- RemoteAuth: los nombres de la sesion se leen por bytes y lo que
  no es UTF-8 se rechaza nombrado antes del store, nunca omitido
  en silencio; la fidelidad de entradas se compara como listas,
  no como texto unido. La sesion autenticada y la CI exacta siguen
  sin acreditar y sin fingir.

## Ronda 12 (2026-12-15, re-automator 16:14)

- Nombre remoto: el corte a 255 bytes se re-juzga. Si pierde el
  nucleo tras joiners o selectores se reintenta sobre el nucleo
  visible; nunca sale vacio, `.`, `..`, solo extension ni espacio,
  punto o joiner colgando.
- WebP como lector RFC 9649, ni mas estricto ni menos:
  desconocidos solo al final del fichero o del ANMF y ningun
  conocido ajeno en el frame, padding RIFF cero, producto del
  lienzo y rectangulo del frame acotados, ALPH con compresion
  definida y bitstream, metadatos fuera de orden, ANIM sin flag
  ignorado y campos futuros o reservados de VP8X ignorados. Sigue
  sin ser un decodificador.
- RemoteAuth: la entrada cruda se juzga por `lstat` antes que su
  nombre, asi un symlink o especial omitido no tumba el backup, y
  `ignoreBOM` conserva un BOM inicial como parte del nombre. La
  sesion autenticada y la CI exacta siguen sin acreditar y sin
  fingir.

## Ronda 13 (2026-12-15, re-automator 16:31)

- Nombre remoto: lo corto se re-juzga igual que lo cortado (nunca solo
  extension, solo puntos ni colgando) y un `filename` mal formado
  (basura tras las comillas o espacio sin comillas) no ocupa el sitio
  del valido.
- WebP RFC 9649 con los flags de VP8X cruzados con los chunks, ALPH
  crudo de tamano exacto y P definido, dimensiones del bitstream
  cruzadas con lienzo y frame, ANIM sin flag ignorado este donde este,
  VP8 solo con `show_frame` e ICCP/EXIF/XMP con bytes. La sesion
  autenticada y la CI exacta siguen sin acreditar y sin fingir.

## Ronda 14 (2026-12-15, re-automator 16:57)

- El nombre remoto sale escribible tambien en Windows (sin ilegales ni
  reservados, tambien tras sanear o con joiners); un token plano que
  no es tchar RFC 9110 o un `filename*` con attr-char invalido
  RFC 8187 no ocupa el sitio del valido.
- WebP con metadatos fuera de orden de verdad, FourCC ASCII
  imprimible y VP8L con datos de imagen tras su cabecera. `semver`
  7.8.6 al aparecer GHSA-rfgr-cjwv-66j6 entre dos audits del mismo dia
  (tasks 2.23), dentro de los rangos ya permitidos. La sesion
  autenticada y la CI exacta siguen sin acreditar y sin fingir.

## Ronda 15 (2026-12-15, re-automator 18:24)

- Reservados con superindice (COM/LPT 1-3) tampoco salen tal cual; el
  idioma de `filename*` es un Language-Tag RFC 5646 de verdad;
  Content-Disposition exige su disposition-type RFC 6266; y un VP8
  lleva particion de tokens tras la primera. La sesion autenticada y
  la CI exacta siguen sin acreditar y sin fingir.

## Ronda 16 (2026-12-15, re-automator 19:01)

- La invariante se juzga sobre la SALIDA final ya saneada y truncada:
  ningun reservado ni dispositivo (CONIN$/CONOUT$ incluidos) sale tal
  cual aunque nazca al cortar a 255 bytes, y desarmarlo nunca pasa de
  255 bytes. La sesion autenticada y la CI exacta siguen sin acreditar
  y sin fingir.

## Ronda 17 (2026-12-15, re-automator 19:57, G1-G2)

- Un prefijo de joiners, selectores o espacios sin base no consume el
  segmento ni impide conservar el nucleo visible, en las dos capas: un
  dispositivo tras ese prefijo sale desarmado con su nombre y ningun
  nombre sale con espacios iniciales. El truncado interno degenerado y
  las marcas combinantes iniciales quedan como semantica escrita
  (focalizada H2/H3, compartidos por el panel A1). La sesion
  autenticada y la CI exacta siguen sin acreditar y sin fingir.

## Panel A1 (2026-12-15 22:34, auditor 1/4 NO PROCEDE)

- A1-1 sigue abierta a proposito: la cadena de re-automators por rondas
  no es la matriz unica de un automator distinto sobre todo
  af000e7..cabeza en la cabeza exacta, y 3.1/3.2 siguen sin marcar. La
  puerta c8 deja fuera Client, e2e, workflows y docs generadas,
  declarado arriba; el resto adjudicado caso a caso es de esa matriz,
  no de este ledger.
- A1-2/A1-4: spec, proposal y este ledger al dia, con los cambios de
  contrato declarados en la proposal. A1-3: test en el repo que revive
  `fetchData` de su `toString()` en un contexto vm nuevo, sin clausura.
- A1-5: el flip del restore es recuperable ante un corte entre pasos
  (`.rhodiz-incoming` validada entera, `.rhodiz-previous` apartada por
  rename, recuperacion al arrancar, antes de restaurar y antes de un
  logout; un estado que el flip nunca produce rechaza sin borrar nada)
  y `loadPuppeteer()` no cachea un rechazo. Matiz honesto: Node si
  cachea el fallo de evaluacion de un modulo ESM ya resuelto, asi que
  el reintento cubre el fallo de resolucion o de import que Node deja
  reintentar, no un puppeteer roto por dentro en el mismo proceso.
- Nada certificado: automator distinto sobre todo el diff, focalizada,
  panel 4, Opi, CI exacta y sesion real siguen pendientes.

## Automator Paso 1 AUT (2026-12-15 22:55, distinto NO PROCEDE)

- AUT-1: `MediaRequestOptions extends RequestInit` prometia signal y
  Headers que la ruta con cliente no cumplia (CDP los serializa a {}:
  todo signal moria en la pagina y una instancia Headers se perdia en
  silencio, credencial incluida, pisando el accept). De raiz:
  normalizacion en Node a la forma serializable, puente de
  cancelacion real con la razon exacta del llamador, contrato y tipo
  estrechados al subconjunto que las dos rutas cumplen y lo demas
  rechazado con nombre. El test del repo serializa funcion y
  argumentos como CDP; Chromium real local queda en la evidencia del
  autor, no en la suite del repo (el arnes del repo no lanza
  navegadores en test:rhodiz; la E2E instalada es su puerta).
- AUT-2: dos restores sobre el mismo userDataDir nunca mezclaban, pero
  uno podia rechazar con ENOTEMPTY crudo y dejar un staging con la
  sesion completa sin poda. De raiz: candado por userDataDir entre
  instancias y procesos con error nombrado y recuperacion del muerto,
  limpieza tambien en el flip, staging con su sesion en el nombre y
  poda segura de huerfanos.
- Huecos de test cerrados: allowlist video/x-hls por comportamiento,
  guarda CI 453-522, zip symlink en extract y catch del intervalo de
  backup. Quedan nombrados para la matriz, sin inflar este frente: el
  tamano de entrada en streaming ya cortado por el meter y el cierre
  de handle ante una carrera de nlink (carreras del sistema de
  ficheros no reproducibles en un test honesto), la omitida de partes
  vacias, ci-guard directorio ausente y main con errores, docs symlink
  en ref y generate destructivo, y las salidas defensivas del saneado.
- Nada certificado: automator distinto otra vez sobre todo el diff,
  1.5, focalizada, panel 4, Opi, CI exacta y sesion real pendientes.

## Automator Paso 1 AUT-3/4/5 (2026-12-16 03:24, distinto NO PROCEDE)

- AUT-3: la cookie se perdia en silencio via cliente (Chromium real
  del automator) y llegaba por Node; ni tipo ni spec nombraban las
  prohibidas. De raiz: la lista entera del Fetch Standard, prefijos
  proxy-/sec- y override hacia CONNECT/TRACE/TRACK rechazados con
  nombre en Node en las dos rutas, antes de la red; contrato, tipo,
  spec y este ledger lo dicen. Cambio de contrato declarado abajo.
- AUT-4: candado con pid 0 nunca se despejaba (kill(0,0) acierta
  contra el grupo propio) y host vacio bloqueaba como otra maquina.
  De raiz: pid menor que 1, host o token vacios son ilegibles
  nombrados; el de otra maquina con dueno valido no se juzga.
- AUT-5: el borrado del logout iba fuera del candado y un restore en
  mitad del logout terminaba con exito para ser borrado al soltar.
  De raiz: backup asentado, recuperacion, borrado remoto y rm bajo el
  mismo candado esperando turno, en serie en los dos sentidos.
- Hueco de token cerrado en el repo por comportamiento: token
  cambiado entre lectura y rename no roba el vivo, y al soltar no se
  borra el candado ajeno (antes solo lo cazaba el test de docs).
- Nada certificado: automator distinto otra vez, 1.5, focalizada,
  panel 4, Opi, CI exacta con npm ci fresco y E2E, sesion real y
  npm audit pendientes. 3.1 sin marcar.

## Automator Paso 1 AUT-6/7 (2026-12-16 04:02, distinto NO PROCEDE)

- AUT-6: candado con pid 2147483648 o 9007199254740991 nunca se
  despejaba (`process.kill` lanza ERR_INVALID_ARG_TYPE, no ESRCH, y
  se trataba como vivo; la recuperacion esperaba hacia 15 minutos) y
  un token solo espacios tampoco se juzgaba. De raiz: el rango entero
  que la plataforma acepta (1 a 2147483647) y token recortado, ilegible
  nombrado en el acto tambien esperando turno; el muerto 2147483647 se
  recupera y el valido de otra maquina no se juzga.
- AUT-7: `mode`, `keepalive` y `redirect: 'manual'` dentro del tipo
  prometido e ignorados o distintos en Node frente a Chromium real
  (same-origin cruzado OK en Node y fallo en la pagina, no-cors
  legible contra opaco, keepalive de 100 KB contra la cuota, manual
  302 contra HTTP 0). De raiz: esos valores, `cache: 'only-if-cached'`
  y cualquier enumerado inventado rechazados con nombre en Node antes
  de la red en las dos rutas y fuera del tipo; el entorno de cada ruta
  dicho en el tipo, no prometido identico. Cambio de contrato abajo.
- Nada certificado: automator distinto otra vez, 1.5, focalizada,
  panel 4, Opi, CI exacta con npm ci fresco y E2E, sesion real y
  npm audit pendientes. 3.1 sin marcar.

## F1 (2026-12-16, focalizada NO PROCEDE a panel)

- F1 OPEN/CONFIRMED en `f414aeb4`: el automator distinto habia dado
  PROCEDE sobre `da2522e9` y tasks marcaba 3.1, pero proposal seguia
  con el bullet vigente de automator pendiente y la guarda «OpenSpec
  al dia» no leia proposal. Panel no ejecutado.
- Correccion del autor (2.31), sin cierre unilateral: historia al
  dia, un unico estado vigente al final de su seccion en proposal y
  test que lo cruza casilla a casilla con 3.1/3.2/3.3 (ausente,
  duplicado, desordenado, contradictorio en cualquier sentido, paso
  hecho tras uno pendiente o bullet suelto de pendientes, rojo). El
  cambio invalida el candidato anterior: vuelta al Paso 1, 3.1 sin
  marcar otra vez y verificacion de F1 en manos del automator
  distinto sobre la cabeza nueva.
- Nada certificado: automator distinto otra vez, 1.5, focalizada,
  panel 4, Opi, CI exacta con npm ci fresco y E2E, sesion real y
  npm audit pendientes.

## G1-G4 (2026-12-16, automator distinto NO PROCEDE sobre e7f7308)

- G1-G4 OPEN/CONFIRMED en `e7f7308`: 14 escapes de 21 sondas. La
  guarda F1 solo cazaba el literal de pendientes en columna 0 con
  su caja exacta y pasaba el equivalente de F1 con otra redaccion,
  marcador, indentacion o seccion; una casilla 3.1 duplicada
  indentada, con asterisco o con sufijo 3.1a se ignoraba; el orden
  fisico 3.1/3.2/3.3 de tasks no se juzgaba; y la descripcion de
  cada clausula y este asiento no estaban pineados.
- Correccion del autor (2.32), sin cierre unilateral: estructura
  exacta de secciones y bullets, historia siempre fechada,
  vocabulario de estado cerrado fuera de What Changes sobre texto
  normalizado, casillas 3.x unicas con cualquier marcador o
  indentacion y en orden fisico, descripciones exactas y sellos
  SHA-256 de proposal, tasks, spec y ledger salvo las casillas
  3.1/3.2/3.3 y el bullet de estado. Historia nueva exige
  actualizar el sello a proposito en el mismo cambio; el sello no
  sustituye la revision de ese texto. Verificacion de G1-G4 en
  manos del automator distinto sobre la cabeza nueva; 3.1 sin
  marcar.
- Nada certificado: automator distinto otra vez, 1.5, focalizada,
  panel 4, Opi, CI exacta con npm ci fresco y E2E, sesion real y
  npm audit pendientes.

## H1/H2 (2026-12-17, automator distinto NO PROCEDE sobre 40f1c004)

- H1 OPEN/CONFIRMED en `40f1c004`: el primer test de la guarda G
  exigia 3.1 sin marcar y los helpers de G2-G4 copiaban las lineas
  3.1/3.2 sin marcar y buscaban el literal sin marcar, asi que el
  unico movimiento libre de los sellos (casilla y estado a la vez)
  tumbaba dos tests al cerrar 3.1, y arreglar el test cambiaba la
  cabeza y devolvia el frente al Paso 1. H2 OPEN/CONFIRMED: los
  cuatro documentos en CRLF tumbaban tres tests porque los helpers
  leian los reales en crudo y construian sus casos solo con LF,
  aunque la guarda normaliza los saltos.
- Correccion del autor (2.33), sin cierre unilateral: la guarda
  exige coherencia en cualquier punto del cierre y no el estado de
  ningun dia, las lineas de los casos salen de tasks tal como esten
  marcadas, los documentos se leen con los saltos normalizados y
  correccion-h.test.js ejerce las guardas F1 y G en un arbol
  temporal en cada punto legitimo (0 a 3 pasos hechos) y con CRLF
  real, exigiendo que una contradiccion siga roja en LF y en CRLF y
  que la corrida hija corra tests de verdad. Sellos actualizados a
  proposito en este mismo cambio; el sello no sustituye la revision
  de este texto. Verificacion de H1/H2 en manos del automator
  distinto sobre la cabeza nueva; 3.1 sin marcar.
- Nada certificado: automator distinto otra vez, 1.5, focalizada,
  panel 4, Opi, CI exacta con npm ci fresco y E2E, sesion real y
  npm audit pendientes.

## W-A1 a W-A9 (2026-12-17, automator distinto NO PROCEDE sobre 216db8dc)

- Supervivientes de mutacion, sin defecto de producto demostrado:
  `Client.initialize` rechazaba igual con puppeteer vacio, las
  fronteras exactas de RemoteWebCache (maxBytes), RemoteAuth
  (10000 entradas, ratio desde 1 MiB) y ffmpeg (300000 ms) no
  estaban pineadas, la marca de abort previa al registro en la
  pagina no se ejercia, un workflows ilegible podia volver lista
  vacia, checkRef podia callar un symlink interno y el contrato
  de tipos AUT-7 y el E2E del consumidor cambiaban sin rojo. Una
  caza solo por el HTML de docs no es puerta de comportamiento.
- Correccion del autor (2.34): correccion-wa.test.js nombra el
  error real de puppeteer, ejerce cada frontera por los dos lados
  y la carrera de cancelacion entera, nombra el directorio
  ilegible y el symlink interno, y pinea MediaRequestOptions linea
  a linea con InterfaceController.d.ts y el E2E sellados por
  SHA-256. La cobertura --per-file sigue en los ficheros medibles;
  la linea cambiada de Client se mide ejecutada, el E2E queda
  sellado y ejercido como consumidor, los tipos con tsc y sello, y
  el resto del diff se adjudica linea a linea en la evidencia.
  Sellos actualizados a proposito; verificacion en manos del
  automator distinto sobre la cabeza nueva; 3.1 sin marcar.
- Nada certificado: automator distinto otra vez, 1.5, focalizada,
  panel 4, Opi, CI exacta, sesion real y npm audit pendientes.

## Cambios de contrato aceptados

No es un cambio sin cambio: la superficie publica conserva sus nombres,
pero estos comportamientos cambian a proposito frente a `af000e7` y un
consumidor puede notarlos. Decisiones de producto escritas, no efectos
laterales escondidos.

- Suelo Node >=22.12.0 (antes >=18.0.0); puppeteer 26.2.0 ESM cargado
  perezoso con `import()` al inicializar, no al hacer require, y un
  rechazo de ese import no se cachea. Tipos: `LaunchOptions` en vez de
  `PuppeteerNodeLaunchOptions`, `RequestInit` global de Node con
  `@types/node` exacto, `MediaRequestOptions` (`size`, `timeoutMs`),
  `timeoutMs`/`maxBytes` en RemoteWebCache e InterfaceController
  declarado para un consumidor strict.
- Dependencias del consumidor: fuera node-fetch, fluent-ffmpeg y
  archiver; dentro yazl exacto y `@types/node`. Las opciones propias de
  node-fetch (agent, compress, follow y demas) ya no existen: manda el
  fetch global de Node. Docs sin la plantilla jsdoc-baseline.
- `MessageMedia.fromUrl`: solo 2xx es media (un 404 ya no devuelve su
  cuerpo como fichero), vacio rechazado, tope de 256 MiB por defecto
  con `size` 0 nunca ilimitado, deadline duro de 30 s acotado a 300 s,
  `size`/`timeoutMs` invalidos son TypeError, `filesize` son los bytes
  leidos y no el texto de Content-Length, y el nombre remoto sale
  saneado a un segmento escribible (255 bytes, Windows y reservados
  incluidos) en vez de crudo; el `filename` explicito del llamador
  sigue siendo suyo. AUT-1: `MediaRequestOptions` ya no extiende
  RequestInit entero, es su subconjunto serializable (escalares,
  HeadersInit entero con el accept por defecto solo rellenando el
  hueco, cuerpo string/URLSearchParams/binario/Blob y signal con
  puente de cancelacion real a la pagina); FormData, streams, duplex,
  dispatcher y demas claves fuera del contrato rechazan con nombre en
  vez de perderse en silencio al cruzar a la pagina. AUT-3: las
  cabeceras prohibidas del Fetch Standard (cookie incluida, prefijos
  proxy-/sec- y override hacia CONNECT/TRACE/TRACK) tambien rechazan
  con nombre en las dos rutas; una cookie manual que por Node llegaba
  ya no se acepta, porque via cliente se perdia en silencio. AUT-7: `mode`
  distinto de `cors`, `keepalive` verdadero, `redirect: 'manual'`,
  `cache: 'only-if-cached'` y cualquier valor enumerado inventado
  tambien rechazan con nombre antes de la red y salen del tipo, porque
  Node los ignoraba o los cumplia distinto que la pagina; un llamador
  que los pasaba recibe ahora el error nombrado en vez de un OK que no
  era lo pedido. El entorno de la ruta elegida (origen, CORS, cookies
  y cache de la pagina, su ausencia en Node) se dice en el tipo y no
  se promete identico.
- RemoteWebCache: deadline y tope de 64 MiB por defecto, respuesta
  vacia no es una version, `{version}` escapada y errores dentro del
  contrato strict en vez de excepciones crudas.
- Video e imagen a webp: allowlist cerrada de contenedores mas estrecha
  que el subtipo upstream (un `video/hls` o cualquier subtipo fuera de
  la lista rechaza), mimetype exacto sin substrings, ffmpeg con
  deadline de 30 s acotado a 300 s y SIGKILL, stderr acotado, salida y
  entrada webp validadas como contenedor RFC 9649 (lo que antes pasaba
  por llevar la firma puede rechazar) y `setFfmpegPath` exige una
  cadena no vacia.
- RemoteAuth: `refuseSymlinks` rechaza cualquier symlink en todos los
  padres de dataPath y userDataDir (una ruta bajo un enlace del sistema,
  legal antes, ahora rechaza nombrada; desenlazar es gesto del
  operador); topes no configurables de 10.000 entradas, 256 MiB por
  fichero, 512 MiB en total y ratio 100:1 desde 1 MiB, en backup y en
  restore; sesion 0700/0600 sea cual sea el umask; symlinks, hardlinks
  y especiales se omiten y un nombre no UTF-8 rechaza el backup
  nombrado; una sesion vacia nunca sobrescribe el store; un solo backup
  en vuelo y quien llega se suma a ese vuelo; disconnect espera a que el
  vuelo asiente; `rmMaxRetries` validado de 0 a 1000 e intervalos
  acotados; `tempDir` queda como propiedad de compatibilidad sin uso; y
  el restore deja hermanos `.rhodiz-incoming`/`.rhodiz-previous` solo
  mientras el flip o su recuperacion los necesitan. AUT-2: un restore
  por userDataDir entre instancias y procesos (candado fichero con su
  dueno dentro; el segundo recibe un error nombrado y el candado de un
  proceso muerto de esta maquina se recupera), el staging lleva su
  sesion en el nombre y los huerfanos de extraccion de esa sesion se
  podan en la recuperacion. AUT-4/5: un candado invalido por
  construccion rechaza como ilegible y el borrado del logout corre
  bajo el candado, asi que un restore en mitad de un logout recibe el
  error nombrado en vez de restaurar para ser borrado. AUT-6: un pid de
  2^31 en adelante o un token solo espacios tambien son ilegibles
  nombrados en el acto, no un restore bloqueado para siempre.
- Repo y CI, sin efecto en el consumidor: gobierno cerrado por hash
  (actualizar lock, configs, workflows o hooks exige actualizar la
  guarda a proposito en el mismo cambio), cobertura --per-file y docs
  regeneradas en puerta.
