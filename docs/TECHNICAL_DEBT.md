# Technical debt & fragile areas

Findings from reading the source. Each item is either **Verified** (observed
directly in code) or **Assumption** (inferred / not fully confirmed). Nothing
here is a bug report — it is a risk map for future changes.

## UI / styling

1. **Accent theming via giant `!important` override list.** `src/index.css`
   (~685 lines) remaps literal Tailwind hex colors to the active accent by
   matching class *substrings*, e.g.
   `[class*="bg-[#244b38]"] { background-color: var(--accent-color) !important }`.
   **Verified.** Consequences: any new color literal not added to these lists
   silently ignores the theme/accent; the rules are broad and order-sensitive;
   dark mode is a second parallel set of overrides. High maintenance risk.

2. **Dark mode is class-based, not `dark:` variants.** Implemented as
   `html.dark` plus selector overrides. **Verified.** New components must rely on
   the existing override machinery or they will not theme correctly.

3. **Long, self-contained page files.** Several pages are 500–630 lines each
   (`ReportsPage` ~628, `CalendarPage` ~608, `SchedulePage` ~601, and others).
   **Verified.** Large inline JSX and repeated Tailwind class strings (e.g. the
   shared `inputClass`) reduce reuse and testability.

4. **Two pages ship component CSS** (`TopicsPage.css`, `SchedulePage.css`) while
   the rest is utility-first. **Verified.** Mixed styling strategy.

## Persistence

5. **`SqliteTransaction` read/write asymmetry.** Writes are queued and applied
   only on `tx.done` (`sqlite_batch`), but reads inside the transaction execute
   immediately through global helpers. **Verified.** A write followed by a read
   in the same transaction will not observe the write. Current callers happen to
   read-before-write, so it works today, but it is a latent correctness trap.

6. **IndexedDB v1→v2 migration uses async cursor work inside the upgrade
   transaction.** `schema.ts` fires `void migrateExistingSubjects()` which uses
   `await cursor.continue()`. **Verified.** IndexedDB may auto-commit the version
   change transaction before those awaits complete, risking a partial back-fill.
   No failure is surfaced.

7. **`schema_migrations` is informational only.** `sqlite_init` unconditionally
   `INSERT OR IGNORE`s versions 1–3; there is no migration runner that reacts to
   version differences. **Verified.**

8. **No foreign keys declared in DDL** even though the connection sets
   `foreign_keys=ON`. **Verified.** Referential integrity is enforced only by
   application code (e.g. blocked deletes for subjects/resources with records).

9. **Settings are JSON blobs.** Topics, YKS mock exams, weekly schedule, daily
   and weekly planner data (`planner.daily.v1` / `planner.weekly.v1`), Pomodoro
   state and monthly notes live as JSON strings in keyed `settings` rows.
   **Verified.** They are not queryable/indexable and require
   parse-validate-serialize round trips; corruption is possible if a writer emits
   malformed JSON (readers mostly guard with try/catch and fallbacks).

10. **Cross-layer change surface.** Adding one persisted field requires edits in
    the type, repository module, IndexedDB schema, `sqliteAdapter.ts`, the Rust
    DDL, and the backup validators. **Verified.** Easy to miss a layer.

11. **Naive SQL guards.** `ensure_read_only`/`ensure_write_statement` use
    prefix string checks on uppercased/trimmed query text. **Verified.** Adequate
    only because all SQL is app-generated; not a robust validation boundary.

## Localization

12. **Single-language `t()` but bilingual inline strings.** `i18n.tsx` ships only
    the `tr` object, yet `SettingsPage` builds a large inline `tr ? … : …` `copy`
    object and several pages branch on `language`. **Verified.** `ui.language` is
    treated as a portable backup setting although there is no language selector.
    This is inconsistent and duplicates translation effort.

13. **Some UI strings are hardcoded Turkish outside `t()`** (e.g. "Yükleniyor…"
    in `App.tsx`, several `console`/error messages in `PomodoroProvider`).
    **Verified.** Localization coverage is therefore incomplete.

## Architecture / behavior

14. **First paint blocked on curriculum seed.** `App` gates rendering on
    `seedDefaultYksCurriculum()`, which also runs `deduplicateCourseData()` every
    launch. **Verified.** A slow or failing DB degrades startup (failure is
    swallowed and the app proceeds).

