# File structure

Descriptions reflect the actual contents read from source. Paths are relative to
the project root.

## Root

| Path | Purpose |
|---|---|
| `index.html` | Vite entry (`<html lang="tr">`, title "Çalışma Defteri", mounts `#root`). |
| `package.json` | Scripts + npm dependencies. |
| `package-lock.json` | Locked dependency tree. |
| `vite.config.ts` | React + Tailwind plugins; `base:'./'`; dev port 5173; ignores `src-tauri`. |
| `vitest.config.ts` | `environment: 'node'`; includes `src/**/*.test.ts`. |
| `eslint.config.js` | Flat config: `@eslint/js`, typescript-eslint, react-hooks, react-refresh; ignores `dist`, `src-tauri/target`, `plasma-widget`. |
| `tsconfig.json` | Project references to app + node configs. |
| `tsconfig.app.json` | App compiler options (target es2023, strict-ish, `noEmit`). |
| `tsconfig.node.json` | Config-file compiler options (vite/vitest configs). |
| `README.md` | Turkish web-app documentation. |
| `README.desktop.md` | Turkish Tauri/SQLite desktop documentation. |
| `AGENTS.md` | Local AI instruction file (this project's agent guide). |
| `docs/` | Detailed documentation (this folder), including `GOOGLE_SYNC.md` for Google Cloud Console setup. |
| `LICENSE` | MIT license. |
| `packaging/aur/` | AUR `PKGBUILD`/`.SRCINFO` for `calisma-defteri` and maintainer notes (`README.md`). |

## `src/` frontend

| Path | Purpose |
|---|---|
| `src/main.tsx` | React root + provider composition. |
| `src/App.tsx` | App shell, navigation, page routing, info effects. |
| `src/index.css` | Tailwind import + theme tokens + dark/accent override rules. |
| `src/app/useHashRoute.ts` | Hash-based router hook. |
| `src/app/PomodoroProvider.tsx` | App-wide Pomodoro timer/preferences context. |
| `src/app/GoogleSyncProvider.tsx` | Google account/sync context: OAuth actions, config, status, debounced/startup/online/interval auto-sync triggers. |
| `src/appearance/AppearanceContext.tsx` | Theme + accent context and CSS variable wiring; `ACCENT_PALETTE`. |
| `src/components/ConfirmDialog.tsx` | Accessible confirm modal + `useConfirm()`. |
| `src/components/DailyProgramPanel.tsx` | Dated daily task add/edit/move/delete/complete panel persisted at `planner.daily.v1`; includes optional end time and Google Calendar opt-in checkbox, reloads on remote sync apply. |
| `src/components/GoogleSyncSection.tsx` | Settings section for connecting/disconnecting Google, toggles, manual sync, status/last-sync/errors. |
| `src/components/WeeklyProgramPanel.tsx` | Per-weekday task/event add/edit/delete/complete panel persisted at `planner.weekly.v1`. |
| `src/components/KdeWidgetSection.tsx` | "Widget Ekle" / "Widget Ayarları" for the KDE plasmoid; renders only on the desktop build under KDE Plasma. |
| `src/components/ResourcePanel.tsx` | Per-subject resource assign/create/complete/remove/delete UI. |
| `src/components/StudyRecordForm.tsx` | Create/edit study record form. |
| `src/hooks/useAsyncData.ts` | Async loader hook (loading/error/reload). |
| `src/localization/i18n.tsx` | Turkish translations + `t()` + `useI18n()`. |
| `src/assets/` | `hero.png`, `react.svg`, `vite.svg` (likely leftovers). |

### `src/db/` — persistence

| Path | Purpose |
|---|---|
| `database.ts` | Barrel re-exporting the repository API (stable import surface). |
| `schema.ts` | `openDatabase()` (IndexedDB/web or SQLite/desktop), schema + IDB migration. |
| `sqliteAdapter.ts` | IndexedDB-compatible facade over Tauri SQLite commands. |
| `categories.ts` | Category CRUD + delete (detaches subjects). |
| `subjects.ts` | Subject CRUD, category moves, guarded delete (cleans topics). |
| `records.ts` | Study record queries/save/delete with validation. |
| `settings.ts` | Key/value settings get/save/delete. |
| `resources.ts` | Resource CRUD + subject assignment/completion. |
| `maintenance.ts` | `deduplicateCourseData`, `mergeBackupData`, `resetAllData`. |

### `src/services/` — domain logic

| Path | Purpose |
|---|---|
| `analytics.ts` | `summarizeRecords` metrics aggregation. |
| `backup.ts` | Backup download + strict validation of imported JSON. |
| `fileSave.ts` | Save blob to browser download or Tauri `save_user_file`. |
| `kdeWidget.ts` | Thin wrapper over the Rust `kde_widget_*` commands (status/install/add/settings). |
| `pdfFonts.ts` | Load/register PDF fonts (Roboto, Helvetica) as base64. |
| `planner.ts` | Daily/weekly planner validation, parsing, serialization and task factory helpers. |
| `pomodoro.ts` | Pure pomodoro types, defaults, parsers, WebAudio sound. |
| `reportPdf.ts` | Build the report PDF. |
| `schedule.ts` | Weekly schedule types, palette, layout math, parse/serialize. |
| `scheduleExport.ts` | Weekly schedule PDF + PNG export. |
| `topics.ts` | Read/write study topics (stored as a settings blob). |
| `yks.ts` | YKS subjects, net math, mock-exam load/save/delete. |
| `yksCountdown.ts` | Countdown helpers: `isValidDateKey`, `daysUntil`, `formatExamDate`. |
| `yksCurriculum.ts` | Default TYT/AYT/YDT curriculum seed + `seedDefaultYksCurriculum`. |
| `__tests__/` | Vitest tests: `analytics`, `planner`, `pomodoro`, `schedule`, `yksCountdown`, `yksWidgetParity`. |

### `src/pages/`

| Path | Purpose |
|---|---|
| `OverviewPage.tsx` | Dashboard: daily + monthly metrics, distributions, recent records. |
| `CalendarPage.tsx` | Month grid + selected-day record list/search/edit/delete. |
| `TopicsPage.tsx` (+ `.css`) | Subject/topic checklist with track filter; hosts ResourcePanel. |
| `YksPage.tsx` | Countdown card + mock-exam entry/history. |
| `PomodoroPage.tsx` | Timer UI + preferences modal. |
| `SchedulePage.tsx` (+ `.css`) | "Ders Planı Oluşturucu" lesson-plan builder + preview + export, plus collapsed-by-default accordions for the independent daily and weekly programs. |
| `ReportsPage.tsx` | Report range/presets, reflection note, preview, PDF export. |
| `SettingsPage.tsx` | Appearance, categories/subjects, backup/restore, reset. |

### `src/types/`

| Path | Purpose |
|---|---|
| `study.ts` | `Category`, `Subject`, `StudyRecord`, `StudyRecordDraft`, `StudyTopic`, `AppSetting`, `ExamType`. |
| `resource.ts` | `Resource`, `CourseResource`, `ResourceDraft`. |
| `schedule.ts` | `WeeklySchedule`, `ScheduleClass`, `ScheduleMeeting`. |
| `planner.ts` | `DailyPlanner`, `DailyPlannerTask`, `WeeklyPlanner`, `WeeklyPlannerTask`, `PlannerTaskKind`. |
| `backup.ts` | `BackupPayload`, `BackupImportResult`. |

### `src/utils/`

| Path | Purpose |
|---|---|
| `datetime.ts` | Locale helpers, `dateKey`, `dateFromKey` (local noon), `capitalizeFirst`. |
| `format.ts` | `formatNet` (2-decimal localized number). |
| `id.ts` | `createId()` UUID + fallback. |
| `normalize.ts` | `normalizeText`, `normalizeName` (NFKC, Turkish lowercase). |
| `errors.ts` | `errorMessage(error, fallback)`. |
| `__tests__/` | Vitest tests: `datetime`, `format`, `id`, `normalize`. |

## `public/`

| Path | Purpose |
|---|---|
| `public/fonts/` | `Roboto-Regular.ttf`, `Roboto-Bold.ttf`, `Helvetica.ttf`, `Helvetica-Bold.ttf`, `ROBOTO-LICENSE.txt`. |
| `public/favicon.svg` | App icon referenced by `index.html`. |
| `public/icons.svg` | SVG sprite (usage not verified). |

## `src-tauri/`

| Path | Purpose |
|---|---|
| `src/main.rs` | Rust commands: SQLite DDL/select/execute/batch, file save, notifications, `mod kde_widget`. |
| `src/kde_widget.rs` | KDE Plasma detection, plasmoid install/status, desktop placement and settings launch (D-Bus scripting API). |
| `tauri.conf.json` | Window, build hooks (helper build), bundle config (plasmoid resources). |
| `Cargo.toml` / `Cargo.lock` | Rust crate + locked deps. |
| `capabilities/default.json` | Permissions (`windows:["main"]`, `["core:default"]`). |
| `build.rs` | `tauri_build::build()`. |
| `icons/` | Bundle icons (png/ico). |
| `gen/` | Generated schemas (git-ignored). |
| `target/` | Rust build output (git-ignored). |

## `plasma-widget/`

KDE Plasma 6 widget (plasmoid) that shows the YKS countdown by reading the
desktop app's SQLite database read-only. See `plasma-widget/README.md`.

| Path | Purpose |
|---|---|
| `package/metadata.json` | KPlugin metadata; id `com.yeetakn.calismadefteri.yks`. |
| `package/contents/ui/main.qml` | `PlasmoidItem`: helper bridge, timers, sizing, actions, wallpaper lookup. |
| `package/contents/ui/FullRepresentation.qml` | Minimal countdown card (desktop/popup) that fills the widget minus transparent outer padding and scales its content; optional wallpaper blur. |
| `package/contents/ui/CardContent.qml` | Countdown content layout (label/number/date) shared by the visible card and the hidden natural-size measurement; text sizes are multiplied by a scale factor so glyphs stay crisp. |
| `package/contents/ui/CompactRepresentation.qml` | Panel compact view (optional calendar icon). |
| `package/contents/ui/YksData.js` | QML date math/formatting + accent palette (mirrors TS). |
| `package/contents/config/main.xml` | KConfigXT settings (general, content, appearance, background, typography, layout, panel). |
| `package/contents/config/config.qml` | Config category list (6 pages). |
| `package/contents/ui/configGeneral.qml` | General settings page. |
| `package/contents/ui/configContent.qml` | Content visibility/label page. |
| `package/contents/ui/configAppearance.qml` | Colour/theme page. |
| `package/contents/ui/configBackground.qml` | Background/opacity/blur page. |
| `package/contents/ui/configTypography.qml` | Typography/size page. |
| `package/contents/ui/configLayout.qml` | Transparent padding + panel calendar-icon page. |

> Config **pages** must live under `contents/ui/` (not `contents/config/`):
> `ConfigModel` resolves each category's `source` through `Applet::fileUrl`,
> which prefixes `ui/`. Only `config.qml` and `main.xml` belong in
> `contents/config/`. Putting the pages in `config/` makes the dialog open with
> an empty content area.
| `package/contents/bin/` | Built helper binary (git-ignored). |
| `helper/src/main.rs` | Read-only Rust helper + unit tests. |
| `helper/Cargo.toml` / `Cargo.lock` | Helper crate (`rusqlite` bundled, `serde_json`). |
| `build.sh` / `install.sh` / `install-plasmoid.sh` / `uninstall.sh` / `package.sh` | Build/install/remove/package scripts. `install-plasmoid.sh` installs the pre-built package (no cargo) and is the script bundled with the desktop app. |
| `README.md` | Turkish install/usage/data-flow documentation. |

## Generated / ignored

- `dist/` — Vite build output (git-ignored).
- `node_modules/` — dependencies (git-ignored).
- `src-tauri/target/` and `src-tauri/gen/` — Rust/Tauri artifacts (git-ignored).
- `plasma-widget/helper/target/`, `plasma-widget/*.plasmoid` and
  `plasma-widget/package/contents/bin/*` (except `.gitignore`) — widget build
  artifacts (git-ignored).
