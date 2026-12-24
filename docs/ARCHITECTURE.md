# Architecture

Verified against the source unless marked **[assumption]**.

## High-level shape

Çalışma Defteri is a client-only, offline-first single-page application with two
execution targets that share one codebase:

- **Web**: React app built by Vite, persisted in the browser's IndexedDB.
- **Desktop**: the same web bundle hosted inside a Tauri 2 WebView, persisted in
  a SQLite database opened by Rust.

There is no remote backend server or app account system. Optional Google Drive
and Google Calendar synchronization is performed directly from the client using
OAuth 2.0 Authorization Code + PKCE; the only runtime branching between targets
is `isTauri()` from `@tauri-apps/api/core`.

## Composition root

`src/main.tsx` mounts one React tree inside this provider stack (outermost first):

```
StrictMode
└─ I18nProvider           src/localization/i18n.tsx      (language + t())
   └─ AppearanceProvider  src/appearance/AppearanceContext.tsx (theme + accent)
      └─ ConfirmProvider  src/components/ConfirmDialog.tsx (promise-based modal)
         └─ PomodoroProvider src/app/PomodoroProvider.tsx (app-wide timer)
            └─ GoogleSyncProvider src/app/GoogleSyncProvider.tsx (Google account + auto sync)
               └─ App        src/App.tsx
```

## Layers

1. **UI layer** — `src/pages/*` and `src/components/*`. Owns local `useState`,
   rendering, and event handling. Reads/writes data exclusively through the
   repository functions in `src/db/database.ts`.
2. **Service layer** — `src/services/*`. React-free, synchronous-or-async domain
   logic + side-effectful helpers (PDF export, file saving, backups, Google OAuth,
   Drive merge/sync, Calendar mapping/sync). This is where pure logic lives so it
   can be unit-tested. Google-specific code lives in `src/services/google/`.
3. **Repository layer** — `src/db/*` entity modules behind the barrel
   `src/db/database.ts` (keeps the historic import surface stable).
4. **Storage abstraction** — `src/db/schema.ts` exposes a memoized
   `openDatabase()` returning a `StudyDatabase` (IndexedDB via `idb`) on web, or
   an IndexedDB-compatible facade over Tauri SQLite commands
   (`src/db/sqliteAdapter.ts`) on desktop.

```
page/component ──► db/database.ts ──► db/<entity>.ts ──► openDatabase()
                                                          ├─ idb (web)
                                                          └─ sqliteAdapter ──► invoke('sqlite_*') ──► Rust/rusqlite
```

## Routing & shell

- `src/app/useHashRoute.ts` keeps the active page in `window.location.hash`
  (`#/calendar`, …). Unknown hashes fall back to `overview`.
