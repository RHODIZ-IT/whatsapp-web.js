# RHODIZ-IT fork of whatsapp-web.js

Fork of `wwebjs/whatsapp-web.js` at tag `v1.34.8`
(`eb076b0c4075f5c295d5633f4c587d02ef4e5cf1`), created 2026-12-10 for one
reason only: upstream pins the deprecated, unsupported `fluent-ffmpeg@2.1.3`
exact, and `src/util/Util.js` requires it at load time, so the npm
deprecation warning cannot be removed from a consumer without hiding it.

## The only delta

- `src/util/Util.js`: `formatVideoToWebpSticker` spawns the system `ffmpeg`
  directly (`child_process.spawn`, `shell: false`, buffer via `pipe:0`) with
  exactly the same output options as upstream (libwebp, scale/pad/fps=10
  filter, loop 0, 5 s, no audio, 512x512 webp). The format token taken from
  the mimetype is validated (`^[A-Za-z0-9][A-Za-z0-9._-]*$`), ffmpeg is
  killed after 60 s, stderr in the error is capped at 4 KiB, and the temp
  file is removed also on failure (upstream leaked it).
  `Util.setFfmpegPath(path)` keeps the public API.
- `package.json` / `package-lock.json`: `fluent-ffmpeg` (and its private
  `async`/`which`) removed; nothing else changed.
- `tests/util-ffmpeg.js`: tests that fail on the unpatched base (dependency
  present, no format validation, fluent error shape) and pass here,
  including a real synthetic webm -> 512x512 animated webp conversion.
  Run: `npx mocha tests/util-ffmpeg.js` (needs system ffmpeg for two tests).

Consumers must pin the full commit SHA as a codeload tarball, never a
branch and never `github:` shorthand:
`https://codeload.github.com/RHODIZ-IT/whatsapp-web.js/tar.gz/<40-char SHA>`.
Measured 2026-12-10: the `github:`/git form resolves over SSH and npm emits
a new warning (`skipping integrity check for git dependency`), which would
defeat the point of this fork; the tarball form records a `sha512`
integrity in the consumer lock, installs with zero warnings under both
`npm ci --ignore-scripts` and plain `npm ci`, and never runs the upstream
`prepare` (husky) script.

## Upstream watch (no cron in this repo)

There is deliberately no scheduled job here: RHODIZ CI is self-hosted and
fleet updates happen in the Sunday wave. The wave check is:

1. `GET /repos/wwebjs/whatsapp-web.js/releases/latest` and compare
   `tag_name` with the tag this branch is based on (currently `v1.34.8`;
   note a `v2.0.0-alpha.0` tag already exists upstream - prereleases do
   not trigger an update by themselves).
2. If a new stable release exists: check first whether upstream dropped
   `fluent-ffmpeg` - if it did, retire this fork and return to the npm
   package. Otherwise create `rhodiz/v<new>-no-fluent-ffmpeg` from the new
   tag, reapply this delta (Util.js + manifest + test), audit that the diff
   against the tag is still only those files, run the tests plus a clean
   consumer install (no fluent-ffmpeg warning, `npm audit` clean), and only
   then bump the consumer SHA pin in the same change.
3. Security releases upstream do not wait for the Sunday wave.

Named open item for the coordinator: add step 1 to the Sunday wave checklist
(no cron was created when this fork was made). An upstream PR with this same
patch is also pending an owner decision; it was not opened here.
