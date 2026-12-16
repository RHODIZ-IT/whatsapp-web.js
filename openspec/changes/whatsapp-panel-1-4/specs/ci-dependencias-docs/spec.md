# CI, dependencias y docs

## ADDED Requirements

### Requirement: CI controlada fail-closed

Los workflows lint, tests y RHODIZ CI+E2E SHALL validarse parseando YAML
de verdad (parser fijado por el lock, claves duplicadas = error) contra un
esquema cerrado: disparadores push/pull\*request, permisos exactamente
`contents: read`, un job en `ubuntu-latest` con timeout, acciones por SHA
completo y en lista aprobada, un checkout sin credenciales persistidas, un
setup-node con el suelo exacto 22.12.0, y comandos `run` de una lista
cerrada exacta. El inventario cerrado de workflows SHALL exigirse: ningun
fichero nuevo pasa y los no controlados van fijados por SHA-256 exacto;
los scripts de package.json SHALL ser los exactos fijados (ni
falsificados ni extra) y la guarda SHALL correr directa con node antes
de cualquier `npm run`. Los disparadores SHALL ser exactamente push y
pull*request a main, los secretos y expresiones SHALL rechazarse en
todo campo y una ancla ciclica SHALL ser error controlado. Todas las
acciones de todos los workflows SHALL ir por SHA completo. Ningun fallo
silenciado, secreto, `if`, matriz, contenedor ni runner self-hosted en
los controlados. `index.d.ts` SHALL compilar con el tsc del lock en CI,
con los tipos de Node declarados como dependencia exacta y `--strict`
sin TS7016 para un consumidor strict. El gobierno que ejecuta las
puertas SHALL comprobarse antes de cargar el parser YAML: `.npmrc`,
shrinkwrap y toda config alterna o anidada de las herramientas SHALL
ser rojos, las configs reales y el lock SHALL ir por SHA-256 exacto y
package.json SHALL llevar claves, dependencias, overrides y engines
exactos. La concurrency admitida SHALL ser solo la que incluye
`github.workflow`, y el nombre de cada controlado SHALL ser el exacto
de su fichero, porque `github.workflow` es el nombre y colisionarlo
cancelaria puertas entre si. Los directorios generados
(`.git`/`node_modules`/`coverage`) SHALL saltarse solo en la raiz y con
su nombre exacto; todo generado anidado, directorio o symlink, SHALL
ser rojo, porque un `node_modules` anidado resuelve antes que el del
lock para lo que vive bajo el. Checkout y setup-node SHALL ir
antes del primer `run` (con el suelo de Node al final las puertas
correrian con el Node del runner), `.github` y
`.github/workflows` SHALL ser directorios regulares segun lstat
(un symlink a workflows reales en otra parte no es el directorio
que GitHub descubre), `.husky` SHALL ser el directorio regular de
hooks del repo (enlazado o regular, rojo) y `.husky/*` SHALL admitir
solo lo que husky genera, fichero regular a fichero regular y con
su contenido exacto por SHA-256 de la version del lock: todo extra,
symlink, generado anidado, config o contenido ajeno con el nombre
bueno SHALL ser rojo.

#### Scenario: Evasion de la guarda

- **WHEN** comillas, flujo, espacios, comentarios, un segundo
  checkout/setup-node, `curl | sh`, `||true`, `echo` de una puerta,
  `pull_request_target` o un secreto intentan pasar
- **THEN** la guarda termina en error nombrando la causa

#### Scenario: Raiz sin workflows

- **WHEN** falta el directorio de workflows
- **THEN** la guarda devuelve errores, no una excepcion sin manejar

### Requirement: Workflows completos y sin inyeccion

`tests.yml` SHALL correr la suite del proyecto que no exige sesion real;
los controlados SHALL tener `timeout-minutes` y correr en PR a main y
en push a main (el merge se re-verifica); el E2E SHALL auditar al
consumidor instalado y usar el binario de puppeteer fijado por el lock,
nunca `npx --yes`. El cuerpo de un issue SHALL escribirse a fichero y
publicarse con un delimitador aleatorio verificado ausente del cuerpo, y
su checkout SHALL no persistir credenciales.

