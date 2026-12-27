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
- Pendiente: automator distinto, panel 4, Opi, CI vigilada y puerta de
  produccion con sesion real.

## Impact

Tranche 2 toca dependencias, RemoteAuth (yazl y cierre real de
extraccion), comentarios de docs y docs/. Tranche 3 toca
src/util/Util.js (ffmpeg directo) y sus tests. Sin sesion de WhatsApp, sin
produccion y sin cambiar la API publica de la libreria; Node >=22.12.0
es cambio de suelo declarado.
