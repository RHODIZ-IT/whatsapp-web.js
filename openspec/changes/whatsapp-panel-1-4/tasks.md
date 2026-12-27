# Tasks

- [x] 1.1 Paso 0: fork af000e7e, upstream 38eb45b2, estable v1.34.8
      eb076b0c; no downgrade.
- [x] 1.2 OpenSpec real y tranche CI fail-closed con tests propios.
- [x] 2.1 Dependencias: auditoria del repo a cero (base 32 el
      2026-12-15; puppeteer 26.2.0, mocha 12, unzipper 0.12.5,
      yazl por archiver, overrides de desarrollo en LEDGER.md).
- [x] 2.2 Cerrar O4 y migracion jsdoc 4.0.5 sin taffydb ni baseline.
- [x] 2.3 Docs regeneradas en puerta, salida completa no vacia,
      enlaces/anclas/CSS/escapes/directorios y pie de fecha normalizado.
- [x] 2.4 Cobertura reproducible desde script guardado y tests RHODIZ
      protegidos en CI; desde la ronda 2 (2.10) es c8 --per-file
      95/90/95 sobre tools y el src cambiado con logica. La matriz del
      automator distinto sigue siendo suya (3.1), no se finge aqui.
- [x] 2.5 Ledger/adjudicacion S4/S5/O5 y workflows upstream con
      escritura; consumidor limpio auditado por separado (O6).
- [x] 2.6 E2E Chromium fijado chrome@160.0.8195.19 ejecutado en
      VM105 el 2026-12-15 (paquete como consumidor limpio, API publica
      y Chromium real contra HTTP local; sesion WhatsApp no simulada),
      consumidor con 0 vulnerabilidades.
- [x] 2.7 fluent-ffmpeg deprecated sustituido de raiz por spawn de
      ffmpeg sin shell, mismo contrato de argumentos y ffmpegPath,
      con tests propios. Estado superado por 2.9/2.10: ffmpeg real
      acreditado en VM105 (binario Debian fijado por SHA-256, mp4 y
      webm reales a webp animado) y warnings corregidos de raiz, sin
      ledger ni silenciadores; la puerta es la corrida integral.
- [x] 2.8 Candidato congelado con tree/hash/manifiesto y audits/tests
      re-verificados sobre la exportacion de ese tree en VM105
      (evidencia de la ventana 2026-12-15).
- [x] 2.9 Automator distinto 09:04 NO PROCEDE (14 defectos) y correccion
      del autor 09:16 en VM105: guarda CI con parser YAML y esquema
      cerrado, RemoteAuth sin symlinks y 0600/0700, docs HTML/CSS
      completas, ffmpeg con allowlist/deadline, fetch nativo, puppeteer
      perezoso, cobertura c8 con src, workflows completos y OpenSpec
      por frente. Candidato nuevo congelado para re-automator distinto;
      nada certificado.
- [x] 2.10 Re-automator distinto 09:37 NO PROCEDE (10 defectos + sesion
      y CI sin acreditar) y correccion del autor ronda 2 en VM105:
      inventario cerrado de workflows con no controlados por SHA-256 y
      scripts de package.json exactos, disparadores push/PR a main,
      secretos en todo campo y ciclos controlados; tipos con
      LaunchOptions, @types/node declarado y puerta tsc del lock;
      RemoteAuth sin symlinks de raiz/padre/destino, hardlinks fuera,
      CRC, duplicados, topes de entradas/tamano/total/ratio y
      extraccion atomica 0700/0600; docs con parse5, base/meta
      refresh/srcdoc/ping rojos, imagesrcset e image-set/escapes CSS y
      CNAME exacto; fetch con size en streaming, solo 2xx y deadline;
      timeoutMs acotado, dispatcher exacto y magic webp; cobertura
      --per-file con e2e-consumer declarado y loadPuppeteer ejecutado
      por test sin sesion. Candidato nuevo para otro re-automator
      distinto; nada certificado.
- [x] 2.11 Re-automator distinto 10:13 NO PROCEDE (8 defectos + sesion
      y CI sin acreditar) y correccion del autor ronda 3 en VM105:
      gobierno cerrado antes de cargar yaml (.npmrc/shrinkwrap y configs
      alternas o anidadas rojos, configs reales y lock por SHA-256,
      package.json exacto) y concurrency solo por workflow; RemoteAuth
      con mkdtemp privado (tempDir plantado ni se borra ni viaja), zip64
      sin extra y tamanos no numericos rechazados en el plan, metodos
      solo stored/deflate sin cifrado, zip vacio o sin Default rechazado
      y flujo real que valida antes de borrar, sesion nueva 0700 e
      intervalos sin overflow; docs sin externo ejecutable o embebido
      ni CSS externo, comentario condicional retirado y commiteado con
      lstat; RemoteWebCache con await y tope de cuerpo, filesize real y
      vacio rechazado; consumidor TypeScript strict sin TS7016 y puerta
      tsc --strict; mimetype con OWS y webp estructuralmente valido.
      Candidato nuevo para otro re-automator distinto; nada certificado.
