# AGENTS.md — Çalışma Defteri (study-tracker)

Local, offline-first study tracker. React + TypeScript + Vite frontend running
in the browser (IndexedDB) or as a Tauri 2 desktop/Android app backed by SQLite.
UI is Turkish-only. Deeper detail lives in `docs/` — read the relevant file
before non-trivial changes:
`ARCHITECTURE.md`, `FILE_STRUCTURE.md`, `TECH_STACK.md`, `DEVELOPMENT.md`,
`GOOGLE_SYNC.md`, `TECHNICAL_DEBT.md`.

## Commands & verification

```bash
npm run dev          # vite dev server on :5173 (strictPort)
npm run build        # tsc -b && vite build
npm run lint         # eslint . (ignores dist, src-tauri/target, plasma-widget)
npm test             # vitest run: src/**/*.test.ts, node env, no DOM/network
npm run desktop:dev  # tauri dev (Vite + Rust)
npm run desktop:build
npm run build:helper # builds plasma-widget helper (run automatically by Tauri build)
```

- Run a single test: `npx vitest run src/services/__tests__/planner.test.ts`.
- Before reporting done: `npm run lint`, `npm test`, `npm run build`.
- Touched `src-tauri/`? Also `cargo check --offline` inside `src-tauri/`.
- Touched `plasma-widget/`? `cargo check --offline` and `cargo test --offline`
  in `plasma-widget/helper`; QML math changes require updating
  `src/services/yksCountdown.ts` too (`yksWidgetParity.test.ts` checks parity).
- On this host `node`/`npm` live in `~/.local/bin` and may not be on PATH.
- Android builds (`--debug` for debug):
  `npx tauri android build --apk --target aarch64` (add `--debug` for debug).
  Release produces an **unsigned** universal APK
  (`app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk`);
  there is no release keystore/production signing config. Local ADB testing
  signs the release APK with the existing `~/.android/debug.keystore` so
  `adb install -r` preserves data; report that production signing is still needed.
- Android native config is in **git-ignored** `src-tauri/gen/android/`:
  icons, splash, manifest, themes and `app/build.gradle.kts` there are not
  tracked. Do not run `tauri android init`/cleanup without preserving them.
  App ID `com.yeetakn.calismadefteri`, version `1.0.0` (`versionCode 1000000`
  in `gen/android/app/tauri.properties`), minSdk 24 / targetSdk 37.
- The project logo source is `public/favicon.svg`; Android launcher/adaptive/
  monochrome icons and splash live in `gen/android/app/src/main/res`.
  Android-only CSS is scoped to `html.android-ui` (added in `src/main.tsx`);
  the light-theme dark status strip is intentional for edge-to-edge Android.
- CI: `.github/workflows/windows.yml` only builds Windows MSI/NSIS bundles on
  tags/manual dispatch; no Linux/Android CI or pre-commit hooks. No component/DOM
  test harness is configured.
- AUR packaging is in `packaging/aur/calisma-defteri/` (`PKGBUILD`; regenerate
  `.SRCINFO` with `makepkg --printsrcinfo > .SRCINFO`). Do not hand-edit makepkg
  outputs.

## Architecture

Provider stack (`src/main.tsx`): `I18nProvider` → `AppearanceProvider` →
`ConfirmProvider` → `PomodoroProvider` → `GoogleSyncProvider` → `App`.

Layers:
1. `src/pages/*`, `src/components/*` — UI. Call only functions from
   `src/db/database.ts`; never IndexedDB/SQLite/`invoke` directly.
2. `src/services/*` — React-free domain logic; `src/services/google/` holds OAuth,
   Drive three-way merge/sync, Calendar sync, and `syncEngine.ts` orchestration.
   `src/db/changeBus.ts` emits mutations picked up by `GoogleSyncProvider`.
3. `src/db/*` — repositories behind the barrel `src/db/database.ts`.
4. `src/db/schema.ts` — memoized `openDatabase()` returns IndexedDB (`idb`) or an
   IndexedDB-compatible SQLite facade (`sqliteAdapter.ts`).
5. `src-tauri/src/` — `lib.rs` (SQLite commands + DDL + file save), `main.rs`
   (entry), `google_auth.rs` (loopback OAuth), `kde_widget.rs` (KDE install).

- Web vs desktop branching only via `isTauri()` / `isSqliteRuntime()`. New
  persistence features must work on both paths and on Android.
- Android build types differ: debug allows cleartext traffic and keeps debug
  symbols (large ~268 MB APK); release has `debuggable=false`, cleartext
  disabled and optimization enabled (~15 MB APK). Only `INTERNET` is requested
  (needed for Google sync); do not add storage/media permissions.
