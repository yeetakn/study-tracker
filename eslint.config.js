import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // `plasma-widget` is a separate KDE Plasma package: its QML/JS files use the
  // `.pragma library` directive and QML globals, which the app's ESLint setup
  // cannot parse. It is not part of the TypeScript application.
  globalIgnores(['dist', 'src-tauri/target', 'src-tauri/gen', 'plasma-widget']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // Underscore-prefixed parameters are intentionally unused (e.g. adapter
      // façades that must keep an IndexedDB-compatible signature).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
    },
  },
])
