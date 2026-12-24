# Development

Practical commands, workflow, and verification for this repository. Verified
against `package.json`, the config files, and the source.

## Prerequisites

- Node.js (project docs mention Node 20.19+/22.12+; developed with Node 22).
- npm.
- For the desktop target only: a Rust toolchain (`rustup`/stable) and Tauri 2
  system libraries (on Arch Linux, see `README.md`/`README.desktop.md`).

## Install

```bash
npm install     # first setup / when lockfile changes
npm ci          # clean, reproducible install
```

## Commands (from `package.json`)

| Command | What it runs | Notes |
|---|---|---|
| `npm run dev` | `vite` | Dev server on `http://localhost:5173` (strict port). |
| `npm run build` | `tsc -b && vite build` | Type-check then produce `dist/`. |
| `npm run lint` | `eslint .` | Lints TS/TSX; ignores `dist`, `src-tauri/target`, `plasma-widget`. |
| `npm test` | `vitest run` | Unit tests (node env, `src/**/*.test.ts`). |
| `npm run preview` | `vite preview` | Serve the built `dist/` locally. |
| `npm run build:helper` | `node plasma-widget/build.mjs` | Build the read-only plasmoid helper into the package (used by the Tauri bundle); skipped on Windows. |
| `npm run tauri` | `tauri` | Raw Tauri CLI passthrough. |
| `npm run desktop:dev` | `tauri dev` | Runs the desktop app (Vite + Rust). |
| `npm run desktop:build` | `tauri build` | Produces bundles in `src-tauri/target/release/bundle/`. |

Backend-only type/compile check (run inside `src-tauri/`):

```bash
cargo check --offline
```

## TypeScript

- Project references: `tsc -b` builds `tsconfig.app.json` and
  `tsconfig.node.json`.
- Note the app config enables `verbatimModuleSyntax` and
  `erasableSyntaxOnly`. Import types explicitly with `import type { … }`, and
  avoid TS syntax that cannot be erased (e.g. enums/namespaces/parameter
  properties). This is enforced by the compiler.

## Testing

- Framework: Vitest, `environment: 'node'`, tests matched by
  `src/**/*.test.ts`.
- Current suite (11 files, 67 tests):
  - `src/services/__tests__/`: `analytics.test.ts`, `googleSync.test.ts`,
    `planner.test.ts`, `pomodoro.test.ts`, `schedule.test.ts`,
    `yksCountdown.test.ts`, `yksWidgetParity.test.ts`.
  - `src/utils/__tests__/`: `datetime.test.ts`, `format.test.ts`, `id.test.ts`,
    `normalize.test.ts`.
- Follow the existing style: import the pure function directly from the service,
  use `describe`/`it`/`expect`, and keep tests free of DOM/network.

`yksWidgetParity.test.ts` imports the plasmoid's `YksData.js` with Vite's `?raw`
suffix, strips the `.pragma library` line, evaluates it, and compares its date
math/formatting against `yksCountdown.ts`. Keep the two in sync when either
changes.

Add tests for pure logic you add or change. There is no component/DOM test
harness configured. **[assumption]**

## Verification before finishing a change

1. `npm run lint` — no errors.
2. `npm test` — all tests pass.
3. `npm run build` — type-check and bundle succeed. (Vite may print a chunk-size
   warning; that alone is not a failure.)
4. If you touched anything under `src-tauri/`: `cargo check --offline`.
5. If you touched anything under `plasma-widget/`: `cargo check --offline` and
   `cargo test --offline` inside `plasma-widget/helper`, and reinstall with
   `plasma-widget/install.sh`.

## Desktop workflow

- `npm run desktop:dev` starts Vite (via `beforeDevCommand`) and the Tauri shell
  loading `http://localhost:5173`.
- `npm run desktop:build` builds the web bundle first (`beforeBuildCommand`) then
  packages with `frontendDist: ../dist`.
- The desktop app reads/writes SQLite through the Rust commands. Browser data and
  desktop data are separate stores; use the JSON backup/restore flow to migrate
  (see `README.desktop.md`).

## KDE Plasma widget

The optional plasmoid lives in `plasma-widget/` (see its `README.md`). It is not
part of the npm build.