- [x] 2.12 Re-automator distinto 10:55 NO PROCEDE (8 defectos nuevos +
      sesion, CI y E2E de su pasada sin acreditar) y correccion del
      autor ronda 4 en VM105: nombre exacto por fichero controlado
      (github.workflow es el nombre; colisionarlo cancelaba puertas);
      RemoteAuth sin backup de sesion vacia (contenido real exigible,
      simetrico a la restauracion, el intervalo lo reporta sin tumbar
      el cliente), un solo backup en vuelo y disconnect que rechaza
      los mismos symlinks antes de borrar nada; docs con @import sin
      espacio y script SVG/feImage/codebase externos rojos;
      RemoteWebCache sin version vacia, filename no voraz y saneado a
      basename, {version} escapada con funcion; salida de la pagina
      validada como webp y data-URI normalizado una vez. Candidato
      nuevo para otro re-automator distinto; nada certificado.
- [x] 2.13 Re-automator distinto 11:40 NO PROCEDE (9 rojos en 8 grupos;
      R8 adjudicado a favor del vuelo unico) y correccion del autor
      ronda 5 en VM105: generados solo en la raiz (node_modules,
      coverage o .git anidados, directorio o symlink, rojos);
      RemoteAuth con disconnect que asienta el vuelo antes de borrar
      sin abrir otro, un solo intervalo tras ready dos veces y emit
      del vuelo si algun participante lo pidio; docs con parentesis y
      comillas de verdad en image-set/image; Content-Disposition por
      parametros respetando comillas, surrogate suelto dentro del
      contrato strict, data: sin importar la caja y padding RIFF
      exigible. Candidato nuevo para otro re-automator distinto; nada
      certificado.
- [x] 2.14 Re-automator distinto 12:18 NO PROCEDE (7 rojos +
      sesion y CI sin acreditar) y correccion del autor ronda 6
      en VM105: RemoteAuth con generacion de sesion reverificada
      tras cada espera de ready (disconnect en la espera inicial
      no deja backup ni intervalo) y contador de disconnects
      solapados; guarda con checkout y setup-node antes del
      primer run, .github/workflows directorios regulares por
      lstat y .husky/\_ solo con lo que husky genera; docs con
      cadenas y comentarios CSS tokenizados a la vez; filename\*
      RFC 5987 con prioridad escrita. Candidato nuevo para otro
      re-automator distinto; nada certificado.
- [x] 2.15 Re-automator distinto 13:07 NO PROCEDE (3 rojos + sesion
      y CI sin acreditar) y correccion del autor ronda 7 en VM105:
      el primer `filename*` valido de verdad (uno invalido o vacio
      no bloquea el valido posterior), `.husky` enlazado o regular
      rojo, y `.husky/_` fijado por SHA-256 de lo que husky 9.1.7
      del lock genera, no solo por nombre. Candidato nuevo para otro
      re-automator distinto; nada certificado.
- [x] 2.16 Re-automator distinto 13:25 NO PROCEDE (4 rojos y un
      hueco de test + sesion y CI sin acreditar) y correccion del
      autor ronda 8 en VM105: la validez de `filename*` y de
      `filename` se decide sobre el segmento saneado (solo
      controles, espacios, `.` o `..` no es un nombre, no inventa
      `file` ni bloquea el valido posterior, el plano ni la ruta),
      controles bidi y de formato invisible fuera del nombre sin
      comerse ZWNJ/ZWJ, y test del `h` symlink a contenido correcto
      que pinea `isFile()`. Candidato nuevo para otro re-automator
      distinto; nada certificado.
- [x] 2.17 Re-automator distinto 13:47 NO PROCEDE (7 rojos y un
      hueco de test + sesion y CI sin acreditar) y correccion del
      autor ronda 9 en VM105: Cf entera salvo ZWNJ/ZWJ fuera del
      nombre, firmas VP8L/VP8 y frame ANMF de verdad, topes de
      restore tambien al respaldar, `rmMaxRetries` validado,
      configs de hooks gobernadas y test de `contents: write`.
      Candidato nuevo para otro re-automator distinto; nada
      certificado.
