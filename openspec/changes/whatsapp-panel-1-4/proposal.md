# Cierre del panel 1/4 de whatsapp-web.js

## Why

El fork `main` contiene upstream sin release `38eb45b2` sobre la estable
v1.34.8, pero el panel 2026-12-14 dio 1/4 NO PROCEDE: CI/deps, A1-A7,
S1-S5 y O4-O6. Bajar a v1.34.8 seria un downgrade del fork. Produccion no
se toca sin Flujo completo, CI exacta y ruta real.

## What Changes

- Tranche 1 (2026-12-15): workflows controlados con permisos de lectura,
  acciones por SHA completo, sin credenciales persistidas, Node suelo
  exacto 22.12.0, `npm ci --ignore-scripts`, formato en CI, Chromium E2E
  fijado a la revision de puppeteer del lock y guarda fail-closed probada.
- Tranche 2 (2026-12-15): puppeteer 26.2.0 con suelo Node 22.12.0,
  JSDoc 4.0.5 sin taffydb, docs regeneradas y puerta A1-A4, yazl por
  archiver para que el consumidor tambien audite a cero, overrides O4
  especificados, todas las acciones por SHA, ledger S5/O5/O6 y
  cobertura reproducible de tools/rhodiz.
- Tranche 3 (2026-12-15): E2E Chromium fijado ejecutado en VM105,
  fluent-ffmpeg deprecated sustituido por spawn directo de ffmpeg sin
  shell con tests, y candidato congelado y re-verificado sobre su
  tree. Los warnings de entonces quedaron corregidos de raiz en la
  correccion 09:16, sin ledger.
- Correccion 09:16 (2026-12-15): el automator distinto dio NO PROCEDE
  con 14 defectos (guarda por lineas, symlink de RemoteAuth, docs/Util
  adversariales y tres warnings corregibles: DEP0040, ExperimentalWarning
  de puppeteer y glob experimental en coverage). Corregidos de raiz en
  VM105 con tests del autor que fallaban antes; re-automator distinto
  pendiente sobre la cabeza nueva.
- Correccion ronda 2 (2026-12-15): el re-automator distinto dio NO
  PROCEDE con 10 defectos (guarda evadible por workflow nuevo y por
  scripts, tipos rotos, escapes de RemoteAuth, docs sin parser real,
  fetch sin tope, cobertura global). Corregidos de raiz en VM105 con
  tests del autor en rojo antes; otro re-automator distinto pendiente.
- Rondas 3 a 17 (2026-12-15): cada re-automator distinto dio NO
  PROCEDE con rojos nuevos y cada correccion fue de raiz en VM105 con
  tests del autor en rojo antes; el detalle ronda a ronda vive en
  tasks 2.11-2.26 y en el ledger. En resumen: gobierno cerrado antes
  del parser e inventario de hooks, RemoteAuth con un solo predicado
  de admision, nombres por bytes y generaciones de sesion, docs con
  parse5 y CSS tokenizado, WebP como lector RFC 9649, y la invariante
  completa del nombre remoto hasta G1-G2 de la ronda 17 (prefijo sin
  base). `semver` subido a 7.8.6 al aparecer su aviso (2.23).
- Panel auditor 1/4 (2026-12-15 22:34) NO PROCEDE, A1-1 a A1-5, y
  remediacion del autor (2.27): spec, proposal y ledger al dia,
  contratos declarados, test de serializacion de fetchData en el repo,
  flip de restore recuperable y loadPuppeteer sin cachear un rechazo.
  La matriz unica del automator distinto sobre todo el diff (A1-1,
  3.1) no se finge aqui: es de otro agente sobre la cabeza nueva.
- Automator Paso 1 distinto (2026-12-15 22:55) NO PROCEDE, AUT-1 y
  AUT-2, y remediacion del autor (2.28): reqOptions normalizado en
  Node con puente de cancelacion real y contrato estrechado honesto,
  restore con exclusion entre instancias y procesos, limpieza del
  flip y poda de huerfanos, y huecos de test nombrados cerrados. El
  automator distinto otra vez sobre todo el diff no se finge aqui.
- Automator Paso 1 distinto (2026-12-16 03:24) NO PROCEDE, AUT-3/4/5
  y hueco de test de token, y remediacion del autor (2.29): cabeceras
  prohibidas de fetch rechazadas con nombre en las dos rutas, candado
  invalido por construccion ilegible, borrado del logout bajo el
  candado y token por comportamiento en el repo. El automator
  distinto otra vez no se finge aqui.
- Automator Paso 1 distinto (2026-12-16 04:02) NO PROCEDE, AUT-6 y
  AUT-7, y remediacion del autor (2.30): candado con pid de 2^31 en
  adelante o token solo espacios ilegible nombrado en el acto, y
  valores de reqOptions que las dos rutas no pueden cumplir igual
  rechazados con nombre antes de la red, con el entorno de cada ruta
  dicho en el tipo en vez de prometido identico. El automator
  distinto otra vez no se finge aqui.