15. **No global state manager.** Cross-page sharing relies on individual
    contexts (Appearance, Pomodoro, Confirm); everything else refetches per page
    with `useAsyncData`. **Verified.** Consistent, but `useAsyncData`'s string
    `key` is a manual cache-invalidation contract that can drift.

16. **`useAsyncData` disables a lint rule** (`react-hooks/set-state-in-effect`)
    because it flips loading/error synchronously on key change. **Verified.**
    Intentional but worth noting.

17. **Web audio context is module-global.** `unlockCompletionAudio()` lazily
    creates a single `AudioContext` in `services/pomodoro.ts`. **Verified.**
    Browsers require a user gesture; `PomodoroPage` calls it on start/toggle.

## Docs & repo hygiene

18. **Docs/code drift (resolved for release).** `README.md` and
    `README.desktop.md` now describe the web and Tauri SQLite desktop targets
    together and use the `1.0.0` version. **Verified.**

19. **Likely-dead template assets.** `src/assets/react.svg`, `src/assets/vite.svg`
    and `src/assets/hero.png` appear unreferenced. **Assumption** (not verified
    as unused across every import).

20. **Dirty working tree is the norm.** Significant uncommitted modifications and
    untracked modules exist; `src/App.css` is deleted in the working tree. **Verified.**
    Automation must not assume `HEAD` reflects current code, and broad
    `git checkout`/`restore` is destructive here.

21. **No CI / no existing agent docs.** No `.github/`, no `AGENTS.md`/`CLAUDE.md`
    before this documentation set was added. **Verified.**

## Lower-severity notes

22. **Duplicated date/locale helpers.** `numberLocale`, `dateKey`, and locale
    selection recur across `App.tsx`, pages and services; some pages compute
    "today" independently. **Verified.**
23. **`YksPage` and other pages inline `'tr-TR'`** in `toLocaleString` calls
    instead of using `numberLocale(language)`. **Verified.**
24. **`formatScheduleTime` returns identical output for `tr`/`en`** (the ternary
    branches are the same). **Verified** — harmless but redundant.

## KDE Plasma widget

25. **Mirrored date math between TypeScript and QML JavaScript.**
    `plasma-widget/package/contents/ui/YksData.js` re-implements
    `isValidDateKey`, `daysUntil`, `formatExamDate` and the accent palette,
    because QML's V4 engine cannot import the TS modules (and has no `Intl`).
    **Verified.** This is intentional duplication, not a shared module; it can
    drift. A Vitest parity test
    (`src/services/__tests__/yksWidgetParity.test.ts`) evaluates the QML file and
    asserts agreement, but it only covers the functions it samples — extend it
    when either side changes.

