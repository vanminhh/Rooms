import { fileURLToPath } from 'node:url'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => ({
  // AUTH-17..20 (D-50): the public Google client ID, from .env.local or the Vercel environment. A define, not
  // import.meta.env, so the Node tests can load the auth pages without Vite.
  define: { __GOOGLE_CLIENT_ID__: JSON.stringify(loadEnv(mode, process.cwd(), 'VITE_').VITE_GOOGLE_CLIENT_ID ?? '') },
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  // Same-origin API in dev so auth cookies work without CORS (FE-LOGIN-03).
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
  build: {
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        components: fileURLToPath(new URL('./components.html', import.meta.url)),
      },
    },
  },
}))
