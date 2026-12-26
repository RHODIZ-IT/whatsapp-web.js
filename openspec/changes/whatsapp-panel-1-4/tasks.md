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
- [ ] 3.1 Test-automator distinto sobre todo el diff, dos veces.
- [ ] 3.2 Revision focalizada, panel de 4 y Opi sobre cabeza exacta.
- [ ] 3.3 Push/PR y CI vigilada cero errores/cero warnings; merge solo
      si todo el Flujo pasa. Produccion y sesion real, puerta propia.
