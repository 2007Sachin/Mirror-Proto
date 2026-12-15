import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// Explicit local-only API proxy; the default Supabase proxy is unchanged.
const neonLocal = process.env.MIRROR_LOCAL_STAGING === '1'
const stagingPort = Number(process.env.MIRROR_LOCAL_STAGING_PORT ?? '8795')
if (neonLocal && (!Number.isInteger(stagingPort) || stagingPort < 1024 || stagingPort > 65535)) throw new Error('invalid_local_staging_port')

// https://vite.dev/config/
export default defineConfig({
  plugins: [inspectAttr(), react()],
  // The SQL round loads sql.js lazily. Without this, the dev server discovers it on first use, re-optimises
  // and reloads the whole page, which throws the user back to the landing screen.
  optimizeDeps: { include: ['sql.js'] },
  // The SQL worker loads each database with a dynamic import, which needs ES-module workers.
  worker: { format: 'es' },
  server: {
    port: 3000,
    watch: { ignored: ['**/*.stackdump'] }, // Git Bash crash dumps are locked files; watching them kills the dev server (EBUSY)
    proxy: {
      '/api': {
        target: neonLocal ? `http://127.0.0.1:${stagingPort}` : 'http://localhost:8787',
        rewrite: p => neonLocal ? p : p.replace(/^\/api/, ''),
      },
      // Sign-in routes live at /auth on the server (no rewrite); email confirmation and recovery return to /auth/callback.
      '/auth': { target: 'http://localhost:8787' },
      '/ws/voice': {
        target: 'ws://localhost:8787',
        ws: true,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