- [x] 2.18 Re-automator distinto 14:11 NO PROCEDE (7 rojos + sesion
      y CI sin acreditar) y correccion del autor ronda 10 en VM105,
      de raiz: propiedad Default_Ignorable entera y nucleo visible
      del nombre, cabeceras WebP segun especificacion con conteos
      exactos de imagen, un solo predicado de admision completa del
      zip de sesion compartido por backup y restore, y hooks por
      hash con inventario cerrado. Candidato nuevo para otro
      re-automator distinto; nada certificado.
- [x] 2.19 Re-automator distinto 15:08 NO PROCEDE (6 rojos + sesion
      y CI sin acreditar) y correccion del autor ronda 11 en VM105,
      de raiz: nucleo del nombre sin selectores de variante y
      segmento acotado a 255 bytes con extension, gramatica
      extendida WebP de la spec (VP8X/ANIM/ANMF/ALPH/orden/flags,
      sin fingir decodificador) y nombres de sesion leidos por
      bytes, con lo no UTF-8 rechazado nombrado antes del store.
      Candidato nuevo para otro re-automator distinto; nada
      certificado.
- [x] 2.20 Re-automator distinto 16:14 NO PROCEDE (8 rojos D1-D8 +
      sesion y CI sin acreditar) y correccion del autor ronda 12 en
      VM105, de raiz: el corte a 255 bytes se re-juzga (nunca vacio,
      `.`, `..`, solo extension ni colgando), WebP como lector
      RFC 9649 (desconocidos solo al final del fichero o del ANMF,
      padding cero, lienzo y rectangulo del frame acotados, ALPH
      juzgado y sin falsos rechazos de metadatos fuera de orden,
      ANIM sin flag ignorado ni campos futuros o reservados de
      VP8X), y RemoteAuth por bytes sin pelar el BOM ni tumbar el
      backup por un symlink o especial omitido. Candidato nuevo
      para otro re-automator distinto; nada certificado.
- [x] 2.21 Re-automator distinto 16:31 NO PROCEDE (8 rojos D1-D8 +
      sesion y CI sin acreditar) y correccion del autor ronda 13 en
      VM105, de raiz: los nombres cortos se re-juzgan igual que los
      cortados (nunca solo extension, solo puntos ni colgando, y un
      `filename*` invalido no bloquea el valido), WebP RFC 9649 con
      los flags de VP8X cruzados con los chunks, ALPH crudo de tamano
      exacto y P definido, dimensiones del bitstream cruzadas con
      lienzo y frame, ANIM sin flag ignorado este donde este, VP8
      solo con `show_frame` e ICCP/EXIF/XMP con bytes, y un
      `filename` mal formado (basura tras las comillas o espacio sin
      comillas) no ocupa el sitio del valido. Candidato nuevo para
      otro re-automator distinto; nada certificado.
- [x] 2.22 Re-automator distinto 16:57 NO PROCEDE (8 rojos D1-D8 +
      sesion y CI sin acreditar) y correccion del autor ronda 14 en
      VM105, de raiz: el nombre remoto sale escribible en disco
      tambien en Windows (sin `< > : " | ? *` ni reservados
      CON/PRN/AUX/NUL/COM1-9/LPT1-9, tambien tras sanear o con
      joiners), un token plano que no es tchar RFC 9110 (salvo los
      separadores de ruta que el saneado ya acota) o un `filename*`
      con attr-char invalido RFC 8187 no ocupa el sitio del valido,
      y WebP RFC 9649 con metadatos fuera de orden de verdad
      (tambien antes de VP8X o tras un desconocido), FourCC ASCII
      imprimible, ANIM sin flag ignorado este donde este y VP8L con
      datos de imagen tras su cabecera. Candidato nuevo para otro
      re-automator distinto; nada certificado.
- [x] 2.23 Audit de las puertas de la ronda 14: aviso nuevo de
      `semver` 7.0.0-7.8.5 (GHSA-rfgr-cjwv-66j6, ReDoS) aparecido
      entre el audit a cero de las 16:56 y el de las 18:06 del
      2026-12-15, con 7.7.4 en el lock. Subir solo `semver` a la
      corregida 7.8.6, dentro de los rangos que sus consumidores
      ya permiten, sin overrides nuevos ni otros paquetes, y
      repetir las puertas enteras sobre el candidato final.
