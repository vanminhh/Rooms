import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv } from 'vite'
import { normalizeGeoapifyKey } from './src/features/buildings/geoapify-key-config.ts'

function vercelApiOrigin(): string {
  // Vercel proxies REST. The socket must reach that same backend directly for upgrade.
  const { rewrites }: { rewrites: { source: string; destination: string }[] } = JSON.parse(readFileSync(new URL('vercel.json', import.meta.url), 'utf8'))
  const destination = rewrites.find(rule => rule.source === '/api/:path*')?.destination
  if (!destination) return ''
  const api = new URL(destination)
  return api.protocol === 'https:' && !api.username && !api.password ? api.origin : ''
}

export default defineConfig(({ mode, command }) => ({
  // AUTH-17..20 (D-50): the public Google client ID, from .env.local or the Vercel environment. A define, not
  // import.meta.env, so the Node tests can load the auth pages without Vite.
  define: {
    __GOOGLE_CLIENT_ID__: JSON.stringify(loadEnv(mode, process.cwd(), 'VITE_').VITE_GOOGLE_CLIENT_ID ?? ''),
    __GEOAPIFY_API_KEY__: JSON.stringify(normalizeGeoapifyKey(loadEnv(mode, process.cwd(), 'VITE_').VITE_GEOAPIFY_API_KEY ?? '')),
    __CHAT_SOCKET_ORIGIN__: JSON.stringify(command === 'build' && process.env.VERCEL === '1' ? vercelApiOrigin() : ''),
  },
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  // Same-origin API in dev so auth cookies work without CORS (FE-LOGIN-03).
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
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