#### Scenario: Descripcion adversarial

- **WHEN** la descripcion del issue contiene cualquier linea fija
- **THEN** no puede inyectar outputs de GitHub

### Requirement: Documentacion regenerada y contenida

La documentacion SHALL regenerarse con la configuracion del repo y
coincidir byte a byte salvo el pie de fecha; CNAME SHALL validarse
exacto (`docs.wwebjs.dev`), ni ausente ni otro dominio. El HTML SHALL
parsearse con parse5, el parser de la especificacion (duplicados con el
primero, entidades invalidas sin explotar, template/svg reales), y la
puerta SHALL leer referencias completas (srcset, imagesrcset, action,
formaction, poster, data, estilo) y CSS (`url()`, `@import`,
`image-set()`, escapes en nombres y valores), rechazar base, meta
refresh, srcdoc y ping, admitir solo esquemas http/https/mailto y
externas de protocolo, y rechazar escapes (`..` exacto incluido),
backslashes y symlinks fuera del arbol. Lo externo ejecutable o
embebido (script tambien SVG por href/xlink:href, feImage, iframe,
link, object y applet con su codebase/archive, embed, form, CSS
externo con `@import` con o sin espacio y comentarios condicionales)
SHALL ser rojo, distinto de un enlace o
imagen externos de lectura, y lo commiteado SHALL mirarse con lstat
igual que lo generado. Las funciones CSS con cadenas
(`image-set()`/`image()`) SHALL parsearse con parentesis y comillas de
verdad, no hasta el primer `)`, y una funcion sin cerrar tampoco SHALL
esconder sus cadenas. Cadenas y comentarios CSS SHALL
tokenizarse a la vez, no con una regex previa: un `/*` dentro de
una cadena no abre comentario ni esconde el `url()` externo de en
medio, y un comentario sin cerrar tampoco lo esconde.

#### Scenario: Enlace adversarial

