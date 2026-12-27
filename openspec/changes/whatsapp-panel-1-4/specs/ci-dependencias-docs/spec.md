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

El inventario cerrado de hooks SHALL exigirse entero (rondas 9-10):
`.husky` solo admite `_`, `pre-commit` y `commit-msg`, los dos hooks
propios y las configs que ejecutan (`.lintstagedrc.json`,
`commitlint.config.js`) van por SHA-256 exacto, y un hook nuevo que git
ejecutaria, una config alterna o anidada de esas herramientas o un
`contents: write` SHALL ser rojo nombrado.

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

Un solo predicado de admision completa del zip (`admitSessionZip`,
ronda 10) SHALL compartir backup y restore: entradas, nombres, tipos,
duplicados, conflictos fichero/directorio, tamanos reales, metodo,
cifrado, todos los topes y contenido real bajo Default se juzgan ahi y
en ningun otro sitio; restore tolera omitidas hostiles de un archivo
ajeno y un backup propio no admite ninguna, para no guardar nunca lo
que restore restauraria sin piezas. Los topes SHALL ser los exactos
del codigo y no configurables: 10.000 entradas, 256 MiB por fichero,
512 MiB en total y ratio 100:1 juzgado desde 1 MiB. Los nombres de la
sesion SHALL leerse por bytes (rondas 11-12): la entrada cruda se
juzga por lstat antes que su nombre (un symlink o especial omitido no
tumba el backup), lo que no es UTF-8 se rechaza nombrado antes del
store, `ignoreBOM` conserva un BOM inicial como parte del nombre y la
fidelidad de entradas se compara como listas. `rmMaxRetries` SHALL
validarse en el constructor como entero de 0 a 1000 (ronda 9) y los
intervalos SHALL acotarse sin overflow de timer tambien en el sitio de
uso. `refuseSymlinks` SHALL rechazar cualquier symlink en todos los
componentes existentes de dataPath y userDataDir, padres incluidos,
en backup, restore, disconnect y recuperacion del flip. El flip de la
restauracion SHALL ser recuperable ante un corte entre pasos (panel
A1-5), no solo contra un zip corrupto: el staging validado entero se
renombra al hermano determinista `.rhodiz-incoming`, la sesion anterior
se aparta a `.rhodiz-previous` por rename, la entrante se pone por
rename y la anterior se borra; `recoverInterruptedRestore()` corre al
arrancar, antes de restaurar y antes de un logout, asienta cada estado
que el flip puede dejar (entrante manda, anterior sola vuelve, anterior
junto a la sesion es la limpieza que falto), rechaza symlinks y un
estado que el flip nunca produce, y nunca deja sin sesion ni resucita
una cerrada.

El restore SHALL correr con exclusion real entre instancias y
procesos por userDataDir (AUT-2): un candado fichero creado atomico
con su dueno dentro (pid, host, token) cubre recuperacion, extraccion
y flip y el borrado entero del logout (AUT-5: backup asentado,
recuperacion, borrado remoto y rm bajo el mismo candado, en serie en
los dos sentidos); un restore que llega con otro o con un logout en
curso recibe un error
nombrado, nunca un error crudo del sistema de ficheros, la
recuperacion sola espera su turno acotado (dos disconnect solapados
o un logout durante un restore se asientan en serie), el candado de
un proceso muerto de esta maquina se retira reverificando su token, y
un candado symlink, especial o ilegible se rechaza nombrado, y lo
invalido por construccion (AUT-4: pid menor que 1, host o token
vacios; AUT-6: pid de 2^31 en adelante, fuera del rango que la
plataforma acepta y que process.kill ni juzga, o token solo
espacios) es ilegible nombrado en el acto, tambien en la
recuperacion que espera turno, nunca un bloqueo eterno, y el borde
en rango 2147483647 muerto si se recupera; el token reverificado
al retirar un muerto y al soltar tiene test de comportamiento en el
repo. La
limpieza del staging SHALL cubrir tambien el flip, el staging SHALL
llevar su sesion en el nombre y la recuperacion SHALL podar los
huerfanos de extraccion de esa sesion (y el legado sin sesion) sin
tocar el staging vivo, el de otra sesion, la sesion ni los hermanos
legitimos del flip; un symlink con pinta de huerfano pierde el
enlace, jamas su destino.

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

