import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

import honeybadgerRollupPlugin from '@honeybadger-io/rollup-plugin'
import { version } from './package.json'
import { existsSync } from 'node:fs'

// The Vosk models App.vue loads (keep in step with scripts/get-models.mjs).
const SPEECH_MODELS = [ "vosk-model-small-en-us-0.15.zip", "vosk-model-small-es-0.42.zip",
  "vosk-model-small-fr-0.22.zip", "vosk-model-small-de-0.15.zip", "vosk-model-small-it-0.22.zip",
  "vosk-model-small-pt-0.3.zip" ]

// For local development: a model that's in public/ is served from there;
// one that isn't is fetched from the live site, as before.
function modelProxies() {
  const proxies = {}
  for (const name of SPEECH_MODELS)
    proxies['/' + name] = {
      target: 'https://www.verbalchess.fun',
      changeOrigin: true,
      secure: true,
      bypass: (req) => existsSync(fileURLToPath(new URL('./public/' + name, import.meta.url))) ? req.url : undefined,
    }
  return proxies
}

const hbOptions = {
  apiKey: 'hbp_Wko63RgGZzhwHwL2LbOKXl01ZUVhf01rXQyU',
  assetsUrl: 'https://www.verbalchess.fun/',
  revision: version
}

// Settings from the command line or from .env files (e.g. VITE_SERVER in
// .env.development.local); Vite doesn't put .env values in process.env
// while it reads this file, so they're loaded here.
export default defineConfig(({ mode }) => {
const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }

// The standalone build installs as its own app: "Verbal Free", with the same
// artwork on a green tile, so it's told apart from the server version.
const STANDALONE = (env.VITE_STANDALONE == "yes")
const APP = STANDALONE ? {
  name : "Verbal Chess (Standalone)", short_name : "Verbal Free",
  description : "Play chess entirely by voice. Free, and works offline.",
  icon192 : "/verbal_free_192.png", icon512 : "/verbal_free_512.png", appleIcon : "/verbal_free_180.png",
  appleTitle : "Verbal Free"
} : {
  name : "Verbal Chess", short_name : "Verbal",
  description : "Play chess entirely by voice",
  icon192 : "/verbal_chess_two_kings_black_web_192.png", icon512 : "/verbal_chess_two_kings_black_web_512.png",
  appleIcon : "/verbal_chess_two_kings_black_web_192.png",
  appleTitle : "Verbal Chess"
}

return {
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(version)
  },
  server: {
    host: true,
    // extra host names allowed to reach the dev server (e.g. an ngrok tunnel for a
    // phone): VITE_ALLOWED_HOSTS=name1,name2 in .env.development.local
    allowedHosts: (env.VITE_ALLOWED_HOSTS || "").split(",").filter((h) => h != ""),
    proxy: {
      '/redirect.php': {
        target: env.VITE_SERVER || 'https://www.verbalchess.fun',
        changeOrigin: true,
        secure: false
      },
      '/prod/redirect.php': {
        target: 'https://www.verbalchess.fun',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/prod/, '')
      },
      '/vosk.js': {
        target: 'https://www.verbalchess.fun',
        changeOrigin: true,
        secure: true
      },
      // The speech models: from public/ when `npm run get-models` has put them
      // there, otherwise from the live site.
      ...modelProxies(),
    },
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    chunkSizeWarningLimit: 10000,
    rollupOptions: {
      // Source maps go to Honeybadger only for a release build
      // (npm run build:release), not for every contributor's build.
      plugins: (env.HONEYBADGER_UPLOAD == "yes") ? [
        honeybadgerRollupPlugin(hbOptions)  // ← here, not top level
      ] : []
    }
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  plugins: [
    vue(),
    // the iPhone home screen takes its icon and name from index.html
    {
      name : "app-identity",
      transformIndexHtml : (html) => html
        .replace('<link rel="apple-touch-icon" href="/verbal_chess_two_kings_black_web_192.png" />',
                 `<link rel="apple-touch-icon" href="${APP.appleIcon}" />`)
        .replace('<title>Verbal Chess</title>', `<title>${APP.name}</title>`)
        .replace('<meta name="apple-mobile-web-app-title" content="Verbal Chess" />',
                 `<meta name="apple-mobile-web-app-title" content="${APP.appleTitle}" />`)
    },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      manifest: {
        name: APP.name,
        short_name: APP.short_name,
        description: APP.description,
        theme_color: '#1a1a1a',
        background_color: '#1a1a1a',
        display: 'standalone',
        start_url: '/index.html',
        scope: "/index.html",
        icons: [
          { src: APP.icon192, sizes: '192x192', type: 'image/png' },
          { src: APP.icon512, sizes: '512x512', type: 'image/png' }
        ]
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024, // 10MB
        // wasm: the in-browser Stockfish (public/stockfish/), so standalone play works offline
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,wasm}'],
        navigateFallback: '/index.html',
        // The fallback answers page navigations with the cached app. Server pages
        // must reach the server instead: the Lichess OAuth callback
        // (lichess_prod_callback.php) was answered with index.html, so the PHP
        // never ran, the token was never saved, and the app showed "connect" again.
        navigateFallbackDenylist: [/\.php(\?|$)/],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        // The Vosk speech models (model.tar.gz for English, vosk-model-small-*.zip
        // for the others, 30-50 MB each) are too big to download with the app, so
        // each is kept after its first download: later visits, and offline play,
        // use the copy on the device. A new model version needs a new file name
        // to be fetched again (model.tar.gz keeps its name, so give a new English
        // model a new name too).
        runtimeCaching: [
          {
            // the opening book (standalone): from the cache, refreshed in the background
            urlPattern: ({ url }) => url.pathname == '/openings.json',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'opening-book', expiration: { maxEntries: 1 } }
          },
          {
            urlPattern: ({ url }) => /\/(vosk-model-[^/]+\.zip|model\.tar\.gz)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'vosk-models',
              expiration: { maxEntries: 6 },          // one per language
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      }
    })
  ]
}
})
