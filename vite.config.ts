import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Relative asset paths are required for packaged Tauri WebViews and also
  // work with the ordinary Vite web build.
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      // Rust build artifacts under src-tauri/target are not part of the web app.
      ignored: ['**/src-tauri/**'],
    },
  },
})
