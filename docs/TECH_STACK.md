# Tech stack

Versions are the declared ranges from `package.json` / `src-tauri/Cargo.toml` at
the time of writing. Verified unless marked **[assumption]**.

## Frontend runtime

| Package | Declared version | Role |
|---|---|---|
| `react` | ^19.2.8 | UI runtime. |
| `react-dom` | ^19.2.8 | DOM renderer. |
| `@tauri-apps/api` | ^2.0.0 | `invoke`, `isTauri`, event/window APIs (desktop + safe no-op on web). |
| `idb` | ^8.0.4 | Promise wrapper over IndexedDB (web persistence). |
| `date-fns` | ^4.4.0 | Date formatting/locales (`tr`, `enUS`). |
| `jspdf` | ^4.2.1 | PDF generation. |
| `jspdf-autotable` | ^5.0.9 | Tables inside report PDFs. |
| `lucide-react` | ^1.58.0 | Icon set. |

## Frontend tooling (dev)

| Package | Declared version | Role |
|---|---|---|
| `vite` | ^8.4.0 | Dev server + production bundler. |
| `@vitejs/plugin-react` | ^6.3.0 | React Fast Refresh + JSX. |
| `tailwindcss` | ^4.3.5 | Utility CSS. |
| `@tailwindcss/vite` | ^4.3.5 | Tailwind v4 Vite integration. |
| `typescript` | ~6.0.2 | Type checking. |
| `vitest` | ^5.1.2 | Unit tests (node environment). |
| `eslint` | ^10.15.0 | Linting. |
| `@eslint/js` | ^10.0.1 | Base ESLint config. |
| `typescript-eslint` | ^8.74.0 | TS ESLint rules. |
| `eslint-plugin-react-hooks` | ^7.1.1 | Hooks lint rules. |
| `eslint-plugin-react-refresh` | ^0.5.8 | Fast-refresh lint rules. |
| `globals` | ^17.14.0 | Browser globals set. |
| `@types/node` | ^24.19.4 | Node types for config files. |
| `@types/react` / `@types/react-dom` | ^19.3.x | React type definitions. |
| `@tauri-apps/cli` | ^2.0.0 | `tauri` CLI (`desktop:dev`/`desktop:build`). |

## Desktop backend (Rust, `src-tauri/Cargo.toml`)

| Crate | Version | Role |
|---|---|---|
| `tauri` | 2 | Desktop shell/runtime; `features = []`. |
| `tauri-build` | 2 | Build script support. |
| `serde` | 1 (`derive`) | (De)serialization of command args. |
| `serde_json` | 1 | JSON values passed between frontend and SQLite. |
| `rusqlite` | 0.37 (`bundled`) | SQLite driver (bundles SQLite). |
| `notify-rust` | 4 | Desktop notifications (Linux/XDG). |

Google sync adds **no new npm or Cargo dependencies**: OAuth PKCE/token exchange
and Google REST calls use the browser/WebView `fetch` API, and the desktop OAuth
loopback listener uses Rust standard library networking (`std::net::TcpListener`).
The only new Rust module is `src-tauri/src/google_auth.rs` (registered in
`main.rs`); it uses `serde_json` (already present) for the callback payload.

Crate name `calisma-defteri`, edition 2021, version 1.0.0.

## KDE Plasma widget helper (Rust, `plasma-widget/helper/Cargo.toml`)

| Crate | Version | Role |
|---|---|---|
| `rusqlite` | 0.37 (`bundled`) | Read-only SQLite access to the app's database. |
| `serde_json` | 1 | Build the JSON document printed on stdout. |

Crate name `yks-widget-helper`, edition 2021. Built by
`plasma-widget/build.mjs` (used by `npm run build:helper`) or `plasma-widget/build.sh`;
the binary is copied into the package (git-ignored). Skipped on Windows.

## KDE Plasma widget QML (`plasma-widget/package/contents`)

- `org.kde.plasma.plasmoid` / `org.kde.plasma.core` — `PlasmoidItem`,
  `PlasmaCore.Types` (form factor, background hints).
- `org.kde.plasma.plasma5support` — `DataSource` (executable engine) to run the
  helper and the open-app command.
- `org.kde.plasma.components` — labels and controls in the countdown card
  (`main.qml`, `FullRepresentation.qml`, `CompactRepresentation.qml`).
- `org.kde.kcmutils` — `KCM.SimpleKCM`, the scrollable page root of every
  config page.
- `QtQuick.Controls` — the config-page controls (combo boxes, check boxes,
  sliders, text fields, labels), matching KDE's own plasmoid config pages.
- `org.kde.kirigami` — `FormLayout`, theme and units.
- `org.kde.kquickcontrols` — `ColorButton` for the colour settings.
- `QtQuick.Effects` — `MultiEffect` for the optional wallpaper blur.

## Language / compiler configuration

- TypeScript project references: `tsconfig.json` → `tsconfig.app.json` (app) and
  `tsconfig.node.json` (config files).
- App compiler: `target: es2023`, `lib: [ES2023, DOM]`, `module: esnext`,
  `moduleResolution: bundler`, `verbatimModuleSyntax`, `erasableSyntaxOnly`,
  `noEmit`, `jsx: react-jsx`, `noUnusedLocals`, `noUnusedParameters`,
  `noFallthroughCasesInSwitch`, `types: [vite/client]`.
- ESLint flat config ignores `dist`, `src-tauri/target` and `plasma-widget`
  (the plasmoid's QML/JS is not part of the TS app); allows unused args
  prefixed with `_`.

## Platform configuration

### Vite (`vite.config.ts`)
- `base: './'` — relative asset URLs so packaged Tauri WebViews and the plain web
  build both resolve assets.
- `server.port: 5173`, `strictPort: true`.
- Dev watcher ignores `**/src-tauri/**` (Rust artifacts are not web inputs).

### Tauri (`src-tauri/tauri.conf.json`)
- `productName: "Calisma Defteri"` (ASCII for package/binary names),
  `identifier: "com.yeetakn.calismadefteri"`,
  Linux desktop entries use `src-tauri/linux/desktop-template.desktop` to show
  the localized display name `Çalışma Defteri`,
  `version: "1.0.0"`.
- Build hooks: `beforeDevCommand: npm run dev`, `beforeBuildCommand: npm run build`,
  `devUrl: http://localhost:5173`, `frontendDist: ../dist`.
- Single window `label: "main"`, title "Çalışma Defteri", 1320×860
  (min 960×680), centered.
- Bundle targets `all`, icons under `src-tauri/icons/`.

### Tauri capabilities (`src-tauri/capabilities/default.json`)
- `identifier: "default"`, `windows: ["main"]`, `permissions: ["core:default"]`.
- Minimal permissions; the custom commands are invoked through the app's own IPC.

### Persistence engines
- **Web**: IndexedDB database `calisma-defteri`, version 3 (via `idb`).
- **Desktop**: SQLite file `calisma-defteri.sqlite3` in the Tauri
  `app_data_dir`; WAL journal mode; `foreign_keys=ON`; 5 s busy timeout.

## Assumptions

- The declared dependency ranges are what `npm ci`/`Cargo` resolve; exact
  resolved versions may differ (see `package-lock.json` / `Cargo.lock`).
- `public/icons.svg` appears unused by the React code; not verified as referenced
  anywhere. **[assumption]**
