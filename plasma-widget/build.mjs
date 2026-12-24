import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

// The plasmoid/helper is KDE Plasma-only (Linux). Skip it on Windows so the
// Windows Tauri build can run without bash/GNU coreutils.
if (process.platform === 'win32') {
  console.log('KDE Plasma helper is skipped on Windows.')
  process.exit(0)
}

const manifest = join(here, 'helper', 'Cargo.toml')
const build = spawnSync('cargo', ['build', '--release', '--manifest-path', manifest], {
  stdio: 'inherit',
})
if (build.status !== 0) {
  process.exit(build.status ?? 1)
}

const source = join(here, 'helper', 'target', 'release', 'yks-widget-helper')
const destination = join(here, 'package', 'contents', 'bin', 'yks-widget-helper')
mkdirSync(dirname(destination), { recursive: true })
copyFileSync(source, destination)
chmodSync(destination, 0o755)
console.log(`Yardımcı bileşen hazır: ${destination}`)
