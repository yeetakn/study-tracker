# Google Synchronization Setup

The app supports optional Google account connectivity for:

- **Google Drive sync** — all study data and settings except device/account-only
  Google settings are merged into a hidden Drive `appDataFolder` file named
  `calisma-defteri-sync-v1.json`.
- **Google Calendar sync** — daily program tasks marked for Google Calendar are
  mirrored two-way with the primary calendar. Every synced event carries
  `extendedProperties.private.app = "calisma-defteri"` and the local task id, and
  uses a deterministic event id (`cd` + task UUID hex) to avoid duplicates.

No Google credentials are shipped in the repository. The user supplies a public
OAuth **Client ID** in **Ayarlar → Google Senkronizasyonu** (or sets
`VITE_GOOGLE_CLIENT_ID` at build time). Web uses Authorization Code + PKCE (S256)
with no client secret. Desktop also uses PKCE, but Google's token endpoint
requires the Desktop-app **Client Secret**; enter it in the desktop settings (or
set `VITE_GOOGLE_CLIENT_SECRET`). Android/mobile clients are public clients: no
client secret is required, requested, or stored. Tokens and the client secret
are never written to backups or Drive.

## What you must do in Google Cloud Console

1. Open <https://console.cloud.google.com/> and create or select a project.
2. **APIs & Services → Library**: enable
   - **Google Drive API**
   - **Google Calendar API**
3. **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for a Workspace organization).
   - Fill app name, user support email, developer contact email.
   - Add scopes:
     - `openid`
     - `email`
     - `profile`
     - `https://www.googleapis.com/auth/drive.appdata`
     - `https://www.googleapis.com/auth/calendar.events`
   - While the app is in **Testing** mode, add your Google account under
     **Test users**. (Publishing requires Google verification for some scopes.)
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - **For the web build**: choose **Web application**.
     - Authorized JavaScript origins: e.g. `http://localhost:5173` (dev) and
       your production origin.
     - Authorized redirect URIs: the exact app page URL without a hash, e.g.
       `http://localhost:5173/` (dev) and `https://your.domain/path/`.
       The app uses `${origin}${pathname}`; the same value is displayed in the
       connection form.
   - **For the Tauri desktop build**: choose **Desktop app**.
     - No fixed redirect URI needs to be registered; the app starts a temporary
       loopback listener on `http://127.0.0.1:<random-port>` and opens the system
       browser. Google accepts loopback redirects with arbitrary ports for
       Desktop app client IDs.
     - Paste the generated client ID and client secret into the app settings.
   - **For Android**: choose **Android** and register package
     `com.yeetakn.calismadefteri` with the signing SHA-1. Enable **Advanced
     settings → Enable custom URI scheme**. The redirect URI is
     `com.googleusercontent.apps.<client-id-prefix>:/oauth2redirect`; only the
     client ID is needed, and no client secret is shown or stored on mobile.
     The manifest/MainActivity callback scheme must match the Android client ID
     (currently `com.googleusercontent.apps.287516979458-mvdra1or6kgasv6jh0e77a9a3qiop09n`).
   - If you build for multiple platforms, create one client ID per platform
     and use the matching ID on each target.

## Permissions requested

| Scope | Why |
|---|---|
| `openid`, `email`, `profile` | Show the connected account name/email. |
| `drive.appdata` | Read/write only the app's hidden Drive app-data folder; no access to other Drive files. |
| `calendar.events` | Read/write events on the primary calendar for two-way daily program sync. |

## How sync works

### Google Drive

- Local data is merged with the remote document using a three-way merge against
  a per-device baseline stored locally (`google.drive.baseline`).
- Local additions/edits/deletions since the last sync are detected by content
  signatures, including tombstones for deletions.
- One-sided changes win. Two-sided conflicts are resolved by entity modification
  timestamp with a deterministic device-id tie-break. The losing version is kept
  in the remote document's `conflicts` list (last 50) so no data is silently
  discarded.
- Local edits made while a sync request is in flight are detected and the merge
  retries instead of overwriting them.
- Preferences/state that belong to the device/account (`google.*`, `sync.*`) are
  never uploaded.
- Sync runs on app startup, ~1.8 s after local data changes (debounced), when the
  browser/network comes back online, and every 5 minutes while open. Manual sync
  is available in settings.
- Offline changes stay in the local database; the UI marks the sync as
  offline/pending and the next online trigger uploads/merges them.

### Google Calendar

- Only daily tasks with the **Google Takvim'e aktar** checkbox enabled are
  synced. Checkbox state is stored on each task.
- Timed tasks sync `start`/`end` using the local timezone; a task without a time
  becomes an all-day event on its date (no random hour is invented). End time is
  optional and defaults to one hour after start when missing.
- Title and notes map to event summary/description. Completion state is local
  only and does not trigger calendar updates.
- Linked events are tracked locally in `google.calendar.links`. Local deletions,
  edits, and opt-outs update/delete the Google event; external Google edits update
  the task; external deletions remove the task. Conflicts keep a copy of the
  losing version as a calendar-opt-out task.
- New non-app events in the sync window (past 14 days / next 60 days around task
  dates) are imported as calendar-enabled tasks and tagged with the app/task id.
- Event ids are deterministic for local tasks; imported events are tagged and
  linked to prevent duplicate re-import across devices.

## Token storage and security notes

- **Desktop**: access/refresh token JSON is stored in the Tauri app data folder
  in `google-oauth-token.json` with file mode `0600` on Unix. It is separate from
  the SQLite database and never included in backups. There is no OS keyring crate
  in this project, so the file is protected by filesystem permissions.
- **Web**: the token is stored in browser `localStorage` under
  `calisma-defteri.google.oauth.token`. This is the standard browser-only SPA
  limitation; it is isolated per browser origin and never included in app data,
  backups, or Drive sync. Clear site data or disconnect the account to remove it.
- Access tokens are refreshed automatically via the stored refresh token; failed
  refreshes clear local credentials and surface a reconnect message.
- API calls retry network/401/429/5xx errors with bounded backoff. Disconnecting
  best-effort revokes the token and clears local credentials, baseline, and
  calendar links.

## Verification checklist

1. `npm run lint && npm test && npm run build` (and `cargo check --offline` in
   `src-tauri/` for desktop changes).
2. In the app: enter client ID → connect → accept consent → account email appears.
3. Add a daily task with time and calendar opt-in → manual sync → event appears
   in Google Calendar with the right start/end/title/notes.
4. Edit/delete the event in Google Calendar → manual sync → task updates/deletes
   locally; edit/delete task → event updates/deletes remotely.
5. Disconnect network, edit data, reconnect → pending status clears and changes
   sync. Two browser profiles/desktop + web on the same account should converge.