26. **Widget reads the database directly through a helper binary.** The plasmoid
    spawns `yks-widget-helper` (via Plasma's `executable` data engine) which opens
    the SQLite file read-only. **Verified.** The app remains the single writer,
    but the widget depends on the on-disk schema (`settings.data_json`,
    `yks.examDate`, `ui.accent`) and the Tauri `app_data_dir` layout. A schema or
    storage-path change must be reflected in `plasma-widget/helper/src/main.rs`.

27. **Desktop wallpaper blur depends on internal Plasma item access.** The card
    reaches the wallpaper through `Plasmoid.containment.wallpaperGraphicsObject`
    (with a parent-chain fallback in `main.qml`), then blurs it with
    `MultiEffect` + `ShaderEffectSource` and masks it to the card shape. The mask
    must be a layered item (`layer.enabled: true`) wrapping the rounded
    `Rectangle`; a bare hidden `Rectangle` is not rendered, so the blur stays
    unmasked and shows square patches in the rounded corners. **Verified**
    against Plasma 6.8. This mirrors what Plasma's own
    `BasicAppletContainer` does, but it relies on a property that is not part of
    a stable public QML API; a future Plasma change could break the blur, in
    which case the card simply falls back to a plain fill. Blur is intentionally
    disabled in the panel (non-planar) context.

28. **Config pages must live under `contents/ui/`, not `contents/config/`.**
    `ConfigModel` resolves each `ConfigCategory.source` through
    `Applet::fileUrl`, which prefixes `ui/` (`package.fileUrl("ui", source)`).
    Only `config.qml` and `main.xml` belong in `contents/config/`. If the page
    files are placed in `config/`, the dialog still lists the categories but the
    content area is blank. **Verified** against Plasma 6.8. Each page is also a
    `KCM.SimpleKCM` (a scrollable page) wrapping a `Kirigami.FormLayout`; a bare
    `FormLayout` root renders but logs `PageRow`/`FormLayout` TypeErrors.

29. **Desktop applet size is sticky when the implicit size changes.** The card is
    implemented in `FullRepresentation.qml` by filling the representation minus
    the transparent padding, so resizing the widget grows or shrinks the card and
    the content scales with it. The applet's preferred size is the natural
    (content + padding) size and its minimum is 60% of that. On the desktop the
    applet geometry is persisted by the containment (`ItemGeometries-<W>x<H>` in
    `plasma-org.kde.plasma.desktop-appletsrc`). **Verified** against Plasma 6.8:
    Plasma grows the applet when the implicit size increases but does not shrink
    it when the implicit size decreases, so lowering the padding (or the font
    scale) can leave extra space until the widget is re-added or resized by hand.
    The card fills whatever size the applet has, so the padding stays symmetric
    and `NoBackground` is preserved.

30. **In-app plasmoid install/placement relies on KDE tooling and the Plasma
    scripting API.** `src-tauri/src/kde_widget.rs` shells out to `kpackagetool6`
    (install/status) and drives `org.kde.plasmashell` /
    `PlasmaShell.evaluateScript` over D-Bus (`qdbus6`, else `gdbus`, else
    `dbus-send`) to add a widget and open its configuration. **Verified** against
    Plasma 6.8. This is the supported scripting path, but it depends on those
    binaries being present and on the D-Bus interface staying stable; a missing
    tool or an unreachable shell is reported to the user instead of failing
    silently. Plasma may need a moment (or a shell restart) to notice a
    freshly-installed plasmoid before `addWidget` succeeds — the backend retries
    briefly. The feature is KDE-only; on other desktops the UI is not rendered.
    The bundled package must be built before `tauri build` (`npm run
    build:helper`), otherwise the shipped helper binary is missing.

31. **Card content scales by font size, not by a `scale` transform.** The card
    fills the widget and its content grows with it. Scaling the content item
    with `scale` rasterises the text at its natural size and then stretches the
    texture, so the countdown looks pixelated when the widget is enlarged.
    Instead, `CardContent.qml` multiplies the font sizes (and the small spacing
    metrics) by the card-size factor, so Qt renders the glyphs at their final
    size. To keep that factor from feeding back into itself, the natural size is
    measured from a hidden scale-1 copy of the same component
    (`measureContent` in `FullRepresentation.qml`). **Verified** against Plasma
    6.8: text stays crisp at large sizes and the natural-size appearance is
    unchanged. The trade-off is that the content layout is instantiated twice
    (one visible, one hidden), which must be kept in sync — both use the shared
    `CardContent` component, so only its properties need to stay consistent.


## Google synchronization

32. **Web OAuth token storage is browser `localStorage`.** In the web build the
    access/refresh token lives in `localStorage` under a dedicated key because a
    client-only SPA has no OS keyring/server. It is kept out of app data, JSON
    backups and Drive sync, but any script running on the same origin could read
    it. **Verified.**

33. **Desktop OAuth token file is permission-protected, not OS-keyring-backed.**
    `google-oauth-token.json` lives in the Tauri app data directory with mode
    `0600` on Unix; the project intentionally adds no keyring dependency. **Verified.**

34. **Drive sync rewrites the local snapshot via `replaceSyncedData()` and uses
    whole-file JSON in Drive `appDataFolder`.** It retries the merge if local data
    changed while the remote download was in flight, but large datasets make
    whole-snapshot reads/writes and full Drive media uploads heavier. Conflict
    losers are kept only in the remote document's capped `conflicts` list. **Verified.**

35. **Entity timestamps drive conflict resolution.** Most synced entities have
    `updatedAt`, but `Subject` has only `createdAt`, so subject conflicts fall
    back to creation time; losing versions are still preserved in the conflict
    log. **Verified.**

36. **Calendar sync imports non-app primary-calendar events in a broad window.**
    Any non-app event between roughly two weeks before and two months after the
    daily-task range is imported as a calendar-enabled daily task (then tagged
    with `extendedProperties`); there is no calendar picker/filter and recurring
    events are expanded by `singleEvents=true`. It also treats `events.primary`
    as the only target calendar. **Verified.**
