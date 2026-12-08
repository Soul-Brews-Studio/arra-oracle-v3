import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { cacheBus } from './lib/cache'
import { installPluginHostModules } from './plugins/host-modules'
import { initI18n, syncLocaleFromServer } from './i18n/boot'

// What a plugin page bundle imports as react / react-router-dom / @arra/ui is this build's own copy (index.html import map).
installPluginHostModules()

// Catalogs and the starting language before the first render; the server's saved choice follows (it may differ from this browser's cache).
initI18n()
void syncLocaleFromServer()

// Listen for cache-invalidation events from other tabs (e.g. menu edit in tab A
// should bust the menu cache in tab B).
cacheBus.attachCrossTab()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