El WebP SHALL leerse como contenedor RFC 9649, ni mas estricto ni
menos, y sin fingir un decodificador (rondas 9-15): firmas y
cabeceras de verdad (VP8L con version cero y datos tras su cabecera,
VP8 keyframe con start code, `show_frame`, primera particion dentro
del chunk y particion de tokens tras ella), gramatica extendida
completa (VP8X primero y una sola vez con sus flags cruzados con los
chunks y campos futuros o reservados ignorados, ICCP, o la animacion
ANIM/ANMF o la fija con un ALPH como mucho solo con VP8 y antes, EXIF
y XMP con bytes tambien fuera de orden), desconocidos solo al final
del fichero o del ANMF y ningun conocido ajeno en el frame, FourCC
ASCII imprimible, padding RIFF cero y exigible, lienzo y rectangulo
del frame acotados, ALPH con compresion definida, P definido, crudo de
tamano exacto y bitstream, dimensiones del bitstream cruzadas con
lienzo y frame, ANIM sin flag ignorado este donde este y conteos
exactos de imagen (una por ANMF y o una fija o frames). La allowlist
de video SHALL ser la lista cerrada de contenedores del codigo mapeada
al demuxer; el subtipo del mimetype nunca llega crudo a `-f`.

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

La invariante completa del nombre remoto (rondas 8-17) SHALL valer
en las dos capas, dentro de `fetchData` y fuera al volver: un solo
segmento sin traversal, sin Cc, Cf entera salvo ZWNJ/ZWJ,
Default_Ignorable_Code_Point entera, separadores ni blanco braille,
con la validez mirada sobre el nucleo visible sin joiners ni
selectores de variante; Content-Disposition exige su disposition-type
token RFC 6266 antes de los parametros, un `filename` plano es tchar
RFC 9110 de verdad (salvo los separadores de ruta que el saneado
acota) o comillas enteras sin basura tras el cierre, y un `filename*`
es gramatica RFC 8187 entera con attr-char valido y el idioma un
Language-Tag RFC 5646 de verdad (vacio, langtag, privateuse o
grandfathered); lo mal formado o invalido nunca ocupa el sitio del
valido posterior, del plano ni de la ruta, y `file` es solo el ultimo
recurso. El segmento SHALL caber en disco: 255 bytes UTF-8 como mucho
sin partir un codepoint y conservando la extension cuando cabe, con
lo corto y lo cortado re-juzgados igual (nunca vacio, `.`, `..`, solo
extension, solo puntos ni espacio, punto o joiner colgando; si el
corte pierde el nucleo se reintenta sobre el nucleo visible). SHALL
salir escribible tambien en Windows: sin `< > : " | ? *` ni reservados
CON/PRN/AUX/NUL/COM1-9/LPT1-9, COM/LPT 1-3 en superindice ni los
dispositivos CONIN$/CONOUT$, tambien tras sanear, con joiners o
nacidos al truncar, porque la invariante se juzga sobre la SALIDA
final ya saneada y truncada y desarmarla nunca pasa de 255 bytes. Un
prefijo de joiners, selectores o espacios sin base no SHALL consumir
el segmento ni impedir conservar el nucleo visible (G1-G2): un
dispositivo tras ese prefijo sale desarmado con su nombre y ningun
nombre sale con espacios iniciales; joiners y selectores internos con
base se conservan, y el truncado interno degenerado y las marcas
combinantes iniciales son la semantica escrita, no un defecto.
`fetchData` SHALL seguir siendo serializable tal cual a la pagina de
puppeteer, sin clausura alguna, pineado por un test del repo que la
revive de su `toString()` en un contexto nuevo (panel A1-3). Los
topes SHALL ser los del codigo: MessageMedia 256 MiB por defecto
(`size` 0 no es ilimitado) y deadline de 30 s acotado a 300 s,
RemoteWebCache 64 MiB por defecto con el mismo deadline, solo 2xx,
vacio rechazado y `filesize` los bytes leidos de verdad.
`loadPuppeteer()` SHALL compartir el exito y no cachea un rechazo
(panel A1-5): el siguiente llamador reintenta el import.