- [x] 2.24 Re-automator distinto 18:24 NO PROCEDE (4 rojos E1-E4 +
      sesion y CI sin acreditar) y correccion del autor ronda 15 en
      VM105, de raiz: los reservados de Windows con superindice
      (COM/LPT 1-3 en superindice) tampoco salen tal cual, el idioma
      de `filename*` es un Language-Tag RFC 5646 de verdad (vacio,
      langtag, privateuse o grandfathered; lo demas no ocupa el
      sitio del valido), Content-Disposition exige su
      disposition-type token RFC 6266 antes de los parametros, y un
      VP8 lleva particion de tokens tras la primera. Candidato nuevo
      para otro re-automator distinto; nada certificado.
- [x] 2.25 Re-automator distinto 19:01 NO PROCEDE (2 rojos F1-F2 +
      sesion y CI sin acreditar) y correccion del autor ronda 16 en
      VM105, de raiz: la invariante se juzga sobre la SALIDA final
      ya saneada y truncada, de modo que ningun reservado ni
      dispositivo de Windows (tambien CONIN$/CONOUT$) sale tal
      cual aunque nazca al cortar a 255 bytes, y desarmarlo nunca
      pasa de 255 bytes. Candidato nuevo para otro re-automator
      distinto; nada certificado.
- [x] 2.26 Re-automator distinto 19:57 NO PROCEDE (2 rojos G1-G2 +
      sesion y CI sin acreditar) y correccion del autor ronda 17 en
      VM105, de raiz: un prefijo de joiners, selectores o espacios
      sin base no consume el segmento ni impide conservar el nucleo
      visible, de modo que un dispositivo tras ese prefijo sale
      desarmado con su nombre y ningun nombre sale con espacios
      iniciales. Candidato nuevo para otro re-automator distinto;
      nada certificado.
- [x] 2.27 Panel auditor 1/4 22:34 NO PROCEDE (A1-1 a A1-5) y
      remediacion del autor en VM105, sin la matriz: spec, proposal y
      ledger al dia con la invariante real completa (fetch 255 bytes,
      Windows y reservados, salida final, G1-G2, WebP RFC 9649,
      RemoteAuth por bytes/BOM/rmMaxRetries/predicado unico e
      inventario de hooks), cambios de contrato declarados como
      tales, test en el repo que serializa fetchData sin clausura,
      restore recuperable ante corte en el flip y loadPuppeteer sin
      cachear un rechazo. Candidato nuevo para automator distinto
      sobre todo af000e7..cabeza; 3.1 y 3.2 siguen sin marcar y nada
      certificado.
- [x] 2.28 Automator Paso 1 distinto 22:55 NO PROCEDE (AUT-1 y AUT-2)
      y remediacion del autor en VM105, de raiz: reqOptions se
      normaliza en Node a una forma que sobrevive a la serializacion
      de puppeteer/CDP (Headers enteras sin pisar el accept por
      defecto, cuerpo string/URLSearchParams/binario/Blob, signal
      con puente de cancelacion real a la pagina y lo no soportado
      rechazado con nombre; contrato y tipo estrechados a ese
      subconjunto honesto de RequestInit), restore de RemoteAuth
      con exclusion real entre instancias y procesos por
      userDataDir (error nombrado si otro restore esta en curso,
      candado de un proceso muerto recuperable), limpieza del
      staging tambien en el flip y poda segura de huerfanos de
      extraccion sin tocar sesion viva, hermanos legitimos ni el
      destino de un symlink, y huecos de test nombrados que quepan
      (allowlist video/x-hls por comportamiento, guarda CI
      453-522, zip symlink en extract, catch del intervalo de
      backup). Candidato nuevo para automator distinto otra vez
      sobre todo af000e7..cabeza; 3.1 y 3.2 siguen sin marcar y nada
      certificado.
- [x] 2.29 Automator Paso 1 distinto 03:24 NO PROCEDE (AUT-3, AUT-4,
      AUT-5 y hueco de test de token) y remediacion del autor en VM105,
      de raiz: cabeceras que fetch de la pagina no puede mandar
      rechazadas con nombre en Node en ambas rutas (contrato, tipo,
      spec y ledger honestos, Chromium real), candado con pid u host
      invalidos por construccion rechazado como ilegible sin juzgar el
      de otra maquina, borrado del logout entero bajo el mismo candado
      por userDataDir (restore y logout en serie en ambos sentidos) y
      tests de comportamiento en el repo del token reverificado al
      retirar un muerto y al soltar. Candidato nuevo para automator
      distinto otra vez sobre todo af000e7..cabeza; 3.1 y 3.2 siguen
      sin marcar y nada certificado.