- Routing is hash-based (`#/page`, `src/app/useHashRoute.ts`), pages:
  overview, calendar, topics, yks, pomodoro, schedule, reports, settings; `Alt+1..8`.
- Google sync adds no npm/Cargo deps (uses `fetch`, Rust std TcpListener). Its
  setup/redirect details are in `docs/GOOGLE_SYNC.md`. Google tokens and
  `google.*`/`sync.*` settings are excluded from JSON backups and Drive sync.
- PDF export uses `jspdf` + Roboto via `pdfFonts.ts`; file saving routes browser
  download vs Tauri `save_user_file` (`<Documents>/Study Tracker/{Yedekler|Raporlar}`).

## Data & persistence rules

- Storage engines: web = IndexedDB DB `calisma-defteri` v3; desktop = SQLite file
  `calisma-defteri.sqlite3` in Tauri `app_data_dir`.
- Stores/tables: `categories`, `subjects`, `records`, `settings`, `resources`,
  `courseResources` (`course_resources` in SQL). No SQL foreign keys; referential
  integrity is enforced in repository code.
- Settings JSON blobs: `study.topics`, `yks.mockExam.<id>`, `schedule.weekly.v1`,
  `pomodoro.preferences`, `pomodoro.timer`, `reports.monthlyNote.<YYYY-MM>`,
  `planner.daily.v1`, `planner.weekly.v1`, plus `ui.*`, `yks.examDate`,
  `google.*`, `sync.*`.
- Adding/altering a persisted field touches all layers: type, repository module,
  IndexedDB schema (`src/db/schema.ts`), `sqliteAdapter.ts`, Rust DDL in
  `src-tauri/src/lib.rs`, and backup validators (`src/services/backup.ts`).
- JSON backups use `format:"calisma-defteri-backup"`, `backupVersion:3`; imports
  MERGE, never replace. Destructive actions use `useConfirm()` and repository
  guards — preserve both.
- `SqliteTransaction` queues writes until `tx.done` (`sqlite_batch`) while reads
  execute immediately; a write-then-read in one transaction will not see the write.
- Dates: never store/compare `Date` objects across the data layer. Use local
  `YYYY-MM-DD` keys; parse via `dateFromKey` (local noon) in
  `src/utils/datetime.ts`.

## Conventions & gotchas

- Turkish UI: all user-facing strings through `t(key)` from
  `src/localization/i18n.tsx`; add keys to `translations.tr` (`as const`).
  Some legacy inline `tr ? … : …` strings exist despite no language selector.
- Errors: `new Error('<Turkish message>')`; in UI use
  `error instanceof Error ? error.message : fallback` (`src/utils/errors.ts`).
  IDs: `createId()` in `src/utils/id.ts`. Name comparison via
  `normalizeText`/`normalizeName`; sorting uses `localeCompare('tr')`.
- Style: 2-space indent, no semicolons, single quotes, arrow functions, explicit
  prop types. TypeScript has `verbatimModuleSyntax` and `erasableSyntaxOnly`:
  use `import type` and avoid enums/namespaces/parameter properties.
- Tailwind v4 + CSS variables. Dark mode is `html.dark` class-based, NOT `dark:`
  variants. Accent/theme remaps literal hex utility classes through broad
  `[class*="…"]{… !important}` rules in `src/index.css`; a new public color
  literal must be added to those override lists or it ignores theming.
- KDE plasmoid (`plasma-widget/`) is a separate Plasma 6 package not built by
  Vite (ESLint ignores it). App is the single DB writer; the read-only Rust
  helper reads `yks.examDate`/`ui.accent`. `YksData.js` mirrors date math and
  accent palette in plain QML JS (V4 engine, no Intl/TS imports).
- Unused template assets (`src/assets/react.svg`, `vite.svg`, `hero.png`) appear
  to be leftovers. `src/App.css` was deleted in the working tree.

## Working safely

- This working tree is frequently dirty with large uncommitted user work; read
  live files, not `git show HEAD`. Never run broad `git checkout`/`restore`/
  `reset` — it discards unrelated work.
- Make minimal targeted edits; do not modify config/deps (`package.json`,
  tsconfigs, vite/eslint/vitest configs, `Cargo.toml`, `tauri.conf.json`) unless
  the task requires it.
- Keep pure logic in `src/services/` and add/extend tests in
  `src/services/__tests__/` or `src/utils/__tests__/`.
- Docs policy: update `docs/` minimally when architecture/files/deps/workflows/
  debt change; report which docs changed at task end.