- Automator Paso 1 distinto (2026-12-16 04:33-05:12) PROCEDE sobre
  `da2522e9`, asiento `f414aeb4` con 3.1 marcado y manifiesto 1.5, y
  revision focalizada NO PROCEDE a panel por F1: esta proposal seguia
  diciendo que el automator distinto estaba pendiente y la guarda de
  OpenSpec no lo cazaba. Correccion F1 del autor (2.31): un unico
  estado vigente, el ultimo de esta seccion, cruzado por test con las
  casillas 3.1/3.2/3.3 de tasks (duplicado, ausente, desordenado,
  contradictorio o con un bullet de pendiente suelto es rojo), y
  asiento en el ledger. Corregir F1 modifica el candidato, asi que el
  cierre anterior no se hereda: vuelta al Paso 1 y 3.1 sin marcar
  otra vez hasta el automator distinto sobre la cabeza nueva. El
  PROCEDE de `da2522e9` queda como historia, no como cierre vigente.
- Automator distinto (2026-12-16 11:58-12:02) NO PROCEDE, G1-G4: la
  guarda F1 solo cazaba el literal en columna 0 con su caja, asi que
  el equivalente de F1 con otra redaccion, marcador o indentacion
  pasaba; las casillas duplicadas o 3.1a y el orden fisico de tasks
  no se juzgaban, y descripcion y asiento del ledger no estaban
  pineados. Correccion del autor (2.32), de raiz y fail-closed:
  estructura exacta de secciones y bullets, historia siempre
  fechada, vocabulario de estado cerrado fuera de What Changes en
  texto normalizado, casillas 3.x unicas con cualquier marcador o
  indentacion y en orden fisico, descripciones del estado exactas,
  y sellos SHA-256 de proposal, tasks, spec y ledger salvo las
  casillas 3.1/3.2/3.3 y el bullet de estado, de modo que ningun
  texto de estado nuevo, con la redaccion que sea, entra sin
  actualizar el sello a proposito en el mismo cambio. 3.1 sigue
  sin marcar hasta el automator distinto sobre la cabeza nueva.
- Automator distinto (2026-12-16) NO PROCEDE, H1/H2 sobre
  `40f1c004`: la guarda G fijaba el estado del dia en que se escribio
  (3.1 sin marcar en su primer test y las lineas sin marcar literales
  en los helpers), asi que el cierre legitimo de 3.1 tumbaba la suite
  y arreglar el test cambiaba la cabeza y devolvia el frente al Paso
  1, un circulo; y los cuatro documentos en CRLF tumbaban tres tests
  porque los helpers leian los reales en crudo y solo sabian LF.
  Correccion del autor (2.33), de raiz: coherencia en cualquier punto
  del cierre y no el estado de ningun dia, lineas de los casos
  tomadas de tasks tal como esten marcadas, documentos leidos con los
  saltos normalizados y un test que ejerce las guardas de verdad en
  cada punto legitimo y con CRLF real, con la contradiccion roja en
  los dos saltos. 3.1 sigue sin marcar hasta el automator distinto
  sobre la cabeza nueva.
- Automator distinto (2026-12-17) NO PROCEDE, W-A1 a W-A9 sobre
  `216db8dc`: H1/H2 verdes, pero nueve supervivientes de mutacion
  (initialize que tambien rechazaba con un objeto vacio, maxBytes,
  10000 entradas, ratio desde 1 MiB y tope ffmpeg sin frontera
  exacta, abort de la pagina antes del registro, workflows
  ilegible que volvia lista vacia, symlink interno en checkRef y
  contrato de tipos y E2E cambiables en silencio). Correccion del
  autor (2.34), de raiz: un test de comportamiento o sello por
  superviviente, cada mutacion cazada por su test sin contar el
  HTML de docs, y cobertura del diff con el resto adjudicado. 3.1
  sigue sin marcar hasta el automator distinto sobre la cabeza
  nueva.
- Estado vigente: 3.1 automator distinto sobre todo af000e7..cabeza
  nueva: pendiente; 3.2 revision focalizada, panel 4 y Opi sobre
  cabeza exacta: pendiente; 3.3 push/PR, CI vigilada y puerta de
  produccion con sesion real: pendiente. Nada certificado.

## Impact

Toca dependencias y lock, workflows y guarda CI, docs y su puerta,
RemoteAuth, MessageMedia, Util (ffmpeg y WebP), RemoteWebCache,
Puppeteer, una linea de Client, tipos y OpenSpec. Sin sesion de
WhatsApp y sin produccion. La API conserva sus nombres, pero hay
cambios de comportamiento reales: los de abajo, declarados como tales
(panel A1-4), no un "sin cambio".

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