- [x] 2.30 Automator Paso 1 distinto 04:02 NO PROCEDE (AUT-6 y AUT-7)
      y remediacion del autor en VM105, de raiz: candado con pid fuera
      del rango que la plataforma acepta (2^31 en adelante) o token
      solo espacios rechazado como ilegible nombrado en el acto,
      tambien en la recuperacion que espera turno, sin dejar de
      recuperar el muerto en rango ni juzgar el valido de otra
      maquina; y valores de reqOptions que las dos rutas no pueden
      cumplir igual (`mode` distinto de `cors`/ausente, `keepalive`
      verdadero, `redirect: 'manual'`, `cache: 'only-if-cached'`
      y cualquier valor enumerado invalido) rechazados con
      nombre en Node antes de la red en ambas rutas, con tipo, spec,
      proposal y ledger honestos y Chromium real. Candidato nuevo
      para automator distinto otra vez sobre todo af000e7..cabeza;
      3.1, 3.2 y 3.3 siguen sin marcar y nada certificado.
- [x] 2.31 F1 de la focalizada 2026-12-16 (proposal desactualizada
      tras el PROCEDE del automator distinto sobre `da2522e9` y el
      asiento `f414aeb4`, sin que la guarda lo cazara) y remediacion
      del autor en VM105, de raiz: historia y estado vigente unico en
      proposal cruzado por test con las casillas 3.1/3.2/3.3, sin
      heredar el cierre anterior (el cambio devuelve el frente al
      Paso 1: 3.1 sin marcar otra vez), asiento en el ledger y
      candidato nuevo para automator distinto otra vez sobre todo
      af000e7..cabeza; nada certificado.
- [x] 2.32 G1-G4 del automator distinto 2026-12-16 11:58-12:02
      NO PROCEDE sobre `e7f7308` (guarda F1 solo literal en columna
      0/caja exacta, casillas duplicadas o 3.1a, orden fisico de
      tasks sin juzgar y descripcion/ledger sin pinear) y
      remediacion del autor en VM105, de raiz: estructura exacta,
      historia fechada, vocabulario de estado cerrado fuera de
      What Changes en texto normalizado, casillas 3.x unicas con
      cualquier marcador o indentacion y en orden fisico,
      descripciones exactas y sellos SHA-256 de proposal, tasks,
      spec y ledger salvo casillas y estado; tests con los escapes
      del automator y variantes propias en rojo antes. Candidato
      nuevo para automator distinto otra vez sobre todo
      af000e7..cabeza; 3.1 sin marcar y nada certificado.
- [x] 2.33 H1/H2 del automator distinto sobre `40f1c004` (la guarda
      G fijaba el estado del dia: exigia 3.1 sin marcar y sus helpers
      buscaban las lineas sin marcar literales, asi que el cierre
      legitimo de 3.1 tumbaba la suite y arreglar el test cambiaba la
      cabeza, un circulo; y los documentos reales en CRLF tumbaban
      tres tests porque los helpers solo sabian LF) y remediacion del
      autor en VM105, de raiz: la guarda exige coherencia en
      cualquier punto del cierre y no el estado de ningun dia, las
      lineas de los casos salen de tasks tal como esten marcadas, los
      documentos se leen con los saltos normalizados y
      correccion-h.test.js ejerce las guardas F1 y G de verdad en
      cada punto legitimo del cierre y con CRLF real, con la
      contradiccion roja en los dos saltos. Sellos actualizados a
      proposito en este mismo cambio. Candidato nuevo para automator
      distinto otra vez sobre todo af000e7..cabeza; 3.1 sin marcar y
      nada certificado.
- [x] 2.34 W-A1 a W-A9 del automator distinto 2026-12-17 NO PROCEDE
      sobre `216db8dc` (supervivientes de mutacion: initialize sin
      puerta de comportamiento, fronteras exactas de RemoteWebCache,
      RemoteAuth y ffmpeg sin pinear, carrera de cancelacion de la
      pagina, directorio ilegible, symlink interno en checkRef,
      contrato de tipos y E2E sin sello) y remediacion del autor en
      VM105, de raiz: correccion-wa.test.js ejerce cada frontera
      exacta y cada carrera por comportamiento y sella tipos y E2E,
      con cada mutacion del automator cazada por su test y la
      cobertura del diff medida con el resto adjudicado. Sellos
      actualizados a proposito en este mismo cambio. Candidato nuevo
      para automator distinto otra vez sobre todo af000e7..cabeza;
      3.1 sin marcar y nada certificado.
- [ ] 3.1 Test-automator distinto sobre todo el diff, dos veces.
- [ ] 3.2 Revision focalizada, panel de 4 y Opi sobre cabeza exacta.
- [ ] 3.3 Push/PR y CI vigilada cero errores/cero warnings; merge solo
      si todo el Flujo pasa. Produccion y sesion real, puerta propia.