```bash
cd plasma-widget
./install.sh          # build helper + install for the current user
./install-plasmoid.sh # install the pre-built package (no cargo; used by the app bundle)
./uninstall.sh        # remove
./package.sh          # produce com.yeetakn.calismadefteri.yks.plasmoid

cd helper
cargo test --offline  # helper unit tests
cargo check --offline # helper type/compile check
```

Preview the widget with `plasmoidviewer -a com.yeetakn.calismadefteri.yks -f planar`
(the `-f` flag selects `planar`/`horizontal`/`vertical`). The helper reads the
desktop SQLite database read-only; if you changed the date math in
`package/contents/ui/YksData.js`, keep `src/services/yksCountdown.ts` in sync —
`npm test` includes a parity test for it.

After changing the plasmoid QML, fully restart plasmashell
(`kquitapp6 plasmashell && kstart plasmashell`). A package upgrade alone can
leave a running applet on the old compiled QML. On some sessions the shell runs
under an app-scoped systemd unit (`app-plasmashell@….service`), so
`systemctl --user restart plasma-plasmashell.service` may not affect it.

### Testing the in-app install/placement (KDE Plasma 6)

The desktop app bundles the plasmoid and can install/place it from the YKS page
("Widget Ekle"). To exercise it:

1. `npm run desktop:dev` (or `npm run desktop:build` for the production bundle).
2. On the YKS page, click **Widget Ekle**. It installs the bundled package if
   missing, then adds an instance to the desktop.
3. **Widget Ayarları** opens the native KDE configuration for the first placed
   instance.
4. To test the "not installed" path, remove the package first:
   `kpackagetool6 --type Plasma/Applet --remove com.yeetakn.calismadefteri.yks`.
5. On a non-KDE desktop (or the web build) the whole section is hidden.

Known limitation: Plasma may need a moment (or a shell restart) to notice a
brand-new plasmoid before `addWidget` succeeds; the backend retries briefly.

## Google sync development/testing

- Setup instructions (Google Cloud Console, APIs, consent screen, redirect URIs,
  scopes, security notes) are in [`GOOGLE_SYNC.md`](GOOGLE_SYNC.md).
- `googleSync.test.ts` covers pure three-way merge (multi-device edits,
  tombstones, deterministic conflict resolution/conflict log), Drive document
  validation, planner calendar fields, event payload mapping (timed/all-day),
  deterministic event ids, and protected settings. No test hits the network.
- Real Google API testing requires a user-supplied OAuth client ID and a Google
  account; verify the checklist in `GOOGLE_SYNC.md`.
- OAuth uses `src-tauri/src/google_auth.rs` (loopback `127.0.0.1` + system
  browser; token file in app data dir with 0600 perms). Desktop requires the
  client secret; Android/mobile uses PKCE without a secret and opens the system
  browser through an Android VIEW intent. Run `cargo check --offline` in
  `src-tauri/` after touching it.
- Android debug APK: `npx tauri android build --debug --apk --target aarch64`
  (output under `src-tauri/gen/android/app/build/outputs/apk/`).

## AUR packaging

The Arch User Repository packaging lives under `packaging/aur/`. The app
package (`calisma-defteri`) builds from the GitHub tag `v$pkgver` and bundles
the Plasma widget resources through Tauri. Maintainer steps (tag, `.SRCINFO`,
AUR git push) are in `packaging/aur/README.md`.

```bash
cd packaging/aur/calisma-defteri
makepkg --printsrcinfo > .SRCINFO
makepkg            # optional local build test
```

## Working safely in this repository

- **This working tree is often dirty.** Many tracked files are modified and many
  new modules are untracked as part of in-progress user work. Read the live file
  contents; do not rely on `git show HEAD`.
- Never run `git checkout`/`git restore`/`git reset` over broad paths — that
  would destroy unrelated uncommitted work.
- Make minimal, targeted edits. Match the surrounding style (2-space indent, no
  semicolons, single quotes).
- Do not edit shared configuration (`package.json`, tsconfigs, vite/eslint/vitest
  configs, `src-tauri/*.toml`, `tauri.conf.json`) unless the task requires it.
- Keep UI text Turkish and route it through `t()`.
- When adding a persistence field, update every layer (type, repository,
  IndexedDB schema, SQLite DDL/adapter, backup validators) — see
  `ARCHITECTURE.md` and `TECHNICAL_DEBT.md`.

## Files that are generated / ignored

`dist/`, `node_modules/`, `src-tauri/target/`, `src-tauri/gen/` are build output
or generated and are git-ignored.