`reqOptions` SHALL normalizarse en Node a una forma que sobrevive
entera a la serializacion de puppeteer/CDP (AUT-1), y el contrato
SHALL ser el subconjunto honesto de RequestInit que cruza entero a la
ruta de Node y a la de la pagina, escrito en el tipo: campos
escalares,
HeadersInit entero salvo las cabeceras prohibidas del Fetch Standard
(AUT-3: la lista entera con cookie a la cabeza, los prefijos proxy-/
sec- y sobrescribir el metodo hacia CONNECT/TRACE/TRACK, rechazadas
con nombre en Node en las dos rutas porque la pagina las tira en
silencio; instancia incluida, con el accept por defecto
solo rellenando el hueco), cuerpo string, URLSearchParams, binario o
Blob, y `signal` con puente de cancelacion real a la pagina (vivo, ya
abortado con su razon exacta y abortado en vuelo cancelando el fetch
de verdad). Lo que no cruza (FormData, streams, duplex, dispatcher y
demas claves fuera del contrato) SHALL rechazarse con nombre en Node,
nunca perderse en silencio dentro de la pagina; el test del repo
serializa tambien los argumentos, no solo la funcion. AUT-7: los
valores que una ruta no puede cumplir igual SHALL rechazarse con
nombre en Node antes de la red en las dos rutas y quedan fuera del
tipo (`mode` distinto de `cors`/ausente, que Node ignoraba en
silencio frente al fallo u opaco de la pagina; `keepalive`
verdadero, cuya cuota es del navegador; `redirect: 'manual'`, HTTP 0
en la pagina y 302 en Node; `cache: 'only-if-cached'`, que exige el
same-origin rechazado; y cualquier valor enumerado inventado). El
entorno de la ruta elegida no se promete identico y se dice en el
tipo: la pagina tiene origen, CORS, cookies y cache HTTP y Node no
tiene ninguno, asi que `credentials`, `cache` y `referrer`
significan lo que esa ruta puede significar.

#### Scenario: Carga de la API

- **WHEN** un consumidor hace require de la libreria
- **THEN** no aparece DEP0040 ni ExperimentalWarning

### Requirement: Cierre completo antes de produccion

Dependencias, docs, cobertura, automator distinto, panel 4, Opi y CI
exacta SHALL estar verdes antes de merge o despliegue. La sesion
autenticada de WhatsApp no se simula; ffmpeg real se acredita con un
binario real o queda escrito como no acreditado. El estado del cierre
SHALL decirse una sola vez como estado vigente en proposal, el ultimo
de su seccion, y SHALL coincidir casilla a casilla con 3.1/3.2/3.3 de
tasks, en orden y sin un paso hecho tras uno pendiente. La guarda
SHALL ser fail-closed y no literal: estructura exacta de secciones y
bullets, historia siempre fechada, vocabulario de estado cerrado
fuera de What Changes sobre texto normalizado (caja, acentos, ancho
completo y caracteres de formato incluidos), casillas 3.x unicas con
cualquier marcador, indentacion o sufijo y en orden fisico en tasks,
descripciones del estado exactas, y sellos SHA-256 de proposal,
tasks, spec y ledger salvo las casillas 3.1/3.2/3.3 y el bullet de
estado; ningun texto nuevo, con la redaccion que sea, SHALL entrar
sin actualizar el sello a proposito en el mismo cambio, y un estado
ausente, duplicado, desordenado o contradictorio SHALL ser rojo en
la suite nombrando la causa. Modificar el candidato
invalida el cierre anterior y devuelve el frente al Paso 1, con la
casilla del automator sin marcar hasta el barrido distinto sobre la
cabeza nueva. Ningun test de cierre SHALL fijar
el punto del cierre de un dia concreto: el test de los documentos
reales SHALL juzgar solo coherencia, y los casos de las guardas
SHALL derivarse de una base conocida construida desde el estado
real sea cual sea, de modo que cada punto legitimo de la progresion
(3.1 hecho, 3.1 y 3.2 hechos, y todo hecho sin «Nada certificado»)
pase las guardas reales enteras sin tocar ningun test, mientras una
contradiccion en cualquier punto sigue siendo roja. Los cuatro
documentos del cierre en CRLF o CR SHALL juzgarse igual que en LF,
helpers incluidos; un rojo por el arnes y no por el cierre es un
defecto de la guarda.

#### Scenario: Puerta incompleta

- **WHEN** falta automator, panel, Opi, CI exacta o sesion real
- **THEN** no se mergea ni se despliega ni se declara certificado

#### Scenario: OpenSpec desactualizado

- **WHEN** proposal dice pendiente un paso que tasks marca hecho, o
  al reves, con cualquier redaccion, marcador, indentacion, caja o
  seccion, o el estado falta, se duplica o se desordena, o una
  casilla 3.x se duplica, lleva sufijo o cambia el orden fisico, o
  una descripcion o el ledger contradicen su estado
- **THEN** la suite falla nombrando la contradiccion

#### Scenario: Cierre legitimo y saltos de linea

- **WHEN** las casillas y el estado vigente se mueven juntos a
  cualquier punto legitimo del cierre, o los cuatro documentos
  llegan en CRLF o CR
- **THEN** las guardas reales enteras pasan sin tocar ningun test,
  y la misma progresion contradictoria sigue roja
