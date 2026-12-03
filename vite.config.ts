import { copyFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const rootDir = dirname(fileURLToPath(import.meta.url))

// https://vitejs.dev/config/
// GitHub Pages serves this project site from https://<user>.github.io/William-Vasseur/
export default defineConfig({
  base: '/William-Vasseur/',
  plugins: [react(), spaFallback()],
  build: {
    rollupOptions: {
      // Two sites from one project: the portfolio, and William's editor at
      // /admin/. Separate bundles, so visitors never download the editor.
      input: {
        main: resolve(rootDir, 'index.html'),
        admin: resolve(rootDir, 'admin/index.html'),
      },
    },
  },
})

/** Every route the app answers, besides the home page. */
const ROUTES = ['projects', 'store', 'legal', 'terms', 'privacy']

// GitHub Pages has no server-side rewrite: a direct hit on /projects returned
// the 404 page, with a 404 status, which link previews and search engines take
// at its word. Each route gets its own copy of index.html as <route>.html,
// which Pages serves at /<route> with a 200 (a <route>/index.html would cost a
// redirect to /<route>/ first); 404.html stays for anything else.
function spaFallback(): Plugin {
  return {
    name: 'spa-404-fallback',
    closeBundle() {
      const dist = resolve(rootDir, 'dist')
      const index = resolve(dist, 'index.html')
      if (!existsSync(index)) return
      copyFileSync(index, resolve(dist, '404.html'))
      for (const route of ROUTES) copyFileSync(index, resolve(dist, `${route}.html`))
    },
  }
}