- **WHEN** un enlace es `javascript:`, `..`, `..\` o un symlink a fuera
- **THEN** la puerta de documentacion falla

### Requirement: RemoteAuth sin escapes y con permisos privados

RemoteAuth SHALL copiar y comprimir solo directorios y ficheros regulares
segun lstat (symlinks de raiz, padres, a fuera, internos o rotos,
hardlinks, FIFOs y especiales fuera, sin tumbar la copia), escribir el
zip 0600 por staging y rename sin seguir un destino symlink, restaurar
solo entradas contenidas (nada absoluto, `..`, backslash, symlink ni
especial) verificando CRC y tamano real, rechazando duplicados y
cualquier tope documentado de entradas, fichero, total o ratio, y
extraer atomico por staging: un zip corrupto no deja sesion parcial ni
toca la anterior. La sesion queda 0700/0600 y un zip ausente o corrupto
SHALL rechazar limpio. La compresion SHALL usar un mkdtemp privado
nuevo, nunca un tempDir predecible reutilizado; los tamanos zip SHALL
ser numeros seguros en el plan (zip64 sin extra rojo), los metodos
SHALL ser solo stored/deflate sin cifrado, un zip vacio o sin fichero
real bajo Default SHALL rechazarse, el flujo real SHALL validar antes
de borrar la sesion anterior, la sesion nueva SHALL ser 0700 y los
intervalos SHALL acotarse sin overflow de timer. El backup SHALL exigir
contenido real (una sesion vacia, de directorios o de cero bytes nunca
sobrescribe el store, simetrico a la restauracion y reportado por el
intervalo sin tumbar el cliente), SHALL correr en un solo vuelo aunque
se solapen las llamadas, y disconnect SHALL rechazar los mismos
symlinks antes de borrar nada, la sesion remota incluida. Disconnect
SHALL asentar el vuelo en curso antes de borrar y no abrir otro
mientras tanto (un save lento nunca resucita la sesion de un logout),
el vuelo SHALL recordar si algun participante pidio el evento de
guardado, y ready dos veces SHALL dejar un solo intervalo vivo.
Ready SHALL pertenecer a una generacion de sesion reverificada
tras cada espera: un disconnect o destroy durante la espera
inicial, el store o el backup inicial no deja backup ni intervalo
tras el logout, y los disconnect solapados SHALL contarse, no
ser un booleano: ningun backup abre hasta que el ultimo salga.

#### Scenario: Sesion adversarial

- **WHEN** la sesion o el zip contienen enlaces, especiales o zip-slip
- **THEN** nada de fuera entra ni se escribe fuera, y el resto restaura

### Requirement: ffmpeg acotado

El video a webp SHALL aceptar solo contenedores de video reales en lista
blanca mapeada al demuxer (nunca hls/concat/lavfi ni el mimetype crudo),
con mimetype estricto en el dispatcher y en la conversion (sin
substrings), spawn sin shell, deadline duro con kill y timeoutMs
validado y acotado sin overflow, salida existente no vacia verificada
como contenedor WebP estructuralmente valido (tamano RIFF exacto,
chunks que caben y chunk de imagen con datos) y stderr acotado a 8 KiB
de bytes; el mimetype SHALL aceptar OWS de HTTP. La conversion de imagen de la
pagina SHALL validarse como el mismo contenedor WebP que la salida de
ffmpeg, y el data-URI SHALL normalizarse a base64 pelado una sola vez
antes de los metadatos, sin mutar la entrada. El esquema `data:`
SHALL pelarse sin importar la caja y el padding RIFF de un chunk impar
SHALL ser exigible: los chunks caminan hasta el final exacto.

#### Scenario: ffmpeg colgado o vacio

- **WHEN** ffmpeg no termina, no produce salida o la produce vacia
- **THEN** la conversion rechaza con error propio dentro del deadline

### Requirement: fetch nativo y puppeteer perezoso, cero warnings

Con suelo Node 22.12.0, la libreria SHALL usar el fetch global (sin
node-fetch ni sus tipos) con contrato acotado: solo 2xx es media,
`size` respetado en streaming con tope por defecto y deadline duro en
MessageMedia y RemoteWebCache (cuerpo con await dentro del contrato
strict, tope de bytes, filesize numerico real y respuesta vacia
rechazada tambien como version de RemoteWebCache, filename de
Content-Disposition parseado sin voracidad y saneado a un solo
segmento sin traversal, y `{version}` sustituida con funcion y
escapada, los parametros de Content-Disposition parseados respetando
comillas para que un parametro anterior no inyecte el filename, y una
version con surrogate suelto dentro del contrato strict,
`filename*` RFC 5987 parseado con charset y percent de verdad,
con prioridad escrita: el primer `filename*` valido manda sobre
`filename` en cualquier orden, uno invalido o vacio no inventa
nombre ni bloquea el valido posterior, con la validez de los dos
parametros decidida sobre el segmento saneado y los controles bidi
y de formato invisible (Cf entera salvo ZWNJ/ZWJ) fuera del nombre),
y cargar
puppeteer ESM con `import()`
perezoso al inicializar, con esa linea ejecutada por test sin sesion
real. Tests, cobertura y E2E SHALL correr sin warnings de Node ni de
paquetes, sin silenciadores; la cobertura SHALL ser --per-file 95/90
sobre el codigo cambiado medible, con lo declarado fuera escrito en el
ledger, sin flags experimentales de glob.

#### Scenario: Carga de la API

- **WHEN** un consumidor hace require de la libreria
- **THEN** no aparece DEP0040 ni ExperimentalWarning

### Requirement: Cierre completo antes de produccion

Dependencias, docs, cobertura, automator distinto, panel 4, Opi y CI
exacta SHALL estar verdes antes de merge o despliegue. La sesion
autenticada de WhatsApp no se simula; ffmpeg real se acredita con un
binario real o queda escrito como no acreditado.

#### Scenario: Puerta incompleta

- **WHEN** falta automator, panel, Opi, CI exacta o sesion real
- **THEN** no se mergea ni se despliega ni se declara certificado