- `src/App.tsx` renders a desktop sidebar (≥`lg`) and a sticky mobile nav, a
  frosted top bar (localized today's date + active page title), and switches
  pages via `PageView`/`Overview`.
- `Alt+1..8` jump directly to the eight pages.
- On mount, `App` runs `seedDefaultYksCurriculum()` and blocks first paint with a
  "Yükleniyor…" state until it resolves (failure is swallowed; app still renders).

## Cross-page state

Three concerns are global contexts:

- **Appearance** (`AppearanceContext`): `theme` (`light|dark`) and `accent`
  (one of 6 named palettes). It writes CSS variables (`--accent-color`,
  `--accent-text-color`, `--accent-soft-color`, …) onto `document.documentElement`
  and toggles the `dark` class. It persists `ui.theme`/`ui.accent` to settings and
  back-fills defaults so JSON backups always contain them.
- **Pomodoro** (`PomodoroProvider`): owns the timer snapshot and preferences for
  the whole app so a running timer (and its completion sound/notification)
  survives navigation. Tick loop runs on a 250 ms interval; state is persisted to
  `pomodoro.timer`/`pomodoro.preferences`.

- **GoogleSync** (`GoogleSyncProvider`): owns the connected token/account,
  sync config/status, OAuth connect/disconnect actions, debounced change-driven
  sync, startup sync, online/offline handling, and the 5-minute background check.
  It listens to `src/db/changeBus.ts` events emitted by repository mutations.

**Confirm** is also global: `useConfirm()` returns a `Promise<boolean>` backed by
an accessible, focus-trapped modal (supports typed verification for
irreversible actions).

Everything else is page-local state fetched on demand.

## Data flow

- `src/hooks/useAsyncData.ts` standardizes async loading: given `(loader, key,
  fallback)` it re-runs when `key` changes, ignores stale resolutions, and exposes
  `reload()`. Several pages instead use an inline `cancelled` flag effect.
- Mutations call repository functions, then trigger a reload/nonce or update local
  state directly.

## Domain model

`src/types/study.ts`, `resource.ts`, `schedule.ts`, `backup.ts`:

- **Category** → **Subject** → **StudyRecord** (with optional resource link).
- **Resource** ↔ **Subject** via **CourseResource** (per-subject completion).
- **StudyTopic** (per-subject checklist), **YksMockExam**, **WeeklySchedule**,
  **DailyPlanner** (`planner.daily.v1`), **WeeklyPlanner** (`planner.weekly.v1`),
  and Pomodoro state are stored as JSON inside the `settings` store. The daily,
  weekly and lesson-plan datasets use separate settings keys and do not share
  records.
- Legacy `ExamType` (`TYT`/`AYT`) fields are kept only for reading old data;
  category IDs `legacy-tyt`/`legacy-ayt` back older records.

## Google synchronization

- **OAuth** (`src/services/google/oauth.ts`): public-client Authorization Code +
  PKCE (S256) with `state`; scopes are `openid email profile`,
  `drive.appdata`, `calendar.events`. Web uses a popup whose callback page is the
  same app URL and posts the code/state to `window.opener`; desktop uses a
  temporary Rust loopback listener on `127.0.0.1:<random-port>` and opens the
  system browser (`open_external_url`). Token exchange/refresh/revoke happen via
  `fetch` to Google endpoints. Web and Android/mobile are PKCE public clients
  and never require or store a client secret; desktop sends the Desktop-app
  client secret because Google's token endpoint requires it, stored locally in
  the protected `google.clientSecret` setting. Android opens the system browser
  via a native intent and receives the custom-scheme
  (`com.googleusercontent.apps...:/oauth2redirect`) callback.
- **Token storage**: desktop stores `google-oauth-token.json` in the Tauri app
  data dir with mode `0600` through Rust commands; web stores it in
  `localStorage` under a dedicated key. Tokens and `google.*` settings are never
  included in JSON backups or Drive sync.
- **Drive sync** (`src/services/google/driveSync.ts` + `syncMerge.ts`): exports
  all repositories via `exportSyncData()`, finds/reads/creates
  `calisma-defteri-sync-v1.json` in the Drive `appDataFolder`, performs a
  three-way merge against a local baseline signature map, applies the merged
  snapshot atomically with `replaceSyncedData()`, uploads the merged document,
  and saves the new baseline. Deletions use tombstones; conflicts use LWW by
  entity timestamp with deterministic device-id tie-break and retain the losing
  value in a capped conflict log. Local edits during in-flight requests abort
  and retry the merge. `google.*`/`sync.*` protected settings are preserved
  locally.
- **Calendar sync** (`src/services/google/calendarSync.ts`): works on daily
  planner tasks (`planner.daily.v1`). Only tasks with `calendarSync === true` are
  mirrored; timed tasks sync start/end, tasks without a time become all-day
  events. Deterministic event ids (`cd` + UUID hex) plus
  `extendedProperties.private` app/task tags prevent duplicates. Link metadata
  lives in `google.calendar.links`; local/remote edits, deletions, and opt-outs
  are reconciled in both directions with conflict copies when both sides changed.
  Non-app events in the sync window are imported and tagged.
- **Orchestration** (`syncEngine.ts`): single-flight sync with queued reruns,
  startup/change/online/interval triggers, offline pending status, per-service
  error collection, and persisted status in `google.sync.status`.
- Google Cloud Console setup and redirect URI details are in
  [`GOOGLE_SYNC.md`](GOOGLE_SYNC.md).

## Persistence abstraction details

- `openDatabase()` is a single memoized promise; on rejection it clears itself so
  a retry is possible.
- IndexedDB schema upgrades create missing stores/indexes idempotently and run a
  v1→v2 migration that introduces legacy TYT/AYT categories.
- The SQLite facade maps object-store semantics to SQL: rows keep a few real
  indexed columns plus a `data_json` TEXT payload (`parseRows` JSON-parses it).
  `SqliteTransaction` queues writes and flushes them as one `sqlite_batch`
  transaction on `tx.done`; reads execute immediately.
- Rust guards restrict `sqlite_select` to `SELECT` and `sqlite_execute`/
  `sqlite_batch` to `INSERT|UPDATE|DELETE|REPLACE` via prefix checks.

## Rendering / theming

- Tailwind v4 (`@import "tailwindcss"`) with utility classes. Styling is mostly
  inline utility strings; two pages add component CSS (`TopicsPage.css`,
  `SchedulePage.css`).
- Theming is driven by `html.dark` + CSS variables. `src/index.css` contains a
  large set of `[class*="…"] { … !important }` rules that remap literal hex
  utility colors to the active accent (and to neutral charcoal in dark mode).
  This is deliberate but fragile — see `TECHNICAL_DEBT.md`.

## PDF & file output

- `src/services/reportPdf.ts` builds landscape A4 reports with `jspdf` +
  `jspdf-autotable`, embedding Roboto (Unicode) via `pdfFonts.ts`.
- `src/services/scheduleExport.ts` builds a weekly-schedule PDF (Helvetica) and a
  PNG via a `<canvas>`.
- `src/services/fileSave.ts` routes to the browser download flow on web, or to
  the Tauri `save_user_file` command on desktop.

## KDE Plasma widget (YKS countdown)

`plasma-widget/` is a separate, optional KDE Plasma 6 plasmoid that surfaces the
YKS countdown on the desktop/panel. It is **not** part of the web bundle and is
not built by Vite; it is a self-contained KPackage installed with
`kpackagetool6`.

- **Single writer.** The desktop application remains the only writer of the
  SQLite database. The widget never writes.
- **Read path.** A small read-only Rust helper (`plasma-widget/helper`,
  `rusqlite` + `serde_json`) opens the database with `PRAGMA query_only = ON`,
  reads the `yks.examDate` and `ui.accent` settings rows, and prints JSON. The
  plasmoid runs it through Plasma's `executable` data engine
  (`Plasma5Support.DataSource`), so the widget works while the app is closed and
  needs no daemon.
- **Defaults mirror the app.** Missing/invalid `yks.examDate` falls back to the
  same `2027-06-19` default as `src/services/yks.ts`; AYT/YDT are derived as
  TYT + 1 day, matching the app's wording.
- **Mirrored date math.** QML's V4 engine cannot import the TypeScript modules,
  so `package/contents/ui/YksData.js` re-implements `isValidDateKey`,
  `daysUntil`, `formatExamDate` and the accent palette. A Vitest parity test
  (`src/services/__tests__/yksWidgetParity.test.ts`) evaluates the QML file and
  asserts it agrees with `src/services/yksCountdown.ts` and
  `AppearanceContext.tsx`.
- **Settings** live in KDE config (`contents/config/main.xml`) and are grouped
  into six pages (`config.qml`): general (exam target, panel style, open
  command), content visibility, colours/theme, background/opacity/blur,
  typography/size, and layout (transparent padding + panel calendar icon). The
  exam date itself is intentionally not editable from the widget.
- **Frameless card.** The applet sets `Plasmoid.backgroundHints` to
  `NoBackground`, so Plasma draws no applet frame and the countdown card sits
  directly on the desktop. The card fills the applet minus the transparent
  outer padding, and its content grows with it: `CardContent.qml` scales the
  font sizes (not a `scale` transform) so text stays crisp, while the natural
  size is measured from a hidden scale-1 copy. `main.qml` mirrors the natural
  size into the applet's `Layout.*` properties (minimum = 60% of natural).
- **Wallpaper blur (desktop only).** When blur is enabled, the card samples the
  containment wallpaper (`Plasmoid.containment.wallpaperGraphicsObject`) with a
  `ShaderEffectSource`, blurs it with `MultiEffect`, and masks it to the card's
  rounded shape — the same technique Plasma's own applet container uses. It is
  only active in planar (desktop) mode and falls back to a plain fill when no
  wallpaper is available.

### In-app install & placement

The desktop application can install the plasmoid from its own bundle and place
an instance on the desktop, so the user never has to locate the widget
separately. The whole flow lives in `src-tauri/src/kde_widget.rs`; the frontend
(`src/services/kdeWidget.ts` + `src/components/KdeWidgetSection.tsx`) only calls
four commands.

- **Detection.** `desktop_is_kde()` checks the standard session markers
  (`XDG_CURRENT_DESKTOP`, `DESKTOP_SESSION`, `KDE_FULL_SESSION`). The UI is
  rendered only when the backend reports `available: true`; on the web build and
  on other desktop environments the section is not rendered at all.
- **Install check.** `plasmoid_installed()` runs
  `kpackagetool6 --type Plasma/Applet --list` and looks for the plugin id — the
  real system state, not a cached flag.
- **Install.** `kde_widget_install` runs the bundled
  `plasma-widget/install-plasmoid.sh` (located through
  `PathResolver::resolve(…, BaseDirectory::Resource)`). The script copies the
  pre-built package to a temp directory and calls `kpackagetool6`; it needs no
  cargo and works from a read-only bundle. An `AtomicBool` rejects concurrent
  installs.
- **Placement.** `kde_widget_add` drives Plasma's scripting API over D-Bus
  (`org.kde.plasmashell` → `PlasmaShell.evaluateScript`) and calls
  `desktops()[0].addWidget(<plugin id>)`. It retries briefly while Plasma
  notices a freshly installed plasmoid. No config file is edited directly.
- **Settings.** `kde_widget_open_settings` finds the first placed instance on
  any desktop or panel and calls its `showConfigurationInterface()` — the native
  KDE dialog, not an app page.
- **Bundling.** `tauri.conf.json` maps `../plasma-widget/package` and
  `../plasma-widget/install-plasmoid.sh` into the bundle's resource directory;
  `beforeBuildCommand` builds the helper (`npm run build:helper`) so the package
  ships with a working binary.
