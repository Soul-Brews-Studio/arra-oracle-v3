import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execSync } from 'child_process'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// The UI carries the repo's CalVer (root package.json, scripts/calver.ts), the same scheme as the API.
// It used to read frontend/package.json, a semver (0.8.0) nobody bumped, so the chip showed two schemes.
const pkg = JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf-8'))
const gitHash = (() => {
  try { return execSync('git rev-parse --short HEAD').toString().trim() }
  catch { return 'dev' }
})()
const appVersion = `v${pkg.version}+${gitHash}`
const buildDate = new Date().toISOString()

// The dev server's page policy: vite writes inline scripts of its own, so inline is allowed here (and only here); other
// servers are not, like in production (src/middleware/page-policy.ts).
const headers = { 'Content-Security-Policy': "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'; frame-ancestors 'self'" }

export default defineConfig({
  plugins: [tailwindcss(), react()],
  preview: { headers },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_DATE__: JSON.stringify(buildDate)
  },
  server: {
    port: 3000,
    headers,
    allowedHosts: true,
    proxy: {
      // FRONTEND_PROXY_TARGET is the documented name (docs/LOCAL-DEV.md, playwright.config.ts, the frontend-proxy
      // integration test); the Studio moved in on 2026-12-05 read only ORACLE_API_URL, so those proxied to :47778.
      '/api': {
        target: process.env.FRONTEND_PROXY_TARGET || process.env.ORACLE_API_URL || 'http://localhost:47778',
        ws: true,   // WS /api/ping/ws: the header chip's ping socket
      }
    }
  }
})
